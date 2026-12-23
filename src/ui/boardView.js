import { EMPTY, WHITE, BLACK, PIECE_MASK, KING, PIECE_KEY, sqToAlg, algToSq } from '../engine/constants.js';
import { BOARD_THEMES, renderPieceHtml } from './pieces.js';

export class BoardView {
  constructor(containerEl, { onMoveAttempt, onSquareSelect } = {}) {
    this.container = containerEl;
    this.onMoveAttempt = onMoveAttempt || (() => {});
    this.onSquareSelect = onSquareSelect || (() => {});

    this.orientation = 'w'; // 'w' | 'b'
    this.themeId = 'walnut';
    this.interactive = true;
    this.allowedColors = new Set(['w', 'b']); // Restrict which side(s) local user can move

    this.boardObj = null;
    this.legalMoves = [];
    this.selectedSq = null;
    this.lastMove = null; // { fromAlg, toAlg }
    this.engineArrows = [];
    this.hoverArrows = [];
    this.patternSquares = new Set();
    this.userArrows = []; // [{ from, to, color }]
    this.userMarks = new Map(); // sq -> color

    this.dragState = null;
    this.rightDragStart = null;
    this.pendingPromo = null;

    this._buildDOM();
    this._bindEvents();
    this.setTheme(this.themeId);
  }

  _buildDOM() {
    this.container.innerHTML = `
      <div class="board-frame">
        <div class="chessboard-surface" role="grid" aria-label="Chessboard">
          <div class="squares-layer"></div>
          <div class="pieces-layer"></div>
          <svg class="arrows-svg" viewBox="0 0 800 800" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <marker id="arrow-head-best" markerWidth="4" markerHeight="4" refX="2.5" refY="2" orient="auto">
                <path d="M0,0.4 L3.2,2 L0,3.6 Z" fill="#22c55e" />
              </marker>
              <marker id="arrow-head-gold" markerWidth="4" markerHeight="4" refX="2.5" refY="2" orient="auto">
                <path d="M0,0.4 L3.2,2 L0,3.6 Z" fill="#f59e0b" />
              </marker>
              <marker id="arrow-head-blue" markerWidth="4" markerHeight="4" refX="2.5" refY="2" orient="auto">
                <path d="M0,0.4 L3.2,2 L0,3.6 Z" fill="#38bdf8" />
              </marker>
              <marker id="arrow-head-red" markerWidth="4" markerHeight="4" refX="2.5" refY="2" orient="auto">
                <path d="M0,0.4 L3.2,2 L0,3.6 Z" fill="#ef4444" />
              </marker>
              <marker id="arrow-head-pink" markerWidth="4" markerHeight="4" refX="2.5" refY="2" orient="auto">
                <path d="M0,0.4 L3.2,2 L0,3.6 Z" fill="#ec4899" />
              </marker>
            </defs>
            <g class="arrows-group"></g>
          </svg>
          <div class="promo-overlay hidden"></div>
        </div>
      </div>
    `;

    this.frameEl = this.container.querySelector('.board-frame');
    this.surfaceEl = this.container.querySelector('.chessboard-surface');
    this.squaresEl = this.container.querySelector('.squares-layer');
    this.piecesEl = this.container.querySelector('.pieces-layer');
    this.arrowsGroup = this.container.querySelector('.arrows-group');
    this.promoEl = this.container.querySelector('.promo-overlay');

    // Create 64 square elements once
    this.squareEls = [];
    for (let i = 0; i < 64; i++) {
      const sqEl = document.createElement('div');
      sqEl.className = 'square';
      sqEl.innerHTML = `<span class="coord-rank"></span><span class="coord-file"></span><span class="legal-dot"></span>`;
      this.squaresEl.appendChild(sqEl);
      this.squareEls.push(sqEl);
    }
    this._syncSquareCoords();
  }

  setTheme(themeId) {
    const theme = BOARD_THEMES[themeId] || BOARD_THEMES.walnut;
    this.themeId = theme.id;
    this.frameEl.style.setProperty('--sq-light', theme.light);
    this.frameEl.style.setProperty('--sq-dark', theme.dark);
    this.frameEl.style.setProperty('--board-frame', theme.frame);
    this.frameEl.style.setProperty('--coord-light', theme.coordLight);
    this.frameEl.style.setProperty('--coord-dark', theme.coordDark);
    this.frameEl.style.setProperty('--grain-opacity', theme.grainOpacity);
    this.frameEl.dataset.theme = theme.id;
  }

