import { formatEvalScore, cpToWinProbability, MOVE_CLASSIFICATIONS } from '../engine/analysis.js';

export class AnalysisView {
  constructor({
    evalBarFillEl,
    evalBarScoreEl,
    pvContainerEl,
    graphContainerEl,
    summaryContainerEl,
    progressEl,
    onJumpToPly,
    onPlayPVMove
  }) {
    this.evalBarFillEl = evalBarFillEl;
    this.evalBarScoreEl = evalBarScoreEl;
    this.pvContainerEl = pvContainerEl;
    this.graphContainerEl = graphContainerEl;
    this.summaryContainerEl = summaryContainerEl;
    this.progressEl = progressEl;
    this.onJumpToPly = onJumpToPly || (() => {});
    this.onPlayPVMove = onPlayPVMove || (() => {});

    this.lastCurve = null;
    this.lastViewPly = 0;
  }

  updateEvalBar(scoreCp, mateIn = null, orientation = 'w') {
    if (!this.evalBarFillEl || !this.evalBarScoreEl) return;

    const wp = cpToWinProbability(scoreCp, mateIn); // 0 (Black wins) .. 1 (White wins)
    const whitePct = Math.max(3, Math.min(97, wp * 100));

    // When orientation is 'w', White is at bottom, so white fill grows from bottom
    // When orientation is 'b', White is at top, so white fill sits at top (bar flips visually)
    this.evalBarFillEl.parentElement.classList.toggle('flipped', orientation === 'b');
    this.evalBarFillEl.style.height = `${whitePct.toFixed(1)}%`;

    const label = formatEvalScore(scoreCp, mateIn);
    this.evalBarScoreEl.textContent = label;
    this.evalBarScoreEl.classList.toggle('white-winning', (mateIn !== null ? mateIn > 0 : scoreCp >= 0));
  }

  renderLivePV(analysisData) {
    if (!this.pvContainerEl) return;
    if (!analysisData) {
      this.pvContainerEl.innerHTML = `<div class="muted-hint">Enable Live Engine or run Position Analysis to inspect candidate lines.</div>`;
      return;
    }

    if (analysisData.isTerminal) {
      this.pvContainerEl.innerHTML = `<div class="muted-hint">Terminal position (${formatEvalScore(analysisData.scoreCp, analysisData.mateIn)}).</div>`;
      return;
    }

    const linesHtml = (analysisData.lines || []).map((line, idx) => {
      const score = formatEvalScore(line.scoreCp, line.mateIn);
      const isPos = line.mateIn !== null ? line.mateIn > 0 : line.scoreCp >= 0;
      const pvText = (line.pvSan || []).slice(0, 7).join(' ');
      const firstUci = line.bestMove?.uci || line.pvUci?.[0] || '';
      return `
        <div class="pv-line" data-uci="${firstUci}" title="Click to play ${line.bestMove?.san || ''}">
          <span class="pv-rank">#${idx + 1}</span>
          <span class="pv-score ${isPos ? 'pos' : 'neg'}">${score}</span>
          <span class="pv-moves">${this._esc(pvText)}</span>
          <span class="pv-depth">d${line.depth}</span>
        </div>
      `;
    }).join('');

    this.pvContainerEl.innerHTML = `
      <div class="pv-meta">Depth ${analysisData.depth || 0} • ${(analysisData.nodes || 0).toLocaleString()} nodes</div>
      <div class="pv-list">${linesHtml || '<div class="muted-hint">Searching...</div>'}</div>
    `;

    this.pvContainerEl.querySelectorAll('.pv-line[data-uci]').forEach(row => {
      row.addEventListener('click', () => {
        if (row.dataset.uci) this.onPlayPVMove(row.dataset.uci);
      });
    });
  }

  setProgress(done, total) {
    if (!this.progressEl) return;
    if (!total || done >= total) {
      this.progressEl.classList.add('hidden');
      return;
    }
    this.progressEl.classList.remove('hidden');
    const pct = Math.round((done / total) * 100);
    this.progressEl.innerHTML = `
      <div class="progress-label">Analyzing move ${done} of ${total} (${pct}%)...</div>
      <div class="progress-track"><div class="progress-bar" style="width:${pct}%"></div></div>
    `;
  }

  renderGameReport(report, currentViewPly = 0) {
    if (!report) {
      this.lastCurve = null;
      if (this.graphContainerEl) {
        this.graphContainerEl.innerHTML = `<div class="muted-hint">Click "Analyze Full Game" to generate an evaluation timeline and accuracy report.</div>`;
      }
      if (this.summaryContainerEl) this.summaryContainerEl.innerHTML = '';
      return;
    }

    this.lastCurve = report.evalCurve;
    this.lastViewPly = currentViewPly;
    this._renderGraphSVG(report.evalCurve, currentViewPly);
    this._renderSummary(report.summary);
  }

