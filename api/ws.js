import http from 'node:http';
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';

const PORTABLE_EVENTS = new Set([
  'move', 'clock_sync', 'resign', 'offer_draw', 'accept_draw',
  'decline_draw', 'rematch_request', 'rematch_accept', 'chat', 'signal'
]);
const STREAM_KEY = 'chess:events:v1';
const OPEN_ROOMS_KEY = 'chess:rooms:open:v1';
const ROOM_TTL_SECONDS = 7200;
const MAX_MESSAGE_BYTES = 16 * 1024;

const redisUrl = (process.env.KV_REST_API_URL || '').replace(/\/$/, '');
const redisToken = process.env.KV_REST_API_TOKEN;

async function redisCommand(...args) {
  if (!redisUrl || !redisToken) throw new Error('Redis is not configured for this deployment');
  const path = args.map((part) => encodeURIComponent(String(part))).join('/');
  const response = await fetch(`${redisUrl}/${path}`, {
    headers: { Authorization: `Bearer ${redisToken}` },
    cache: 'no-store'
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.error) {
    throw new Error(body.error || `Redis request failed (${response.status})`);
  }
  return body.result;
}

function safeName(value, fallback) {
  return String(value || fallback).trim().replace(/[<>\u0000-\u001f]/g, '').slice(0, 20) || fallback;
}

function parseRoom(raw) {
  if (!raw || typeof raw !== 'object') return null;

  // Upstash REST HGETALL returns a flat [field, value, ...] array.
  // Normalize it while also accepting object-shaped responses.
  const fields = Array.isArray(raw)
    ? Object.fromEntries(
        Array.from({ length: Math.floor(raw.length / 2) }, (_, index) => [
          String(raw[index * 2]),
          String(raw[index * 2 + 1] ?? '')
        ])
      )
    : raw;

  if (!fields.code || !fields.hostId) return null;

  let timeControl = {};
  try {
    timeControl = JSON.parse(fields.timeControl || '{}');
  } catch {}

  return {
    code: fields.code,
    hostId: fields.hostId,
    hostName: fields.hostName || 'Player',
    guestId: fields.guestId || '',
    guestName: fields.guestName || '',
    colorPref: fields.colorPref || 'random',
    timeControl,
    isPublic: fields.isPublic === '1',
    transport: fields.transport || 'ws'
  };
}

function createRoomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += alphabet[crypto.randomInt(0, alphabet.length)];
  return code;
}

const server = http.createServer(async (req, res) => {
  if (req.url?.split('?')[0] === '/api/ws.js' && new URL(req.url, 'http://localhost').searchParams.get('health') === '1') {
    try {
      const pong = await redisCommand('PING');
      const probeKey = `chess:health:${crypto.randomUUID()}`;
      let roomHashRoundTrip = false;
      let hgetallShape = 'unknown';
      let hsetFieldsAdded = 0;
      try {
        hsetFieldsAdded = await redisCommand('HSET', probeKey,
          'code', 'HEALTH1',
          'hostId', 'health-probe',
          'hostName', 'Health Check',
          'colorPref', 'random',
          'timeControl', '{}',
          'isPublic', '1',
          'transport', 'ws'
        );
        const rawRoom = await redisCommand('HGETALL', probeKey);
        hgetallShape = Array.isArray(rawRoom)
          ? `array:${rawRoom.length}:${rawRoom.slice(0, 4).map((value) => typeof value).join(',')}`
          : typeof rawRoom;
        roomHashRoundTrip = Number(hsetFieldsAdded) > 0 && parseRoom(rawRoom)?.code === 'HEALTH1';
      } finally {
        await redisCommand('DEL', probeKey).catch(() => {});
      }
      const ok = pong === 'PONG' && roomHashRoundTrip;
      res.writeHead(ok ? 200 : 503, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({
        ok,
        service: 'chess-ws',
        redis: pong === 'PONG' ? 'connected' : 'unexpected-response',
        roomHashRoundTrip,
        hgetallShape,
        hsetFieldsAdded
      }));
    } catch (error) {
      res.writeHead(503, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ ok: false, service: 'chess-ws', redis: 'unavailable', error: error.message }));
    }
    return;
  }
  res.writeHead(426, { 'content-type': 'text/plain' });
  res.end('WebSocket endpoint. Connect using /api/ws.js.');
});

