import { WHITE, PIECE_MASK, KING, SIMPLE_VALUE } from './constants.js';
import { ChessBoard } from './board.js';
import { lookupPositionInBook } from './openings.js';

export const MOVE_CLASSIFICATIONS = {
  book:       { key: 'book',       label: 'Book',       nag: '',   symbol: '📖', color: '#a78bfa' },
  brilliant:  { key: 'brilliant',  label: 'Brilliant',  nag: '!!', symbol: '!!', color: '#22d3ee' },
  great:      { key: 'great',      label: 'Great',      nag: '!',  symbol: '!',  color: '#38bdf8' },
  best:       { key: 'best',       label: 'Best',       nag: '',   symbol: '★',  color: '#22c55e' },
  excellent:  { key: 'excellent',  label: 'Excellent',  nag: '',   symbol: '✓',  color: '#84cc16' },
  good:       { key: 'good',       label: 'Good',       nag: '',   symbol: '•',  color: '#a3e635' },
  inaccuracy: { key: 'inaccuracy', label: 'Inaccuracy', nag: '?!', symbol: '?!', color: '#facc15' },
  mistake:    { key: 'mistake',    label: 'Mistake',    nag: '?',  symbol: '?',  color: '#fb923c' },
  blunder:    { key: 'blunder',    label: 'Blunder',    nag: '??', symbol: '??', color: '#ef4444' }
};

export function cpToWinProbability(cp, mateIn = null) {
  if (mateIn !== null) {
    return mateIn > 0 ? 1 : 0;
  }
  const clamped = Math.max(-2000, Math.min(2000, cp));
  return 1 / (1 + Math.exp(-0.00368208 * clamped));
}

export function formatEvalScore(cp, mateIn = null) {
  if (mateIn !== null) {
    return mateIn === 0 ? '#' : (mateIn > 0 ? `M${mateIn}` : `-M${Math.abs(mateIn)}`);
  }
  const val = cp / 100;
  return `${val > 0 ? '+' : ''}${val.toFixed(1)}`;
}

function getMaterialBalanceWhite(fen) {
  const b = new ChessBoard(fen);
  let sum = 0;
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const p = b.board[(r << 4) | f];
      if (!p) continue;
      const t = p & PIECE_MASK;
      if (t === KING) continue;
      const v = SIMPLE_VALUE[t];
      sum += (p & WHITE) ? v : -v;
    }
  }
  return sum;
}

// Classify a single played move given engine evaluation before and after the move
export function classifyMove({
  moveRecord,
  bestBeforeResult,
  secondBestBeforeResult = null,
  afterResult,
  inBook = false
}) {
  if (inBook) {
    return {
      classification: MOVE_CLASSIFICATIONS.book,
      cpLoss: 0,
      wpLoss: 0,
      moveAccuracy: 100
    };
  }

  const moverIsWhite = moveRecord.color === 'w';

  // Win probability from mover's perspective BEFORE (assuming best move) and AFTER (played move)
  const bestWhiteWp = cpToWinProbability(bestBeforeResult.scoreCp, bestBeforeResult.mateIn);
  const afterWhiteWp = cpToWinProbability(afterResult.scoreCp, afterResult.mateIn);

  const bestMoverWp = moverIsWhite ? bestWhiteWp : 1 - bestWhiteWp;
  const afterMoverWp = moverIsWhite ? afterWhiteWp : 1 - afterWhiteWp;

  const wpLoss = Math.max(0, bestMoverWp - afterMoverWp);

  const bestMoverCp = moverIsWhite ? bestBeforeResult.scoreCp : -bestBeforeResult.scoreCp;
  const afterMoverCp = moverIsWhite ? afterResult.scoreCp : -afterResult.scoreCp;
  const cpLoss = Math.max(0, bestMoverCp - afterMoverCp);

  const moveAccuracy = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * (wpLoss * 100)) - 3.1669));

  const playedIsBest = bestBeforeResult.bestMove && bestBeforeResult.bestMove.uci === moveRecord.uci;

  // Detect Brilliant (sacrifice or best sharp non-losing move that drops static material relative to capture)
  let isBrilliant = false;
  if ((playedIsBest || wpLoss <= 0.015) && afterMoverWp >= 0.48) {
    const matBefore = getMaterialBalanceWhite(moveRecord.fenBefore);
    const matAfter = getMaterialBalanceWhite(moveRecord.fenAfter);
    const moverMatDelta = moverIsWhite ? (matAfter - matBefore) : (matBefore - matAfter);
    // Moving piece onto a square attacked by enemy lower-value piece or sacrificing without recapture
    if (moverMatDelta < 0 || (!moveRecord.captured && bestMoverCp - (moverIsWhite ? matBefore : -matBefore) >= 150)) {
      // Also check that piece moved onto attacked square where static trade loses material
      const boardAfter = new ChessBoard(moveRecord.fenAfter);
      const moverFlag = moverIsWhite ? 8 : 16;
      const enemyFlag = moverIsWhite ? 16 : 8;
      if (boardAfter.isSquareAttacked(moveRecord.to, enemyFlag) && !moveRecord.captured && (moveRecord.piece & PIECE_MASK) !== 1) {
        isBrilliant = true;
      }
    }
  }

  let classification;
  if (isBrilliant) {
    classification = MOVE_CLASSIFICATIONS.brilliant;
  } else if (playedIsBest) {
    if (secondBestBeforeResult) {
      const secondWhiteWp = cpToWinProbability(secondBestBeforeResult.scoreCp, secondBestBeforeResult.mateIn);
      const secondMoverWp = moverIsWhite ? secondWhiteWp : 1 - secondWhiteWp;
      if (bestMoverWp - secondMoverWp >= 0.14 && afterMoverWp >= 0.45) {
        classification = MOVE_CLASSIFICATIONS.great;
      } else {
        classification = MOVE_CLASSIFICATIONS.best;
      }
    } else {
      classification = MOVE_CLASSIFICATIONS.best;
    }
  } else if (wpLoss <= 0.02) {
    classification = MOVE_CLASSIFICATIONS.best;
  } else if (wpLoss <= 0.05) {
    classification = MOVE_CLASSIFICATIONS.excellent;
  } else if (wpLoss <= 0.10) {
    classification = MOVE_CLASSIFICATIONS.good;
  } else if (wpLoss <= 0.20) {
    classification = MOVE_CLASSIFICATIONS.inaccuracy;
  } else if (wpLoss <= 0.35) {
    classification = MOVE_CLASSIFICATIONS.mistake;
  } else {
    classification = MOVE_CLASSIFICATIONS.blunder;
  }

  return {
    classification,
    cpLoss,
    wpLoss,
    moveAccuracy
  };
}

