import {
  WHITE, PIECE_MASK, PAWN, QUEEN,
  SIMPLE_VALUE,
  moveFrom, moveTo, movePiece, moveCaptured, movePromo, moveToUci, sqTo64
} from './constants.js';
import { evaluate } from './eval.js';
import { ChessBoard, unpackMoveDetails } from './board.js';

const INF = 1000000;
const MATE_SCORE = 900000;
const MATE_THRESHOLD = 880000;
const MAX_PLY = 64;

const TT_FLAG_EXACT = 1;
const TT_FLAG_LOWER = 2; // alpha/beta fail-high (beta cutoff)
const TT_FLAG_UPPER = 3; // fail-low

const TT_BITS = 19; // 524,288 entries
const TT_SIZE = 1 << TT_BITS;
const TT_MASK = TT_SIZE - 1;

export const AI_LEVELS = {
  1: { level: 1, name: 'Novice', elo: 450, maxDepth: 1, timeMs: 120, noiseCp: 130, blunderRate: 0.25, qSearch: false, bookMaxPly: 2 },
  2: { level: 2, name: 'Casual', elo: 800, maxDepth: 2, timeMs: 220, noiseCp: 65, blunderRate: 0.12, qSearch: false, bookMaxPly: 4 },
  3: { level: 3, name: 'Club', elo: 1150, maxDepth: 3, timeMs: 380, noiseCp: 24, blunderRate: 0.04, qSearch: true, bookMaxPly: 6 },
  4: { level: 4, name: 'Intermediate', elo: 1450, maxDepth: 4, timeMs: 650, noiseCp: 8, blunderRate: 0, qSearch: true, bookMaxPly: 8 },
  5: { level: 5, name: 'Advanced', elo: 1750, maxDepth: 7, timeMs: 950, noiseCp: 0, blunderRate: 0, qSearch: true, bookMaxPly: 12 },
  6: { level: 6, name: 'Master', elo: 2050, maxDepth: 10, timeMs: 1800, noiseCp: 0, blunderRate: 0, qSearch: true, bookMaxPly: 16 }
};

export class SearchEngine {
  constructor() {
    this.ttKeyHi = new Uint32Array(TT_SIZE);
    this.ttKeyLo = new Uint32Array(TT_SIZE);
    this.ttDepth = new Int8Array(TT_SIZE);
    this.ttFlag = new Uint8Array(TT_SIZE);
    this.ttScore = new Int32Array(TT_SIZE);
    this.ttMove = new Int32Array(TT_SIZE);

    this.killers = new Int32Array(MAX_PLY * 2);
    // [sideIdx][from64][to64] flattened => 2 * 64 * 64 = 8192
    this.history = new Int32Array(8192);

    this.pvTable = Array.from({ length: MAX_PLY }, () => new Int32Array(MAX_PLY));
    this.pvLength = new Int32Array(MAX_PLY);

    this.nodes = 0;
    this.startTime = 0;
    this.timeLimitMs = 1000;
    this.aborted = false;
    this.useQuiescence = true;
    this.repHashes = new Set();
  }

  clear() {
    this.ttKeyHi.fill(0);
    this.ttKeyLo.fill(0);
    this.ttDepth.fill(0);
    this.ttFlag.fill(0);
    this.ttScore.fill(0);
    this.ttMove.fill(0);
    this.killers.fill(0);
    this.history.fill(0);
  }

  _hashKey64(board) {
    return (BigInt(board.hashHi >>> 0) << 32n) | BigInt(board.hashLo >>> 0);
  }

  _checkTime() {
    if ((this.nodes & 1023) === 0) {
      if (performance.now() - this.startTime >= this.timeLimitMs) {
        this.aborted = true;
      }
    }
  }

  _probeTT(board, depth, alpha, beta, ply) {
    const idx = board.hashLo & TT_MASK;
    if (this.ttFlag[idx] !== 0 &&
        this.ttKeyHi[idx] === board.hashHi &&
        this.ttKeyLo[idx] === board.hashLo) {
      const ttMove = this.ttMove[idx];
      if (this.ttDepth[idx] >= depth) {
        let score = this.ttScore[idx];
        if (score > MATE_THRESHOLD) score -= ply;
        else if (score < -MATE_THRESHOLD) score += ply;

        const flag = this.ttFlag[idx];
        if (flag === TT_FLAG_EXACT) return { hit: true, score, move: ttMove };
        if (flag === TT_FLAG_LOWER && score >= beta) return { hit: true, score, move: ttMove };
        if (flag === TT_FLAG_UPPER && score <= alpha) return { hit: true, score, move: ttMove };
      }
      return { hit: false, move: ttMove };
    }
    return { hit: false, move: 0 };
  }

