import {
  EMPTY, WHITE, BLACK, COLOR_MASK, PIECE_MASK,
  PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING,
  WP, BP, SIMPLE_VALUE, PIECE_NAMES,
  KNIGHT_OFFSETS, BISHOP_OFFSETS, ROOK_OFFSETS, QUEEN_OFFSETS, KING_OFFSETS,
  sqToAlg, algToSq
} from './constants.js';
import { ChessBoard } from './board.js';

function pieceName(p) {
  return PIECE_NAMES[p & PIECE_MASK] || 'Piece';
}

function getAttackersOf(boardObj, targetSq, byColor) {
  const board = boardObj.board;
  const attackers = [];

  // Pawns
  const pawnOffsets = byColor === WHITE ? [15, 17] : [-15, -17];
  const enemyPawn = byColor | PAWN;
  for (const off of pawnOffsets) {
    const s = targetSq + off;
    if ((s & 0x88) === 0 && board[s] === enemyPawn) attackers.push({ sq: s, piece: enemyPawn });
  }

  // Knights
  const enemyKnight = byColor | KNIGHT;
  for (const off of KNIGHT_OFFSETS) {
    const s = targetSq + off;
    if ((s & 0x88) === 0 && board[s] === enemyKnight) attackers.push({ sq: s, piece: enemyKnight });
  }

  // Kings
  const enemyKing = byColor | KING;
  for (const off of KING_OFFSETS) {
    const s = targetSq + off;
    if ((s & 0x88) === 0 && board[s] === enemyKing) attackers.push({ sq: s, piece: enemyKing });
  }

  // Diagonal sliders
  for (const dir of BISHOP_OFFSETS) {
    let s = targetSq + dir;
    while ((s & 0x88) === 0) {
      const p = board[s];
      if (p !== EMPTY) {
        if ((p & byColor) && ((p & PIECE_MASK) === BISHOP || (p & PIECE_MASK) === QUEEN)) {
          attackers.push({ sq: s, piece: p });
        }
        break;
      }
      s += dir;
    }
  }

  // Orthogonal sliders
  for (const dir of ROOK_OFFSETS) {
    let s = targetSq + dir;
    while ((s & 0x88) === 0) {
      const p = board[s];
      if (p !== EMPTY) {
        if ((p & byColor) && ((p & PIECE_MASK) === ROOK || (p & PIECE_MASK) === QUEEN)) {
          attackers.push({ sq: s, piece: p });
        }
        break;
      }
      s += dir;
    }
  }

  return attackers;
}

function getPseudoAttackedSquares(boardObj, sq, piece) {
  const board = boardObj.board;
  const type = piece & PIECE_MASK;
  const color = piece & COLOR_MASK;
  const targets = [];

  if (type === PAWN) {
    const offs = color === WHITE ? [-17, -15] : [15, 17];
    for (const o of offs) {
      const t = sq + o;
      if ((t & 0x88) === 0) targets.push(t);
    }
  } else if (type === KNIGHT) {
    for (const o of KNIGHT_OFFSETS) {
      const t = sq + o;
      if ((t & 0x88) === 0) targets.push(t);
    }
  } else if (type === KING) {
    for (const o of KING_OFFSETS) {
      const t = sq + o;
      if ((t & 0x88) === 0) targets.push(t);
    }
  } else {
    const dirs = type === BISHOP ? BISHOP_OFFSETS : type === ROOK ? ROOK_OFFSETS : QUEEN_OFFSETS;
    for (const dir of dirs) {
      let t = sq + dir;
      while ((t & 0x88) === 0) {
        targets.push(t);
        if (board[t] !== EMPTY) break;
        t += dir;
      }
    }
  }
  return targets;
}

