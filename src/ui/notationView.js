// Interactive Move List, History Navigation, and PGN Export/Import UI

export class NotationView {
  constructor({ listEl, openingBannerEl, onSelectPly, onNavigate, onExportPGN, onOpenImport }) {
    this.listEl = listEl;
    this.openingBannerEl = openingBannerEl;
    this.onSelectPly = onSelectPly || (() => {});
    this.onNavigate = onNavigate || (() => {});
    this.onExportPGN = onExportPGN || (() => {});
    this.onOpenImport = onOpenImport || (() => {});
  }

  renderOpening(openingInfo) {
    if (!this.openingBannerEl) return;
    if (!openingInfo) {
      this.openingBannerEl.innerHTML = `<span class="eco-pill">A00</span><span class="opening-title">Starting Position</span>`;
      return;
    }
    this.openingBannerEl.innerHTML = `
      <span class="eco-pill">${this._esc(openingInfo.eco || 'A00')}</span>
      <span class="opening-title" title="${this._esc(openingInfo.theme || openingInfo.name)}">${this._esc(openingInfo.name)}</span>
      ${openingInfo.inBook ? '<span class="book-badge">BOOK</span>' : ''}
    `;
  }

  renderMoves(history, viewPly, analysisPlies = null) {
    if (!this.listEl) return;

    if (!history || history.length === 0) {
      this.listEl.innerHTML = `
        <div class="moves-empty">
          Make a move on the board or select an opening line to begin recording notation.
        </div>
      `;
      return;
    }

    const rows = [];
    for (let i = 0; i < history.length; i += 2) {
      const wMove = history[i];
      const bMove = history[i + 1] || null;
      const moveNum = Math.floor(i / 2) + 1;

      const wAnalysis = analysisPlies?.[i] || null;
      const bAnalysis = bMove ? (analysisPlies?.[i + 1] || null) : null;

      rows.push(`
        <div class="move-row">
          <span class="move-num">${moveNum}.</span>
          ${this._renderMoveCell(wMove, viewPly, wAnalysis)}
          ${bMove ? this._renderMoveCell(bMove, viewPly, bAnalysis) : '<span class="move-cell empty"></span>'}
        </div>
      `);
    }

    this.listEl.innerHTML = rows.join('');

    this.listEl.querySelectorAll('.move-cell[data-ply]').forEach(btn => {
      btn.addEventListener('click', () => {
        const ply = Number(btn.dataset.ply);
        this.onSelectPly(ply);
      });
    });

    const activeEl = this.listEl.querySelector('.move-cell.is-active');
    if (activeEl) {
      // Keep the active move visible inside the notation panel only.
      // Element.scrollIntoView() can scroll the entire mobile page, moving the board.
      const listRect = this.listEl.getBoundingClientRect();
      const activeRect = activeEl.getBoundingClientRect();
      const nextTop = this.listEl.scrollTop + activeRect.top - listRect.top;
      const nextBottom = nextTop + activeRect.height;
      if (nextTop < this.listEl.scrollTop) {
        this.listEl.scrollTop = nextTop;
      } else if (nextBottom > this.listEl.scrollTop + this.listEl.clientHeight) {
        this.listEl.scrollTop = nextBottom - this.listEl.clientHeight;
      }
    }
  }

  _renderMoveCell(rec, viewPly, analysis) {
    const isActive = rec.ply === viewPly;
    const cls = analysis?.classification || rec.classification;
    const badge = cls && cls.symbol && ['brilliant', 'great', 'inaccuracy', 'mistake', 'blunder'].includes(cls.key)
      ? `<span class="move-badge badge-${cls.key}" title="${cls.label}">${cls.symbol}</span>`
      : '';

    return `
      <button type="button" class="move-cell ${isActive ? 'is-active' : ''}" data-ply="${rec.ply}">
        <span class="san-text">${this._esc(rec.san)}</span>
        ${badge}
      </button>
    `;
  }

  _esc(s) {
    return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
}