const wss = new WebSocketServer({ server, path: '/api/ws.js', maxPayload: MAX_MESSAGE_BYTES });
const peers = new Set();
let streamCursor = '0-0';
let pollTimer = null;
let polling = false;

function send(peer, packet) {
  if (peer.ws.readyState === 1) {
    peer.ws.send(JSON.stringify(packet));
  }
}

async function publishEvent(event) {
  await redisCommand(
    'XADD', STREAM_KEY, 'MAXLEN', '~', '10000', '*',
    'payload', JSON.stringify(event)
  );
}

async function listOpenRooms() {
  const codes = await redisCommand('SMEMBERS', OPEN_ROOMS_KEY) || [];
  const rooms = [];
  for (const code of codes.slice(0, 100)) {
    const room = parseRoom(await redisCommand('HGETALL', `chess:room:${code}`));
    if (!room || room.guestId) {
      await redisCommand('SREM', OPEN_ROOMS_KEY, code);
      continue;
    }
    if (room.isPublic) {
      rooms.push({
        code: room.code,
        hostName: room.hostName,
        timeControl: room.timeControl,
        colorPref: room.colorPref,
        transport: room.transport
      });
    }
  }
  return rooms;
}

async function leaveRoom(peer, notify = true) {
  const code = peer.roomCode;
  if (!code) return;
  peer.roomCode = null;

  const key = `chess:room:${code}`;
  const room = parseRoom(await redisCommand('HGETALL', key).catch(() => null));
  if (!room) return;

  const wasHost = room.hostId === peer.id;
  const otherId = wasHost ? room.guestId : room.hostId;
  if (wasHost) {
    await redisCommand('DEL', key);
    await redisCommand('SREM', OPEN_ROOMS_KEY, code);
  } else {
    await redisCommand('HDEL', key, 'guestId', 'guestName');
    if (room.isPublic) await redisCommand('SADD', OPEN_ROOMS_KEY, code);
  }

  if (notify && otherId) {
    await publishEvent({
      roomCode: code,
      fromClientId: peer.id,
      targetClientId: otherId,
      packet: { type: 'peer_disconnected', code, name: peer.name }
    });
  }
}

