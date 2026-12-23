import { START_FEN, PIECE_KEY, WHITE } from './engine/constants.js';
import { ChessBoard, ChessGame } from './engine/board.js';
import { evaluateWhitePerspective } from './engine/eval.js';
import { AI_LEVELS } from './engine/search.js';
import { identifyOpening } from './engine/openings.js';
import { detectPatterns } from './engine/patterns.js';
import { soundFX } from './audio/sound.js';
import { renderPieceHtml } from './ui/pieces.js';
import { BoardView } from './ui/boardView.js';
import { GameClock, TIME_CONTROLS, formatClockMs } from './ui/clockView.js';
import { NotationView } from './ui/notationView.js';
import { AnalysisView } from './ui/analysisView.js';
import { PatternsView } from './ui/patternsView.js';
import { OnlineView } from './ui/onlineView.js';
import { TournamentView } from './ui/tournamentView.js';
import { MultiplayerClient } from './net/multiplayer.js';

const SAMPLE_OPERA_PGN = `[Event "Paris Opera"]
[Site "Paris FRA"]
[Date "1858.11.02"]
[Round "?"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7
8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7
14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

class EngineWorkerBridge {
  constructor() {
    this.worker = null;
    this.nextId = 1;
    this.pending = new Map();
    this.fallbackModule = null;
    this._initWorker();
  }

  _initWorker() {
    if (typeof Worker === 'undefined') return;
    try {
      this.worker = new Worker('./src/workers/engineWorker.js', { type: 'module' });
      this.worker.onmessage = (e) => {
        const { id, progress, done, total, ok, result, error } = e.data;
        const job = this.pending.get(id);
        if (!job) return;
        if (progress) {
          if (job.onProgress) job.onProgress(done, total);
          return;
        }
        this.pending.delete(id);
        if (ok) job.resolve(result);
        else job.reject(new Error(error || 'Worker failure'));
      };
      this.worker.onerror = () => {
        // Disable worker and gracefully fallback if blocked
        this.worker = null;
      };
    } catch {
      this.worker = null;
    }
  }

  request(type, payload, onProgress = null) {
    if (this.worker) {
      return new Promise((resolve, reject) => {
        const id = this.nextId++;
        this.pending.set(id, { resolve, reject, onProgress });
        this.worker.postMessage({ id, type, payload });
      });
    }
    return this._runFallback(type, payload, onProgress);
  }

  async _runFallback(type, payload, onProgress) {
    if (!this.fallbackModule) {
      const [searchMod, openMod, analysisMod] = await Promise.all([
        import('./engine/search.js'),
        import('./engine/openings.js'),
        import('./engine/analysis.js')
      ]);
      this.fallbackModule = {
        engine: new searchMod.SearchEngine(),
        AI_LEVELS: searchMod.AI_LEVELS,
        pickOpeningBookMove: openMod.pickOpeningBookMove,
        analyzeFullGame: analysisMod.analyzeFullGame
      };
    }
    const { engine, AI_LEVELS: levels, pickOpeningBookMove, analyzeFullGame } = this.fallbackModule;
    await new Promise(r => setTimeout(r, 10));

    if (type === 'ai_move') {
      const cfg = levels[payload.level] || levels[4];
      const b = new ChessBoard(payload.fen);
      const book = pickOpeningBookMove(b, payload.plyCount, cfg.bookMaxPly);
      if (book) {
        return {
          fromBook: true,
          bestMove: { uci: book.cont.uci, san: book.cont.san, fromAlg: book.cont.from, toAlg: book.cont.to },
          scoreCp: 15,
          mateIn: null,
          depth: 0,
          nodes: 1,
          pvSan: [book.cont.san],
          pvUci: [book.cont.uci]
        };
      }
      return engine.search(b, {
        maxDepth: cfg.maxDepth,
        timeMs: cfg.timeMs,
        useQuiescence: cfg.qSearch,
        noiseCp: cfg.noiseCp,
        blunderRate: cfg.blunderRate,
        historyHashes: (payload.historyHashes || []).map(h => BigInt(h))
      });
    }
    if (type === 'analyze_position') {
      return engine.analyzeMultiPV(payload.fen, {
        maxDepth: payload.maxDepth || 5,
        timeMs: payload.timeMs || 600,
        multiPV: payload.multiPV || 3,
        historyHashes: (payload.historyHashes || []).map(h => BigInt(h))
      });
    }
    if (type === 'analyze_game') {
      return analyzeFullGame(engine, payload.history, payload.initialFen, {
        depth: payload.depth || 3,
        timePerMoveMs: payload.timePerMoveMs || 180,
        onProgress
      });
    }
    return null;
  }
}

class ChessStudioApp {
  constructor() {
    this.game = new ChessGame();
    this.engineBridge = new EngineWorkerBridge();
    this.mpClient = new MultiplayerClient();

    this.mode = 'ai'; // 'ai' | 'local' | 'online' | 'tournament' | 'analysis'
    this.humanColor = 'w';
    this.aiLevel = 4;
    this.timeControl = TIME_CONTROLS.find(t => t.id === '5+3');
    this.viewPly = 0;
    this.aiThinking = false;
    this.aiRunToken = 0;
    this.liveEvalEnabled = false;
    this.analysisReport = null;
    this.autoReplayTimer = null;
    this.activeTournamentMatch = null;
    this.pendingDrawOfferFrom = null;
    this.lastLowSecSound = { w: -1, b: -1 };

    this._initComponents();
    this._bindUI();
    this.startNewGame();
  }

  _initComponents() {
    this.boardView = new BoardView(document.getElementById('boardMount'), {
      onMoveAttempt: (moveSpec) => this.handleLocalUserMove(moveSpec)
    });

    this.clock = new GameClock({
      onTick: (snap) => this._renderClocks(snap),
      onFlag: (flaggedColor) => this._handleClockFlag(flaggedColor)
    });

    this.notationView = new NotationView({
      listEl: document.getElementById('moveListContainer'),
      openingBannerEl: document.getElementById('openingBanner'),
      onSelectPly: (ply) => this.jumpToPly(ply)
    });

    this.analysisView = new AnalysisView({
      evalBarFillEl: document.getElementById('evalBarFill'),
      evalBarScoreEl: document.getElementById('evalBarScore'),
      pvContainerEl: document.getElementById('pvContainer'),
      graphContainerEl: document.getElementById('evalGraphContainer'),
      summaryContainerEl: document.getElementById('analysisSummaryContainer'),
      progressEl: document.getElementById('analysisProgress'),
      onJumpToPly: (ply) => this.jumpToPly(ply),
      onPlayPVMove: (uci) => {
        if (this.mode === 'analysis' || this.viewPly === this.game.history.length) {
          this.handleLocalUserMove({ uci });
        }
      }
    });

    this.patternsView = new PatternsView({
      openingEl: document.getElementById('openingExplorerMount'),
      patternsEl: document.getElementById('patternsMount'),
      onPlayBookMove: (uci) => {
        if (this.viewPly === this.game.history.length && this._canLocalMoveNow()) {
          this.handleLocalUserMove({ uci });
        }
      },
      onHoverHighlight: (squares, arrows) => {
        this.boardView.setHoverHighlight(squares, arrows);
      }
    });

    this.onlineView = new OnlineView(document.getElementById('onlineMount'), this.mpClient, {
      onMatchStart: (info) => this._startOnlineMatch(info),
      onSystemNotice: (msg, type) => this.showToast(msg, type)
    });

    this.tournamentView = new TournamentView(document.getElementById('tournamentMount'), {
      onPlayMatch: (ctx) => this._startTournamentMatch(ctx, false),
      onWatchAIMatch: (ctx) => this._startTournamentMatch(ctx, true),
      onAnalyzePGN: (pgn) => this._loadPGNIntoAnalysis(pgn),
      onNotify: (msg, type) => this.showToast(msg, type)
    });

    this._populateTimeControls();
    this._bindMultiplayerGameEvents();
  }

  _populateTimeControls() {
    const sel = document.getElementById('timeControlSelect');
    const grouped = new Map();
    for (const tc of TIME_CONTROLS) {
      if (!grouped.has(tc.category)) grouped.set(tc.category, []);
      grouped.get(tc.category).push(tc);
    }
    let html = '';
    for (const [cat, list] of grouped.entries()) {
      html += `<optgroup label="${cat}">`;
      for (const tc of list) {
        html += `<option value="${tc.id}" ${tc.id === '5+3' ? 'selected' : ''}>${tc.label}</option>`;
      }
      html += `</optgroup>`;
    }
    html += `<option value="custom">Custom...</option>`;
    sel.innerHTML = html;
  }

  _bindUI() {
    const q = (id) => document.getElementById(id);

    // Mode switcher pills
    document.querySelectorAll('.mode-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        this.setMode(pill.dataset.mode);
      });
    });

    // Deck tabs
    document.querySelectorAll('.deck-tab').forEach(tab => {
      tab.addEventListener('click', () => this.switchDeckTab(tab.dataset.tab));
    });

    // Header actions
    q('boardThemeSelect').addEventListener('change', (e) => {
      this.boardView.setTheme(e.target.value);
    });

    q('btnSoundToggle').addEventListener('click', (e) => {
      soundFX.enabled = !soundFX.enabled;
      e.currentTarget.textContent = soundFX.enabled ? '🔊 Sound' : '🔇 Muted';
    });

    q('btnFlipBoard').addEventListener('click', () => {
      this.boardView.flip();
      this._refreshPlayerBars();
      this._refreshEvalBarOnly();
    });

    q('btnNewGame').addEventListener('click', () => {
      if (this.mode === 'online' && this.mpClient.state === 'connected') {
        this.mpClient.sendRematchRequest();
        this.showToast('Sent rematch request to opponent');
        return;
      }
      if (this.mode === 'tournament' && this.activeTournamentMatch) {
        this.setMode('ai');
      }
      this.startNewGame();
    });

    // Setup controls
    q('timeControlSelect').addEventListener('change', (e) => {
      const val = e.target.value;
      const customRow = q('customClockRow');
      if (val === 'custom') {
        customRow.classList.remove('hidden');
        return;
      }
      customRow.classList.add('hidden');
      const tc = TIME_CONTROLS.find(t => t.id === val);
      if (tc) {
        this.timeControl = tc;
        this.startNewGame();
      }
    });

    q('btnApplyCustomClock').addEventListener('click', () => {
      const mins = Math.max(1, Math.min(180, Number(q('customMinInput').value) || 10));
      const inc = Math.max(0, Math.min(60, Number(q('customIncInput').value) || 0));
      this.timeControl = {
        id: 'custom',
        label: `${mins}+${inc}`,
        category: 'Custom',
        initialMs: mins * 60_000,
        incrementMs: inc * 1000
      };
      this.startNewGame();
      this.showToast(`Time control set to ${this.timeControl.label}`);
    });

    q('aiLevelSelect').addEventListener('change', (e) => {
      this.aiLevel = Number(e.target.value) || 4;
      this._refreshPlayerBars();
    });

    q('playAsSelect').addEventListener('change', () => {
      if (this.mode === 'ai') this.startNewGame();
    });

    // Board controls
    q('btnTakeback').addEventListener('click', () => this.handleTakeback());
    q('btnHint').addEventListener('click', () => this.showHint());
    q('btnPauseClock').addEventListener('click', () => this.togglePauseClock());
    q('btnOfferDraw').addEventListener('click', () => this.handleOfferOrClaimDraw());
    q('btnResign').addEventListener('click', () => this.handleResign());

    // Notation navigation & PGN export
    q('btnNavStart').addEventListener('click', () => this.jumpToPly(0));
    q('btnNavPrev').addEventListener('click', () => this.jumpToPly(this.viewPly - 1));
    q('btnNavNext').addEventListener('click', () => this.jumpToPly(this.viewPly + 1));
    q('btnNavEnd').addEventListener('click', () => this.jumpToPly(this.game.history.length));
    q('btnAutoReplay').addEventListener('click', () => this.toggleAutoReplay());

    q('btnCopyPgn').addEventListener('click', () => {
      const pgn = this.game.toPGN({ includeEval: q('chkPgnEval').checked });
      navigator.clipboard?.writeText(pgn);
      this.showToast('PGN copied to clipboard');
    });

    q('btnDownloadPgn').addEventListener('click', () => {
      const pgn = this.game.toPGN({ includeEval: q('chkPgnEval').checked });
      const blob = new Blob([pgn], { type: 'application/x-chess-pgn' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `chess-game-${Date.now()}.pgn`;
      a.click();
      URL.revokeObjectURL(a.href);
      this.showToast('Downloaded PGN file');
    });

    q('btnCopyFen').addEventListener('click', () => {
      const fen = this.game.getBoardAtPly(this.viewPly).toFEN();
      navigator.clipboard?.writeText(fen);
      this.showToast('FEN copied to clipboard');
    });

    // Analysis controls
    q('chkLiveEngine').addEventListener('change', (e) => {
      this.liveEvalEnabled = e.target.checked;
      if (this.liveEvalEnabled) this.runPositionAnalysis();
      else this.boardView.setEngineArrows([]);
    });

    q('btnEvalPosition').addEventListener('click', () => this.runPositionAnalysis());
    q('btnAnalyzeFullGame').addEventListener('click', () => this.runFullGameAnalysis());

    // Import Modal
    q('btnOpenImport').addEventListener('click', () => q('importModal').classList.remove('hidden'));
    q('btnCloseImportModal').addEventListener('click', () => q('importModal').classList.add('hidden'));
    q('importModal').addEventListener('click', (e) => {
      if (e.target === q('importModal')) q('importModal').classList.add('hidden');
    });
    q('btnLoadSampleGame').addEventListener('click', () => {
      q('importTextArea').value = SAMPLE_OPERA_PGN;
    });
    q('btnImportFen').addEventListener('click', () => {
      const fen = q('importTextArea').value.trim();
      try {
        this.game.reset(fen, { Event: 'Imported Position' });
        this.analysisReport = null;
        this.viewPly = 0;
        this.setMode('analysis');
        q('importModal').classList.add('hidden');
        this.showToast('FEN position loaded in Analysis Board');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    });
    q('btnImportPgn').addEventListener('click', () => {
      const pgn = q('importTextArea').value.trim();
      try {
        this._loadPGNIntoAnalysis(pgn);
        q('importModal').classList.add('hidden');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); this.jumpToPly(this.viewPly - 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); this.jumpToPly(this.viewPly + 1); }
      else if (e.key === 'Home') { e.preventDefault(); this.jumpToPly(0); }
      else if (e.key === 'End') { e.preventDefault(); this.jumpToPly(this.game.history.length); }
      else if (e.key.toLowerCase() === 'f') {
        this.boardView.flip();
        this._refreshPlayerBars();
      }
    });
  }

  _bindMultiplayerGameEvents() {
    this.mpClient.on('move', (msg) => {
      if (this.mode !== 'online') return;
      const rec = this.game.makeMove(msg.uci || msg.san);
      if (!rec) return;
      if (msg.timeMs) {
        this.clock.syncRemote(msg.timeMs, this.game.turn);
      } else {
        this.clock.completeMove(rec.color, this.game.turn);
      }
      this._afterMoveApplied(rec, false);
    });

    this.mpClient.on('resign', () => {
      if (this.mode !== 'online') return;
      const oppColor = this.mpClient.localColor === 'w' ? 'b' : 'w';
      this.game.resign(oppColor);
      this.clock.stop();
      soundFX.playGameEnd();
      this._syncAllViews();
      this.showToast(`${this.mpClient.opponentName} resigned — You win!`);
    });

    this.mpClient.on('draw_offer', () => {
      if (this.mode !== 'online') return;
      this.pendingDrawOfferFrom = 'opponent';
      this._renderStatusBanner();
      this.showToast(`${this.mpClient.opponentName} offered a draw`);
    });

    this.mpClient.on('draw_accept', () => {
      if (this.mode !== 'online') return;
      this.game.agreeDraw('Mutual Agreement');
      this.clock.stop();
      soundFX.playGameEnd();
      this._syncAllViews();
      this.showToast('Draw offer accepted');
    });

    this.mpClient.on('draw_decline', () => {
      this.showToast('Opponent declined draw offer');
    });

    this.mpClient.on('rematch_request', () => {
      if (this.mode !== 'online') return;
      const bannerActions = document.getElementById('gameBannerActions');
      bannerActions.innerHTML = `<button type="button" class="btn btn-xs btn-gold" id="btnAcceptRematch">Accept Rematch</button>`;
      document.getElementById('btnAcceptRematch').addEventListener('click', () => {
        this.mpClient.sendRematchAccept();
        this._resetOnlineBoardForRematch();
      });
      this.showToast(`${this.mpClient.opponentName} wants a rematch!`);
    });

    this.mpClient.on('rematch_accept', () => {
      this._resetOnlineBoardForRematch();
      this.showToast('Rematch started!');
    });
  }

  _resetOnlineBoardForRematch() {
    this.mpClient.localColor = this.mpClient.localColor === 'w' ? 'b' : 'w';
    this.startNewGame({ keepOnline: true });
  }

  switchDeckTab(tabId) {
    document.querySelectorAll('.deck-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tabId));
    document.querySelectorAll('.deck-pane').forEach(p => p.classList.toggle('active', p.id === `pane-${tabId}`));
  }

  setMode(newMode) {
    this.mode = newMode;
    document.querySelectorAll('.mode-pill').forEach(p => p.classList.toggle('active', p.dataset.mode === newMode));

    const aiWrap = document.getElementById('aiLevelWrap');
    const playAsWrap = document.getElementById('playAsWrap');
    aiWrap.classList.toggle('hidden', newMode !== 'ai');
    playAsWrap.classList.toggle('hidden', newMode !== 'ai');

    if (newMode === 'online') {
      this.switchDeckTab('online');
      return;
    }
    if (newMode === 'tournament') {
      this.switchDeckTab('tournament');
      return;
    }
    if (newMode === 'analysis') {
      this.activeTournamentMatch = null;
      document.getElementById('tournamentMatchBanner').classList.add('hidden');
      this.clock.stop();
      this.liveEvalEnabled = true;
      document.getElementById('chkLiveEngine').checked = true;
      this.switchDeckTab('analysis');
      this._syncAllViews();
      this.runPositionAnalysis();
      return;
    }

    this.activeTournamentMatch = null;
    document.getElementById('tournamentMatchBanner').classList.add('hidden');
    this.startNewGame();
  }

  startNewGame({ keepOnline = false } = {}) {
    this.stopAutoReplay();
    this.aiRunToken++;
    this.aiThinking = false;
    this.analysisReport = null;
    this.pendingDrawOfferFrom = null;
    this.lastLowSecSound = { w: -1, b: -1 };
    this.boardView.setEngineArrows([]);
    this.boardView.clearAnnotations();

    if (!keepOnline && this.mode !== 'tournament') {
      this.activeTournamentMatch = null;
      document.getElementById('tournamentMatchBanner').classList.add('hidden');
    }

    if (this.mode === 'ai') {
      const pref = document.getElementById('playAsSelect').value;
      this.humanColor = pref === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : pref;
      const lvl = AI_LEVELS[this.aiLevel];
      this.game.reset(START_FEN, {
        Event: `AI Match (Level ${lvl.level})`,
        White: this.humanColor === 'w' ? 'You' : `${lvl.name} AI (${lvl.elo})`,
        Black: this.humanColor === 'b' ? 'You' : `${lvl.name} AI (${lvl.elo})`,
        TimeControl: this.timeControl.label
      });
      this.boardView.setOrientation(this.humanColor);
      this.clock.configure(this.timeControl);
    } else if (this.mode === 'online' && keepOnline) {
      const tc = this.timeControl;
      this.game.reset(START_FEN, {
        Event: `Online Match (${this.mpClient.roomCode || 'P2P'})`,
        White: this.mpClient.localColor === 'w' ? this.mpClient.playerName : this.mpClient.opponentName,
        Black: this.mpClient.localColor === 'b' ? this.mpClient.playerName : this.mpClient.opponentName,
        TimeControl: tc.label
      });
      this.boardView.setOrientation(this.mpClient.localColor);
      this.clock.configure(tc);
    } else {
      this.game.reset(START_FEN, {
        Event: 'Pass & Play Match',
        White: 'White',
        Black: 'Black',
        TimeControl: this.timeControl.label
      });
      this.boardView.setOrientation('w');
      this.clock.configure(this.timeControl);
    }

    this.viewPly = 0;
    this.analysisView.renderGameReport(null);
    this._syncAllViews();

    if (this.mode === 'ai' && this.humanColor === 'b') {
      this._triggerAITurn();
    }
  }

  _startOnlineMatch(info) {
    this.mode = 'online';
    this.activeTournamentMatch = null;
    document.getElementById('tournamentMatchBanner').classList.add('hidden');
    document.querySelectorAll('.mode-pill').forEach(p => p.classList.toggle('active', p.dataset.mode === 'online'));

    this.timeControl = info.timeControl || TIME_CONTROLS[6];
    this.game.reset(START_FEN, {
      Event: `Online Arena [${info.code}]`,
      White: info.color === 'w' ? info.yourName : info.opponentName,
      Black: info.color === 'b' ? info.yourName : info.opponentName,
      TimeControl: this.timeControl.label
    });

    this.viewPly = 0;
    this.analysisReport = null;
    this.boardView.setOrientation(info.color);
    this.clock.configure(this.timeControl);
    this.clock.startTurn('w');
    this.switchDeckTab('notation');
    this._syncAllViews();
    this.showToast(`Match started! You play ${info.color === 'w' ? 'White' : 'Black'} vs ${info.opponentName}`);
  }

  _startTournamentMatch({ tournament, round, match, white, black }, watchAI = false) {
    this.mode = 'tournament';
    this.aiRunToken++;
    this.aiThinking = false;
    this.analysisReport = null;
    document.querySelectorAll('.mode-pill').forEach(p => p.classList.toggle('active', p.dataset.mode === 'tournament'));

    this.activeTournamentMatch = { tournament, round, match, white, black, watchMode: watchAI };
    this.timeControl = tournament.timeControl || TIME_CONTROLS[4];

    this.game.reset(START_FEN, {
      Event: tournament.name,
      Round: String(round.roundNumber),
      White: `${white.name} (${white.rating})`,
      Black: `${black.name} (${black.rating})`,
      TimeControl: this.timeControl.label
    });

    const orient = white.type === 'human' ? 'w' : (black.type === 'human' ? 'b' : 'w');
    this.boardView.setOrientation(orient);
    this.clock.configure(this.timeControl);
    this.clock.startTurn('w');
    this.viewPly = 0;

    const banner = document.getElementById('tournamentMatchBanner');
    banner.classList.remove('hidden');
    banner.innerHTML = `
      <span>🏆 ${tournament.name} • ${round.name}: <strong>${white.name}</strong> vs <strong>${black.name}</strong></span>
      <button type="button" class="btn btn-xs" id="btnBackToBracket">View Bracket</button>
    `;
    document.getElementById('btnBackToBracket').addEventListener('click', () => this.switchDeckTab('tournament'));

    this.switchDeckTab('notation');
    this._syncAllViews();
    this._maybeTriggerTournamentAI();
  }

  _loadPGNIntoAnalysis(pgn) {
    this.stopAutoReplay();
    this.aiRunToken++;
    this.game.loadPGN(pgn);
    this.mode = 'analysis';
    this.activeTournamentMatch = null;
    document.getElementById('tournamentMatchBanner').classList.add('hidden');
    document.querySelectorAll('.mode-pill').forEach(p => p.classList.toggle('active', p.dataset.mode === 'analysis'));
    this.clock.stop();
    this.analysisReport = null;
    this.viewPly = this.game.history.length;
    this.switchDeckTab('analysis');
    this._syncAllViews();
    this.showToast(`Loaded PGN (${this.game.history.length} moves) — click Analyze Full Game!`);
  }

  _canLocalMoveNow() {
    if (this.game.getStatus().isOver) return false;
    if (this.aiThinking) return false;
    if (this.viewPly < this.game.history.length && this.mode !== 'analysis') return false;

    const turn = this.game.turn;
    if (this.mode === 'ai') return turn === this.humanColor;
    if (this.mode === 'online') return turn === this.mpClient.localColor;
    if (this.mode === 'tournament') {
      const ctx = this.activeTournamentMatch;
      if (!ctx || ctx.watchMode) return false;
      const activeP = turn === 'w' ? ctx.white : ctx.black;
      return activeP?.type === 'human';
    }
    return true; // 'local' or 'analysis'
  }

  handleLocalUserMove(moveSpec) {
    // Allow branching from earlier ply in Analysis mode
    if (this.mode === 'analysis' && this.viewPly < this.game.history.length) {
      while (this.game.history.length > this.viewPly) {
        this.game.undoMove();
      }
      this.analysisReport = null;
      this.analysisView.renderGameReport(null);
    }

    if (!this._canLocalMoveNow()) return;

    const rec = this.game.makeMove(moveSpec);
    if (!rec) return;

    if (this.mode !== 'analysis') {
      if (!this.clock.started && this.game.history.length === 1) {
        this.clock.startTurn(this.game.turn);
      } else {
        this.clock.completeMove(rec.color, this.game.turn);
      }
    }

    if (this.mode === 'online') {
      this.mpClient.sendMove({
        uci: rec.uci,
        san: rec.san,
        timeMs: { ...this.clock.timeMs }
      });
    }

    this._afterMoveApplied(rec, !!moveSpec.skipAnim);
  }

  _afterMoveApplied(rec, skipAnim = false) {
    this.viewPly = this.game.history.length;
    this.pendingDrawOfferFrom = null;
    this.boardView.setEngineArrows([]);

    const status = this.game.getStatus();
    if (status.isOver) {
      this.clock.stop();
      soundFX.playGameEnd();
      this._handleGameOver(status);
    } else if (rec.inCheck) {
      soundFX.playCheck();
    } else if (rec.promo) {
      soundFX.playPromote();
    } else if (rec.isCastle) {
      soundFX.playCastle();
    } else if (rec.captured) {
      soundFX.playCapture();
    } else {
      soundFX.playMove();
    }

    this._syncAllViews({ animateMove: rec, skipAnim });

    if (!status.isOver) {
      if (this.mode === 'ai' && this.game.turn !== this.humanColor) {
        this._triggerAITurn();
      } else if (this.mode === 'tournament') {
        this._maybeTriggerTournamentAI();
      } else if (this.liveEvalEnabled) {
        this.runPositionAnalysis();
      }
    }
  }

  async _triggerAITurn(overrideLevel = null) {
    const token = ++this.aiRunToken;
    this.aiThinking = true;
    this._syncInteractivity();
    this._refreshPlayerBars();

    const lvl = overrideLevel || this.aiLevel;
    const fen = this.game.engine.toFEN();
    const hashes = this.game.history.map((_, idx) => {
      // Collect Zobrist hashes from initial position? Even simpler: use ChessBoard hashes
      return this.game.getBoardAtPly(idx).getHashKeyBigInt().toString();
    });

    const startedAt = performance.now();
    try {
      const res = await this.engineBridge.request('ai_move', {
        fen,
        level: lvl,
        plyCount: this.game.history.length,
        historyHashes: hashes
      });

      if (token !== this.aiRunToken) return;
      const elapsed = performance.now() - startedAt;
      const minDelay = res?.fromBook ? 260 : 180;
      if (elapsed < minDelay) {
        await new Promise(r => setTimeout(r, minDelay - elapsed));
      }
      if (token !== this.aiRunToken) return;

      this.aiThinking = false;
      if (!res || !res.bestMove) return;

      const rec = this.game.makeMove(res.bestMove.uci);
      if (rec) {
        if (!this.clock.started && this.game.history.length === 1) {
          this.clock.startTurn(this.game.turn);
        } else {
          this.clock.completeMove(rec.color, this.game.turn);
        }
        this._afterMoveApplied(rec, false);
      }
    } catch (err) {
      this.aiThinking = false;
      this._syncInteractivity();
      this._refreshPlayerBars();
      this.showToast(`AI Error: ${err.message}`, 'error');
    }
  }

  _maybeTriggerTournamentAI() {
    const ctx = this.activeTournamentMatch;
    if (!ctx || this.game.getStatus().isOver) return;
    const activePlayer = this.game.turn === 'w' ? ctx.white : ctx.black;
    if (activePlayer?.type === 'ai') {
      this._triggerAITurn(activePlayer.aiLevel || 3);
    }
  }

  _handleClockFlag(flaggedColor) {
    if (this.game.getStatus().isOver) return;
    const status = this.game.flagTimeout(flaggedColor);
    soundFX.playGameEnd();
    this._handleGameOver(status);
    this._syncAllViews();
  }

  _handleGameOver(status) {
    if (this.mode === 'tournament' && this.activeTournamentMatch) {
      const ctx = this.activeTournamentMatch;
      const pgn = this.game.toPGN();

      let tiebreakWinnerId = null;
      let reason = status.reason || 'Completed';
      if (ctx.tournament.format === 'knockout' && status.result === '1/2-1/2') {
        // Award tiebreak win cleanly (or announce blitz playoff)
        const pW = 1 / (1 + Math.pow(10, (ctx.black.rating - ctx.white.rating) / 400));
        tiebreakWinnerId = Math.random() < pW ? ctx.white.id : ctx.black.id;
        const winName = tiebreakWinnerId === ctx.white.id ? ctx.white.name : ctx.black.name;
        reason = `${reason} -> ${winName} advances (Tiebreak)`;
      }

      this.tournamentView.reportMatchOutcome(ctx.match.id, {
        result: status.result,
        reason,
        pgn,
        winnerId: tiebreakWinnerId
      });
      this.showToast(`Tournament Match Complete: ${status.message}`);
    }
  }

  handleTakeback() {
    if (this.mode === 'online' || this.mode === 'tournament') {
      return this.showToast('Takeback disabled in competitive online/tournament matches', 'error');
    }
    if (this.game.history.length === 0) return;

    this.aiRunToken++;
    this.aiThinking = false;
    this.analysisReport = null;

    if (this.mode === 'ai') {
      // Undo back to human's turn
      this.game.undoMove();
      if (this.game.history.length > 0 && this.game.turn !== this.humanColor) {
        this.game.undoMove();
      }
    } else {
      this.game.undoMove();
    }

    this.viewPly = this.game.history.length;
    this._syncAllViews();
  }

  async showHint() {
    if (this.mode === 'online' || this.mode === 'tournament') {
      return this.showToast('Hints are disabled in competitive matches', 'error');
    }
    const board = this.game.getBoardAtPly(this.viewPly);
    const res = await this.engineBridge.request('analyze_position', {
      fen: board.toFEN(),
      maxDepth: 5,
      timeMs: 550,
      multiPV: 1
    });
    if (res?.lines?.[0]?.bestMove) {
      const bm = res.lines[0].bestMove;
      this.boardView.setEngineArrows([{ from: bm.fromAlg, to: bm.toAlg, color: '#22c55e' }]);
      this.showToast(`Suggested move: ${bm.san}`);
    }
  }

  togglePauseClock() {
    if (this.mode === 'online') return this.showToast('Cannot pause online clock', 'error');
    if (this.clock.control.unlimited) return;
    const btn = document.getElementById('btnPauseClock');
    if (this.clock.paused) {
      this.clock.resume();
      btn.textContent = '⏸ Pause';
    } else if (this.clock.running) {
      this.clock.pause();
      btn.textContent = '▶ Resume';
    }
  }

  handleOfferOrClaimDraw() {
    if (this.game.getStatus().isOver) return;
    if (this.mode === 'online') {
      if (this.pendingDrawOfferFrom === 'opponent') {
        this.mpClient.sendDrawAccept();
        this.game.agreeDraw('Mutual Agreement');
        this.clock.stop();
        soundFX.playGameEnd();
        this._syncAllViews();
      } else {
        this.mpClient.sendDrawOffer();
        this.showToast('Draw offer sent to opponent');
      }
      return;
    }

    if (this.mode === 'ai') {
      const staticWhite = evaluateWhitePerspective(this.game.engine);
      const aiEval = this.humanColor === 'w' ? -staticWhite : staticWhite;
      if (aiEval <= 35 || this.game.engine.halfmoveClock >= 60) {
        this.game.agreeDraw('Agreement');
        this.clock.stop();
        soundFX.playGameEnd();
        this._handleGameOver(this.game.getStatus());
        this._syncAllViews();
        this.showToast('AI accepted draw offer');
      } else {
        this.showToast('AI declined draw offer (engine evaluates advantage)');
      }
      return;
    }

    this.game.agreeDraw('Mutual Agreement');
    this.clock.stop();
    soundFX.playGameEnd();
    this._handleGameOver(this.game.getStatus());
    this._syncAllViews();
  }

  handleResign() {
    if (this.game.getStatus().isOver) return;
    let losingColor = this.game.turn;
    if (this.mode === 'ai') losingColor = this.humanColor;
    else if (this.mode === 'online') {
      losingColor = this.mpClient.localColor;
      this.mpClient.sendResign();
    } else if (this.mode === 'tournament' && this.activeTournamentMatch) {
      const ctx = this.activeTournamentMatch;
      if (ctx.white.type === 'human' && ctx.black.type !== 'human') losingColor = 'w';
      else if (ctx.black.type === 'human' && ctx.white.type !== 'human') losingColor = 'b';
    }

    this.aiRunToken++;
    this.aiThinking = false;
    this.game.resign(losingColor);
    this.clock.stop();
    soundFX.playGameEnd();
    this._handleGameOver(this.game.getStatus());
    this._syncAllViews();
  }

  jumpToPly(ply) {
    const clamped = Math.max(0, Math.min(this.game.history.length, ply));
    const prevPly = this.viewPly;
    this.viewPly = clamped;

    const animMove = (clamped === prevPly + 1 && clamped > 0) ? this.game.history[clamped - 1] : null;
    this._syncAllViews({ animateMove: animMove, skipAnim: !animMove });

    if (this.liveEvalEnabled) {
      this.runPositionAnalysis();
    }
  }

  toggleAutoReplay() {
    const btn = document.getElementById('btnAutoReplay');
    if (this.autoReplayTimer) {
      this.stopAutoReplay();
      return;
    }
    if (this.viewPly >= this.game.history.length) {
      this.jumpToPly(0);
    }
    btn.textContent = '⏹';
    this.autoReplayTimer = setInterval(() => {
      if (this.viewPly >= this.game.history.length) {
        this.stopAutoReplay();
        return;
      }
      this.jumpToPly(this.viewPly + 1);
    }, 850);
  }

  stopAutoReplay() {
    if (this.autoReplayTimer) {
      clearInterval(this.autoReplayTimer);
      this.autoReplayTimer = null;
      document.getElementById('btnAutoReplay').textContent = '▶';
    }
  }

  async runPositionAnalysis() {
    const board = this.game.getBoardAtPly(this.viewPly);
    const fen = board.toFEN();
    const res = await this.engineBridge.request('analyze_position', {
      fen,
      maxDepth: 6,
      timeMs: 650,
      multiPV: 3
    });
    if (!res) return;
    this.analysisView.updateEvalBar(res.scoreCp, res.mateIn, this.boardView.orientation);
    this.analysisView.renderLivePV(res);
    if (this.liveEvalEnabled && res.lines?.[0]?.bestMove) {
      const bm = res.lines[0].bestMove;
      this.boardView.setEngineArrows([{ from: bm.fromAlg, to: bm.toAlg, color: '#22c55e' }]);
    }
  }

  async runFullGameAnalysis() {
    if (this.game.history.length === 0) {
      return this.showToast('Play or load a game first to analyze', 'error');
    }
    const btn = document.getElementById('btnAnalyzeFullGame');
    btn.disabled = true;
    btn.textContent = 'Analyzing...';

    try {
      const report = await this.engineBridge.request(
        'analyze_game',
        {
          history: this.game.history.map(h => ({
            ply: h.ply,
            san: h.san,
            uci: h.uci,
            color: h.color,
            from: h.from,
            to: h.to,
            piece: h.piece,
            captured: h.captured,
            fenBefore: h.fenBefore,
            fenAfter: h.fenAfter
          })),
          initialFen: this.game.initialFen,
          depth: 4,
          timePerMoveMs: 170
        },
        (done, total) => this.analysisView.setProgress(done, total)
      );

      this.analysisReport = report;
      this.analysisView.setProgress(0, 0);
      this.analysisView.renderGameReport(report, this.viewPly);
      this.notationView.renderMoves(this.game.history, this.viewPly, report.plies);
      this._refreshEvalBarOnly();
      this.showToast(`Analysis complete: White ${report.summary.whiteAccuracy}% | Black ${report.summary.blackAccuracy}%`);
    } catch (err) {
      this.showToast(`Analysis error: ${err.message}`, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Analyze Full Game';
    }
  }

  _syncInteractivity() {
    if (this.game.getStatus().isOver || this.aiThinking) {
      this.boardView.setInteractive(false);
      return;
    }
    if (this.viewPly < this.game.history.length && this.mode !== 'analysis') {
      this.boardView.setInteractive(false);
      return;
    }
    if (this.mode === 'ai') {
      this.boardView.setInteractive(true, [this.humanColor]);
    } else if (this.mode === 'online') {
      this.boardView.setInteractive(true, [this.mpClient.localColor]);
    } else if (this.mode === 'tournament') {
      const ctx = this.activeTournamentMatch;
      if (!ctx || ctx.watchMode) this.boardView.setInteractive(false);
      else {
        const allowed = [];
        if (ctx.white.type === 'human') allowed.push('w');
        if (ctx.black.type === 'human') allowed.push('b');
        this.boardView.setInteractive(allowed.length > 0, allowed);
      }
    } else {
      this.boardView.setInteractive(true, ['w', 'b']);
    }
  }

  _syncAllViews({ animateMove = null, skipAnim = false } = {}) {
    const boardAtView = this.game.getBoardAtPly(this.viewPly);
    const lastMove = this.viewPly > 0 ? this.game.history[this.viewPly - 1] : null;
    const isLive = this.viewPly === this.game.history.length;
    const legalMoves = isLive || this.mode === 'analysis' ? this.game.getLegalMoves() : [];

    // If viewing historical ply in analysis mode, generate legal moves for that board
    const activeLegal = (this.mode === 'analysis' && !isLive)
      ? (() => {
          const temp = new ChessGame(boardAtView.toFEN());
          return temp.getLegalMoves();
        })()
      : legalMoves;

    this.boardView.render(boardAtView, {
      lastMove,
      legalMoves: activeLegal,
      animateMove,
      skipAnim
    });

    this._syncInteractivity();
    this._refreshPlayerBars();
    this._renderClocks(this.clock.getSnapshot());
    this._renderStatusBanner();

    const sliceHistory = this.game.history.slice(0, this.viewPly);
    const openingInfo = identifyOpening(sliceHistory, this.game.initialFen);
    this.notationView.renderOpening(openingInfo);
    this.notationView.renderMoves(this.game.history, this.viewPly, this.analysisReport?.plies || null);

    const patterns = detectPatterns(boardAtView);
    this.patternsView.render(openingInfo, patterns);

    this.analysisView.highlightPlyOnGraph(this.viewPly);
    this._refreshEvalBarOnly();
  }

  _refreshEvalBarOnly() {
    if (this.analysisReport && this.analysisReport.evalCurve?.[this.viewPly]) {
      const pt = this.analysisReport.evalCurve[this.viewPly];
      this.analysisView.updateEvalBar(pt.scoreCp, pt.mateIn, this.boardView.orientation);
      return;
    }
    const b = this.game.getBoardAtPly(this.viewPly);
    const staticCp = evaluateWhitePerspective(b);
    this.analysisView.updateEvalBar(staticCp, null, this.boardView.orientation);
  }

  _getSideIdentity(color) {
    if (this.mode === 'ai') {
      const lvl = AI_LEVELS[this.aiLevel];
      if (color === this.humanColor) {
        return { name: `You (${color === 'w' ? 'White' : 'Black'})`, rating: 'Human', avatar: '👤', isThinking: false };
      }
      return {
        name: `${lvl.name} AI`,
        rating: `${lvl.elo}`,
        avatar: '🤖',
        isThinking: this.aiThinking && this.game.turn === color
      };
    }
    if (this.mode === 'online') {
      const isLocal = color === this.mpClient.localColor;
      return {
        name: isLocal ? `${this.mpClient.playerName} (You)` : this.mpClient.opponentName,
        rating: isLocal ? 'Online' : 'Opponent',
        avatar: isLocal ? '👤' : '🌐',
        isThinking: false
      };
    }
    if (this.mode === 'tournament' && this.activeTournamentMatch) {
      const p = color === 'w' ? this.activeTournamentMatch.white : this.activeTournamentMatch.black;
      return {
        name: p.name,
        rating: `${p.rating}`,
        avatar: p.avatar || '♟',
        isThinking: this.aiThinking && this.game.turn === color
      };
    }
    return {
      name: color === 'w' ? 'White' : 'Black',
      rating: this.mode === 'analysis' ? 'Analysis' : 'Local',
      avatar: color === 'w' ? '♔' : '♚',
      isThinking: false
    };
  }

  _refreshPlayerBars() {
    const topColor = this.boardView.orientation === 'w' ? 'b' : 'w';
    const bottomColor = this.boardView.orientation;

    const topId = this._getSideIdentity(topColor);
    const botId = this._getSideIdentity(bottomColor);

    document.getElementById('topAvatar').textContent = topId.avatar;
    document.getElementById('topPlayerName').textContent = topId.name;
    document.getElementById('topPlayerRating').textContent = topId.rating;
    document.getElementById('topThinkingBadge').classList.toggle('hidden', !topId.isThinking);

    document.getElementById('bottomAvatar').textContent = botId.avatar;
    document.getElementById('bottomPlayerName').textContent = botId.name;
    document.getElementById('bottomPlayerRating').textContent = botId.rating;
    document.getElementById('bottomThinkingBadge').classList.toggle('hidden', !botId.isThinking);

    const mat = this.game.getCapturedAndMaterial(this.viewPly);
    this._renderCapturedRow(document.getElementById('topCapturedRow'), topColor, mat);
    this._renderCapturedRow(document.getElementById('bottomCapturedRow'), bottomColor, mat);
  }

  _renderCapturedRow(el, color, mat) {
    const pieces = color === 'w' ? mat.capturedByWhite : mat.capturedByBlack;
    const adv = color === 'w' ? mat.whiteAdvantage : mat.blackAdvantage;
    const html = pieces.map(p => `<span class="cap-piece-mini">${renderPieceHtml(PIECE_KEY[p])}</span>`).join('');
    el.innerHTML = html + (adv > 0 ? `<span class="mat-adv">+${adv}</span>` : '');
  }

  _renderClocks(snap) {
    const topColor = this.boardView.orientation === 'w' ? 'b' : 'w';
    const bottomColor = this.boardView.orientation;

    const applyClock = (el, color) => {
      const ms = snap.unlimited ? null : snap[color];
      el.textContent = formatClockMs(ms);
      const active = !snap.unlimited && snap.running && snap.activeColor === color;
      el.classList.toggle('is-active', active);
      el.classList.toggle('clock-low', ms !== null && ms < 20_000 && ms >= 10_000);
      el.classList.toggle('clock-critical', ms !== null && ms < 10_000);

      if (active && ms !== null && ms > 0 && ms < 10_000) {
        const sec = Math.ceil(ms / 1000);
        if (sec !== this.lastLowSecSound[color]) {
          this.lastLowSecSound[color] = sec;
          soundFX.playLowTimeTick();
        }
      }
    };

    applyClock(document.getElementById('topClock'), topColor);
    applyClock(document.getElementById('bottomClock'), bottomColor);
  }

  _renderStatusBanner() {
    const bar = document.getElementById('gameStatusBanner');
    const txt = document.getElementById('gameStatusText');
    const actions = document.getElementById('gameBannerActions');

    const status = this.game.getStatus();
    bar.classList.toggle('is-over', status.isOver);

    if (this.viewPly < this.game.history.length && !status.isOver) {
      txt.textContent = `Reviewing move ${this.viewPly} / ${this.game.history.length}`;
      actions.innerHTML = `<button type="button" class="btn btn-xs btn-primary" id="btnBackToLive">Return to Live</button>`;
      document.getElementById('btnBackToLive').addEventListener('click', () => this.jumpToPly(this.game.history.length));
      return;
    }

    txt.textContent = status.message;
    actions.innerHTML = '';

    if (this.pendingDrawOfferFrom === 'opponent' && !status.isOver) {
      actions.innerHTML = `
        <button type="button" class="btn btn-xs btn-gold" id="btnAccDraw">Accept Draw</button>
        <button type="button" class="btn btn-xs" id="btnDecDraw">Decline</button>
      `;
      document.getElementById('btnAccDraw').addEventListener('click', () => this.handleOfferOrClaimDraw());
      document.getElementById('btnDecDraw').addEventListener('click', () => {
        this.pendingDrawOfferFrom = null;
        this.mpClient.sendDrawDecline();
        this._renderStatusBanner();
      });
    } else if (status.isOver) {
      actions.innerHTML = `
        <button type="button" class="btn btn-xs btn-primary" id="btnQuickAnalyze">Analyze Game</button>
        <button type="button" class="btn btn-xs btn-gold" id="btnQuickRematch">New Game</button>
      `;
      document.getElementById('btnQuickAnalyze').addEventListener('click', () => {
        this.switchDeckTab('analysis');
        this.runFullGameAnalysis();
      });
      document.getElementById('btnQuickRematch').addEventListener('click', () => {
        document.getElementById('btnNewGame').click();
      });
    }
  }

  showToast(message, type = 'info') {
    const stack = document.getElementById('toastStack');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    stack.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3400);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__chessStudio = new ChessStudioApp();
});
