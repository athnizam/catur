import {
  EMPTY, WHITE, BLACK, PIECE_MASK,
  PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING,
  WP, BP,
  MG_VALUE, EG_VALUE, PHASE_WEIGHTS, MG_PST, EG_PST,
  sqTo64
} from './constants.js';

const FILE_MASKS = [0, 1, 2, 3, 4, 5, 6, 7];

// Returns static evaluation from side-to-move's perspective in centipawns
export function evaluate(boardObj) {
  const board = boardObj.board;
  let mgWhite = 0, egWhite = 0;
  let mgBlack = 0, egBlack = 0;
  let phase = 0;

  let wBishops = 0, bBishops = 0;

  // Pawn counts per file and min/max advancement rank for passed/isolated checks
  const wPawnsOnFile = new Int8Array(8);
  const bPawnsOnFile = new Int8Array(8);
  // Most advanced (smallest rank for White, largest rank for Black) and least advanced
  const wMostAdv = new Int8Array(8).fill(8);
  const wLeastAdv = new Int8Array(8).fill(-1);
  const bMostAdv = new Int8Array(8).fill(-1);
  const bLeastAdv = new Int8Array(8).fill(8);

  const wPawns = [];
  const bPawns = [];
  const wRooks = [];
  const bRooks = [];
  const wKnights = [];
  const bKnights = [];

  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = (r << 4) | f;
      const p = board[sq];
      if (p === EMPTY) continue;

      const type = p & PIECE_MASK;
      const isWhite = (p & WHITE) !== 0;
      const sq64 = (r << 3) | f;

      phase += PHASE_WEIGHTS[type];

      if (isWhite) {
        mgWhite += MG_VALUE[type] + MG_PST[type][sq64];
        egWhite += EG_VALUE[type] + EG_PST[type][sq64];
        if (type === PAWN) {
          wPawnsOnFile[f]++;
          if (r < wMostAdv[f]) wMostAdv[f] = r;
          if (r > wLeastAdv[f]) wLeastAdv[f] = r;
          wPawns.push(sq);
        } else if (type === BISHOP) {
          wBishops++;
        } else if (type === ROOK) {
          wRooks.push(sq);
        } else if (type === KNIGHT) {
          wKnights.push(sq);
        }
      } else {
        // Mirror rank vertically for Black PST lookup (rank 0 <-> rank 7)
        const mirrored64 = ((7 - r) << 3) | f;
        mgBlack += MG_VALUE[type] + MG_PST[type][mirrored64];
        egBlack += EG_VALUE[type] + EG_PST[type][mirrored64];
        if (type === PAWN) {
          bPawnsOnFile[f]++;
          if (r > bMostAdv[f]) bMostAdv[f] = r;
          if (r < bLeastAdv[f]) bLeastAdv[f] = r;
          bPawns.push(sq);
        } else if (type === BISHOP) {
          bBishops++;
        } else if (type === ROOK) {
          bRooks.push(sq);
        } else if (type === KNIGHT) {
          bKnights.push(sq);
        }
      }
    }
  }

  // Bishop pair bonus
  if (wBishops >= 2) { mgWhite += 32; egWhite += 48; }
  if (bBishops >= 2) { mgBlack += 32; egBlack += 48; }

  // Pawn structure evaluation
  for (let f = 0; f < 8; f++) {
    if (wPawnsOnFile[f] > 1) {
      const extra = wPawnsOnFile[f] - 1;
      mgWhite -= extra * 12;
      egWhite -= extra * 18;
    }
    if (bPawnsOnFile[f] > 1) {
      const extra = bPawnsOnFile[f] - 1;
      mgBlack -= extra * 12;
      egBlack -= extra * 18;
    }
  }

  const passedBonusEg = [0, 120, 85, 55, 34, 20, 12, 0]; // indexed by rank (1 = rank 7, near promotion)
  const passedBonusMg = [0, 65, 45, 28, 16, 8, 4, 0];

  for (let i = 0; i < wPawns.length; i++) {
    const sq = wPawns[i];
    const r = sq >> 4;
    const f = sq & 7;
    const hasLeft = f > 0 && wPawnsOnFile[f - 1] > 0;
    const hasRight = f < 7 && wPawnsOnFile[f + 1] > 0;
    if (!hasLeft && !hasRight) {
      mgWhite -= 14;
      egWhite -= 12;
    }

    // Passed check: no black pawn on f-1, f, f+1 with rank < r (remember rank 0 is black back rank)
    let blockedByEnemyPawn = false;
    for (let df = -1; df <= 1; df++) {
      const nf = f + df;
      if (nf >= 0 && nf <= 7 && bLeastAdv[nf] < r) {
        blockedByEnemyPawn = true;
        break;
      }
    }
    if (!blockedByEnemyPawn) {
      mgWhite += passedBonusMg[r];
      egWhite += passedBonusEg[r];
      // Connected/protected passed pawn bonus
      if ((f > 0 && board[sq + 15] === WP) || (f < 7 && board[sq + 17] === WP)) {
        mgWhite += 12;
        egWhite += 20;
      }
    }
  }

  for (let i = 0; i < bPawns.length; i++) {
    const sq = bPawns[i];
    const r = sq >> 4;
    const f = sq & 7;
    const hasLeft = f > 0 && bPawnsOnFile[f - 1] > 0;
    const hasRight = f < 7 && bPawnsOnFile[f + 1] > 0;
    if (!hasLeft && !hasRight) {
      mgBlack -= 14;
      egBlack -= 12;
    }

    // Passed check for Black: no white pawn on f-1, f, f+1 with rank > r
    let blockedByEnemyPawn = false;
    for (let df = -1; df <= 1; df++) {
      const nf = f + df;
      if (nf >= 0 && nf <= 7 && wMostAdv[nf] > r) {
        blockedByEnemyPawn = true;
        break;
      }
    }
    if (!blockedByEnemyPawn) {
      const distRank = 7 - r;
      mgBlack += passedBonusMg[distRank];
      egBlack += passedBonusEg[distRank];
      if ((f > 0 && board[sq - 17] === BP) || (f < 7 && board[sq - 15] === BP)) {
        mgBlack += 12;
        egBlack += 20;
      }
    }
  }

  // Rooks on open / semi-open files and 7th rank
  for (let i = 0; i < wRooks.length; i++) {
    const sq = wRooks[i];
    const r = sq >> 4;
    const f = sq & 7;
    if (wPawnsOnFile[f] === 0) {
      if (bPawnsOnFile[f] === 0) { mgWhite += 24; egWhite += 16; }
      else { mgWhite += 12; egWhite += 8; }
    }
    if (r === 1) { mgWhite += 18; egWhite += 26; }
  }
  for (let i = 0; i < bRooks.length; i++) {
    const sq = bRooks[i];
    const r = sq >> 4;
    const f = sq & 7;
    if (bPawnsOnFile[f] === 0) {
      if (wPawnsOnFile[f] === 0) { mgBlack += 24; egBlack += 16; }
      else { mgBlack += 12; egBlack += 8; }
    }
    if (r === 6) { mgBlack += 18; egBlack += 26; }
  }

  // Knight outposts (ranks 4..6 for White => r = 2, 3, 4; protected by WP, not attackable by BP)
  for (let i = 0; i < wKnights.length; i++) {
    const sq = wKnights[i];
    const r = sq >> 4;
    const f = sq & 7;
    if (r >= 2 && r <= 4) {
      const supported = (f > 0 && board[sq + 15] === WP) || (f < 7 && board[sq + 17] === WP);
      if (supported) {
        const enemyCanAttack = (f > 0 && bLeastAdv[f - 1] < r) || (f < 7 && bLeastAdv[f + 1] < r);
        if (!enemyCanAttack) { mgWhite += 22; egWhite += 14; }
      }
    }
  }
  for (let i = 0; i < bKnights.length; i++) {
    const sq = bKnights[i];
    const r = sq >> 4;
    const f = sq & 7;
    if (r >= 3 && r <= 5) {
      const supported = (f > 0 && board[sq - 17] === BP) || (f < 7 && board[sq - 15] === BP);
      if (supported) {
        const enemyCanAttack = (f > 0 && wMostAdv[f - 1] > r) || (f < 7 && wMostAdv[f + 1] > r);
        if (!enemyCanAttack) { mgBlack += 22; egBlack += 14; }
      }
    }
  }

  // King safety: Pawn shield in midgame
  const wKing = boardObj.kingSq[WHITE];
  if (wKing !== -1) {
    const wkR = wKing >> 4;
    const wkF = wKing & 7;
    if (wkR >= 6) {
      for (let df = -1; df <= 1; df++) {
        const nf = wkF + df;
        if (nf < 0 || nf > 7) continue;
        if (board[(6 << 4) | nf] === WP) mgWhite += 12;
        else if (board[(5 << 4) | nf] === WP) mgWhite += 6;
        else if (wPawnsOnFile[nf] === 0) mgWhite -= 18;
      }
    }
  }
  const bKing = boardObj.kingSq[BLACK];
  if (bKing !== -1) {
    const bkR = bKing >> 4;
    const bkF = bKing & 7;
    if (bkR <= 1) {
      for (let df = -1; df <= 1; df++) {
        const nf = bkF + df;
        if (nf < 0 || nf > 7) continue;
        if (board[(1 << 4) | nf] === BP) mgBlack += 12;
        else if (board[(2 << 4) | nf] === BP) mgBlack += 6;
        else if (bPawnsOnFile[nf] === 0) mgBlack -= 18;
      }
    }
  }

  // Endgame mop-up: push losing lone king to edge and bring winning king closer
  if (phase <= 6 && wKing !== -1 && bKing !== -1) {
    const matDiff = egWhite - egBlack;
    if (Math.abs(matDiff) > 250) {
      const wkR = wKing >> 4, wkF = wKing & 7;
      const bkR = bKing >> 4, bkF = bKing & 7;
      const distKings = Math.abs(wkR - bkR) + Math.abs(wkF - bkF);
      if (matDiff > 0) {
        const bkEdge = Math.max(3 - bkR, bkR - 4, 3 - bkF, bkF - 4);
        egWhite += bkEdge * 12 + (14 - distKings) * 6;
      } else {
        const wkEdge = Math.max(3 - wkR, wkR - 4, 3 - wkF, wkF - 4);
        egBlack += wkEdge * 12 + (14 - distKings) * 6;
      }
    }
  }

  const mgPhase = Math.min(phase, 24);
  const egPhase = 24 - mgPhase;
  const mgEval = mgWhite - mgBlack;
  const egEval = egWhite - egBlack;

  // Tempo bonus (+10 cp for side to move)
  let score = Math.trunc((mgEval * mgPhase + egEval * egPhase) / 24);
  if (boardObj.turn === WHITE) {
    return score + 10;
  } else {
    return -score + 10;
  }
}

export function evaluateWhitePerspective(boardObj) {
  const s = evaluate(boardObj);
  return boardObj.turn === WHITE ? s : -s;
}
