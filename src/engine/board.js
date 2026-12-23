import {
  EMPTY, WHITE, BLACK, COLOR_MASK, PIECE_MASK,
  PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING,
  WP, WN, WB, WR, WQ, WK,
  BP, BN, BB, BR, BQ, BK,
  CASTLE_WK, CASTLE_WQ, CASTLE_BK, CASTLE_BQ,
  FLAG_EP, FLAG_CASTLE, FLAG_DOUBLE_PAWN,
  START_FEN, PIECE_TO_CHAR, CHAR_TO_PIECE, TYPE_TO_SAN,
  PROMO_CHAR_TO_TYPE, PROMO_TYPE_TO_CHAR, SIMPLE_VALUE,
  KNIGHT_OFFSETS, BISHOP_OFFSETS, ROOK_OFFSETS, KING_OFFSETS,
  ZOBRIST_PIECE_HI, ZOBRIST_PIECE_LO, ZOBRIST_SIDE_HI, ZOBRIST_SIDE_LO,
  ZOBRIST_CASTLE_HI, ZOBRIST_CASTLE_LO, ZOBRIST_EP_FILE_HI, ZOBRIST_EP_FILE_LO,
  sqTo64, sqToAlg, algToSq, rankOf, fileOf, squareColor,
  packMove, moveFrom, moveTo, movePiece, moveCaptured, movePromo, moveFlags, moveToUci
} from './constants.js';

const CASTLING_MASK = new Uint8Array(128);
CASTLING_MASK.fill(15);
CASTLING_MASK[0x00] = 15 ^ CASTLE_BQ; // a8
CASTLING_MASK[0x04] = 15 ^ (CASTLE_BK | CASTLE_BQ); // e8
CASTLING_MASK[0x07] = 15 ^ CASTLE_BK; // h8
CASTLING_MASK[0x70] = 15 ^ CASTLE_WQ; // a1
CASTLING_MASK[0x74] = 15 ^ (CASTLE_WK | CASTLE_WQ); // e1
CASTLING_MASK[0x77] = 15 ^ CASTLE_WK; // h1

export class ChessBoard {
  constructor(fen = START_FEN) {
    this.board = new Uint8Array(128);
    this.turn = WHITE;
    this.castling = 0;
    this.epSquare = -1;
    this.halfmoveClock = 0;
    this.fullmoveNumber = 1;
    this.kingSq = { [WHITE]: -1, [BLACK]: -1 };
    this.hashHi = 0;
    this.hashLo = 0;
    this.undoStack = [];
    this.loadFEN(fen);
  }

  clone() {
    const copy = Object.create(ChessBoard.prototype);
    copy.board = new Uint8Array(this.board);
    copy.turn = this.turn;
    copy.castling = this.castling;
    copy.epSquare = this.epSquare;
    copy.halfmoveClock = this.halfmoveClock;
    copy.fullmoveNumber = this.fullmoveNumber;
    copy.kingSq = { [WHITE]: this.kingSq[WHITE], [BLACK]: this.kingSq[BLACK] };
    copy.hashHi = this.hashHi;
    copy.hashLo = this.hashLo;
    copy.undoStack = [];
    return copy;
  }

  loadFEN(fen) {
    if (typeof fen !== 'string') throw new Error('Invalid FEN: expected a string');
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 4 || parts.length > 6 || !parts[0]) {
      throw new Error(`Invalid FEN: "${fen}"`);
    }

    const rows = parts[0].split('/');
    if (rows.length !== 8) {
      throw new Error(`Invalid FEN rank count in "${fen}"`);
    }

    // Parse into temporary state so a rejected FEN never partially mutates this board.
    const nextBoard = new Uint8Array(128);
    const nextKings = { [WHITE]: -1, [BLACK]: -1 };
    let whiteKings = 0;
    let blackKings = 0;

    for (let r = 0; r < 8; r++) {
      let f = 0;
      for (const ch of rows[r]) {
        if (ch >= '1' && ch <= '8') {
          f += Number(ch);
          if (f > 8) throw new Error(`Invalid FEN rank width in "${fen}"`);
          continue;
        }
        const piece = CHAR_TO_PIECE[ch];
        if (!piece || f >= 8) {
          throw new Error(`Invalid FEN piece/square "${ch}" in "${fen}"`);
        }
        const type = piece & PIECE_MASK;
        if (type === PAWN && (r === 0 || r === 7)) {
          throw new Error(`Invalid FEN pawn rank in "${fen}"`);
        }
        const sq = (r << 4) | f;
        nextBoard[sq] = piece;
        if (type === KING) {
          nextKings[piece & COLOR_MASK] = sq;
          if (piece & WHITE) whiteKings++;
          else blackKings++;
        }
        f++;
      }
      if (f !== 8) throw new Error(`Invalid FEN rank width in "${fen}"`);
    }

    if (whiteKings !== 1 || blackKings !== 1) {
      throw new Error(`Invalid FEN: position must contain exactly one king of each color ("${fen}")`);
    }

    if (parts[1] !== 'w' && parts[1] !== 'b') {
      throw new Error(`Invalid FEN active color in "${fen}"`);
    }
    const nextTurn = parts[1] === 'b' ? BLACK : WHITE;

    let nextCastling = 0;
    if (parts[2] !== '-') {
      if (!/^[KQkq]+$/.test(parts[2]) || new Set(parts[2]).size !== parts[2].length) {
        throw new Error(`Invalid FEN castling field in "${fen}"`);
      }
      for (const ch of parts[2]) {
        if (ch === 'K') nextCastling |= CASTLE_WK;
        else if (ch === 'Q') nextCastling |= CASTLE_WQ;
        else if (ch === 'k') nextCastling |= CASTLE_BK;
        else if (ch === 'q') nextCastling |= CASTLE_BQ;
      }
    }

    const nextEpSquare = parts[3] === '-' ? -1 : algToSq(parts[3]);
    if (parts[3] !== '-') {
      const expectedRank = nextTurn === WHITE ? 2 : 5;
      if (!Number.isInteger(nextEpSquare) || nextEpSquare < 0 ||
          rankOf(nextEpSquare) !== expectedRank || nextBoard[nextEpSquare] !== EMPTY) {
        throw new Error(`Invalid FEN en-passant square in "${fen}"`);
      }
    }