  setOrientation(color) {
    this.orientation = color === 'b' ? 'b' : 'w';
    this._syncSquareCoords();
    if (this.boardObj) {
      this.render(this.boardObj, { skipAnim: true });
    }
    this._renderArrows();
  }

  flip() {
    this.setOrientation(this.orientation === 'w' ? 'b' : 'w');
  }

  setInteractive(enabled, allowedColors = ['w', 'b']) {
    this.interactive = enabled;
    this.allowedColors = new Set(allowedColors);
    if (!enabled) {
      this.selectedSq = null;
      this.hidePromotion();
      this._updateSquareClasses();
    }
  }

  setEngineArrows(arrows) {
    this.engineArrows = arrows || [];
    this._renderArrows();
  }

  setHoverHighlight(squares = [], arrows = []) {
    this.patternSquares = new Set(squares || []);
    this.hoverArrows = arrows || [];
    this._updateSquareClasses();
    this._renderArrows();
  }

  clearAnnotations() {
    this.userArrows = [];
    this.userMarks.clear();
    this._updateSquareClasses();
    this._renderArrows();
  }

  _algToVisualCoords(alg) {
    const sq = algToSq(alg);
    if (sq === -1) return { col: 0, row: 0 };
    const f = sq & 7;
    const r = sq >> 4;
    if (this.orientation === 'w') {
      return { col: f, row: r };
    }
    return { col: 7 - f, row: 7 - r };
  }

  _visualCoordsToAlg(col, row) {
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    const f = this.orientation === 'w' ? col : 7 - col;
    const r = this.orientation === 'w' ? row : 7 - row;
    return String.fromCharCode(97 + f) + String(8 - r);
  }