// Run full synchronous game analysis (used directly in worker or tests)
export function analyzeFullGame(searchEngine, history, initialFen, { depth = 4, timePerMoveMs = 240, onProgress = null } = {}) {
  const plies = [];
  const counts = {
    w: { book: 0, brilliant: 0, great: 0, best: 0, excellent: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
    b: { book: 0, brilliant: 0, great: 0, best: 0, excellent: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 }
  };
  const accList = { w: [], b: [] };
  const cpLosses = { w: [], b: [] };

  // Evaluate initial starting position
  const startBoard = new ChessBoard(initialFen);
  let prevAnalysis = searchEngine.analyzeMultiPV(startBoard, { maxDepth: depth, timeMs: timePerMoveMs, multiPV: 2 });

  const evalCurve = [{
    ply: 0,
    scoreCp: prevAnalysis.scoreCp,
    mateIn: prevAnalysis.mateIn
  }];

  for (let i = 0; i < history.length; i++) {
    const rec = history[i];
    const boardBefore = new ChessBoard(rec.fenBefore);
    const boardAfter = new ChessBoard(rec.fenAfter);

    const inBook = !!lookupPositionInBook(boardAfter);
    const bestBefore = prevAnalysis.lines[0] || {
      bestMove: { uci: rec.uci },
      scoreCp: prevAnalysis.scoreCp,
      mateIn: prevAnalysis.mateIn
    };
    const secondBefore = prevAnalysis.lines[1] || null;

    const afterAnalysis = searchEngine.analyzeMultiPV(boardAfter, {
      maxDepth: depth,
      timeMs: timePerMoveMs,
      multiPV: 2
    });

    const { classification, cpLoss, moveAccuracy } = classifyMove({
      moveRecord: rec,
      bestBeforeResult: bestBefore,
      secondBestBeforeResult: secondBefore,
      afterResult: {
        scoreCp: afterAnalysis.scoreCp,
        mateIn: afterAnalysis.mateIn
      },
      inBook
    });

    const color = rec.color;
    counts[color][classification.key]++;
    accList[color].push(moveAccuracy);
    if (!inBook) cpLosses[color].push(cpLoss);

    plies.push({
      ply: rec.ply,
      san: rec.san,
      uci: rec.uci,
      color,
      scoreCp: afterAnalysis.scoreCp,
      mateIn: afterAnalysis.mateIn,
      bestMoveSan: bestBefore.bestMove?.san || rec.san,
      bestMoveUci: bestBefore.bestMove?.uci || rec.uci,
      classification,
      cpLoss,
      moveAccuracy
    });

    evalCurve.push({
      ply: rec.ply,
      san: rec.san,
      color,
      scoreCp: afterAnalysis.scoreCp,
      mateIn: afterAnalysis.mateIn,
      classificationKey: classification.key
    });

    prevAnalysis = afterAnalysis;
    if (onProgress) onProgress(i + 1, history.length);
  }

  const avg = arr => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 100);
  const avgCp = arr => (arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0);

  return {
    plies,
    evalCurve,
    summary: {
      whiteAccuracy: Number(avg(accList.w).toFixed(1)),
      blackAccuracy: Number(avg(accList.b).toFixed(1)),
      whiteAcpl: avgCp(cpLosses.w),
      blackAcpl: avgCp(cpLosses.b),
      counts
    }
  };
}