async function handleMessage(peer, message) {
  const type = message?.type;
  if (!type || typeof type !== 'string') return;

  if (type === 'list_rooms') {
    send(peer, { type: 'rooms_list', rooms: await listOpenRooms() });
    return;
  }

  if (type === 'create_room') {
    await leaveRoom(peer);
    let code = createRoomCode();
    for (let attempt = 0; attempt < 10; attempt++) {
      const exists = await redisCommand('EXISTS', `chess:room:${code}`);
      if (!exists) break;
      code = createRoomCode();
    }
    const colorPref = ['w', 'b', 'random'].includes(message.colorPref) ? message.colorPref : 'random';
    const transport = message.transport === 'webrtc' ? 'webrtc' : 'ws';
    const timeControl = message.timeControl && typeof message.timeControl === 'object'
      ? message.timeControl
      : { id: '5+3', label: '5+3', initialMs: 300000, incrementMs: 3000 };
    const room = {
      code,
      hostId: peer.id,
      hostName: peer.name,
      guestId: '',
      guestName: '',
      colorPref,
      timeControl,
      isPublic: message.isPublic !== false,
      transport
    };
    const key = `chess:room:${code}`;
    await redisCommand(
      'HSET', key,
      'code', code, 'hostId', peer.id, 'hostName', peer.name,
      'colorPref', colorPref, 'timeControl', JSON.stringify(timeControl),
      'isPublic', room.isPublic ? '1' : '0', 'transport', transport
    );
    await redisCommand('EXPIRE', key, ROOM_TTL_SECONDS);
    if (room.isPublic) await redisCommand('SADD', OPEN_ROOMS_KEY, code);
    peer.roomCode = code;
    send(peer, { type: 'room_created', code, timeControl, transport, colorPref });
    return;
  }

  if (type === 'join_room') {
    const code = String(message.code || '').trim().toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) {
      send(peer, { type: 'error', message: 'Invalid room code' });
      return;
    }
    await leaveRoom(peer);
    const lockKey = `chess:room-lock:${code}`;
    const locked = await redisCommand('SET', lockKey, peer.id, 'NX', 'EX', 4);
    if (locked !== 'OK') {
      send(peer, { type: 'error', message: 'Room is busy. Try again.' });
      return;
    }
    try {
      const key = `chess:room:${code}`;
      const room = parseRoom(await redisCommand('HGETALL', key));
      if (!room) {
        send(peer, { type: 'error', message: `Room "${code}" not found` });
        return;
      }
      if (room.guestId) {
        send(peer, { type: 'error', message: `Room "${code}" is already full` });
        return;
      }
      if (room.hostId === peer.id) {
        send(peer, { type: 'error', message: 'Cannot join your own room' });
        return;
      }
      const hostColor = room.colorPref === 'random'
        ? (crypto.randomInt(0, 2) === 0 ? 'w' : 'b')
        : room.colorPref;
      const guestColor = hostColor === 'w' ? 'b' : 'w';
      await redisCommand('HSET', key,
        'guestId', peer.id, 'guestName', peer.name,
        'hostColor', hostColor, 'guestColor', guestColor);
      await redisCommand('SREM', OPEN_ROOMS_KEY, code);
      peer.roomCode = code;
      send(peer, {
        type: 'room_matched', code, role: 'guest', color: guestColor,
        opponentName: room.hostName, yourName: peer.name,
        timeControl: room.timeControl, transport: room.transport
      });
      await publishEvent({
        roomCode: code,
        fromClientId: peer.id,
        targetClientId: room.hostId,
        packet: {
          type: 'room_matched', code, role: 'host', color: hostColor,
          opponentName: peer.name, yourName: room.hostName,
          timeControl: room.timeControl, transport: room.transport
        }
      });
    } finally {
      await redisCommand('DEL', lockKey).catch(() => {});
    }
    return;
  }

  if (type === 'leave_room') {
    await leaveRoom(peer);
    return;
  }

  if (PORTABLE_EVENTS.has(type)) {
    if (!peer.roomCode) {
      send(peer, { type: 'error', message: 'Not inside an active room' });
      return;
    }
    await publishEvent({
      roomCode: peer.roomCode,
      fromClientId: peer.id,
      packet: { ...message, fromName: peer.name }
    });
  }
}

async function pollEvents() {
  if (polling || peers.size === 0) return;
  polling = true;
  try {
    const result = await redisCommand('XREAD', 'COUNT', '100', 'STREAMS', STREAM_KEY, streamCursor);
    if (!result) return;
    for (const stream of result) {
      for (const entry of stream[1] || []) {
        streamCursor = entry[0];
        const fields = entry[1] || [];
        const payloadIndex = fields.indexOf('payload');
        if (payloadIndex < 0) continue;
        let event;
        try { event = JSON.parse(fields[payloadIndex + 1]); } catch { continue; }
        for (const peer of peers) {
          if (peer.roomCode !== event.roomCode) continue;
          if (peer.id === event.fromClientId) continue;
          if (event.targetClientId && peer.id !== event.targetClientId) continue;
          send(peer, event.packet);
          if (event.packet?.type === 'peer_disconnected') peer.roomCode = null;
        }
      }
    }
  } catch (error) {
    console.error('Redis event poll failed:', error.message);
  } finally {
    polling = false;
  }
}

function ensurePoller() {
  if (!pollTimer) pollTimer = setInterval(pollEvents, 300);
}

function stopPollerIfIdle() {
  if (peers.size === 0 && pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

wss.on('connection', (ws) => {
  const peer = {
    id: crypto.randomUUID(),
    ws,
    name: 'Guest',
    roomCode: null
  };
  peers.add(peer);
  ensurePoller();

  ws.on('message', async (data) => {
    try {
      const message = JSON.parse(data.toString());
      if (message.type === 'create_room' || message.type === 'join_room') {
        peer.name = safeName(message.playerName, 'Player');
      }
      await handleMessage(peer, message);
    } catch (error) {
      send(peer, { type: 'error', message: error.message || 'Unable to process request' });
    }
  });

  ws.on('close', () => {
    peers.delete(peer);
    leaveRoom(peer).catch((error) => console.error('Room cleanup failed:', error.message));
    stopPollerIfIdle();
  });

  ws.on('error', (error) => {
    console.error('WebSocket error:', error.message);
  });
});

export default server;
