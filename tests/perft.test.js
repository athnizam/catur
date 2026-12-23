import test from 'node:test';
import assert from 'node:assert/strict';
import { ChessBoard } from '../src/engine/board.js';

test('Perft: Starting position depths 1-4', () => {
  const board = new ChessBoard();
  assert.equal(board.perft(1), 20);
  assert.equal(board.perft(2), 400);
  assert.equal(board.perft(3), 8902);
  assert.equal(board.perft(4), 197281);
});

test('Perft: Kiwipete position depths 1-3', () => {
  const board = new ChessBoard('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
  assert.equal(board.perft(1), 48);
  assert.equal(board.perft(2), 2039);
  assert.equal(board.perft(3), 97862);
});

test('Perft: Position 3 (en passant pins & checks) depths 1-4', () => {
  const board = new ChessBoard('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1');
  assert.equal(board.perft(1), 14);
  assert.equal(board.perft(2), 191);
  assert.equal(board.perft(3), 2812);
  assert.equal(board.perft(4), 43238);
});

test('Perft: Position 4 (promotions & castling) depths 1-3', () => {
  const board = new ChessBoard('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1');
  assert.equal(board.perft(1), 6);
  assert.equal(board.perft(2), 264);
  assert.equal(board.perft(3), 9467);
});

test('Perft: Position 5 depths 1-3', () => {
  const board = new ChessBoard('rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8');
  assert.equal(board.perft(1), 44);
  assert.equal(board.perft(2), 1486);
  assert.equal(board.perft(3), 62379);
});

test('Perft: Position 6 depths 1-3', () => {
  const board = new ChessBoard('r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10');
  assert.equal(board.perft(1), 46);
  assert.equal(board.perft(2), 2079);
  assert.equal(board.perft(3), 89890);
});