  _clientPosToAlg(clientX, clientY) {
    const rect = this.surfaceEl.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
      return null;
    }
    const col = Math.floor(((clientX - rect.left) / rect.width) * 8);
    const row = Math.floor(((clientY - rect.top) / rect.height) * 8);
    return this._visualCoordsToAlg(col, row);
  }

  _syncSquareCoords() {
    for (let visualIdx = 0; visualIdx < 64; visualIdx++) {
      const col = visualIdx % 8;
      const row = Math.floor(visualIdx / 8);
      const f = this.orientation === 'w' ? col : 7 - col;
      const r = this.orientation === 'w' ? row : 7 - row;
      const alg = String.fromCharCode(97 + f) + String(8 - r);
      const isDark = ((r + f) & 1) === 1;

      const sqEl = this.squareEls[visualIdx];
      sqEl.dataset.sq = alg;
      sqEl.classList.toggle('dark', isDark);
      sqEl.classList.toggle('light', !isDark);

      const rankSpan = sqEl.querySelector('.coord-rank');
      const fileSpan = sqEl.querySelector('.coord-file');
      rankSpan.textContent = col === 0 ? String(8 - r) : '';
      fileSpan.textContent = row === 7 ? String.fromCharCode(97 + f) : '';
    }
  }

  render(boardObj, { lastMove = undefined, legalMoves = undefined, animateMove = null, skipAnim = false } = {}) {
    this.boardObj = boardObj;
    if (lastMove !== undefined) this.lastMove = lastMove;
    if (legalMoves !== undefined) this.legalMoves = legalMoves;

    this._renderPieces(boardObj, animateMove, skipAnim);
    this._updateSquareClasses();
    this._renderArrows();
  }

  _renderPieces(boardObj, animateMove, skipAnim) {
    this.piecesEl.innerHTML = '';
    const board = boardObj.board;
    const animTargets = new Map(); // toAlg -> fromAlg

    if (!skipAnim && animateMove && animateMove.fromAlg && animateMove.toAlg) {
      animTargets.set(animateMove.toAlg, animateMove.fromAlg);
      if (animateMove.isCastle) {
        const rookMap = {
          g1: 'h1', c1: 'a1', g8: 'h8', c8: 'a8'
        };
        const rookDestMap = {
          g1: 'f1', c1: 'd1', g8: 'f8', c8: 'd8'
        };
        const rFrom = rookMap[animateMove.toAlg];
        const rTo = rookDestMap[animateMove.toAlg];
        if (rFrom && rTo) animTargets.set(rTo, rFrom);
      }
    }

    const toAnimate = [];

    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const sq = (r << 4) | f;
        const p = board[sq];
        if (p === EMPTY) continue;

        const alg = sqToAlg(sq);
        const key = PIECE_KEY[p];
        const { col, row } = this._algToVisualCoords(alg);

        const node = document.createElement('div');
        node.className = 'piece-node';
        node.dataset.sq = alg;
        node.dataset.piece = key;
        node.innerHTML = renderPieceHtml(key);

        if (animTargets.has(alg)) {
          const fromAlg = animTargets.get(alg);
          const fromCoords = this._algToVisualCoords(fromAlg);
          node.style.transition = 'none';
          node.style.transform = `translate3d(${fromCoords.col * 100}%, ${fromCoords.row * 100}%, 0)`;
          node.classList.add('is-animating');
          toAnimate.push({ node, col, row });
        } else {
          node.style.transform = `translate3d(${col * 100}%, ${row * 100}%, 0)`;
        }

        this.piecesEl.appendChild(node);
      }
    }

    if (toAnimate.length > 0) {
      // Trigger layout read, then animate smoothly to destination
      void this.piecesEl.offsetWidth;
      requestAnimationFrame(() => {
        for (const item of toAnimate) {
          item.node.style.transition = '';
          item.node.style.transform = `translate3d(${item.col * 100}%, ${item.row * 100}%, 0)`;
        }
      });
    }
  }

  _updateSquareClasses() {
    if (!this.boardObj) return;
    const inCheck = this.boardObj.inCheck();
    const checkedKingSq = inCheck ? sqToAlg(this.boardObj.kingSq[this.boardObj.turn]) : null;

    const legalTargets = new Map();
    if (this.selectedSq) {
      for (const m of this.legalMoves) {
        if (m.fromAlg === this.selectedSq) {
          legalTargets.set(m.toAlg, m.captured !== 0 || m.isEnPassant);
        }
      }
    }

    for (const sqEl of this.squareEls) {
      const alg = sqEl.dataset.sq;
      sqEl.classList.toggle('is-selected', alg === this.selectedSq);
      sqEl.classList.toggle('is-last-from', this.lastMove?.fromAlg === alg);
      sqEl.classList.toggle('is-last-to', this.lastMove?.toAlg === alg);
      sqEl.classList.toggle('is-check', alg === checkedKingSq);
      sqEl.classList.toggle('is-pattern-sq', this.patternSquares.has(alg));
      sqEl.classList.toggle('is-drag-target', this.dragState?.hoverAlg === alg);

      const hasTarget = legalTargets.has(alg);
      const isCapture = hasTarget && legalTargets.get(alg);
      sqEl.classList.toggle('is-legal-quiet', hasTarget && !isCapture);
      sqEl.classList.toggle('is-legal-capture', hasTarget && isCapture);

      const userColor = this.userMarks.get(alg);
      sqEl.dataset.userMark = userColor || '';
    }
  }

  _renderArrows() {
    this.arrowsGroup.innerHTML = '';
    const all = [
      ...this.userArrows.map(a => ({ ...a, opacity: 0.78 })),
      ...this.engineArrows.map(a => ({ ...a, opacity: 0.85 })),
      ...this.hoverArrows.map(a => ({ ...a, opacity: 0.9 }))
    ];

    for (const arrow of all) {
      if (!arrow.from || !arrow.to || arrow.from === arrow.to) continue;
      const a = this._algToVisualCoords(arrow.from);
      const b = this._algToVisualCoords(arrow.to);
      const x1 = a.col * 100 + 50;
      const y1 = a.row * 100 + 50;
      const x2 = b.col * 100 + 50;
      const y2 = b.row * 100 + 50;

      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;
      const ux = dx / len;
      const uy = dy / len;

      const sx = x1 + ux * 16;
      const sy = y1 + uy * 16;
      const ex = x2 - ux * 24;
      const ey = y2 - uy * 24;

      const color = arrow.color || '#22c55e';
      const headId = color === '#f59e0b' ? 'arrow-head-gold'
        : color === '#38bdf8' ? 'arrow-head-blue'
        : color === '#ef4444' ? 'arrow-head-red'
        : color === '#ec4899' ? 'arrow-head-pink'
        : 'arrow-head-best';

      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', sx.toFixed(1));
      line.setAttribute('y1', sy.toFixed(1));
      line.setAttribute('x2', ex.toFixed(1));
      line.setAttribute('y2', ey.toFixed(1));
      line.setAttribute('stroke', color);
      line.setAttribute('stroke-width', arrow.width || '14');
      line.setAttribute('stroke-linecap', 'round');
      line.setAttribute('stroke-opacity', String(arrow.opacity ?? 0.84));
      line.setAttribute('marker-end', `url(#${headId})`);
      this.arrowsGroup.appendChild(line);
    }
  }

  showPromotionPicker(fromAlg, toAlg, color) {
    return new Promise((resolve) => {
      const { col, row } = this._algToVisualCoords(toAlg);
      const isTop = row === 0;
      const choices = ['q', 'r', 'b', 'n'];
      const prefix = color === 'w' ? 'w' : 'b';

      this.promoEl.innerHTML = choices.map(ch => `
        <button type="button" class="promo-btn" data-promo="${ch}" title="Promote to ${ch.toUpperCase()}">
          ${renderPieceHtml(prefix + ch.toUpperCase())}
        </button>
      `).join('');

      this.promoEl.style.left = `${col * 12.5}%`;
      this.promoEl.style.top = isTop ? '0%' : '50%';
      this.promoEl.classList.remove('hidden');

      const cleanup = (val) => {
        this.promoEl.classList.add('hidden');
        this.promoEl.innerHTML = '';
        this.pendingPromo = null;
        resolve(val);
      };

      this.pendingPromo = cleanup;
      this.promoEl.querySelectorAll('.promo-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          cleanup(btn.dataset.promo);
        });
      });
    });
  }

  hidePromotion() {
    if (this.pendingPromo) {
      this.pendingPromo(null);
    }
  }

  _canPickPieceAt(alg) {
    if (!this.interactive || !this.boardObj) return false;
    const sq = algToSq(alg);
    if (sq === -1) return false;
    const p = this.boardObj.board[sq];
    if (p === EMPTY) return false;
    const pieceColor = (p & WHITE) ? 'w' : 'b';
    const turnColor = this.boardObj.turn === WHITE ? 'w' : 'b';
    return pieceColor === turnColor && this.allowedColors.has(pieceColor);
  }

  async _tryCompleteMove(fromAlg, toAlg, skipAnim = false) {
    const matching = this.legalMoves.filter(m => m.fromAlg === fromAlg && m.toAlg === toAlg);
    if (matching.length === 0) return false;

    this.selectedSq = null;
    this._updateSquareClasses();

    if (matching.length > 1 && matching[0].promo) {
      const turnColor = this.boardObj.turn === WHITE ? 'w' : 'b';
      const promoChar = await this.showPromotionPicker(fromAlg, toAlg, turnColor);
      if (!promoChar) return false;
      this.onMoveAttempt({ from: fromAlg, to: toAlg, promo: promoChar, skipAnim });
      return true;
    }

    this.onMoveAttempt({ from: fromAlg, to: toAlg, promo: matching[0].promoChar || undefined, skipAnim });
    return true;
  }

  _bindEvents() {
    this.surfaceEl.addEventListener('contextmenu', (e) => e.preventDefault());

    this.surfaceEl.addEventListener('pointerdown', async (e) => {
      // Prevent the mobile browser from turning a piece drag into page scrolling.
      if (e.pointerType === 'touch') e.preventDefault();
      if (this.pendingPromo) {
        if (!e.target.closest('.promo-overlay')) {
          this.hidePromotion();
        }
        return;
      }

      const alg = this._clientPosToAlg(e.clientX, e.clientY);
      if (!alg) return;

      // Right-click annotations (square mark or arrow draw)
      if (e.button === 2) {
        this.rightDragStart = { alg, shift: e.shiftKey, alt: e.altKey };
        return;
      }
      if (e.button !== 0) return;

      // Clear user right-click annotations on left click
      if (this.userArrows.length > 0 || this.userMarks.size > 0) {
        this.clearAnnotations();
      }

      // If a square was selected and user clicks a legal destination square -> move!
      if (this.selectedSq && this.selectedSq !== alg) {
        const isDest = this.legalMoves.some(m => m.fromAlg === this.selectedSq && m.toAlg === alg);
        if (isDest) {
          await this._tryCompleteMove(this.selectedSq, alg, false);
          return;
        }
      }

      if (!this._canPickPieceAt(alg)) {
        this.selectedSq = null;
        this._updateSquareClasses();
        return;
      }

      // Select piece and prepare potential drag
      const prevSelected = this.selectedSq;
      this.selectedSq = alg;
      this.onSquareSelect(alg);
      this._updateSquareClasses();

      const pieceNode = this.piecesEl.querySelector(`.piece-node[data-sq="${alg}"]`);
      if (!pieceNode) return;

      const rect = this.surfaceEl.getBoundingClientRect();
      const sqSize = rect.width / 8;

      this.dragState = {
        fromAlg: alg,
        wasAlreadySelected: prevSelected === alg,
        startX: e.clientX,
        startY: e.clientY,
        active: false,
        node: pieceNode,
        sqSize,
        rect,
        hoverAlg: null
      };
      pieceNode.setPointerCapture?.(e.pointerId);
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.dragState) return;
      if (e.pointerType === 'touch') e.preventDefault();
      const ds = this.dragState;
      const dist = Math.hypot(e.clientX - ds.startX, e.clientY - ds.startY);
      if (!ds.active && dist > 5) {
        ds.active = true;
        ds.node.classList.add('is-dragging');
        ds.node.style.transition = 'none';
      }
      if (!ds.active) return;

      const x = e.clientX - ds.rect.left - ds.sqSize / 2;
      const y = e.clientY - ds.rect.top - ds.sqSize / 2;
      ds.node.style.transform = `translate3d(${x}px, ${y}px, 0) scale(1.12)`;

      const hover = this._clientPosToAlg(e.clientX, e.clientY);
      if (hover !== ds.hoverAlg) {
        ds.hoverAlg = hover;
        this._updateSquareClasses();
      }
    });

    window.addEventListener('pointerup', async (e) => {
      if (e.pointerType === 'touch') e.preventDefault();
      if (e.button === 2 && this.rightDragStart) {
        const endAlg = this._clientPosToAlg(e.clientX, e.clientY);
        const start = this.rightDragStart;
        this.rightDragStart = null;
        if (endAlg) {
          const color = start.shift ? '#ef4444' : start.alt ? '#38bdf8' : '#f59e0b';
          if (endAlg === start.alg) {
            if (this.userMarks.get(endAlg) === color) this.userMarks.delete(endAlg);
            else this.userMarks.set(endAlg, color);
          } else {
            const idx = this.userArrows.findIndex(a => a.from === start.alg && a.to === endAlg);
            if (idx >= 0) this.userArrows.splice(idx, 1);
            else this.userArrows.push({ from: start.alg, to: endAlg, color });
          }
          this._updateSquareClasses();
          this._renderArrows();
        }
        return;
      }

      if (!this.dragState) return;
      const ds = this.dragState;
      this.dragState = null;
      ds.node.classList.remove('is-dragging');

      const dropAlg = this._clientPosToAlg(e.clientX, e.clientY);
      if (ds.active) {
        if (dropAlg && dropAlg !== ds.fromAlg) {
          const moved = await this._tryCompleteMove(ds.fromAlg, dropAlg, true);
          if (moved) return;
        }
        // Snap back smoothly to origin square
        const { col, row } = this._algToVisualCoords(ds.fromAlg);
        ds.node.style.transition = '';
        ds.node.style.transform = `translate3d(${col * 100}%, ${row * 100}%, 0)`;
        this._updateSquareClasses();
      } else if (ds.wasAlreadySelected) {
        // Second click on same piece deselects
        this.selectedSq = null;
        this._updateSquareClasses();
      }
    });

    // A cancelled touch must never leave a piece visually detached.
    window.addEventListener('pointercancel', () => {
      if (!this.dragState) return;
      const ds = this.dragState;
      this.dragState = null;
      ds.node.classList.remove('is-dragging');
      const { col, row } = this._algToVisualCoords(ds.fromAlg);
      ds.node.style.transition = '';
      ds.node.style.transform = `translate3d(${col * 100}%, ${row * 100}%, 0)`;
      this._updateSquareClasses();
    });
  }
}