  highlightPlyOnGraph(viewPly) {
    if (this.lastCurve) {
      this.lastViewPly = viewPly;
      this._renderGraphSVG(this.lastCurve, viewPly);
    }
  }

  _renderGraphSVG(curve, viewPly) {
    if (!this.graphContainerEl || !curve || curve.length < 2) return;
    const W = 420;
    const H = 130;
    const midY = H / 2;

    const toY = (pt) => {
      if (pt.mateIn !== null) return pt.mateIn > 0 ? 6 : H - 6;
      const wp = cpToWinProbability(pt.scoreCp, null); // 0..1
      return H - 6 - wp * (H - 12);
    };

    const points = curve.map((pt, idx) => {
      const x = (idx / Math.max(1, curve.length - 1)) * W;
      const y = toY(pt);
      return { x, y, pt };
    });

    const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L${W},${midY} L0,${midY} Z`;

    const markers = points.map((p) => {
      const k = p.pt.classificationKey;
      const isActive = p.pt.ply === viewPly;
      let fill = null;
      if (k === 'blunder') fill = '#ef4444';
      else if (k === 'mistake') fill = '#fb923c';
      else if (k === 'brilliant') fill = '#22d3ee';
      else if (k === 'great') fill = '#38bdf8';

      if (!fill && !isActive) return '';
      return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${isActive ? 4.8 : 3.4}"
        fill="${fill || '#d4a853'}" stroke="#12100e" stroke-width="1.3"
        class="graph-dot" data-ply="${p.pt.ply}">
        <title>Ply ${p.pt.ply}${p.pt.san ? ' (' + p.pt.san + ')' : ''}: ${formatEvalScore(p.pt.scoreCp, p.pt.mateIn)}</title>
      </circle>`;
    }).join('');

    const activePt = points.find(p => p.pt.ply === viewPly);
    const activeLine = activePt
      ? `<line x1="${activePt.x.toFixed(1)}" y1="0" x2="${activePt.x.toFixed(1)}" y2="${H}" stroke="#d4a853" stroke-width="1.2" stroke-dasharray="3 2"/>`
      : '';

    this.graphContainerEl.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" class="eval-graph-svg" role="img" aria-label="Evaluation Timeline">
        <defs>
          <clipPath id="aboveZero"><rect x="0" y="0" width="${W}" height="${midY}"/></clipPath>
          <clipPath id="belowZero"><rect x="0" y="${midY}" width="${W}" height="${midY}"/></clipPath>
        </defs>
        <rect x="0" y="0" width="${W}" height="${midY}" fill="rgba(255,255,255,0.03)"/>
        <rect x="0" y="${midY}" width="${W}" height="${midY}" fill="rgba(0,0,0,0.22)"/>
        <line x1="0" y1="${midY}" x2="${W}" y2="${midY}" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>
        <path d="${areaPath}" fill="rgba(245, 240, 230, 0.35)" clip-path="url(#aboveZero)"/>
        <path d="${areaPath}" fill="rgba(25, 22, 20, 0.72)" clip-path="url(#belowZero)"/>
        <path d="${linePath}" fill="none" stroke="#e5c07b" stroke-width="2" stroke-linejoin="round"/>
        ${activeLine}
        ${markers}
      </svg>
    `;

    const svg = this.graphContainerEl.querySelector('svg');
    svg.addEventListener('click', (e) => {
      const rect = svg.getBoundingClientRect();
      const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const targetPly = Math.round(relX * (curve.length - 1));
      this.onJumpToPly(targetPly);
    });
  }

  _renderSummary(summary) {
    if (!this.summaryContainerEl || !summary) return;
    const keys = ['brilliant', 'great', 'best', 'inaccuracy', 'mistake', 'blunder'];

    const rowsHtml = keys.map(k => {
      const meta = MOVE_CLASSIFICATIONS[k];
      return `
        <div class="stat-row">
          <span class="stat-val w">${summary.counts.w[k] || 0}</span>
          <span class="stat-label" style="color:${meta.color}">${meta.symbol} ${meta.label}</span>
          <span class="stat-val b">${summary.counts.b[k] || 0}</span>
        </div>
      `;
    }).join('');

    this.summaryContainerEl.innerHTML = `
      <div class="accuracy-grid">
        <div class="acc-box white">
          <span class="acc-side">White Accuracy</span>
          <strong class="acc-num">${summary.whiteAccuracy}%</strong>
          <span class="acc-acpl">ACPL: ${summary.whiteAcpl}</span>
        </div>
        <div class="acc-box black">
          <span class="acc-side">Black Accuracy</span>
          <strong class="acc-num">${summary.blackAccuracy}%</strong>
          <span class="acc-acpl">ACPL: ${summary.blackAcpl}</span>
        </div>
      </div>
      <div class="class-breakdown">${rowsHtml}</div>
    `;
  }

  _esc(s) {
    return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
}
