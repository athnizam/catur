// Interactive Tournament Hub UI: Setup Wizard, Knockout Bracket Tree, Round-Robin / Swiss Standings, Live / Sim Match

import { TournamentManager, TOURNAMENT_PRESETS } from '../tournament/tournament.js';
import { TIME_CONTROLS } from './clockView.js';

const STORAGE_KEY = 'gm_chess_studio_tournament_v1';

export class TournamentView {
  constructor(containerEl, { onPlayMatch, onWatchAIMatch, onAnalyzePGN, onNotify } = {}) {
    this.container = containerEl;
    this.onPlayMatch = onPlayMatch || (() => {});
    this.onWatchAIMatch = onWatchAIMatch || (() => {});
    this.onAnalyzePGN = onAnalyzePGN || (() => {});
    this.onNotify = onNotify || (() => {});

    this.manager = this._loadSaved() || new TournamentManager();
    this.setupParticipants = [
      { id: 'human-1', name: 'You', type: 'human', aiLevel: 4, rating: 1350, avatar: '👤' },
      ...TOURNAMENT_PRESETS.slice(0, 7)
    ];

    this.render();
  }

  _loadSaved() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return TournamentManager.fromJSON(raw);
    } catch {
      return null;
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.manager.toJSON()));
    } catch {}
  }

  reportMatchOutcome(matchId, outcome) {
    this.manager.recordMatchResult(matchId, outcome);
    this.save();
    this.render();
  }

  render() {
    if (this.manager.status === 'setup' || !this.manager.rounds.length) {
      this._renderSetup();
    } else {
      this._renderActiveTournament();
    }
  }

  _renderSetup() {
    const tcOpts = TIME_CONTROLS.filter(t => !t.unlimited).map(t =>
      `<option value="${t.id}" ${t.id === '3+2' ? 'selected' : ''}>${t.label} (${t.category})</option>`
    ).join('');

    const rosterRows = this.setupParticipants.map((p, idx) => `
      <div class="roster-item">
        <span class="roster-avatar">${p.avatar}</span>
        <span class="roster-name">${this._esc(p.name)}</span>
        <span class="roster-badge ${p.type}">${p.type === 'human' ? 'HUMAN' : `AI L${p.aiLevel}`} • ${p.rating}</span>
        <button type="button" class="btn btn-xs btn-ghost" data-remove-idx="${idx}" title="Remove">✕</button>
      </div>
    `).join('');

    const presetOptions = TOURNAMENT_PRESETS.map(p =>
      `<option value="${p.id}">${p.avatar} ${p.name} (Elo ${p.rating})</option>`
    ).join('');

    this.container.innerHTML = `
      <div class="trn-setup">
        <div class="trn-header">
          <h3>Create Chess Tournament</h3>
          <p class="muted-hint">Mix Human players and AI bots across Knockout Brackets, Round-Robin, or Swiss System.</p>
        </div>

        <div class="online-form-row">
          <label>Tournament Name
            <input type="text" id="trnNameInput" value="Grandmaster Studio Cup" maxlength="36" />
          </label>
          <label>Format
            <select id="trnFormatSelect">
              <option value="knockout">Knockout Bracket (Elimination)</option>
              <option value="round_robin">Round-Robin (All-Play-All)</option>
              <option value="swiss">Swiss System</option>
            </select>
          </label>
        </div>

        <div class="online-form-row">
          <label>Time Control
            <select id="trnTimeSelect">${tcOpts}</select>
          </label>
          <label id="swissRoundsWrap" class="hidden">Swiss Rounds
            <select id="trnSwissRounds">
              <option value="3" selected>3 Rounds</option>
              <option value="4">4 Rounds</option>
              <option value="5">5 Rounds</option>
            </select>
          </label>
        </div>

        <div class="online-card">
          <div class="trn-roster-head">
            <h4>Participants (${this.setupParticipants.length})</h4>
            <div class="btn-row">
              <button type="button" class="btn btn-xs" id="btnTrnPreset4">4 Players</button>
              <button type="button" class="btn btn-xs" id="btnTrnPreset8">8 Players</button>
            </div>
          </div>
          <div class="roster-list">${rosterRows}</div>

          <div class="add-participant-bar">
            <input type="text" id="newHumanName" placeholder="Add Human Player..." maxlength="20" />
            <button type="button" class="btn btn-sm" id="btnAddHuman">+ Human</button>
          </div>
          <div class="add-participant-bar">
            <select id="addAiPreset">${presetOptions}</select>
            <button type="button" class="btn btn-sm" id="btnAddAi">+ AI Bot</button>
          </div>
        </div>

        <button type="button" class="btn btn-gold btn-full" id="btnStartTournament">Start Tournament</button>
      </div>
    `;

    const q = (s) => this.container.querySelector(s);

    q('#trnFormatSelect').addEventListener('change', (e) => {
      q('#swissRoundsWrap').classList.toggle('hidden', e.target.value !== 'swiss');
    });

    this.container.querySelectorAll('[data-remove-idx]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (this.setupParticipants.length <= 2) {
          return this.onNotify('Minimum 2 participants required', 'error');
        }
        this.setupParticipants.splice(Number(btn.dataset.removeIdx), 1);
        this._renderSetup();
      });
    });

    q('#btnTrnPreset4').addEventListener('click', () => {
      this.setupParticipants = [
        { id: 'human-1', name: 'You', type: 'human', aiLevel: 4, rating: 1350, avatar: '👤' },
        ...TOURNAMENT_PRESETS.slice(0, 3)
      ];
      this._renderSetup();
    });

    q('#btnTrnPreset8').addEventListener('click', () => {
      this.setupParticipants = [
        { id: 'human-1', name: 'You', type: 'human', aiLevel: 4, rating: 1350, avatar: '👤' },
        ...TOURNAMENT_PRESETS.slice(0, 7)
      ];
      this._renderSetup();
    });

    q('#btnAddHuman').addEventListener('click', () => {
      const name = q('#newHumanName').value.trim() || `Player ${this.setupParticipants.length + 1}`;
      this.setupParticipants.push({
        id: `human_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        name,
        type: 'human',
        aiLevel: 4,
        rating: 1200,
        avatar: '👤'
      });
      this._renderSetup();
    });

    q('#btnAddAi').addEventListener('click', () => {
      const preset = TOURNAMENT_PRESETS.find(p => p.id === q('#addAiPreset').value);
      if (!preset) return;
      this.setupParticipants.push({
        ...preset,
        id: `${preset.id}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`
      });
      this._renderSetup();
    });

    q('#btnStartTournament').addEventListener('click', () => {
      const format = q('#trnFormatSelect').value;
      const name = q('#trnNameInput').value.trim() || 'Grandmaster Studio Cup';
      const tcId = q('#trnTimeSelect').value;
      const tc = TIME_CONTROLS.find(t => t.id === tcId) || TIME_CONTROLS[4];
      const swissRounds = Number(q('#trnSwissRounds').value) || 3;

      this.manager.create({
        name,
        format,
        participants: this.setupParticipants,
        timeControl: tc,
        swissRounds
      });
      this.save();
      this.render();
      this.onNotify(`${name} started!`, 'info');
    });
  }

  _renderActiveTournament() {
    const champion = this.manager.championId ? this.manager.getParticipant(this.manager.championId) : null;
    const formatLabel = this.manager.format === 'knockout' ? 'Knockout Bracket'
      : this.manager.format === 'round_robin' ? 'Round-Robin'
      : 'Swiss System';

    const championBanner = champion ? `
      <div class="champion-banner">
        <span class="trophy-icon">🏆</span>
        <div>
          <div class="champ-label">Tournament Champion</div>
          <strong class="champ-name">${champion.avatar} ${this._esc(champion.name)}</strong>
          <span class="champ-pts">(${champion.score} pts • Elo ${champion.rating})</span>
        </div>
      </div>
    ` : '';

    const bracketHtml = this.manager.format === 'knockout' ? this._buildBracketHtml() : this._buildRoundsHtml();
    const standingsHtml = this._buildStandingsHtml();

    this.container.innerHTML = `
      <div class="trn-active">
        <div class="trn-active-head">
          <div>
            <h3>${this._esc(this.manager.name)}</h3>
            <span class="trn-meta">${formatLabel} • ${this._esc(this.manager.timeControl.label)} • Round ${this.manager.currentRound}/${this.manager.totalRounds}</span>
          </div>
          <div class="btn-row">
            ${this.manager.status !== 'completed' ? `<button type="button" class="btn btn-sm btn-primary" id="btnSimAllAi">Simulate AI Matches</button>` : ''}
            <button type="button" class="btn btn-sm btn-danger" id="btnResetTrn">New Tournament</button>
          </div>
        </div>

        ${championBanner}

        <div class="trn-section">
          <h4>${this.manager.format === 'knockout' ? 'Bracket Tree' : 'Pairings & Results'}</h4>
          ${bracketHtml}
        </div>

        <div class="trn-section">
          <h4>Standings & Scoring</h4>
          ${standingsHtml}
        </div>
      </div>
    `;

    this._bindActiveEvents();
  }

  _buildMatchCard(m) {
    const w = this.manager.getParticipant(m.whiteId);
    const b = this.manager.getParticipant(m.blackId);

    const wName = w ? `${w.avatar} ${w.name}` : 'TBD';
    const bName = b ? `${b.avatar} ${b.name}` : (m.reason === 'Bye' || m.reason === 'Full-point Bye' ? 'BYE' : 'TBD');

    const wWon = m.winnerId && m.winnerId === m.whiteId;
    const bWon = m.winnerId && m.winnerId === m.blackId;

    const wScore = m.result === '1-0' ? '1' : m.result === '0-1' ? '0' : m.result === '1/2-1/2' ? '½' : '';
    const bScore = m.result === '0-1' ? '1' : m.result === '1-0' ? '0' : m.result === '1/2-1/2' ? '½' : '';

    const hasHuman = (w && w.type === 'human') || (b && b.type === 'human');
    const bothAi = w && b && w.type === 'ai' && b.type === 'ai';

    let actions = '';
    if (m.status === 'pending') {
      if (hasHuman) {
        actions = `<button type="button" class="btn btn-xs btn-gold" data-play-match="${m.id}">Play Match</button>`;
      } else if (bothAi) {
        actions = `
          <button type="button" class="btn btn-xs btn-primary" data-watch-match="${m.id}">Watch</button>
          <button type="button" class="btn btn-xs" data-sim-match="${m.id}">Sim</button>
        `;
      }
    } else if (m.status === 'completed' && m.pgn) {
      actions = `<button type="button" class="btn btn-xs" data-analyze-match="${m.id}">Analyze</button>`;
    }

    return `
      <div class="trn-match-card status-${m.status}">
        <div class="trn-player-row ${wWon ? 'winner' : ''}">
          <span class="p-side-dot white"></span>
          <span class="p-name">${this._esc(wName)}</span>
          <span class="p-score">${wScore}</span>
        </div>
        <div class="trn-player-row ${bWon ? 'winner' : ''}">
          <span class="p-side-dot black"></span>
          <span class="p-name">${this._esc(bName)}</span>
          <span class="p-score">${bScore}</span>
        </div>
        <div class="trn-match-footer">
          <span class="trn-match-status">${this._esc(m.reason || (m.status === 'waiting' ? 'Awaiting opponent' : m.status))}</span>
          <div class="btn-row">${actions}</div>
        </div>
      </div>
    `;
  }

  _buildBracketHtml() {
    const cols = this.manager.rounds.map(r => `
      <div class="bracket-round-col">
        <div class="bracket-round-title">${this._esc(r.name)}</div>
        <div class="bracket-matches">
          ${r.matches.map(m => this._buildMatchCard(m)).join('')}
        </div>
      </div>
    `).join('');
    return `<div class="bracket-scroll"><div class="bracket-tree">${cols}</div></div>`;
  }

  _buildRoundsHtml() {
    return this.manager.rounds.map(r => `
      <div class="rr-round-block">
        <div class="rr-round-title">${this._esc(r.name)}</div>
        <div class="rr-matches-grid">
          ${r.matches.map(m => this._buildMatchCard(m)).join('')}
        </div>
      </div>
    `).join('');
  }

  _buildStandingsHtml() {
    const rows = this.manager.getStandings();
    const tbLabel = this.manager.format === 'round_robin' ? 'SB' : 'BH';

    return `
      <div class="standings-wrap">
        <table class="standings-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Player</th>
              <th>Elo</th>
              <th>P</th>
              <th>W</th>
              <th>D</th>
              <th>L</th>
              <th>Pts</th>
              <th title="${this.manager.format === 'round_robin' ? 'Sonneborn-Berger' : 'Buchholz'}">${tbLabel}</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((p, i) => `
              <tr class="${p.id === this.manager.championId ? 'is-champion' : ''}">
                <td>${i + 1}</td>
                <td>${p.avatar} ${this._esc(p.name)}</td>
                <td>${p.rating}</td>
                <td>${p.gamesPlayed}</td>
                <td>${p.wins}</td>
                <td>${p.draws}</td>
                <td>${p.losses}</td>
                <td><strong>${p.score}</strong></td>
                <td>${p.tiebreak}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  _bindActiveEvents() {
    const q = (s) => this.container.querySelector(s);

    q('#btnResetTrn')?.addEventListener('click', () => {
      this.manager = new TournamentManager();
      localStorage.removeItem(STORAGE_KEY);
      this.render();
    });

    q('#btnSimAllAi')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Simulating...';
      try {
        // Simulate all currently pending AI-vs-AI matches in current rounds (iteratively so knockout/swiss advance!)
        let progress = true;
        while (progress) {
          progress = false;
          for (const r of this.manager.rounds) {
            for (const m of r.matches) {
              if (m.status !== 'pending') continue;
              const w = this.manager.getParticipant(m.whiteId);
              const b = this.manager.getParticipant(m.blackId);
              if (w?.type === 'ai' && b?.type === 'ai') {
                await this.manager.simulateMatch(m.id, { maxPlies: 110, fastMode: true });
                progress = true;
                this.save();
                this.render();
              }
            }
          }
        }
      } finally {
        this.save();
        this.render();
      }
    });

    this.container.querySelectorAll('[data-play-match]').forEach(btn => {
      btn.addEventListener('click', () => {
        const found = this.manager.getMatch(btn.dataset.playMatch);
        if (!found) return;
        this.onPlayMatch({
          tournament: this.manager,
          round: found.round,
          match: found.match,
          white: this.manager.getParticipant(found.match.whiteId),
          black: this.manager.getParticipant(found.match.blackId)
        });
      });
    });

    this.container.querySelectorAll('[data-watch-match]').forEach(btn => {
      btn.addEventListener('click', () => {
        const found = this.manager.getMatch(btn.dataset.watchMatch);
        if (!found) return;
        this.onWatchAIMatch({
          tournament: this.manager,
          round: found.round,
          match: found.match,
          white: this.manager.getParticipant(found.match.whiteId),
          black: this.manager.getParticipant(found.match.blackId)
        });
      });
    });

    this.container.querySelectorAll('[data-sim-match]').forEach(btn => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        btn.textContent = '...';
        await this.manager.simulateMatch(btn.dataset.simMatch, { maxPlies: 110, fastMode: true });
        this.save();
        this.render();
      });
    });

    this.container.querySelectorAll('[data-analyze-match]').forEach(btn => {
      btn.addEventListener('click', () => {
        const found = this.manager.getMatch(btn.dataset.analyzeMatch);
        if (found?.match?.pgn) {
          this.onAnalyzePGN(found.match.pgn);
        }
      });
    });
  }

  _esc(s) {
    return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
}
