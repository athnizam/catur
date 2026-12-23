// Opening Explorer & Live Pattern Recognition panel

export class PatternsView {
  constructor({ openingEl, patternsEl, onPlayBookMove, onHoverHighlight }) {
    this.openingEl = openingEl;
    this.patternsEl = patternsEl;
    this.onPlayBookMove = onPlayBookMove || (() => {});
    this.onHoverHighlight = onHoverHighlight || (() => {});
  }

  render(openingInfo, patterns) {
    this._renderOpening(openingInfo);
    this._renderPatterns(patterns);
  }

  _renderOpening(openingInfo) {
    if (!this.openingEl) return;
    if (!openingInfo) {
      this.openingEl.innerHTML = `<div class="muted-hint">Opening Explorer ready.</div>`;
      return;
    }

    const contHtml = openingInfo.continuations && openingInfo.continuations.length > 0
      ? openingInfo.continuations.map(c => `
          <button type="button" class="book-move-chip" data-uci="${c.uci}" data-from="${c.from}" data-to="${c.to}">
            <span class="bm-san">${this._esc(c.san)}</span>
            <span class="bm-name">${this._esc(c.name)}</span>
          </button>
        `).join('')
      : `<div class="muted-hint">${openingInfo.inBook ? 'End of book theory line.' : 'Left curated opening theory — playing independent chess.'}</div>`;

    this.openingEl.innerHTML = `
      <div class="opening-card">
        <div class="opening-card-top">
          <span class="eco-pill">${this._esc(openingInfo.eco)}</span>
          <strong class="opening-card-name">${this._esc(openingInfo.name)}</strong>
          <span class="status-tag ${openingInfo.inBook ? 'in-book' : 'out-book'}">${openingInfo.inBook ? 'In Book' : 'Theory Reference'}</span>
        </div>
        ${openingInfo.theme ? `<p class="opening-theme">${this._esc(openingInfo.theme)}</p>` : ''}
        <div class="book-continuations">
          <div class="sub-label">Book Continuations (hover to preview, click to play)</div>
          <div class="book-chips">${contHtml}</div>
        </div>
      </div>
    `;

    this.openingEl.querySelectorAll('.book-move-chip').forEach(btn => {
      btn.addEventListener('mouseenter', () => {
        this.onHoverHighlight([btn.dataset.from, btn.dataset.to], [{ from: btn.dataset.from, to: btn.dataset.to, color: '#38bdf8' }]);
      });
      btn.addEventListener('mouseleave', () => {
        this.onHoverHighlight([], []);
      });
      btn.addEventListener('click', () => {
        this.onHoverHighlight([], []);
        this.onPlayBookMove(btn.dataset.uci);
      });
    });
  }

  _renderPatterns(patterns) {
    if (!this.patternsEl) return;
    if (!patterns || patterns.length === 0) {
      this.patternsEl.innerHTML = `<div class="muted-hint">No special tactical or structural motifs detected in this position yet.</div>`;
      return;
    }

    const cardsHtml = patterns.map((p, idx) => `
      <div class="pattern-card sev-${p.severity} cat-${p.category}" data-idx="${idx}">
        <div class="pattern-head">
          <span class="pattern-cat">${p.category.toUpperCase()}</span>
          <strong class="pattern-title">${this._esc(p.title)}</strong>
          <span class="pattern-side side-${p.color}">${p.color === 'w' ? 'White' : p.color === 'b' ? 'Black' : 'Both'}</span>
        </div>
        <p class="pattern-desc">${this._esc(p.description)}</p>
      </div>
    `).join('');

    this.patternsEl.innerHTML = `
      <div class="sub-label">Detected Motifs (${patterns.length}) — hover card to highlight on board</div>
      <div class="patterns-list">${cardsHtml}</div>
    `;

    this.patternsEl.querySelectorAll('.pattern-card').forEach(card => {
      const p = patterns[Number(card.dataset.idx)];
      card.addEventListener('mouseenter', () => {
        this.onHoverHighlight(p.squares || [], p.arrows || []);
      });
      card.addEventListener('mouseleave', () => {
        this.onHoverHighlight([], []);
      });
    });
  }

  _esc(s) {
    return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
}
