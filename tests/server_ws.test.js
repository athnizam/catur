import test from 'node:test';
import assert from 'node:assert/strict';
import { createChessServer } from '../server.js';

function waitForType(ws, expectedType, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      ws.removeEventListener('message', handler);
      reject(new Error(`Timeout waiting for ${expectedType}`));
    }, timeoutMs);
    function handler(ev) {
      const msg = JSON.parse(ev.data);
      if (msg.type === expectedType) {
        clearTimeout(t);
        ws.removeEventListener('message', handler);
        resolve(msg);
      }
    }
    ws.addEventListener('message', handler);
  });
}

function waitOpen(ws) {
  return new Promise((resolve, reject) => {
    if (ws.readyState === WebSocket.OPEN) return resolve();
    ws.addEventListener('open', () => resolve(), { once: true });
    ws.addEventListener('error', (e) => reject(e), { once: true });
  });
}

function closeWs(ws) {
  return new Promise((resolve) => {
    if (ws.readyState === WebSocket.CLOSED) return resolve();
    ws.addEventListener('close', () => resolve(), { once: true });
    ws.close();
  });
}

test('Server: HTTP static + health & WebSocket room matchmaking, move relay, and WebRTC signal relay', async () => {
  const { server } = createChessServer(process.cwd());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsUrl = `ws://127.0.0.1:${port}`;

  let host, guest;
  try {
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.ok, true);

    host = new WebSocket(wsUrl);
    guest = new WebSocket(wsUrl);
    await Promise.all([waitOpen(host), waitOpen(guest)]);

    // Host creates a room
    const hostCreatedPromise = waitForType(host, 'room_created');
    host.send(JSON.stringify({
      type: 'create_room',
      playerName: 'Alice',
      colorPref: 'w',
      transport: 'ws',
      timeControl: { label: '5+3', initialMs: 300000, incrementMs: 3000 }
    }));
    const created = await hostCreatedPromise;
    assert.ok(created.code && created.code.length === 6);

    // Guest lists open rooms
    const roomsPromise = waitForType(guest, 'rooms_list');
    guest.send(JSON.stringify({ type: 'list_rooms' }));
    const roomsMsg = await roomsPromise;
    assert.ok(roomsMsg.rooms.some(r => r.code === created.code && r.hostName === 'Alice'));

    // Guest joins room
    const hostMatchPromise = waitForType(host, 'room_matched');
    const guestMatchPromise = waitForType(guest, 'room_matched');
    guest.send(JSON.stringify({ type: 'join_room', code: created.code, playerName: 'Bob' }));

    const [hostMatch, guestMatch] = await Promise.all([hostMatchPromise, guestMatchPromise]);
    assert.equal(hostMatch.color, 'w');
    assert.equal(hostMatch.opponentName, 'Bob');
    assert.equal(guestMatch.color, 'b');
    assert.equal(guestMatch.opponentName, 'Alice');

    // Host sends move -> Guest receives move
    const guestMovePromise = waitForType(guest, 'move');
    host.send(JSON.stringify({ type: 'move', uci: 'e2e4', san: 'e4' }));
    const relayedMove = await guestMovePromise;
    assert.equal(relayedMove.uci, 'e2e4');

    // Guest sends WebRTC signal -> Host receives signal
    const hostSignalPromise = waitForType(host, 'signal');
    guest.send(JSON.stringify({ type: 'signal', signal: { kind: 'sdp', sdp: { type: 'answer', sdp: 'v=0' } } }));
    const relayedSignal = await hostSignalPromise;
    assert.equal(relayedSignal.signal.kind, 'sdp');
  } finally {
    if (host) await closeWs(host);
    if (guest) await closeWs(guest);
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});
