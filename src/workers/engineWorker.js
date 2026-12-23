import { ChessBoard } from '../engine/board.js';
import { SearchEngine, AI_LEVELS } from '../engine/search.js';
import { pickOpeningBookMove } from '../engine/openings.js';
import { analyzeFullGame } from '../engine/analysis.js';

const searchEngine = new SearchEngine();

self.onmessage = (e) => {
  const { id, type, payload } = e.data;
  try {
    if (type === 'ai_move') {
      const { fen, level = 4, plyCount = 0, historyHashes = [] } = payload;
      const cfg = AI_LEVELS[level] || AI_LEVELS[4];
      const board = new ChessBoard(fen);

      // Check opening book first
      const bookPick = pickOpeningBookMove(board, plyCount, cfg.bookMaxPly);
      if (bookPick) {
        const res = {
          fromBook: true,
          bestMove: {
            uci: bookPick.cont.uci,
            san: bookPick.cont.san,
            fromAlg: bookPick.cont.from,
            toAlg: bookPick.cont.to
          },
          scoreCp: 15,
          mateIn: null,
          depth: 0,
          nodes: 1,
          pvSan: [bookPick.cont.san],
          pvUci: [bookPick.cont.uci]
        };
        self.postMessage({ id, ok: true, result: res });
        return;
      }

      const hashes = historyHashes.map(h => BigInt(h));
      const res = searchEngine.search(board, {
        maxDepth: cfg.maxDepth,
        timeMs: cfg.timeMs,
        useQuiescence: cfg.qSearch,
        noiseCp: cfg.noiseCp,
        blunderRate: cfg.blunderRate,
        historyHashes: hashes
      });
      self.postMessage({ id, ok: true, result: res });
    } else if (type === 'analyze_position') {
      const { fen, maxDepth = 6, timeMs = 750, multiPV = 3, historyHashes = [] } = payload;
      const hashes = historyHashes.map(h => BigInt(h));
      const res = searchEngine.analyzeMultiPV(fen, {
        maxDepth,
        timeMs,
        multiPV,
        historyHashes: hashes
      });
      self.postMessage({ id, ok: true, result: res });
    } else if (type === 'analyze_game') {
      const { history, initialFen, depth = 4, timePerMoveMs = 200 } = payload;
      const report = analyzeFullGame(searchEngine, history, initialFen, {
        depth,
        timePerMoveMs,
        onProgress: (done, total) => {
          self.postMessage({ id, progress: true, done, total });
        }
      });
      self.postMessage({ id, ok: true, result: report });
    } else if (type === 'clear') {
      searchEngine.clear();
      self.postMessage({ id, ok: true, result: true });
    }
  } catch (err) {
    self.postMessage({ id, ok: false, error: err?.message || String(err) });
  }
};
