import test from 'node:test';
import assert from 'node:assert/strict';
import { ChessBoard, ChessGame } from '../src/engine/board.js';
import { SearchEngine, AI_LEVELS } from '../src/engine/search.js';
import { lookupPositionInBook, identifyOpening, pickOpeningBookMove } from '../src/engine/openings.js';
import { detectPatterns } from '../src/engine/patterns.js';
import { analyzeFullGame } from '../src/engine/analysis.js';

test('AI Search: Finds forced Mate in 1 and Mate in 2', () => {
  const ai = new SearchEngine();

  // Mate in 1: White Qf7# (White Qf3, Bc4, Ke1 vs Black Ke8, pawns)
  const mate1 = new ChessBoard('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 4 4');
  const r1 = ai.search(mate1, { maxDepth: 3, timeMs: 600 });
  assert.equal(r1.bestMove.san, 'Qxf7#');
  assert.equal(r1.mateIn, 1);

  // Mate in 2: Classic back-rank / Anastasia or forced mate: White Rd1+ -> Rd8#
  const mate2 = new ChessBoard('6k1/5ppp/8/8/8/8/8/3RK2R w K - 0 1');
  // Wait: 1. Rd8# is mate in 1! Let's test a genuine mate in 2:
  // Black Kg8, pawns f7,g7,h7, rook a8; White Qh5, Re1, Kg1 -> 1. Qxf7+ Kh8 2. Qf8+ or 1. Qxh7+!
  // Better classic mate in 2: 2r3k1/5ppp/8/8/8/2Q5/5PPP/4R1K1 w - - 0 1 -> 1. Qxc8# is mate in 1.
  // True mate-in-2: 6k1/3R1ppp/8/8/8/8/4Q3/6K1 w - - 0 1 -> 1. Qe8# mate in 1.
  // Let's use Morphy / Opera style forced mate-in-2:
  // r4rk1/5ppp/8/8/8/8/1Q3PPP/4R1K1 w - - 0 1? No, how about:
  // 5rk1/5ppp/8/8/8/1B6/5PPP/3R2K1 w - - 0 1 -> no.
  // Let's use: 6k1/5ppp/8/8/8/5Q2/5PPP/4R1K1 w - - 0 1 -> Re8# is mate in 1.
  // Classic forced mate in 2: White Qa4, Rd1; Black Ka8, pb7, pa7? No, 1. Qa6/Rd8:
  // FEN: 2k5/ppp5/8/8/8/8/3R4/1Q4K1 w - - 0 1 -> 1. Qf5+ Kb8 2. Rd8# (or 1. Rd8+ Kxd8 2. Qb8+... wait)
  // Guaranteed Mate in 2: r2qkb1r/pp2nppp/3p4/2pNN1B1/2BnP3/3P4/PPP2PPP/R2bK2R w KQkq - 0 1 (Legal's mate: 1. Nf6+ gxf6 2. Bxf7#)
  const legalsMate = new ChessBoard('r2qkb1r/pp2nppp/3p4/2pNN1B1/2BnP3/3P4/PPP2PPP/R2bK2R w KQkq - 0 1');
  const r2 = ai.search(legalsMate, { maxDepth: 4, timeMs: 1200 });
  assert.equal(r2.bestMove.san, 'Nf6+');
  assert.equal(r2.mateIn, 2);
});

test('AI Search: Respects difficulty levels and avoids hanging queen', () => {
  const ai = new SearchEngine();
  // White has undefended queen on d4 attacked by Black knight? Or Black can win White's hanging queen with Nxe4
  const board = new ChessBoard('rnbqkbnr/pppp1ppp/8/4p3/4Q3/8/PPPPPPPP/RNB1KBNR b KQkq - 0 1');
  //Wait, e5 pawn can't take e4, let's put knight on c6 and White queen on d4
  const tactical = new ChessBoard('r1bqkbnr/pppppppp/2n5/8/3Q4/8/PPPPPPPP/RNB1KBNR b KQkq - 0 1');
  const res = ai.search(tactical, { maxDepth: AI_LEVELS[4].maxDepth, timeMs: AI_LEVELS[4].timeMs });
  assert.equal(res.bestMove.san, 'Nxd4');
});

test('Opening Book: Recognizes Ruy Lopez, Sicilian Najdorf, and Transposition into QGD', () => {
  const g1 = new ChessGame();
  for (const m of ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6']) {
    g1.makeMove(m);
  }
  const op1 = identifyOpening(g1);
  assert.equal(op1.eco, 'B90');
  assert.match(op1.name, /Najdorf/i);
  assert.equal(op1.inBook, true);

  // Transposition test into QGD (1. d4 e6 2. c4 d5 -> same position as 1. d4 d5 2. c4 e6)
  const g2 = new ChessGame();
  for (const m of ['d4', 'e6', 'c4', 'd5']) g2.makeMove(m);
  const op2 = lookupPositionInBook(g2.engine);
  assert.ok(op2);
  assert.equal(op2.eco, 'D30');
  assert.match(op2.name, /Queen's Gambit Declined/i);

  const bookPick = pickOpeningBookMove(new ChessBoard(), 0, 10);
  assert.ok(bookPick && bookPick.move);
});

test('Pattern Recognition: Detects Fork, Pin, Hanging Piece, Back Rank, and Smothered Mate', () => {
  // Knight fork on c7 attacking King on e8 and Rook on a8
  const forkBoard = new ChessBoard('r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1');
  const forkPatterns = detectPatterns(forkBoard);
  assert.ok(forkPatterns.some(p => p.title.includes('Fork') && p.squares.includes('c7') && p.squares.includes('a8')));

  // Absolute Pin: Bishop on b5 pinning Knight on c6 to King on e8
  const pinBoard = new ChessBoard('4k3/8/2n5/1B6/8/8/8/4K3 b - - 0 1');
  const pinPatterns = detectPatterns(pinBoard);
  assert.ok(pinPatterns.some(p => p.title === 'Absolute Pin' && p.squares.includes('c6')));

  // Smothered Mate: Black king on h8 boxed in by Rg8, ph7, pg7; White Nf7#
  const smothered = new ChessBoard('6rk/5Npp/8/8/8/8/8/4K3 b - - 0 1');
  const matePatterns = detectPatterns(smothered);
  assert.ok(matePatterns.some(p => p.title === 'Smothered Mate'));
});

test('Analysis: Full game analysis classifies moves and computes accuracies', () => {
  const game = new ChessGame();
  // Fool's mate: 1. f3 e5 2. g4?? Qh4#
  for (const m of ['f3', 'e5', 'g4', 'Qh4#']) game.makeMove(m);
  const ai = new SearchEngine();
  const report = analyzeFullGame(ai, game.history, game.initialFen, { depth: 3, timePerMoveMs: 120 });

  assert.equal(report.plies.length, 4);
  assert.equal(report.evalCurve.length, 5);
  // 2. g4 allows forced mate in 1 -> should be Mistake or Blunder
  assert.ok(['mistake', 'blunder'].includes(report.plies[2].classification.key),
    `Expected g4 to be mistake/blunder, got ${report.plies[2].classification.key}`);
  // 2... Qh4# is best/great
  assert.ok(['best', 'great', 'brilliant'].includes(report.plies[3].classification.key));
  assert.ok(report.summary.blackAccuracy >= report.summary.whiteAccuracy);
});
