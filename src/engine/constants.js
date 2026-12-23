// Core 0x88 board constants, piece encodings, Zobrist hashing tables, and PeSTO Piece-Square Tables

export const EMPTY = 0;

export const WHITE = 8;
export const BLACK = 16;
export const COLOR_MASK = 24;
export const PIECE_MASK = 7;

export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;

export const WP = WHITE | PAWN;     // 9
export const WN = WHITE | KNIGHT;   // 10
export const WB = WHITE | BISHOP;   // 11
export const WR = WHITE | ROOK;     // 12
export const WQ = WHITE | QUEEN;    // 13
export const WK = WHITE | KING;     // 14

export const BP = BLACK | PAWN;     // 17
export const BN = BLACK | KNIGHT;   // 18
export const BB = BLACK | BISHOP;   // 19
export const BR = BLACK | ROOK;     // 20
export const BQ = BLACK | QUEEN;    // 21
export const BK = BLACK | KING;     // 22

export const CASTLE_WK = 1;
export const CASTLE_WQ = 2;
export const CASTLE_BK = 4;
export const CASTLE_BQ = 8;

export const FLAG_EP = 1;
export const FLAG_CASTLE = 2;
export const FLAG_DOUBLE_PAWN = 4;

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const PIECE_TO_CHAR = {
  [WP]: 'P', [WN]: 'N', [WB]: 'B', [WR]: 'R', [WQ]: 'Q', [WK]: 'K',
  [BP]: 'p', [BN]: 'n', [BB]: 'b', [BR]: 'r', [BQ]: 'q', [BK]: 'k'
};

export const CHAR_TO_PIECE = {
  P: WP, N: WN, B: WB, R: WR, Q: WQ, K: WK,
  p: BP, n: BN, b: BB, r: BR, q: BQ, k: BK
};

export const TYPE_TO_SAN = {
  [PAWN]: '',
  [KNIGHT]: 'N',
  [BISHOP]: 'B',
  [ROOK]: 'R',
  [QUEEN]: 'Q',
  [KING]: 'K'
};

export const PROMO_CHAR_TO_TYPE = {
  n: KNIGHT, b: BISHOP, r: ROOK, q: QUEEN,
  N: KNIGHT, B: BISHOP, R: ROOK, Q: QUEEN
};

export const PROMO_TYPE_TO_CHAR = {
  [KNIGHT]: 'n',
  [BISHOP]: 'b',
  [ROOK]: 'r',
  [QUEEN]: 'q'
};

export const PIECE_NAMES = {
  [PAWN]: 'Pawn',
  [KNIGHT]: 'Knight',
  [BISHOP]: 'Bishop',
  [ROOK]: 'Rook',
  [QUEEN]: 'Queen',
  [KING]: 'King'
};

export const PIECE_KEY = {
  [WP]: 'wP', [WN]: 'wN', [WB]: 'wB', [WR]: 'wR', [WQ]: 'wQ', [WK]: 'wK',
  [BP]: 'bP', [BN]: 'bN', [BB]: 'bB', [BR]: 'bR', [BQ]: 'bQ', [BK]: 'bK'
};

// 0x88 directions (rank 0 = rank 8, rank 7 = rank 1)
export const KNIGHT_OFFSETS = [-33, -31, -18, -14, 14, 18, 31, 33];
export const BISHOP_OFFSETS = [-17, -15, 15, 17];
export const ROOK_OFFSETS = [-16, -1, 1, 16];
export const QUEEN_OFFSETS = [-17, -16, -15, -1, 1, 15, 16, 17];
export const KING_OFFSETS = [-17, -16, -15, -1, 1, 15, 16, 17];

// Coordinate helpers
export function sqFromRF(rank, file) {
  return (rank << 4) | file;
}

export function rankOf(sq) {
  return sq >> 4; // 0 = rank 8, 7 = rank 1
}

export function fileOf(sq) {
  return sq & 7; // 0 = a, 7 = h
}

export function isValidSq(sq) {
  return (sq & 0x88) === 0;
}

export function sqTo64(sq) {
  return ((sq >> 4) << 3) | (sq & 7);
}

export function sqFrom64(sq64) {
  return ((sq64 & ~7) << 1) | (sq64 & 7);
}

export function algToSq(alg) {
  if (!alg || alg.length < 2) return -1;
  const f = alg.charCodeAt(0) - 97;
  const r = 8 - (alg.charCodeAt(1) - 48);
  if (f < 0 || f > 7 || r < 0 || r > 7) return -1;
  return (r << 4) | f;
}

export function sqToAlg(sq) {
  if ((sq & 0x88) !== 0) return '-';
  return String.fromCharCode(97 + (sq & 7)) + String(8 - (sq >> 4));
}

export function squareColor(sq) {
  // 0 = light square (a8 is rank 0, file 0 -> light), 1 = dark square
  return ((sq >> 4) + (sq & 7)) & 1;
}