    const halfmoveClock = parts[4] === undefined ? 0 : Number(parts[4]);
    const fullmoveNumber = parts[5] === undefined ? 1 : Number(parts[5]);
    if (!Number.isSafeInteger(halfmoveClock) || halfmoveClock < 0 ||
        !Number.isSafeInteger(fullmoveNumber) || fullmoveNumber < 1) {
      throw new Error(`Invalid FEN move counters in "${fen}"`);
    }

    this.board.set(nextBoard);
    this.kingSq = nextKings;
    this.turn = nextTurn;
    this.castling = nextCastling;
    this.epSquare = nextEpSquare;
    this.halfmoveClock = halfmoveClock;
    this.fullmoveNumber = fullmoveNumber;
    this.undoStack.length = 0;
    this._recomputeHash();
  }

  toFEN() {
    let fen = '';
    for (let r = 0; r < 8; r++) {
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.board[(r << 4) | f];
        if (p === EMPTY) {
          empty++;
        } else {
          if (empty > 0) {
            fen += empty;
            empty = 0;
          }
          fen += PIECE_TO_CHAR[p];
        }
      }
      if (empty > 0) fen += empty;
      if (r < 7) fen += '/';
    }

    let cStr = '';
    if (this.castling & CASTLE_WK) cStr += 'K';
    if (this.castling & CASTLE_WQ) cStr += 'Q';
    if (this.castling & CASTLE_BK) cStr += 'k';
    if (this.castling & CASTLE_BQ) cStr += 'q';
    if (!cStr) cStr = '-';

    const epStr = this.epSquare === -1 ? '-' : sqToAlg(this.epSquare);
    return `${fen} ${this.turn === WHITE ? 'w' : 'b'} ${cStr} ${epStr} ${this.halfmoveClock} ${this.fullmoveNumber}`;
  }

  // Position key ignoring move counters (used for opening book transpositions & repetition)
  getPositionKey() {
    const epUsable = this._hasLegalEnPassantCapture() ? sqToAlg(this.epSquare) : '-';
    let boardStr = '';
    for (let r = 0; r < 8; r++) {
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.board[(r << 4) | f];
        if (p === EMPTY) empty++;
        else {
          if (empty > 0) { boardStr += empty; empty = 0; }
          boardStr += PIECE_TO_CHAR[p];
        }
      }
      if (empty > 0) boardStr += empty;
      if (r < 7) boardStr += '/';
    }
    let cStr = '';
    if (this.castling & CASTLE_WK) cStr += 'K';
    if (this.castling & CASTLE_WQ) cStr += 'Q';
    if (this.castling & CASTLE_BK) cStr += 'k';
    if (this.castling & CASTLE_BQ) cStr += 'q';
    return `${boardStr} ${this.turn === WHITE ? 'w' : 'b'} ${cStr || '-'} ${epUsable}`;
  }

  getHashKeyBigInt() {
    return (BigInt(this.hashHi >>> 0) << 32n) | BigInt(this.hashLo >>> 0);
  }

  _recomputeHash() {
    let hi = 0;
    let lo = 0;
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const sq = (r << 4) | f;
        const p = this.board[sq];
        if (p !== EMPTY) {
          const idx = p * 64 + ((r << 3) | f);
          hi = (hi ^ ZOBRIST_PIECE_HI[idx]) >>> 0;
          lo = (lo ^ ZOBRIST_PIECE_LO[idx]) >>> 0;
        }
      }
    }
    if (this.turn === BLACK) {
      hi = (hi ^ ZOBRIST_SIDE_HI) >>> 0;
      lo = (lo ^ ZOBRIST_SIDE_LO) >>> 0;
    }
    hi = (hi ^ ZOBRIST_CASTLE_HI[this.castling]) >>> 0;
    lo = (lo ^ ZOBRIST_CASTLE_LO[this.castling]) >>> 0;
    if (this.epSquare !== -1) {
      const f = this.epSquare & 7;
      hi = (hi ^ ZOBRIST_EP_FILE_HI[f]) >>> 0;
      lo = (lo ^ ZOBRIST_EP_FILE_LO[f]) >>> 0;
    }
    this.hashHi = hi;
    this.hashLo = lo;
  }

  _togglePieceHash(piece, sq) {
    const idx = piece * 64 + sqTo64(sq);
    this.hashHi = (this.hashHi ^ ZOBRIST_PIECE_HI[idx]) >>> 0;
    this.hashLo = (this.hashLo ^ ZOBRIST_PIECE_LO[idx]) >>> 0;
  }

  isSquareAttacked(sq, byColor) {
    const board = this.board;

    // Pawns
    if (byColor === WHITE) {
      const s1 = sq + 15;
      if ((s1 & 0x88) === 0 && board[s1] === WP) return true;
      const s2 = sq + 17;
      if ((s2 & 0x88) === 0 && board[s2] === WP) return true;
    } else {
      const s1 = sq - 15;
      if ((s1 & 0x88) === 0 && board[s1] === BP) return true;
      const s2 = sq - 17;
      if ((s2 & 0x88) === 0 && board[s2] === BP) return true;
    }

    // Knights
    const enemyKnight = byColor | KNIGHT;
    for (let i = 0; i < 8; i++) {
      const target = sq + KNIGHT_OFFSETS[i];
      if ((target & 0x88) === 0 && board[target] === enemyKnight) return true;
    }

    // Kings
    const enemyKing = byColor | KING;
    for (let i = 0; i < 8; i++) {
      const target = sq + KING_OFFSETS[i];
      if ((target & 0x88) === 0 && board[target] === enemyKing) return true;
    }

    // Diagonal sliders (Bishop / Queen)
    const enemyBishop = byColor | BISHOP;
    const enemyQueen = byColor | QUEEN;
    for (let i = 0; i < 4; i++) {
      const dir = BISHOP_OFFSETS[i];
      let target = sq + dir;
      while ((target & 0x88) === 0) {
        const p = board[target];
        if (p !== EMPTY) {
          if (p === enemyBishop || p === enemyQueen) return true;
          break;
        }
        target += dir;
      }
    }

    // Orthogonal sliders (Rook / Queen)
    const enemyRook = byColor | ROOK;
    for (let i = 0; i < 4; i++) {
      const dir = ROOK_OFFSETS[i];
      let target = sq + dir;
      while ((target & 0x88) === 0) {
        const p = board[target];
        if (p !== EMPTY) {
          if (p === enemyRook || p === enemyQueen) return true;
          break;
        }
        target += dir;
      }
    }

    return false;
  }

  inCheck(color = this.turn) {
    const kSq = this.kingSq[color];
    if (kSq === -1) return false;
    return this.isSquareAttacked(kSq, color ^ COLOR_MASK);
  }

  generatePseudoMoves(capturesOnly = false) {
    const moves = [];
    const board = this.board;
    const us = this.turn;
    const them = us ^ COLOR_MASK;
    const pawnDir = us === WHITE ? -16 : 16;
    const startRank = us === WHITE ? 6 : 1;
    const promoRank = us === WHITE ? 0 : 7;
    const captureOffsets = us === WHITE ? [-17, -15] : [15, 17];

    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const sq = (r << 4) | f;
        const p = board[sq];
        if ((p & us) === 0) continue;
        const type = p & PIECE_MASK;

        if (type === PAWN) {
          // Captures
          for (let i = 0; i < 2; i++) {
            const to = sq + captureOffsets[i];
            if ((to & 0x88) !== 0) continue;
            const target = board[to];
            if (target & them) {
              if ((to >> 4) === promoRank) {
                moves.push(
                  packMove(sq, to, p, target, QUEEN),
                  packMove(sq, to, p, target, ROOK),
                  packMove(sq, to, p, target, BISHOP),
                  packMove(sq, to, p, target, KNIGHT)
                );
              } else {
                moves.push(packMove(sq, to, p, target));
              }
            } else if (to === this.epSquare) {
              const epVictim = them | PAWN;
              moves.push(packMove(sq, to, p, epVictim, 0, FLAG_EP));
            }
          }

          // Pushes
          const oneStep = sq + pawnDir;
          if ((oneStep & 0x88) === 0 && board[oneStep] === EMPTY) {
            if ((oneStep >> 4) === promoRank) {
              moves.push(
                packMove(sq, oneStep, p, 0, QUEEN),
                packMove(sq, oneStep, p, 0, ROOK),
                packMove(sq, oneStep, p, 0, BISHOP),
                packMove(sq, oneStep, p, 0, KNIGHT)
              );
            } else if (!capturesOnly) {
              moves.push(packMove(sq, oneStep, p));
              if (r === startRank) {
                const twoStep = oneStep + pawnDir;
                if (board[twoStep] === EMPTY) {
                  moves.push(packMove(sq, twoStep, p, 0, 0, FLAG_DOUBLE_PAWN));
                }
              }
            }
          }
        } else if (type === KNIGHT) {
          for (let i = 0; i < 8; i++) {
            const to = sq + KNIGHT_OFFSETS[i];
            if ((to & 0x88) !== 0) continue;
            const target = board[to];
            if (target === EMPTY) {
              if (!capturesOnly) moves.push(packMove(sq, to, p));
            } else if (target & them) {
              moves.push(packMove(sq, to, p, target));
            }
          }
        } else if (type === BISHOP || type === ROOK || type === QUEEN) {
          const dirs = type === BISHOP ? BISHOP_OFFSETS : type === ROOK ? ROOK_OFFSETS : KING_OFFSETS;
          for (let i = 0; i < dirs.length; i++) {
            const dir = dirs[i];
            let to = sq + dir;
            while ((to & 0x88) === 0) {
              const target = board[to];
              if (target === EMPTY) {
                if (!capturesOnly) moves.push(packMove(sq, to, p));
              } else {
                if (target & them) {
                  moves.push(packMove(sq, to, p, target));
                }
                break;
              }
              to += dir;
            }
          }
        } else if (type === KING) {
          for (let i = 0; i < 8; i++) {
            const to = sq + KING_OFFSETS[i];
            if ((to & 0x88) !== 0) continue;
            const target = board[to];
            if (target === EMPTY) {
              if (!capturesOnly) moves.push(packMove(sq, to, p));
            } else if (target & them) {
              moves.push(packMove(sq, to, p, target));
            }
          }

          // Castling
          if (!capturesOnly) {
            if (us === WHITE && sq === 0x74) {
              if ((this.castling & CASTLE_WK) &&
                  board[0x75] === EMPTY && board[0x76] === EMPTY && board[0x77] === WR &&
                  !this.isSquareAttacked(0x74, BLACK) &&
                  !this.isSquareAttacked(0x75, BLACK) &&
                  !this.isSquareAttacked(0x76, BLACK)) {
                moves.push(packMove(0x74, 0x76, WK, 0, 0, FLAG_CASTLE));
              }
              if ((this.castling & CASTLE_WQ) &&
                  board[0x73] === EMPTY && board[0x72] === EMPTY && board[0x71] === EMPTY && board[0x70] === WR &&
                  !this.isSquareAttacked(0x74, BLACK) &&
                  !this.isSquareAttacked(0x73, BLACK) &&
                  !this.isSquareAttacked(0x72, BLACK)) {
                moves.push(packMove(0x74, 0x72, WK, 0, 0, FLAG_CASTLE));
              }
            } else if (us === BLACK && sq === 0x04) {
              if ((this.castling & CASTLE_BK) &&
                  board[0x05] === EMPTY && board[0x06] === EMPTY && board[0x07] === BR &&
                  !this.isSquareAttacked(0x04, WHITE) &&
                  !this.isSquareAttacked(0x05, WHITE) &&
                  !this.isSquareAttacked(0x06, WHITE)) {
                moves.push(packMove(0x04, 0x06, BK, 0, 0, FLAG_CASTLE));
              }
              if ((this.castling & CASTLE_BQ) &&
                  board[0x03] === EMPTY && board[0x02] === EMPTY && board[0x01] === EMPTY && board[0x00] === BR &&
                  !this.isSquareAttacked(0x04, WHITE) &&
                  !this.isSquareAttacked(0x03, WHITE) &&
                  !this.isSquareAttacked(0x02, WHITE)) {
                moves.push(packMove(0x04, 0x02, BK, 0, 0, FLAG_CASTLE));
              }
            }
          }
        }
      }
    }
    return moves;
  }

  generateLegalMoves(capturesOnly = false) {
    const pseudo = this.generatePseudoMoves(capturesOnly);
    const legal = [];
    const us = this.turn;
    for (let i = 0; i < pseudo.length; i++) {
      const m = pseudo[i];
      if (this.makeMove(m)) {
        legal.push(m);
        this.unmakeMove();
      } else {
        // Illegal: king left in check; makeMove already rolled back when returning false
      }
    }
    return legal;
  }

  makeMove(move) {
    const from = moveFrom(move);
    const to = moveTo(move);
    const piece = movePiece(move);
    const captured = moveCaptured(move);
    const promo = movePromo(move);
    const flags = moveFlags(move);

    const us = piece & COLOR_MASK;
    const them = us ^ COLOR_MASK;
    const board = this.board;

    const prevCastling = this.castling;
    const prevEp = this.epSquare;
    const prevHalfmove = this.halfmoveClock;
    const prevHi = this.hashHi;
    const prevLo = this.hashLo;

    // Remove old EP hash & castling hash
    if (prevEp !== -1) {
      const ef = prevEp & 7;
      this.hashHi = (this.hashHi ^ ZOBRIST_EP_FILE_HI[ef]) >>> 0;
      this.hashLo = (this.hashLo ^ ZOBRIST_EP_FILE_LO[ef]) >>> 0;
    }
    this.hashHi = (this.hashHi ^ ZOBRIST_CASTLE_HI[prevCastling]) >>> 0;
    this.hashLo = (this.hashLo ^ ZOBRIST_CASTLE_LO[prevCastling]) >>> 0;

    // Remove moving piece from origin
    board[from] = EMPTY;
    this._togglePieceHash(piece, from);

    // Handle capture
    let capturedSq = to;
    if (flags & FLAG_EP) {
      capturedSq = us === WHITE ? to + 16 : to - 16;
      board[capturedSq] = EMPTY;
      this._togglePieceHash(captured, capturedSq);
    } else if (captured) {
      this._togglePieceHash(captured, to);
    }

    // Place moved or promoted piece
    const placedPiece = promo ? (us | promo) : piece;
    board[to] = placedPiece;
    this._togglePieceHash(placedPiece, to);

    // Update king square if king moved
    if ((piece & PIECE_MASK) === KING) {
      this.kingSq[us] = to;
    }

    // Handle castling rook movement
    if (flags & FLAG_CASTLE) {
      let rookFrom, rookTo;
      if (to === 0x76) { rookFrom = 0x77; rookTo = 0x75; }
      else if (to === 0x72) { rookFrom = 0x70; rookTo = 0x73; }
      else if (to === 0x06) { rookFrom = 0x07; rookTo = 0x05; }
      else { rookFrom = 0x00; rookTo = 0x03; }
      const rookPiece = us | ROOK;
      board[rookFrom] = EMPTY;
      board[rookTo] = rookPiece;
      this._togglePieceHash(rookPiece, rookFrom);
      this._togglePieceHash(rookPiece, rookTo);
    }

    // Verify legality: king cannot be in check after move
    const kSq = this.kingSq[us];
    if (kSq !== -1 && this.isSquareAttacked(kSq, them)) {
      // Roll back fast
      board[from] = piece;
      board[to] = (flags & FLAG_EP) ? EMPTY : captured;
      if (flags & FLAG_EP) board[capturedSq] = captured;
      if ((piece & PIECE_MASK) === KING) this.kingSq[us] = from;
      if (flags & FLAG_CASTLE) {
        let rookFrom, rookTo;
        if (to === 0x76) { rookFrom = 0x77; rookTo = 0x75; }
        else if (to === 0x72) { rookFrom = 0x70; rookTo = 0x73; }
        else if (to === 0x06) { rookFrom = 0x07; rookTo = 0x05; }
        else { rookFrom = 0x00; rookTo = 0x03; }
        board[rookTo] = EMPTY;
        board[rookFrom] = us | ROOK;
      }
      this.hashHi = prevHi;
      this.hashLo = prevLo;
      return false;
    }

    this.undoStack.push({
      move,
      castling: prevCastling,
      epSquare: prevEp,
      halfmoveClock: prevHalfmove,
      hashHi: prevHi,
      hashLo: prevLo,
      capturedSq
    });

    // Update castling rights
    this.castling = prevCastling & CASTLING_MASK[from] & CASTLING_MASK[to];
    this.hashHi = (this.hashHi ^ ZOBRIST_CASTLE_HI[this.castling]) >>> 0;
    this.hashLo = (this.hashLo ^ ZOBRIST_CASTLE_LO[this.castling]) >>> 0;

    // Update en passant square
    if (flags & FLAG_DOUBLE_PAWN) {
      this.epSquare = us === WHITE ? from - 16 : from + 16;
      const ef = this.epSquare & 7;
      this.hashHi = (this.hashHi ^ ZOBRIST_EP_FILE_HI[ef]) >>> 0;
      this.hashLo = (this.hashLo ^ ZOBRIST_EP_FILE_LO[ef]) >>> 0;
    } else {
      this.epSquare = -1;
    }

    // Halfmove & fullmove clocks
    if ((piece & PIECE_MASK) === PAWN || captured !== 0) {
      this.halfmoveClock = 0;
    } else {
      this.halfmoveClock = prevHalfmove + 1;
    }

    if (us === BLACK) {
      this.fullmoveNumber++;
    }

    this.turn = them;
    this.hashHi = (this.hashHi ^ ZOBRIST_SIDE_HI) >>> 0;
    this.hashLo = (this.hashLo ^ ZOBRIST_SIDE_LO) >>> 0;

    return true;
  }

  unmakeMove() {
    const rec = this.undoStack.pop();
    if (!rec) return null;

    const { move, castling, epSquare, halfmoveClock, hashHi, hashLo, capturedSq } = rec;
    const from = moveFrom(move);
    const to = moveTo(move);
    const piece = movePiece(move);
    const captured = moveCaptured(move);
    const flags = moveFlags(move);

    const us = piece & COLOR_MASK;
    const board = this.board;

    this.turn = us;
    if (us === BLACK) {
      this.fullmoveNumber--;
    }
    this.castling = castling;
    this.epSquare = epSquare;
    this.halfmoveClock = halfmoveClock;
    this.hashHi = hashHi;
    this.hashLo = hashLo;

    board[from] = piece;
    if (flags & FLAG_EP) {
      board[to] = EMPTY;
      board[capturedSq] = captured;
    } else {
      board[to] = captured;
    }

    if ((piece & PIECE_MASK) === KING) {
      this.kingSq[us] = from;
    }

    if (flags & FLAG_CASTLE) {
      let rookFrom, rookTo;
      if (to === 0x76) { rookFrom = 0x77; rookTo = 0x75; }
      else if (to === 0x72) { rookFrom = 0x70; rookTo = 0x73; }
      else if (to === 0x06) { rookFrom = 0x07; rookTo = 0x05; }
      else { rookFrom = 0x00; rookTo = 0x03; }
      board[rookTo] = EMPTY;
      board[rookFrom] = us | ROOK;
    }

    return move;
  }

  makeNullMove() {
    const prevEp = this.epSquare;
    const prevHi = this.hashHi;
    const prevLo = this.hashLo;
    if (prevEp !== -1) {
      const ef = prevEp & 7;
      this.hashHi = (this.hashHi ^ ZOBRIST_EP_FILE_HI[ef]) >>> 0;
      this.hashLo = (this.hashLo ^ ZOBRIST_EP_FILE_LO[ef]) >>> 0;
    }
    this.undoStack.push({
      move: 0,
      castling: this.castling,
      epSquare: prevEp,
      halfmoveClock: this.halfmoveClock,
      hashHi: prevHi,
      hashLo: prevLo,
      capturedSq: -1
    });
    this.epSquare = -1;
    this.turn ^= COLOR_MASK;
    this.hashHi = (this.hashHi ^ ZOBRIST_SIDE_HI) >>> 0;
    this.hashLo = (this.hashLo ^ ZOBRIST_SIDE_LO) >>> 0;
  }

  unmakeNullMove() {
    const rec = this.undoStack.pop();
    if (!rec) return;
    this.epSquare = rec.epSquare;
    this.hashHi = rec.hashHi;
    this.hashLo = rec.hashLo;
    this.turn ^= COLOR_MASK;
  }

  _hasLegalEnPassantCapture() {
    if (this.epSquare === -1) return false;
    const us = this.turn;
    const pawn = us | PAWN;
    const offsets = us === WHITE ? [15, 17] : [-15, -17];
    for (const off of offsets) {
      const sq = this.epSquare + off;
      if ((sq & 0x88) === 0 && this.board[sq] === pawn) {
        const move = packMove(sq, this.epSquare, pawn, (us ^ COLOR_MASK) | PAWN, 0, FLAG_EP);
        if (this.makeMove(move)) {
          this.unmakeMove();
          return true;
        }
      }
    }
    return false;
  }

  isInsufficientMaterial() {
    let knights = 0;
    let bishops = 0;
    let bishopColor = -1;

    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const sq = (r << 4) | f;
        const p = this.board[sq];
        if (p === EMPTY) continue;
        const type = p & PIECE_MASK;
        if (type === PAWN || type === ROOK || type === QUEEN) return false;
        if (type === KNIGHT) {
          knights++;
          if (knights > 1 || bishops > 0) return false;
        } else if (type === BISHOP) {
          const sqCol = squareColor(sq);
          if (knights > 0) return false;
          if (bishopColor !== -1 && bishopColor !== sqCol) return false;
          bishopColor = sqCol;
          bishops++;
        }
      }
    }
    return true;
  }

  hasSufficientMatingMaterial(color) {
    let minors = 0;
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const p = this.board[(r << 4) | f];
        if ((p & color) === 0) continue;
        const type = p & PIECE_MASK;
        if (type === PAWN || type === ROOK || type === QUEEN) return true;
        if (type === KNIGHT || type === BISHOP) {
          minors++;
          if (minors >= 2) return true;
        }
      }
    }
    return false;
  }

  hasNonPawnMaterial(color) {
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const p = this.board[(r << 4) | f];
        if ((p & color) === 0) continue;
        const t = p & PIECE_MASK;
        if (t !== PAWN && t !== KING) return true;
      }
    }
    return false;
  }

  moveToSAN(move, legalMoves = null) {
    const from = moveFrom(move);
    const to = moveTo(move);
    const piece = movePiece(move);
    const captured = moveCaptured(move);
    const promo = movePromo(move);
    const flags = moveFlags(move);
    const type = piece & PIECE_MASK;

    let san = '';
    if (flags & FLAG_CASTLE) {
      san = (to & 7) === 6 ? 'O-O' : 'O-O-O';
    } else if (type === PAWN) {
      if (captured) {
        san += String.fromCharCode(97 + (from & 7)) + 'x';
      }
      san += sqToAlg(to);
      if (promo) {
        san += '=' + TYPE_TO_SAN[promo];
      }
    } else {
      san = TYPE_TO_SAN[type];
      const moves = legalMoves || this.generateLegalMoves();
      let sameFile = false;
      let sameRank = false;
      let conflict = false;
      for (let i = 0; i < moves.length; i++) {
        const m = moves[i];
        if (m === move) continue;
        if (movePiece(m) === piece && moveTo(m) === to) {
          conflict = true;
          const mf = moveFrom(m);
          if ((mf & 7) === (from & 7)) sameFile = true;
          if ((mf >> 4) === (from >> 4)) sameRank = true;
        }
      }
      if (conflict) {
        if (!sameFile) {
          san += String.fromCharCode(97 + (from & 7));
        } else if (!sameRank) {
          san += String(8 - (from >> 4));
        } else {
          san += sqToAlg(from);
        }
      }
      if (captured) san += 'x';
      san += sqToAlg(to);
    }

    // Check / Checkmate suffix
    if (this.makeMove(move)) {
      if (this.inCheck()) {
        const replies = this.generateLegalMoves();
        san += replies.length === 0 ? '#' : '+';
      }
      this.unmakeMove();
    }
    return san;
  }

  findMoveBySAN(sanText) {
    const clean = sanText
      .trim()
      .replace(/[+#!?]+$/g, '')
      .replace(/0-0-0/g, 'O-O-O')
      .replace(/0-0/g, 'O-O');

    const legal = this.generateLegalMoves();
    for (const m of legal) {
      const generated = this.moveToSAN(m, legal).replace(/[+#!?]+$/g, '');
      if (generated === clean) return m;
    }

    // Fallback: match relaxed castle/UCI or pawn promo without '='
    const uciMatch = clean.match(/^([a-h][1-8])([a-h][1-8])([nbrqNBRQ])?$/);
    if (uciMatch) {
      const fSq = algToSq(uciMatch[1]);
      const tSq = algToSq(uciMatch[2]);
      const pType = uciMatch[3] ? PROMO_CHAR_TO_TYPE[uciMatch[3]] : 0;
      for (const m of legal) {
        if (moveFrom(m) === fSq && moveTo(m) === tSq && movePromo(m) === pType) return m;
      }
    }

    return 0;
  }

  findMoveByUCI(uci) {
    if (!uci || uci.length < 4) return 0;
    const fSq = algToSq(uci.slice(0, 2));
    const tSq = algToSq(uci.slice(2, 4));
    const pType = uci[4] ? (PROMO_CHAR_TO_TYPE[uci[4]] || 0) : 0;
    const legal = this.generateLegalMoves();
    for (const m of legal) {
      if (moveFrom(m) === fSq && moveTo(m) === tSq && movePromo(m) === pType) {
        return m;
      }
    }
    return 0;
  }

  perft(depth) {
    if (depth === 0) return 1;
    const moves = this.generatePseudoMoves();
    let nodes = 0;
    for (let i = 0; i < moves.length; i++) {
      if (this.makeMove(moves[i])) {
        nodes += depth === 1 ? 1 : this.perft(depth - 1);
        this.unmakeMove();
      }
    }
    return nodes;
  }
}

export function unpackMoveDetails(move, san = '') {
  const from = moveFrom(move);
  const to = moveTo(move);
  const piece = movePiece(move);
  const captured = moveCaptured(move);
  const promo = movePromo(move);
  const flags = moveFlags(move);
  return {
    raw: move,
    from,
    to,
    fromAlg: sqToAlg(from),
    toAlg: sqToAlg(to),
    piece,
    captured,
    promo,
    promoChar: promo ? PROMO_TYPE_TO_CHAR[promo] : '',
    isEnPassant: (flags & FLAG_EP) !== 0,
    isCastle: (flags & FLAG_CASTLE) !== 0,
    isDoublePawn: (flags & FLAG_DOUBLE_PAWN) !== 0,
    san,
    uci: moveToUci(move)
  };
}

// High-level stateful chess game with full history, repetition tracking, PGN import/export, and termination rules
export class ChessGame {
  constructor(initialFen = START_FEN, headers = {}) {
    this.reset(initialFen, headers);
  }

  reset(initialFen = START_FEN, headers = {}) {
    this.initialFen = initialFen;
    this.engine = new ChessBoard(initialFen);
    this.history = []; // Array of move records
    this.positionCounts = new Map();
    const initKey = this.engine.getPositionKey();
    this.positionCounts.set(initKey, 1);

    this.headers = {
      Event: 'Casual Game',
      Site: 'Grandmaster Chess Studio',
      Date: new Date().toISOString().slice(0, 10).replace(/-/g, '.'),
      Round: '-',
      White: 'White',
      Black: 'Black',
      Result: '*',
      ...headers
    };

    if (initialFen !== START_FEN) {
      this.headers.SetUp = '1';
      this.headers.FEN = initialFen;
    }

    this.manualOutcome = null; // { result, reason, winner, message }
  }

  get turn() {
    return this.engine.turn === WHITE ? 'w' : 'b';
  }

  getLegalMoves(fromAlg = null) {
    const legal = this.engine.generateLegalMoves();
    const fromFilter = fromAlg ? algToSq(fromAlg) : -1;
    const out = [];
    for (const m of legal) {
      if (fromFilter !== -1 && moveFrom(m) !== fromFilter) continue;
      out.push(unpackMoveDetails(m, this.engine.moveToSAN(m, legal)));
    }
    return out;
  }

  makeMove(spec) {
    if (this.getStatus().isOver) return null;

    let move = 0;
    const legal = this.engine.generateLegalMoves();

    if (typeof spec === 'number') {
      if (legal.includes(spec)) move = spec;
    } else if (typeof spec === 'string') {
      move = this.engine.findMoveByUCI(spec) || this.engine.findMoveBySAN(spec);
    } else if (spec && typeof spec === 'object') {
      if (spec.raw && legal.includes(spec.raw)) {
        move = spec.raw;
      } else if (spec.san) {
        move = this.engine.findMoveBySAN(spec.san);
      } else if (spec.uci) {
        move = this.engine.findMoveByUCI(spec.uci);
      } else if (spec.from && spec.to) {
        const fSq = typeof spec.from === 'number' ? spec.from : algToSq(spec.from);
        const tSq = typeof spec.to === 'number' ? spec.to : algToSq(spec.to);
        const pType = spec.promo
          ? (typeof spec.promo === 'number' ? spec.promo : (PROMO_CHAR_TO_TYPE[spec.promo] || 0))
          : 0;
        for (const m of legal) {
          if (moveFrom(m) === fSq && moveTo(m) === tSq && movePromo(m) === pType) {
            move = m;
            break;
          }
        }
      }
    }

    if (!move) return null;

    const san = this.engine.moveToSAN(move, legal);
    const fenBefore = this.engine.toFEN();
    const details = unpackMoveDetails(move, san);

    this.engine.makeMove(move);

    const fenAfter = this.engine.toFEN();
    const posKey = this.engine.getPositionKey();
    const count = (this.positionCounts.get(posKey) || 0) + 1;
    this.positionCounts.set(posKey, count);

    const record = {
      ply: this.history.length + 1,
      color: (details.piece & WHITE) ? 'w' : 'b',
      ...details,
      fenBefore,
      fenAfter,
      posKey,
      inCheck: this.engine.inCheck(),
      timeLeftMs: spec?.timeLeftMs ?? null,
      evalCp: null,
      evalMate: null,
      classification: null,
      comment: ''
    };
    this.history.push(record);

    const status = this.getStatus();
    if (status.isOver) {
      this.headers.Result = status.result;
      this.headers.Termination = status.reason;
    } else {
      this.headers.Result = '*';
    }

    return record;
  }

  undoMove() {
    if (this.history.length === 0) return null;
    const removed = this.history.pop();
    this.engine.unmakeMove();
    const prevCount = this.positionCounts.get(removed.posKey) || 1;
    if (prevCount <= 1) this.positionCounts.delete(removed.posKey);
    else this.positionCounts.set(removed.posKey, prevCount - 1);

    this.manualOutcome = null;
    this.headers.Result = '*';
    delete this.headers.Termination;
    return removed;
  }

  setOutcome(result, reason, winner = null, message = '') {
    this.manualOutcome = { result, reason, winner, message };
    this.headers.Result = result;
    this.headers.Termination = reason;
  }

  resign(losingColor) {
    const winner = losingColor === 'w' ? 'b' : 'w';
    const result = winner === 'w' ? '1-0' : '0-1';
    this.setOutcome(result, 'Resignation', winner, `${losingColor === 'w' ? 'White' : 'Black'} resigned`);
    return this.getStatus();
  }

  flagTimeout(flaggedColor) {
    const winner = flaggedColor === 'w' ? 'b' : 'w';
    const winnerFlag = winner === 'w' ? WHITE : BLACK;
    if (!this.engine.hasSufficientMatingMaterial(winnerFlag)) {
      this.setOutcome('1/2-1/2', 'Timeout vs Insufficient Material', null, 'Draw: Time expired vs insufficient mating material');
    } else {
      const result = winner === 'w' ? '1-0' : '0-1';
      this.setOutcome(result, 'Time Forfeit', winner, `${flaggedColor === 'w' ? 'White' : 'Black'} ran out of time`);
    }
    return this.getStatus();
  }

  agreeDraw(reason = 'Agreement') {
    this.setOutcome('1/2-1/2', reason, null, `Game drawn by ${reason.toLowerCase()}`);
    return this.getStatus();
  }

  isThreefoldRepetition() {
    for (const cnt of this.positionCounts.values()) {
      if (cnt >= 3) return true;
    }
    return false;
  }

  getStatus() {
    if (this.manualOutcome) {
      return {
        isOver: true,
        inCheck: this.engine.inCheck(),
        ...this.manualOutcome
      };
    }

    const inCheck = this.engine.inCheck();
    const legal = this.engine.generateLegalMoves();

    if (legal.length === 0) {
      if (inCheck) {
        const winner = this.engine.turn === WHITE ? 'b' : 'w';
        const result = winner === 'w' ? '1-0' : '0-1';
        return {
          isOver: true,
          inCheck: true,
          result,
          reason: 'Checkmate',
          winner,
          message: `Checkmate! ${winner === 'w' ? 'White' : 'Black'} wins`
        };
      }
      return {
        isOver: true,
        inCheck: false,
        result: '1/2-1/2',
        reason: 'Stalemate',
        winner: null,
        message: 'Draw by stalemate'
      };
    }

    if (this.engine.halfmoveClock >= 100) {
      return {
        isOver: true,
        inCheck,
        result: '1/2-1/2',
        reason: '50-Move Rule',
        winner: null,
        message: 'Draw by 50-move rule'
      };
    }

    if (this.isThreefoldRepetition()) {
      return {
        isOver: true,
        inCheck,
        result: '1/2-1/2',
        reason: 'Threefold Repetition',
        winner: null,
        message: 'Draw by threefold repetition'
      };
    }

    if (this.engine.isInsufficientMaterial()) {
      return {
        isOver: true,
        inCheck,
        result: '1/2-1/2',
        reason: 'Insufficient Material',
        winner: null,
        message: 'Draw by insufficient material'
      };
    }

    return {
      isOver: false,
      inCheck,
      result: '*',
      reason: null,
      winner: null,
      message: inCheck
        ? `${this.turn === 'w' ? 'White' : 'Black'} is in check`
        : `${this.turn === 'w' ? 'White' : 'Black'} to move`
    };
  }

  getBoardAtPly(ply) {
    if (ply <= 0) return new ChessBoard(this.initialFen);
    if (ply >= this.history.length) return this.engine.clone();
    return new ChessBoard(this.history[ply - 1].fenAfter);
  }

  getCapturedAndMaterial(ply = this.history.length) {
    const startCounts = { [WP]: 8, [WN]: 2, [WB]: 2, [WR]: 2, [WQ]: 1, [BP]: 8, [BN]: 2, [BB]: 2, [BR]: 2, [BQ]: 1 };
    const currentCounts = { [WP]: 0, [WN]: 0, [WB]: 0, [WR]: 0, [WQ]: 0, [BP]: 0, [BN]: 0, [BB]: 0, [BR]: 0, [BQ]: 0 };

    const b = ply === this.history.length ? this.engine.board : this.getBoardAtPly(ply).board;
    let whiteMat = 0;
    let blackMat = 0;

    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const p = b[(r << 4) | f];
        if (p === EMPTY) continue;
        const type = p & PIECE_MASK;
        if (type !== KING) {
          currentCounts[p] = (currentCounts[p] || 0) + 1;
          const val = SIMPLE_VALUE[type];
          if (p & WHITE) whiteMat += val;
          else blackMat += val;
        }
      }
    }

    const capturedByWhite = []; // black pieces missing
    const capturedByBlack = []; // white pieces missing
    const order = [QUEEN, ROOK, BISHOP, KNIGHT, PAWN];

    for (const t of order) {
      const bp = BLACK | t;
      const missingB = Math.max(0, startCounts[bp] - currentCounts[bp]);
      for (let i = 0; i < missingB; i++) capturedByWhite.push(bp);

      const wp = WHITE | t;
      const missingW = Math.max(0, startCounts[wp] - currentCounts[wp]);
      for (let i = 0; i < missingW; i++) capturedByBlack.push(wp);
    }

    return {
      capturedByWhite,
      capturedByBlack,
      whiteAdvantage: Math.round((whiteMat - blackMat) / 100),
      blackAdvantage: Math.round((blackMat - whiteMat) / 100)
    };
  }

  toPGN({ includeComments = true, includeEval = false, customHeaders = {} } = {}) {
    const mergedHeaders = { ...this.headers, ...customHeaders };
    const status = this.getStatus();
    if (!mergedHeaders.Result || mergedHeaders.Result === '*') {
      mergedHeaders.Result = status.result;
    }

    const orderedKeys = ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result'];
    const lines = [];
    const seen = new Set();

    for (const k of orderedKeys) {
      if (mergedHeaders[k] !== undefined) {
        lines.push(`[${k} "${String(mergedHeaders[k]).replace(/"/g, '\\"')}"]`);
        seen.add(k);
      }
    }
    for (const [k, v] of Object.entries(mergedHeaders)) {
      if (!seen.has(k) && v !== undefined && v !== null && v !== '') {
        lines.push(`[${k} "${String(v).replace(/"/g, '\\"')}"]`);
      }
    }
    lines.push('');

    const startEngine = new ChessBoard(this.initialFen);
    let moveTokens = [];
    let currentTurn = startEngine.turn;
    let moveNum = startEngine.fullmoveNumber;

    if (this.history.length > 0 && currentTurn === BLACK) {
      moveTokens.push(`${moveNum}...`);
    }

    for (const rec of this.history) {
      if (rec.color === 'w') {
        moveTokens.push(`${moveNum}.`);
      }
      let token = rec.san;
      if (rec.classification?.nag) {
        token += rec.classification.nag;
      }
      moveTokens.push(token);

      const comments = [];
      if (includeEval && (rec.evalMate !== null || rec.evalCp !== null)) {
        if (rec.evalMate !== null) {
          comments.push(`[%eval #${rec.evalMate}]`);
        } else {
          const score = (rec.evalCp / 100).toFixed(2);
          comments.push(`[%eval ${rec.evalCp >= 0 ? '+' : ''}${score}]`);
        }
      }
      if (includeComments && rec.comment) {
        comments.push(rec.comment);
      }
      if (comments.length > 0) {
        moveTokens.push(`{ ${comments.join(' ')} }`);
      }

      if (rec.color === 'b') {
        moveNum++;
      }
    }

    moveTokens.push(mergedHeaders.Result || '*');

    // Wrap lines cleanly at 80 chars
    let currentLine = '';
    for (const tok of moveTokens) {
      if (!currentLine) {
        currentLine = tok;
      } else if (currentLine.length + 1 + tok.length > 80) {
        lines.push(currentLine);
        currentLine = tok;
      } else {
        currentLine += ' ' + tok;
      }
    }
    if (currentLine) lines.push(currentLine);

    return lines.join('\n');
  }

  loadPGN(pgnText) {
    const raw = String(pgnText || '').trim();
    if (!raw) throw new Error('Empty PGN input');

    const headers = {};
    const headerRegex = /^\s*\[([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/gm;
    let lastHeaderEnd = 0;
    let match;
    while ((match = headerRegex.exec(raw)) !== null) {
      headers[match[1]] = match[2].replace(/\\"/g, '"');
      lastHeaderEnd = headerRegex.lastIndex;
    }

    const startFen = headers.FEN || START_FEN;
    const game = new ChessGame(startFen, headers);

    let movetext = raw.slice(lastHeaderEnd);

    // Strip nested variations (...) and comments {...} while preserving eval comments if simple, or tokenize cleanly
    const tokens = [];
    let i = 0;
    let parenDepth = 0;
    while (i < movetext.length) {
      const ch = movetext[i];
      if (ch === '{') {
        const end = movetext.indexOf('}', i + 1);
        i = end === -1 ? movetext.length : end + 1;
        continue;
      }
      if (ch === ';') {
        const end = movetext.indexOf('\n', i + 1);
        i = end === -1 ? movetext.length : end + 1;
        continue;
      }
      if (ch === '(') {
        parenDepth++;
        i++;
        continue;
      }
      if (ch === ')') {
        parenDepth = Math.max(0, parenDepth - 1);
        i++;
        continue;
      }
      if (parenDepth > 0) {
        i++;
        continue;
      }
      if (/\s/.test(ch)) {
        i++;
        continue;
      }
      let j = i;
      while (j < movetext.length && !/[\s{}();]/.test(movetext[j])) j++;
      tokens.push(movetext.slice(i, j));
      i = j;
    }

    let parsedResult = null;
    for (const tok of tokens) {
      if (tok === '1-0' || tok === '0-1' || tok === '1/2-1/2' || tok === '*') {
        parsedResult = tok;
        break;
      }
      // Skip move numbers (e.g. 1., 12..., ...) and NAGs ($1)
      if (/^\d+\.+$/.test(tok) || /^\$\d+$/.test(tok)) continue;

      // Strip leading move number attached to move (e.g. "1.e4")
      const cleaned = tok.replace(/^\d+\.+/, '');
      if (!cleaned) continue;

      const moveRec = game.makeMove(cleaned);
      if (!moveRec) {
        throw new Error(`Invalid or illegal PGN move token: "${tok}" at ply ${game.history.length + 1}`);
      }
    }

    // Copy loaded state into this
    this.initialFen = game.initialFen;
    this.engine = game.engine;
    this.history = game.history;
    this.positionCounts = game.positionCounts;
    this.headers = { ...game.headers };
    if (parsedResult && parsedResult !== '*' && !this.getStatus().isOver) {
      const winner = parsedResult === '1-0' ? 'w' : parsedResult === '0-1' ? 'b' : null;
      this.setOutcome(parsedResult, headers.Termination || 'PGN Result', winner, `Result: ${parsedResult}`);
    }
    return this;
  }
}