// Detect checkmate motif name when position is checkmate
function detectCheckmatePattern(boardObj) {
  if (!boardObj.inCheck() || boardObj.generateLegalMoves().length > 0) return null;

  const loserColor = boardObj.turn;
  const winnerColor = loserColor ^ COLOR_MASK;
  const kSq = boardObj.kingSq[loserColor];
  if (kSq === -1) return null;

  const kAlg = sqToAlg(kSq);
  const kRank = kSq >> 4;
  const kFile = kSq & 7;
  const attackers = getAttackersOf(boardObj, kSq, winnerColor);
  const board = boardObj.board;

  // 1. Smothered Mate: Knight checkmate while King is boxed in by own pieces
  if (attackers.length === 1 && (attackers[0].piece & PIECE_MASK) === KNIGHT) {
    let blockedByOwn = 0;
    let totalNeighbors = 0;
    for (const o of KING_OFFSETS) {
      const n = kSq + o;
      if ((n & 0x88) === 0) {
        totalNeighbors++;
        if (board[n] & loserColor) blockedByOwn++;
      }
    }
    if (blockedByOwn === totalNeighbors) {
      return {
        id: 'mate-smothered',
        category: 'checkmate',
        severity: 'critical',
        color: winnerColor === WHITE ? 'w' : 'b',
        title: 'Smothered Mate',
        description: `Knight on ${sqToAlg(attackers[0].sq)} delivers mate to a king trapped by its own pieces.`,
        squares: [kAlg, sqToAlg(attackers[0].sq)],
        arrows: [{ from: sqToAlg(attackers[0].sq), to: kAlg, color: '#ef4444' }]
      };
    }
  }

  // 2. Back Rank Mate: Rook or Queen on rank 1 or 8, king trapped by own pawns
  const backRank = loserColor === WHITE ? 7 : 0;
  const shieldRank = loserColor === WHITE ? 6 : 1;
  if (kRank === backRank && attackers.some(a => ((a.piece & PIECE_MASK) === ROOK || (a.piece & PIECE_MASK) === QUEEN) && (a.sq >> 4) === backRank)) {
    let pawnBlockers = 0;
    for (let df = -1; df <= 1; df++) {
      const nf = kFile + df;
      if (nf >= 0 && nf <= 7 && board[(shieldRank << 4) | nf] === (loserColor | PAWN)) {
        pawnBlockers++;
      }
    }
    if (pawnBlockers >= 2) {
      const att = attackers[0];
      return {
        id: 'mate-back-rank',
        category: 'checkmate',
        severity: 'critical',
        color: winnerColor === WHITE ? 'w' : 'b',
        title: 'Back Rank Mate',
        description: `King on ${kAlg} has no luft behind its pawns and is mated along the back rank.`,
        squares: [kAlg, sqToAlg(att.sq)],
        arrows: [{ from: sqToAlg(att.sq), to: kAlg, color: '#ef4444' }]
      };
    }
  }

  // 3. Boden's Mate: Two criss-crossing bishops mate
  if (attackers.length === 1 && (attackers[0].piece & PIECE_MASK) === BISHOP) {
    let friendlyBishops = 0;
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        if (board[(r << 4) | f] === (winnerColor | BISHOP)) friendlyBishops++;
      }
    }
    if (friendlyBishops >= 2) {
      // Check if another bishop controls adjacent king escape squares
      const escapeControlledBySecondBishop = KING_OFFSETS.some(o => {
        const n = kSq + o;
        if ((n & 0x88) !== 0) return false;
        const bAtt = getAttackersOf(boardObj, n, winnerColor).filter(a => (a.piece & PIECE_MASK) === BISHOP && a.sq !== attackers[0].sq);
        return bAtt.length > 0;
      });
      if (escapeControlledBySecondBishop) {
        return {
          id: 'mate-bodens',
          category: 'checkmate',
          severity: 'critical',
          color: winnerColor === WHITE ? 'w' : 'b',
          title: "Boden's Mate",
          description: 'Two criss-crossing bishops seal the king’s diagonal escape routes.',
          squares: [kAlg, sqToAlg(attackers[0].sq)],
          arrows: [{ from: sqToAlg(attackers[0].sq), to: kAlg, color: '#ef4444' }]
        };
      }
    }
  }

  // 4. Arabian Mate: Rook + Knight corner mate
  if (attackers.length === 1 && (attackers[0].piece & PIECE_MASK) === ROOK &&
      (kFile === 0 || kFile === 7) && (kRank === 0 || kRank === 7)) {
    const knightSupports = getAttackersOf(boardObj, attackers[0].sq, winnerColor).some(a => (a.piece & PIECE_MASK) === KNIGHT);
    if (knightSupports) {
      return {
        id: 'mate-arabian',
        category: 'checkmate',
        severity: 'critical',
        color: winnerColor === WHITE ? 'w' : 'b',
        title: 'Arabian Mate',
        description: `Rook and knight combine in the corner on ${kAlg}.`,
        squares: [kAlg, sqToAlg(attackers[0].sq)],
        arrows: [{ from: sqToAlg(attackers[0].sq), to: kAlg, color: '#ef4444' }]
      };
    }
  }

  // 5. Epaulette Mate: King flanked on both sides by own pieces, mated orthogonally by Queen
  if (attackers.length === 1 && (attackers[0].piece & PIECE_MASK) === QUEEN) {
    const left = kFile > 0 ? board[kSq - 1] : 0;
    const right = kFile < 7 ? board[kSq + 1] : 0;
    if ((left & loserColor) && (right & loserColor) && (attackers[0].sq & 7) === kFile) {
      return {
        id: 'mate-epaulette',
        category: 'checkmate',
        severity: 'critical',
        color: winnerColor === WHITE ? 'w' : 'b',
        title: 'Epaulette Mate',
        description: `King on ${kAlg} is flanked by its own pieces like epaulettes while mated by the queen.`,
        squares: [kAlg, sqToAlg(kSq - 1), sqToAlg(kSq + 1), sqToAlg(attackers[0].sq)],
        arrows: [{ from: sqToAlg(attackers[0].sq), to: kAlg, color: '#ef4444' }]
      };
    }
  }

  // 6. Kiss of Death: Queen adjacent to king, supported by another piece
  if (attackers.length === 1 && (attackers[0].piece & PIECE_MASK) === QUEEN) {
    const qSq = attackers[0].sq;
    const dr = Math.abs((qSq >> 4) - kRank);
    const df = Math.abs((qSq & 7) - kFile);
    if (dr <= 1 && df <= 1) {
      return {
        id: 'mate-kiss-of-death',
        category: 'checkmate',
        severity: 'critical',
        color: winnerColor === WHITE ? 'w' : 'b',
        title: 'Queen & Support Mate',
        description: `Supported queen delivers point-blank mate at ${sqToAlg(qSq)}.`,
        squares: [kAlg, sqToAlg(qSq)],
        arrows: [{ from: sqToAlg(qSq), to: kAlg, color: '#ef4444' }]
      };
    }
  }

  return {
    id: 'mate-generic',
    category: 'checkmate',
    severity: 'critical',
    color: winnerColor === WHITE ? 'w' : 'b',
    title: 'Checkmate Pattern',
    description: `${winnerColor === WHITE ? 'White' : 'Black'} delivers checkmate to the king on ${kAlg}.`,
    squares: [kAlg, ...attackers.map(a => sqToAlg(a.sq))],
    arrows: attackers.map(a => ({ from: sqToAlg(a.sq), to: kAlg, color: '#ef4444' }))
  };
}

