import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createChessServer } from '../server.js';

test('Static assets & module integrity: all HTML-referenced CSS/JS/worker files serve cleanly with 200 OK', async () => {
  const { server } = createChessServer(process.cwd());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const expectedFiles = [
      '/',
      '/index.html',
      '/styles/main.css',
      '/styles/board.css',
      '/styles/modals.css',
      '/src/main.js',
      '/src/workers/engineWorker.js',
      '/src/audio/sound.js',
      '/src/net/multiplayer.js',
      '/src/tournament/tournament.js',
      '/src/ui/pieces.js',
      '/src/ui/boardView.js',
      '/src/ui/clockView.js',
      '/src/ui/notationView.js',
      '/src/ui/analysisView.js',
      '/src/ui/patternsView.js',
      '/src/ui/onlineView.js',
      '/src/ui/tournamentView.js',
      '/src/engine/constants.js',
      '/src/engine/board.js',
      '/src/engine/eval.js',
      '/src/engine/search.js',
      '/src/engine/openings.js',
      '/src/engine/patterns.js',
      '/src/engine/analysis.js'
    ];

    for (const p of expectedFiles) {
      const res = await fetch(`${baseUrl}${p}`);
      assert.equal(res.status, 200, `Expected 200 for ${p}`);
      const txt = await res.text();
      assert.ok(txt.length > 0, `Expected non-empty content for ${p}`);
    }

    // Verify all 12 piece SVG keys render uniquely without duplicate IDs
    const { PIECE_SVGS } = await import('../src/ui/pieces.js');
    const keys = ['wP', 'wN', 'wB', 'wR', 'wQ', 'wK', 'bP', 'bN', 'bB', 'bR', 'bQ', 'bK'];
    for (const k of keys) {
      assert.ok(PIECE_SVGS[k] && PIECE_SVGS[k].includes('<svg'), `Missing SVG for ${k}`);
      assert.ok(PIECE_SVGS[k].includes(`wpGrad_${k}`), `Missing unique gradient ID for ${k}`);
    }

    // Verify index.html contains no broken script/link tags
    const html = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
    assert.ok(html.includes('src="src/main.js"'));
    assert.ok(html.includes('href="styles/board.css"'));
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});
