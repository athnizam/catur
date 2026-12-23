import test from 'node:test';
import assert from 'node:assert/strict';
import { ChessBoard } from '../src/engine/board.js';
import { SearchEngine } from '../src/engine/search.js';

test('FEN rejects invalid active color and leaves board unchanged', () => {
  const board = new ChessBoard();
  const before = board.toFEN();
  assert.throws(() => board.loadFEN('8/8/8/8/8/8/4k3/4K3 x - - 0 1'), /active color/i);
  assert.equal(board.toFEN(), before);
});

test('FEN rejects duplicate or unknown castling flags', () => {
  const board = new ChessBoard();
  const validKings = '4k3/8/8/8/8/8/8/4K3';
  assert.throws(() => board.loadFEN(`${validKings} w KK - 0 1`), /castling/i);
  assert.throws(() => board.loadFEN(`${validKings} w KX - 0 1`), /castling/i);
});

test('FEN requires exactly one king per side', () => {
  assert.throws(() => new ChessBoard('8/8/8/8/8/8/8/4K3 w - - 0 1'), /exactly one king/i);
});

test('quiescence searches quiet evasions while in check', () => {
  const board = new ChessBoard('4k3/8/8/8/8/8/8/K3R3 b - - 0 1');
  const engine = new SearchEngine();
  engine.startTime = performance.now();
  engine.timeLimitMs = 5000;
  const original = board.generatePseudoMoves.bind(board);
  let firstCall = true;
  board.generatePseudoMoves = (capturesOnly = false) => {
    if (firstCall) {
      firstCall = false;
      assert.equal(capturesOnly, false, 'in-check quiescence must generate quiet evasions too');
    }
    return original(capturesOnly);
  };
  const score = engine._quiescence(board, -1000000, 1000000, 0);
  assert.ok(Number.isFinite(score));
});

test('quiescence recognizes checkmate with no legal evasion', () => {
  const board = new ChessBoard('7k/6Q1/6K1/8/8/8/8/8 b - - 0 1');
  const engine = new SearchEngine();
  engine.startTime = performance.now();
  engine.timeLimitMs = 5000;
  const score = engine._quiescence(board, -1000000, 1000000, 0);
  assert.ok(score <= -880000, `expected mate score, received ${score}`);
});