export function detectPatterns(boardOrFen) {
  const boardObj = typeof boardOrFen === 'string' ? new ChessBoard(boardOrFen) : boardOrFen;
  const board = boardObj.board;
  const patterns = [];

  // 1. Checkmate patterns
  const matePattern = detectCheckmatePattern(boardObj);
  if (matePattern) patterns.push(matePattern);

  // 2. Forks (piece attacking >= 2 high-value or undefended enemy pieces)
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = (r << 4) | f;
      const p = board[sq];
      if (p === EMPTY) continue;
      const us = p & COLOR_MASK;
      const them = us ^ COLOR_MASK;
      const pType = p & PIECE_MASK;
      if (pType === KING) continue;

      const attackedTargets = getPseudoAttackedSquares(boardObj, sq, p);
      const forkTargets = [];
      for (const t of attackedTargets) {
        const tp = board[t];
        if ((tp & them) === 0) continue;
        const tType = tp & PIECE_MASK;
        const defenders = getAttackersOf(boardObj, t, them);
        const worthForking = tType === KING ||
          SIMPLE_VALUE[tType] > SIMPLE_VALUE[pType] ||
          (defenders.length === 0 && SIMPLE_VALUE[tType] >= 300);
        if (worthForking) forkTargets.push(t);
      }
      if (forkTargets.length >= 2) {
        const fromAlg = sqToAlg(sq);
        const targetAlgs = forkTargets.map(sqToAlg);
        patterns.push({
          id: `fork-${fromAlg}`,
          category: 'tactic',
          severity: 'high',
          color: us === WHITE ? 'w' : 'b',
          title: `${pieceName(p)} Fork`,
          description: `${us === WHITE ? 'White' : 'Black'} ${pieceName(p).toLowerCase()} on ${fromAlg} simultaneously attacks ${targetAlgs.join(' & ')}.`,
          squares: [fromAlg, ...targetAlgs],
          arrows: targetAlgs.map(to => ({ from: fromAlg, to, color: '#f59e0b' }))
        });
      }
    }
  }

  // 3. Pins & Skewers along sliding rays
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = (r << 4) | f;
      const p = board[sq];
      if (p === EMPTY) continue;
      const pType = p & PIECE_MASK;
      if (pType !== BISHOP && pType !== ROOK && pType !== QUEEN) continue;

      const us = p & COLOR_MASK;
      const them = us ^ COLOR_MASK;
      const dirs = pType === BISHOP ? BISHOP_OFFSETS : pType === ROOK ? ROOK_OFFSETS : QUEEN_OFFSETS;

      for (const dir of dirs) {
        let cur = sq + dir;
        let firstEnemy = null;
        while ((cur & 0x88) === 0) {
          const tp = board[cur];
          if (tp !== EMPTY) {
            if (tp & us) break; // blocked by own piece
            if (!firstEnemy) {
              firstEnemy = { sq: cur, piece: tp };
            } else {
              const firstType = firstEnemy.piece & PIECE_MASK;
              const secondType = tp & PIECE_MASK;
              const fromAlg = sqToAlg(sq);
              const firstAlg = sqToAlg(firstEnemy.sq);
              const secondAlg = sqToAlg(cur);

              if (secondType === KING) {
                patterns.push({
                  id: `abs-pin-${fromAlg}-${firstAlg}`,
                  category: 'tactic',
                  severity: 'high',
                  color: us === WHITE ? 'w' : 'b',
                  title: 'Absolute Pin',
                  description: `${pieceName(p)} on ${fromAlg} pins the ${pieceName(firstEnemy.piece).toLowerCase()} on ${firstAlg} to the king on ${secondAlg}.`,
                  squares: [fromAlg, firstAlg, secondAlg],
                  arrows: [{ from: fromAlg, to: secondAlg, color: '#ef4444' }]
                });
              } else if (firstType === KING && SIMPLE_VALUE[secondType] >= 300) {
                patterns.push({
                  id: `skewer-k-${fromAlg}-${secondAlg}`,
                  category: 'tactic',
                  severity: 'high',
                  color: us === WHITE ? 'w' : 'b',
                  title: 'Royal Skewer',
                  description: `${pieceName(p)} on ${fromAlg} skewers the king on ${firstAlg} to win the ${pieceName(tp).toLowerCase()} on ${secondAlg}.`,
                  squares: [fromAlg, firstAlg, secondAlg],
                  arrows: [{ from: fromAlg, to: secondAlg, color: '#ec4899' }]
                });
              } else if (SIMPLE_VALUE[secondType] > SIMPLE_VALUE[firstType] && SIMPLE_VALUE[secondType] >= 500 && SIMPLE_VALUE[firstType] >= 300) {
                patterns.push({
                  id: `rel-pin-${fromAlg}-${firstAlg}`,
                  category: 'tactic',
                  severity: 'medium',
                  color: us === WHITE ? 'w' : 'b',
                  title: 'Relative Pin',
                  description: `${pieceName(p)} on ${fromAlg} pins ${pieceName(firstEnemy.piece).toLowerCase()} (${firstAlg}) against ${pieceName(tp).toLowerCase()} (${secondAlg}).`,
                  squares: [fromAlg, firstAlg, secondAlg],
                  arrows: [{ from: fromAlg, to: secondAlg, color: '#f97316' }]
                });
              } else if (SIMPLE_VALUE[firstType] > SIMPLE_VALUE[secondType] && SIMPLE_VALUE[firstType] >= 500 && SIMPLE_VALUE[secondType] >= 300) {
                patterns.push({
                  id: `skewer-${fromAlg}-${secondAlg}`,
                  category: 'tactic',
                  severity: 'medium',
                  color: us === WHITE ? 'w' : 'b',
                  title: 'Skewer',
                  description: `${pieceName(p)} on ${fromAlg} skewers ${pieceName(firstEnemy.piece).toLowerCase()} (${firstAlg}) with ${pieceName(tp).toLowerCase()} (${secondAlg}) behind.`,
                  squares: [fromAlg, firstAlg, secondAlg],
                  arrows: [{ from: fromAlg, to: secondAlg, color: '#ec4899' }]
                });
              }
              break;
            }
          }
          cur += dir;
        }
      }
    }
  }

  // 4. Hanging / Under-defended Pieces (excluding pawns)
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = (r << 4) | f;
      const p = board[sq];
      if (p === EMPTY) continue;
      const type = p & PIECE_MASK;
      if (type === PAWN || type === KING) continue;

      const owner = p & COLOR_MASK;
      const attackerColor = owner ^ COLOR_MASK;
      const attackers = getAttackersOf(boardObj, sq, attackerColor);
      if (attackers.length === 0) continue;

      const defenders = getAttackersOf(boardObj, sq, owner);
      const alg = sqToAlg(sq);
      const minAttacker = attackers.reduce((min, a) => Math.min(min, SIMPLE_VALUE[a.piece & PIECE_MASK]), 99999);

      if (defenders.length === 0) {
        patterns.push({
          id: `hanging-${alg}`,
          category: 'tactic',
          severity: 'high',
          color: attackerColor === WHITE ? 'w' : 'b',
          title: `Hanging ${pieceName(p)}`,
          description: `${owner === WHITE ? 'White' : 'Black'} ${pieceName(p).toLowerCase()} on ${alg} is attacked and completely undefended.`,
          squares: [alg, ...attackers.map(a => sqToAlg(a.sq))],
          arrows: attackers.map(a => ({ from: sqToAlg(a.sq), to: alg, color: '#ef4444' }))
        });
      } else if (minAttacker < SIMPLE_VALUE[type]) {
        const lowerAtt = attackers.find(a => SIMPLE_VALUE[a.piece & PIECE_MASK] === minAttacker);
        patterns.push({
          id: `unfavorable-trade-${alg}`,
          category: 'tactic',
          severity: 'medium',
          color: attackerColor === WHITE ? 'w' : 'b',
          title: `High-Value Target`,
          description: `${pieceName(lowerAtt.piece)} on ${sqToAlg(lowerAtt.sq)} threatens higher-value ${pieceName(p).toLowerCase()} on ${alg}.`,
          squares: [alg, sqToAlg(lowerAtt.sq)],
          arrows: [{ from: sqToAlg(lowerAtt.sq), to: alg, color: '#f59e0b' }]
        });
      }
    }
  }

  // 5. Batteries (Q+B diagonal or Q+R / R+R orthogonal)
  const seenBatteries = new Set();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = (r << 4) | f;
      const p = board[sq];
      if (p === EMPTY) continue;
      const type = p & PIECE_MASK;
      if (type !== QUEEN && type !== ROOK && type !== BISHOP) continue;
      const us = p & COLOR_MASK;
      const dirs = type === BISHOP ? BISHOP_OFFSETS : type === ROOK ? ROOK_OFFSETS : QUEEN_OFFSETS;

      for (const dir of dirs) {
        const isDiag = BISHOP_OFFSETS.includes(dir);
        let cur = sq + dir;
        while ((cur & 0x88) === 0) {
          const tp = board[cur];
          if (tp !== EMPTY) {
            if (tp & us) {
              const tType = tp & PIECE_MASK;
              const match = isDiag
                ? ((type === QUEEN && tType === BISHOP) || (type === BISHOP && tType === QUEEN))
                : ((type === QUEEN && tType === ROOK) || (type === ROOK && tType === QUEEN) || (type === ROOK && tType === ROOK));
              if (match) {
                const a1 = sqToAlg(sq), a2 = sqToAlg(cur);
                const pairKey = [a1, a2].sort().join('-');
                if (!seenBatteries.has(pairKey)) {
                  seenBatteries.add(pairKey);
                  patterns.push({
                    id: `battery-${pairKey}`,
                    category: 'tactic',
                    severity: 'info',
                    color: us === WHITE ? 'w' : 'b',
                    title: isDiag ? 'Diagonal Battery' : 'Heavy Piece Battery',
                    description: `${pieceName(p)} (${a1}) and ${pieceName(tp)} (${a2}) form a synchronized battery.`,
                    squares: [a1, a2],
                    arrows: [{ from: a1, to: a2, color: '#38bdf8' }]
                  });
                }
              }
            }
            break;
          }
          cur += dir;
        }
      }
    }
  }

  // 6. Back Rank Weakness
  for (const color of [WHITE, BLACK]) {
    const kSq = boardObj.kingSq[color];
    if (kSq === -1) continue;
    const backRank = color === WHITE ? 7 : 0;
    const shieldRank = color === WHITE ? 6 : 1;
    if ((kSq >> 4) === backRank) {
      const kFile = kSq & 7;
      let trapped = true;
      let shieldCount = 0;
      for (let df = -1; df <= 1; df++) {
        const nf = kFile + df;
        if (nf < 0 || nf > 7) continue;
        const frontSq = (shieldRank << 4) | nf;
        if (board[frontSq] === (color | PAWN)) {
          shieldCount++;
        } else if (board[frontSq] === EMPTY && !boardObj.isSquareAttacked(frontSq, color ^ COLOR_MASK)) {
          trapped = false;
        }
      }
      if (trapped && shieldCount >= 2) {
        const kAlg = sqToAlg(kSq);
        patterns.push({
          id: `backrank-weak-${kAlg}`,
          category: 'tactic',
          severity: 'medium',
          color: color === WHITE ? 'w' : 'b',
          title: 'Back Rank Vulnerability',
          description: `${color === WHITE ? 'White' : 'Black'} king on ${kAlg} lacks luft behind its pawn shield.`,
          squares: [kAlg],
          arrows: []
        });
      }
    }
  }

  // 7. Positional & Pawn Structure Patterns
  const wFiles = Array.from({ length: 8 }, () => []);
  const bFiles = Array.from({ length: 8 }, () => []);
  let wBishops = [], bBishops = [];

  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = (r << 4) | f;
      const p = board[sq];
      if (p === WP) wFiles[f].push(r);
      else if (p === BP) bFiles[f].push(r);
      else if (p === (WHITE | BISHOP)) wBishops.push(sq);
      else if (p === (BLACK | BISHOP)) bBishops.push(sq);
    }
  }

  // Bishop Pair
  if (wBishops.length >= 2) {
    patterns.push({
      id: 'pos-bishop-pair-w',
      category: 'positional',
      severity: 'info',
      color: 'w',
      title: 'Bishop Pair (White)',
      description: 'White controls both light and dark diagonals across open lines.',
      squares: wBishops.map(sqToAlg),
      arrows: []
    });
  }
  if (bBishops.length >= 2) {
    patterns.push({
      id: 'pos-bishop-pair-b',
      category: 'positional',
      severity: 'info',
      color: 'b',
      title: 'Bishop Pair (Black)',
      description: 'Black controls both light and dark diagonals across open lines.',
      squares: bBishops.map(sqToAlg),
      arrows: []
    });
  }

  // Fianchetto detection
  const fianchettos = [
    { color: 'w', sq: 'g2', p: WHITE | BISHOP, shell: ['f2', 'g3', 'h2'] },
    { color: 'w', sq: 'b2', p: WHITE | BISHOP, shell: ['a2', 'b3', 'c2'] },
    { color: 'b', sq: 'g7', p: BLACK | BISHOP, shell: ['f7', 'g6', 'h7'] },
    { color: 'b', sq: 'b7', p: BLACK | BISHOP, shell: ['a7', 'b6', 'c7'] }
  ];
  for (const fn of fianchettos) {
    const bSq = algToSq(fn.sq);
    if (board[bSq] === fn.p && board[algToSq(fn.shell[1])] === ((fn.color === 'w' ? WHITE : BLACK) | PAWN)) {
      patterns.push({
        id: `fianchetto-${fn.sq}`,
        category: 'positional',
        severity: 'info',
        color: fn.color,
        title: `Fianchetto (${fn.sq})`,
        description: `Bishop tucked on ${fn.sq} exerts long-diagonal central influence.`,
        squares: [fn.sq, fn.shell[1]],
        arrows: []
      });
    }
  }

  // Passed pawns
  const passedW = [];
  const passedB = [];
  for (let f = 0; f < 8; f++) {
    for (const r of wFiles[f]) {
      let passed = true;
      for (let df = -1; df <= 1; df++) {
        const nf = f + df;
        if (nf >= 0 && nf <= 7 && bFiles[nf].some(br => br < r)) {
          passed = false;
          break;
        }
      }
      if (passed) passedW.push(sqToAlg((r << 4) | f));
    }
    for (const r of bFiles[f]) {
      let passed = true;
      for (let df = -1; df <= 1; df++) {
        const nf = f + df;
        if (nf >= 0 && nf <= 7 && wFiles[nf].some(wr => wr > r)) {
          passed = false;
          break;
        }
      }
      if (passed) passedB.push(sqToAlg((r << 4) | f));
    }
  }
  if (passedW.length > 0) {
    patterns.push({
      id: 'pos-passed-w',
      category: 'positional',
      severity: 'info',
      color: 'w',
      title: `Passed Pawn${passedW.length > 1 ? 's' : ''} (White)`,
      description: `White has unopposed passed pawn${passedW.length > 1 ? 's' : ''} on ${passedW.join(', ')}.`,
      squares: passedW,
      arrows: []
    });
  }
  if (passedB.length > 0) {
    patterns.push({
      id: 'pos-passed-b',
      category: 'positional',
      severity: 'info',
      color: 'b',
      title: `Passed Pawn${passedB.length > 1 ? 's' : ''} (Black)`,
      description: `Black has unopposed passed pawn${passedB.length > 1 ? 's' : ''} on ${passedB.join(', ')}.`,
      squares: passedB,
      arrows: []
    });
  }

  // Rooks on 7th rank / open files
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = (r << 4) | f;
      const p = board[sq];
      if ((p & PIECE_MASK) !== ROOK) continue;
      const isW = (p & WHITE) !== 0;
      const alg = sqToAlg(sq);
      if ((isW && r === 1) || (!isW && r === 6)) {
        patterns.push({
          id: `rook-7th-${alg}`,
          category: 'positional',
          severity: 'info',
          color: isW ? 'w' : 'b',
          title: 'Rook on 7th Rank',
          description: `Active ${isW ? 'White' : 'Black'} rook on ${alg} cuts off the enemy king and targets pawns.`,
          squares: [alg],
          arrows: []
        });
      } else if (wFiles[f].length === 0 && bFiles[f].length === 0) {
        patterns.push({
          id: `rook-open-${alg}`,
          category: 'positional',
          severity: 'info',
          color: isW ? 'w' : 'b',
          title: 'Open File Control',
          description: `${isW ? 'White' : 'Black'} rook commands the open ${String.fromCharCode(97 + f)}-file from ${alg}.`,
          squares: [alg],
          arrows: []
        });
      }
    }
  }

  // Isolated / Doubled pawn summary (compact so UI stays readable)
  const wDoubled = wFiles.filter(arr => arr.length > 1).flatMap((arr, i) => []);
  const doubledSquares = [];
  const isolatedSquares = [];
  for (let f = 0; f < 8; f++) {
    if (wFiles[f].length > 1) wFiles[f].forEach(r => doubledSquares.push(sqToAlg((r << 4) | f)));
    if (bFiles[f].length > 1) bFiles[f].forEach(r => doubledSquares.push(sqToAlg((r << 4) | f)));

    const wHasNbr = (f > 0 && wFiles[f - 1].length > 0) || (f < 7 && wFiles[f + 1].length > 0);
    if (wFiles[f].length > 0 && !wHasNbr) wFiles[f].forEach(r => isolatedSquares.push(sqToAlg((r << 4) | f)));

    const bHasNbr = (f > 0 && bFiles[f - 1].length > 0) || (f < 7 && bFiles[f + 1].length > 0);
    if (bFiles[f].length > 0 && !bHasNbr) bFiles[f].forEach(r => isolatedSquares.push(sqToAlg((r << 4) | f)));
  }

  if (doubledSquares.length > 0) {
    patterns.push({
      id: 'pos-doubled-pawns',
      category: 'positional',
      severity: 'info',
      color: 'both',
      title: 'Doubled Pawns',
      description: `Stacked pawns on ${doubledSquares.join(', ')} create structural targets or open adjacent files.`,
      squares: doubledSquares,
      arrows: []
    });
  }
  if (isolatedSquares.length > 0) {
    patterns.push({
      id: 'pos-isolated-pawns',
      category: 'positional',
      severity: 'info',
      color: 'both',
      title: 'Isolated Pawns',
      description: `Pawns without friendly neighbors on ${isolatedSquares.join(', ')} require piece defense.`,
      squares: isolatedSquares,
      arrows: []
    });
  }

  // Sort by severity priority
  const order = { critical: 0, high: 1, medium: 2, info: 3 };
  patterns.sort((a, b) => order[a.severity] - order[b.severity]);
  return patterns;
}
