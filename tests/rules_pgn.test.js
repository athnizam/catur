import test from 'node:test';
import assert from 'node:assert/strict';
import { ChessGame } from '../src/engine/board.js';

test('Rules: Checkmate detection (Fool’s Mate & Back Rank)', () => {
  const game = new ChessGame();
  assert.ok(game.makeMove('f3'));
  assert.ok(game.makeMove('e5'));
  assert.ok(game.makeMove('g4'));
  assert.ok(game.makeMove('Qh4'));

  const status = game.getStatus();
  assert.equal(status.isOver, true);
  assert.equal(status.reason, 'Checkmate');
  assert.equal(status.winner, 'b');
  assert.equal(status.result, '0-1');
  assert.equal(game.history[3].san, 'Qh4#');
});

test('Rules: Stalemate detection', () => {
  // White Qa6, Kc6 vs Black Ka8 -> Qb6 is stalemate (or Qa6 already not stalemate, Qb6 makes Ka8 unable to move)
  const game = new ChessGame('k7/8/1Q6/2K5/8/8/8/8 b - - 0 1');
  // Ka8 has b8 (attacked by Q), a7 (attacked by Q), b7 (attacked by Q and K) -> stalemate!
  const status = game.getStatus();
  assert.equal(status.isOver, true);
  assert.equal(status.reason, 'Stalemate');
  assert.equal(status.result, '1/2-1/2');
});

test('Rules: En passant and castling special rules', () => {
  const game = new ChessGame();
  for (const san of ['e4', 'a6', 'e5', 'd5', 'exd6']) {
    const rec = game.makeMove(san);
    assert.ok(rec, `Expected ${san} to be legal`);
  }
  assert.equal(game.history[4].isEnPassant, true);

  // Castling forbidden through check
  const castleBlocked = new ChessGame('4k3/8/8/8/8/8/5r2/R3K2R w KQ - 0 1');
  // f2 rook attacks f1, so O-O is illegal while O-O-O is legal
  assert.equal(castleBlocked.makeMove('O-O'), null);
  assert.ok(castleBlocked.makeMove('O-O-O'));
});

test('Rules: Threefold repetition and insufficient material', () => {
  const game = new ChessGame();
  const cycle = ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8'];
  for (const m of cycle) {
    assert.ok(game.makeMove(m));
  }
  const status = game.getStatus();
  assert.equal(status.isOver, true);
  assert.equal(status.reason, 'Threefold Repetition');
  assert.equal(status.result, '1/2-1/2');

  // Same-color bishops insufficient material
  const insuff = new ChessGame('4k3/8/8/8/2B5/8/8/4K2b w - - 0 1');
  // Both bishops on light squares (c4 = light, h1 = light)
  assert.equal(insuff.getStatus().reason, 'Insufficient Material');

  // Opposite-color bishops K+B vs K+B is NOT automatic dead position by insufficient material rule here
  const oppBishops = new ChessGame('4k3/8/8/8/2B5/8/8/4K1b1 w - - 0 1');
  assert.equal(oppBishops.getStatus().isOver, false);
});

test('Rules: Timeout vs Insufficient Material is a Draw', () => {
  const game = new ChessGame('4k3/8/8/8/8/8/8/3QK3 w - - 0 1');
  const status = game.flagTimeout('w');
  assert.equal(status.isOver, true);
  assert.equal(status.result, '1/2-1/2');
  assert.equal(status.reason, 'Timeout vs Insufficient Material');
});

test('Notation: SAN disambiguation & PGN Export/Import roundtrip', () => {
  // Two rooks on a1 and h1, moving to d1 requires file disambiguation Rad1
  const game = new ChessGame('4k3/8/8/8/8/8/8/R3K2R w - - 0 1');
  // Make rook move from a1 to d1 -> Rad1 (wait: King is on e1 blocking h1? Let's put King on e2!)
  const g2 = new ChessGame('4k3/8/8/8/8/8/4K3/R6R w - - 0 1');
  const rec = g2.makeMove({ from: 'a1', to: 'd1' });
  assert.equal(rec.san, 'Rad1');

  // Test full PGN roundtrip
  const fullGame = new ChessGame();
  const sampleMoves = ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Be2', 'e5'];
  for (const m of sampleMoves) assert.ok(fullGame.makeMove(m));
  fullGame.headers.White = 'Kasparov';
  fullGame.headers.Black = 'Topalov';
  fullGame.headers.Event = 'Wijk aan Zee';
  const pgn = fullGame.toPGN();

  const imported = new ChessGame();
  imported.loadPGN(pgn);
  assert.equal(imported.history.length, sampleMoves.length);
  assert.equal(imported.headers.White, 'Kasparov');
  assert.equal(imported.engine.toFEN(), fullGame.engine.toFEN());
});