// Move packing (fits inside 30 bits, positive SMI)
// bits 0..6: from (0..119)
// bits 7..13: to (0..119)
// bits 14..18: piece (9..22)
// bits 19..23: captured (0 or 9..22)
// bits 24..26: promo (0 or 2..5)
// bits 27..29: flags (EP=1, CASTLE=2, DOUBLE_PAWN=4)
export function packMove(from, to, piece, captured = 0, promo = 0, flags = 0) {
  return (
    from |
    (to << 7) |
    (piece << 14) |
    (captured << 19) |
    (promo << 24) |
    (flags << 27)
  );
}

export function moveFrom(m) { return m & 0x7f; }
export function moveTo(m) { return (m >>> 7) & 0x7f; }
export function movePiece(m) { return (m >>> 14) & 0x1f; }
export function moveCaptured(m) { return (m >>> 19) & 0x1f; }
export function movePromo(m) { return (m >>> 24) & 0x7; }
export function moveFlags(m) { return (m >>> 27) & 0x7; }

export function moveToUci(m) {
  const promo = movePromo(m);
  return sqToAlg(moveFrom(m)) + sqToAlg(moveTo(m)) + (promo ? PROMO_TYPE_TO_CHAR[promo] : '');
}

// Deterministic SplitMix32 PRNG for Zobrist hashing
function createSeededRng(seed) {
  let s = seed >>> 0;
  return function nextUint32() {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    return (z ^ (z >>> 16)) >>> 0;
  };
}

const rng = createSeededRng(0x2026c470);

// Zobrist tables: pieceIndex (0..23) * 64 squares, split into Hi/Lo 32-bit ints
export const ZOBRIST_PIECE_HI = new Uint32Array(24 * 64);
export const ZOBRIST_PIECE_LO = new Uint32Array(24 * 64);
for (let i = 0; i < 24 * 64; i++) {
  ZOBRIST_PIECE_HI[i] = rng();
  ZOBRIST_PIECE_LO[i] = rng();
}

export const ZOBRIST_SIDE_HI = rng();
export const ZOBRIST_SIDE_LO = rng();

export const ZOBRIST_CASTLE_HI = new Uint32Array(16);
export const ZOBRIST_CASTLE_LO = new Uint32Array(16);
for (let i = 0; i < 16; i++) {
  ZOBRIST_CASTLE_HI[i] = rng();
  ZOBRIST_CASTLE_LO[i] = rng();
}

export const ZOBRIST_EP_FILE_HI = new Uint32Array(8);
export const ZOBRIST_EP_FILE_LO = new Uint32Array(8);
for (let i = 0; i < 8; i++) {
  ZOBRIST_EP_FILE_HI[i] = rng();
  ZOBRIST_EP_FILE_LO[i] = rng();
}

// PeSTO material & piece-square values (from White perspective, index 0 = a8 .. 63 = h1)
export const MG_VALUE = [0, 82, 337, 365, 477, 1025, 20000];
export const EG_VALUE = [0, 94, 281, 297, 512, 936, 20000];
export const PHASE_WEIGHTS = [0, 0, 1, 1, 2, 4, 0]; // Max phase = 24

// Standard material values for UI material diff & MVV-LVA
export const SIMPLE_VALUE = [0, 100, 320, 330, 500, 900, 20000];

export const MG_PST = {
  [PAWN]: [
      0,   0,   0,   0,   0,   0,   0,   0,
     98, 134,  61,  95,  68, 126,  34, -11,
     -6,   7,  26,  31,  65,  56,  25, -20,
    -14,  13,   6,  21,  23,  12,  17, -23,
    -27,  -2,  -5,  12,  17,   6,  10, -25,
    -26,  -4,  -4, -10,   3,   3,  33, -12,
    -35,  -1, -20, -23, -15,  24,  38, -22,
      0,   0,   0,   0,   0,   0,   0,   0
  ],
  [KNIGHT]: [
    -167, -89, -34, -49,  61, -97, -15, -107,
     -73, -41,  72,  36,  23,  62,   7,  -17,
     -47,  60,  37,  65,  84, 129,  73,   44,
      -9,  17,  19,  53,  37,  69,  18,   22,
     -13,   4,  16,  13,  28,  19,  21,   -8,
     -23,  -9,  12,  10,  19,  17,  25,  -16,
     -29, -53, -12,  -3,  -1,  18, -14,  -19,
    -105, -21, -58, -33, -17, -28, -19,  -23
  ],
  [BISHOP]: [
    -29,   4, -82, -37, -25, -42,   7,  -8,
    -26,  16, -18, -13,  30,  59,  18, -47,
    -16,  37,  43,  40,  35,  50,  37,  -2,
     -4,   5,  19,  50,  37,  37,   7,  -2,
     -6,  13,  13,  26,  34,  12,  10,   4,
      0,  15,  15,  15,  14,  27,  18,  10,
      4,  15,  16,   0,   7,  21,  33,   1,
    -33,  -3, -14, -21, -13, -12, -39, -21
  ],
  [ROOK]: [
     32,  42,  32,  51,  63,   9,  31,  43,
     27,  32,  58,  62,  80,  67,  26,  44,
     -5,  19,  26,  36,  17,  45,  61,  16,
    -24, -11,   7,  26,  24,  35,  -8, -20,
    -36, -26, -12,  -1,   9,  -7,   6, -23,
    -45, -25, -16, -17,   3,   0,  -5, -33,
    -44, -16, -20,  -9,  -1,  11,  -6, -71,
    -19, -13,   1,  17,  16,   7, -37, -26
  ],
  [QUEEN]: [
    -28,   0,  29,  12,  59,  44,  43,  45,
    -24, -39,  -5,   1, -16,  57,  28,  54,
    -13, -17,   7,   8,  29,  56,  47,  57,
    -27, -27, -16, -16,  -1,  17,  -2,   1,
     -9, -26,  -9, -10,  -2,  -4,   3,  -3,
    -14,   2, -11,  -2,  -5,   2,  14,   5,
    -35,  -8,  11,   2,   8,  15,  -3,   1,
     -1, -18,  -9,  10, -15, -25, -31, -50
  ],
  [KING]: [
    -65,  23,  16, -15, -56, -34,   2,  13,
     29,  -1, -20,  -7,  -8,  -4, -38, -29,
     -9,  24,   2, -16, -20,   6,  22, -22,
    -17, -20, -12, -27, -30, -25, -14, -36,
    -49,  -1, -27, -39, -46, -44, -33, -51,
    -14, -14, -22, -46, -44, -30, -15, -27,
      1,   7,  -8, -64, -43, -16,   9,   8,
    -15,  36,  12, -54,   8, -28,  24,  14
  ]
};