  _storeTT(board, depth, flag, score, bestMove, ply) {
    const idx = board.hashLo & TT_MASK;
    if (score > MATE_THRESHOLD) score += ply;
    else if (score < -MATE_THRESHOLD) score -= ply;

    // Replace if empty, different position, or deeper/exact search
    if (this.ttFlag[idx] === 0 ||
        this.ttKeyHi[idx] !== board.hashHi ||
        this.ttKeyLo[idx] !== board.hashLo ||
        depth >= this.ttDepth[idx] ||
        flag === TT_FLAG_EXACT) {
      this.ttKeyHi[idx] = board.hashHi;
      this.ttKeyLo[idx] = board.hashLo;
      this.ttDepth[idx] = depth;
      this.ttFlag[idx] = flag;
      this.ttScore[idx] = score;
      if (bestMove) this.ttMove[idx] = bestMove;
    }
  }

  _scoreMoves(board, moves, ttMove, ply) {
    const sideOffset = board.turn === WHITE ? 0 : 4096;
    const k1 = ply < MAX_PLY ? this.killers[ply * 2] : 0;
    const k2 = ply < MAX_PLY ? this.killers[ply * 2 + 1] : 0;
    const scores = new Int32Array(moves.length);

    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      if (m === ttMove) {
        scores[i] = 10000000;
        continue;
      }
      const cap = moveCaptured(m);
      const promo = movePromo(m);
      if (cap !== 0 || promo !== 0) {
        const victimVal = cap ? SIMPLE_VALUE[cap & PIECE_MASK] : 0;
        const attackerVal = SIMPLE_VALUE[movePiece(m) & PIECE_MASK];
        const promoVal = promo ? SIMPLE_VALUE[promo] : 0;
        // Winning/equal captures prioritized high
        scores[i] = 5000000 + victimVal * 16 - attackerVal + promoVal * 4;
      } else if (m === k1) {
        scores[i] = 4000000;
      } else if (m === k2) {
        scores[i] = 3900000;
      } else {
        const f64 = sqTo64(moveFrom(m));
        const t64 = sqTo64(moveTo(m));
        scores[i] = this.history[sideOffset + (f64 << 6) + t64];
      }
    }
    return scores;
  }

  _pickNextMove(moves, scores, index) {
    let bestIdx = index;
    let bestScore = scores[index];
    for (let i = index + 1; i < moves.length; i++) {
      if (scores[i] > bestScore) {
        bestScore = scores[i];
        bestIdx = i;
      }
    }
    if (bestIdx !== index) {
      const tmpM = moves[index];
      moves[index] = moves[bestIdx];
      moves[bestIdx] = tmpM;
      const tmpS = scores[index];
      scores[index] = scores[bestIdx];
      scores[bestIdx] = tmpS;
    }
  }

  _quiescence(board, alpha, beta, ply) {
    this.nodes++;
    this._checkTime();
    if (this.aborted) return 0;

    if (ply >= MAX_PLY - 1) return evaluate(board);

    const inCheck = board.inCheck();
    // A checked side cannot "stand pat": every legal evasion must be searched.
    const standPat = inCheck ? -INF : evaluate(board);
    if (!inCheck) {
      if (standPat >= beta) return beta;
      if (standPat > alpha) alpha = standPat;
    }

    const moves = board.generatePseudoMoves(!inCheck);
    const scores = this._scoreMoves(board, moves, 0, ply);
    let legalCount = 0;

    for (let i = 0; i < moves.length; i++) {
      this._pickNextMove(moves, scores, i);
      const m = moves[i];

      // Delta pruning is valid only when the side is not forced to evade check.
      if (!inCheck) {
        const cap = moveCaptured(m);
        const promo = movePromo(m);
        const gain = (cap ? SIMPLE_VALUE[cap & PIECE_MASK] : 0) + (promo ? SIMPLE_VALUE[promo] : 0);
        if (standPat + gain + 200 < alpha && promo === 0) continue;
      }

      if (!board.makeMove(m)) continue;
      legalCount++;
      const score = -this._quiescence(board, -beta, -alpha, ply + 1);
      board.unmakeMove();

      if (this.aborted) return 0;
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }

    if (inCheck && legalCount === 0) return -MATE_SCORE + ply;
    return alpha;
  }

  _negamax(board, depth, alpha, beta, ply, allowNull = true, excludedMoves = null) {
    this.pvLength[ply] = ply;
    this.nodes++;
    this._checkTime();
    if (this.aborted) return 0;

    // Draw checks inside search (exclude root ply 0 so root always returns a legal move)
    if (ply > 0) {
      if (board.halfmoveClock >= 100) return 0;
      if (this.repHashes.has(this._hashKey64(board))) return 0;
      if (board.isInsufficientMaterial()) return 0;
    }

    if (ply >= MAX_PLY - 1) {
      return evaluate(board);
    }

    const inCheck = board.inCheck();
    if (inCheck && depth < MAX_PLY - 2) {
      depth++;
    }

    if (depth <= 0) {
      return this.useQuiescence ? this._quiescence(board, alpha, beta, ply) : evaluate(board);
    }

    const isRoot = ply === 0;
    const pvNode = beta - alpha > 1;

    // TT probe
    let ttMove = 0;
    if (!isRoot) {
      const tt = this._probeTT(board, depth, alpha, beta, ply);
      if (tt.hit && !pvNode) return tt.score;
      ttMove = tt.move;
    } else {
      const idx = board.hashLo & TT_MASK;
      if (this.ttKeyHi[idx] === board.hashHi && this.ttKeyLo[idx] === board.hashLo) {
        ttMove = this.ttMove[idx];
      }
    }

    // Null-move pruning
    if (!isRoot && !pvNode && !inCheck && allowNull && depth >= 3 && board.hasNonPawnMaterial(board.turn)) {
      const R = depth >= 6 ? 3 : 2;
      board.makeNullMove();
      const score = -this._negamax(board, depth - 1 - R, -beta, -beta + 1, ply + 1, false);
      board.unmakeNullMove();
      if (this.aborted) return 0;
      if (score >= beta) return beta;
    }

    const moves = board.generatePseudoMoves(false);
    const scores = this._scoreMoves(board, moves, ttMove, ply);

    let legalCount = 0;
    let bestMove = 0;
    let bestScore = -INF;
    const origAlpha = alpha;

    const currentKey = this._hashKey64(board);
    const pushedRep = !this.repHashes.has(currentKey);
    if (pushedRep) this.repHashes.add(currentKey);

    for (let i = 0; i < moves.length; i++) {
      this._pickNextMove(moves, scores, i);
      const m = moves[i];

      if (isRoot && excludedMoves && excludedMoves.has(m)) continue;

      if (!board.makeMove(m)) continue;
      legalCount++;

      let score;
      const isQuiet = moveCaptured(m) === 0 && movePromo(m) === 0;
      const givesCheck = board.inCheck();

      if (legalCount === 1) {
        score = -this._negamax(board, depth - 1, -beta, -alpha, ply + 1, true);
      } else {
        // Late Move Reductions (LMR)
        let reduction = 0;
        if (depth >= 3 && legalCount >= 4 && isQuiet && !inCheck && !givesCheck) {
          reduction = legalCount >= 10 && depth >= 5 ? 2 : 1;
        }
        // Zero-window PVS search
        score = -this._negamax(board, depth - 1 - reduction, -alpha - 1, -alpha, ply + 1, true);
        if (reduction > 0 && score > alpha) {
          score = -this._negamax(board, depth - 1, -alpha - 1, -alpha, ply + 1, true);
        }
        if (score > alpha && score < beta) {
          score = -this._negamax(board, depth - 1, -beta, -alpha, ply + 1, true);
        }
      }

      board.unmakeMove();

      if (this.aborted) {
        if (pushedRep) this.repHashes.delete(currentKey);
        return 0;
      }

      if (score > bestScore) {
        bestScore = score;
        bestMove = m;

        if (score > alpha) {
          alpha = score;

          // Update PV table
          this.pvTable[ply][ply] = m;
          const nextLen = this.pvLength[ply + 1];
          for (let j = ply + 1; j < nextLen; j++) {
            this.pvTable[ply][j] = this.pvTable[ply + 1][j];
          }
          this.pvLength[ply] = nextLen;

          if (alpha >= beta) {
            if (isQuiet && ply < MAX_PLY) {
              if (this.killers[ply * 2] !== m) {
                this.killers[ply * 2 + 1] = this.killers[ply * 2];
                this.killers[ply * 2] = m;
              }
              const sideOffset = board.turn === WHITE ? 0 : 4096;
              const hIdx = sideOffset + (sqTo64(moveFrom(m)) << 6) + sqTo64(moveTo(m));
              this.history[hIdx] = Math.min(2000000, this.history[hIdx] + depth * depth);
            }
            break;
          }
        }
      }
    }

    if (pushedRep) this.repHashes.delete(currentKey);

    if (legalCount === 0) {
      return inCheck ? (-MATE_SCORE + ply) : 0;
    }

    let flag = TT_FLAG_EXACT;
    if (bestScore <= origAlpha) flag = TT_FLAG_UPPER;
    else if (bestScore >= beta) flag = TT_FLAG_LOWER;

    if (!excludedMoves) {
      this._storeTT(board, depth, flag, bestScore, bestMove, ply);
    }
    return bestScore;
  }

  // Iterative deepening search returning { bestMove, scoreCp, mateIn, depth, nodes, timeMs, pvUci, pvSan }
  search(boardOrFen, options = {}) {
    const board = typeof boardOrFen === 'string' ? new ChessBoard(boardOrFen) : boardOrFen.clone();
    const maxDepth = options.maxDepth ?? 6;
    const timeMs = options.timeMs ?? 1200;
    this.useQuiescence = options.useQuiescence ?? true;
    const noiseCp = options.noiseCp ?? 0;
    const blunderRate = options.blunderRate ?? 0;
    const excludedMoves = options.excludedMoves ?? null;

    this.repHashes = new Set(options.historyHashes || []);
    this.nodes = 0;
    this.startTime = performance.now();
    this.timeLimitMs = timeMs;
    this.aborted = false;
    this.killers.fill(0);
    // Age history table gently
    for (let i = 0; i < this.history.length; i++) {
      this.history[i] >>= 1;
    }

    const legal = board.generateLegalMoves();
    if (legal.length === 0) {
      return { bestMove: null, scoreCp: 0, mateIn: null, depth: 0, nodes: 0, timeMs: 0, pvUci: [], pvSan: [] };
    }
    if (excludedMoves) {
      const remaining = legal.filter(m => !excludedMoves.has(m));
      if (remaining.length === 0) {
        return { bestMove: null, scoreCp: 0, mateIn: null, depth: 0, nodes: 0, timeMs: 0, pvUci: [], pvSan: [] };
      }
    }

    let bestMoveRaw = excludedMoves ? legal.find(m => !excludedMoves.has(m)) : legal[0];
    let bestScore = 0;
    let completedDepth = 0;
    let bestPvRaw = [bestMoveRaw];

    // If low-level AI with intentional blunder/noise, evaluate root candidates directly at shallow depth
    if (noiseCp > 0 || blunderRate > 0) {
      const candidates = [];
      for (const m of legal) {
        if (excludedMoves && excludedMoves.has(m)) continue;
        board.makeMove(m);
        const rawScore = maxDepth <= 1
          ? -evaluate(board)
          : -this._negamax(board, maxDepth - 1, -INF, INF, 1, true);
        board.unmakeMove();
        const jitter = (Math.random() * 2 - 1) * noiseCp;
        candidates.push({ move: m, realScore: rawScore, noisyScore: rawScore + jitter });
      }
      candidates.sort((a, b) => b.noisyScore - a.noisyScore);
      let chosen = candidates[0];
      if (blunderRate > 0 && candidates.length > 1 && Math.random() < blunderRate) {
        const pickIdx = Math.min(candidates.length - 1, 1 + Math.floor(Math.random() * Math.min(3, candidates.length - 1)));
        chosen = candidates[pickIdx];
      }
      bestMoveRaw = chosen.move;
      bestScore = chosen.realScore;
      completedDepth = maxDepth;
      bestPvRaw = [bestMoveRaw];
    } else {
      for (let d = 1; d <= maxDepth; d++) {
        let alpha = -INF;
        let beta = INF;
        let delta = 40;

        if (d >= 4 && Math.abs(bestScore) < MATE_THRESHOLD) {
          alpha = bestScore - delta;
          beta = bestScore + delta;
        }

        let score = this._negamax(board, d, alpha, beta, 0, true, excludedMoves);
        if (!this.aborted && (score <= alpha || score >= beta)) {
          score = this._negamax(board, d, -INF, INF, 0, true, excludedMoves);
        }

        if (this.aborted) break;

        completedDepth = d;
        bestScore = score;
        if (this.pvLength[0] > 0) {
          bestMoveRaw = this.pvTable[0][0];
          bestPvRaw = Array.from(this.pvTable[0].slice(0, this.pvLength[0]));
        }

        if (Math.abs(bestScore) > MATE_THRESHOLD) break;
        // Stop early if remaining time is insufficient for next depth
        const elapsed = performance.now() - this.startTime;
        if (d >= 3 && elapsed > timeMs * 0.55) break;
      }
    }

    // Build SAN & UCI PV strings safely
    const pvUci = [];
    const pvSan = [];
    const pvBoard = board.clone();
    for (const m of bestPvRaw) {
      const legalHere = pvBoard.generateLegalMoves();
      if (!legalHere.includes(m)) break;
      pvUci.push(moveToUci(m));
      pvSan.push(pvBoard.moveToSAN(m, legalHere));
      pvBoard.makeMove(m);
    }

    // Normalize score to White's perspective for UI/analysis consistency
    const sideToMoveScore = bestScore;
    const whiteScore = board.turn === WHITE ? sideToMoveScore : -sideToMoveScore;

    let mateIn = null;
    if (Math.abs(sideToMoveScore) > MATE_THRESHOLD) {
      const pliesToMate = MATE_SCORE - Math.abs(sideToMoveScore);
      const movesToMate = Math.ceil(pliesToMate / 2);
      mateIn = whiteScore > 0 ? movesToMate : -movesToMate;
    }

    const bestSan = board.moveToSAN(bestMoveRaw, legal);
    return {
      bestMove: unpackMoveDetails(bestMoveRaw, bestSan),
      scoreSideCp: sideToMoveScore,
      scoreCp: whiteScore,
      mateIn,
      depth: completedDepth,
      nodes: this.nodes,
      timeMs: Math.round(performance.now() - this.startTime),
      pvUci,
      pvSan
    };
  }

  // Multi-PV analysis returning top N distinct lines
  analyzeMultiPV(boardOrFen, { maxDepth = 6, timeMs = 900, multiPV = 3, historyHashes = [] } = {}) {
    const board = typeof boardOrFen === 'string' ? new ChessBoard(boardOrFen) : boardOrFen.clone();
    const legal = board.generateLegalMoves();
    const count = Math.min(multiPV, legal.length);
    if (count === 0) {
      const inCheck = board.inCheck();
      return {
        isTerminal: true,
        scoreCp: inCheck ? (board.turn === WHITE ? -MATE_SCORE : MATE_SCORE) : 0,
        mateIn: inCheck ? 0 : null,
        lines: []
      };
    }

    const excluded = new Set();
    const lines = [];
    const perLineBudget = Math.max(120, Math.floor(timeMs / count));

    for (let i = 0; i < count; i++) {
      const res = this.search(board, {
        maxDepth,
        timeMs: i === 0 ? Math.floor(timeMs * 0.55) : perLineBudget,
        useQuiescence: true,
        historyHashes,
        excludedMoves: excluded.size > 0 ? excluded : null
      });
      if (!res.bestMove) break;
      excluded.add(res.bestMove.raw);
      lines.push(res);
    }

    return {
      isTerminal: false,
      scoreCp: lines[0]?.scoreCp ?? 0,
      mateIn: lines[0]?.mateIn ?? null,
      depth: lines[0]?.depth ?? 0,
      nodes: lines.reduce((sum, l) => sum + l.nodes, 0),
      lines
    };
  }
}