export const EG_PST = {
  [PAWN]: [
      0,   0,   0,   0,   0,   0,   0,   0,
    178, 173, 158, 134, 147, 132, 165, 187,
     94, 100,  85,  67,  56,  53,  82,  84,
     32,  24,  13,   5,  -2,   4,  17,  17,
     13,   9,  -3,  -7,  -7,  -8,   3,  -1,
      4,   7,  -6,   1,   0,  -5,  -1,  -8,
     13,   8,   8,  10,  13,   0,   2,  -7,
      0,   0,   0,   0,   0,   0,   0,   0
  ],
  [KNIGHT]: [
    -58, -38, -13, -28, -31, -27, -63, -99,
    -25,  -8, -25,  -2,  -9, -25, -24, -52,
    -24, -20,  10,   9,  -1,  -9, -19, -41,
    -17,   3,  22,  22,  22,  11,   8, -18,
    -18,  -6,  16,  25,  16,  17,   4, -18,
    -23,  -3,  -1,  15,  10,  -3, -20, -22,
    -42, -20, -10,  -5,  -2, -20, -23, -44,
    -29, -51, -23, -15, -22, -18, -50, -64
  ],
  [BISHOP]: [
    -14, -21, -11,  -8,  -7,  -9, -17, -24,
     -8,  -4,   7, -12,  -3, -13,  -4, -14,
      2,  -8,   0,  -1,  -2,   6,   0,   4,
     -3,   9,  12,   9,  14,  10,   3,   2,
     -6,   3,  13,  19,   7,  10,  -3,  -9,
    -12,  -3,   8,  10,  13,   3,  -7, -15,
    -14, -18,  -7,  -1,   4,  -9, -15, -27,
    -23,  -9, -23,  -5,  -9, -16,  -5, -17
  ],
  [ROOK]: [
     13,  10,  18,  15,  12,  12,   8,   5,
     11,  13,  13,  11,  -3,   3,   8,   3,
      7,   7,   7,   5,   4,  -3,  -5,  -3,
      4,   3,  13,   1,   2,   1,  -1,   2,
      3,   5,   8,   4,  -5,  -6,  -8, -11,
     -4,   0,  -5,  -1,  -7, -12,  -8, -16,
     -6,  -6,   0,   2,  -9,  -9, -11,  -3,
     -9,   2,   3,  -1,  -5, -13,   4, -20
  ],
  [QUEEN]: [
     -9,  22,  22,  27,  27,  19,  10,  20,
    -17,  20,  32,  41,  58,  25,  30,   0,
    -20,   6,   9,  49,  47,  35,  19,   9,
      3,  22,  24,  45,  57,  40,  57,  36,
    -18,  28,  19,  47,  31,  34,  39,  23,
    -16, -27,  15,   6,   9,  17,  10,   5,
    -22, -23, -30, -16, -16, -23, -36, -32,
    -33, -28, -22, -43,  -5, -32, -20, -41
  ],
  [KING]: [
    -74, -35, -18, -18, -11,  15,   4, -17,
    -12,  17,  14,  17,  17,  38,  23,  11,
     10,  17,  23,  15,  20,  45,  44,  13,
     -8,  22,  24,  27,  26,  33,  26,   3,
    -18,  -4,  21,  24,  27,  23,   9, -11,
    -19,  -3,  11,  21,  23,  16,   7,  -9,
    -27, -11,   4,  13,  14,   4,  -5, -17,
    -53, -34, -21, -11, -28, -14, -24, -43
  ]
};
