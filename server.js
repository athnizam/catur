import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

function encodeWsFrame(opcode, payloadBuffer) {
  const payload = Buffer.isBuffer(payloadBuffer) ? payloadBuffer : Buffer.from(String(payloadBuffer), 'utf8');
  const len = payload.length;
  let header;

  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }

  return Buffer.concat([header, payload]);
}

function attachWsClient(socket, onMessage, onClose) {
  let rxBuffer = Buffer.alloc(0);
  let closed = false;

  const client = {
    id: crypto.randomBytes(6).toString('hex'),
    roomCode: null,
    name: 'Guest',
    send(obj) {
      if (closed || socket.destroyed) return;
      try {
        socket.write(encodeWsFrame(0x1, JSON.stringify(obj)));
      } catch {
        // Ignore broken pipe on closing socket
      }
    },
    close() {
      if (closed) return;
      closed = true;
      try {
        socket.write(encodeWsFrame(0x8, Buffer.alloc(0)));
        socket.end();
      } catch {
        socket.destroy();
      }
    }
  };

  socket.on('data', (chunk) => {
    rxBuffer = Buffer.concat([rxBuffer, chunk]);

    while (rxBuffer.length >= 2) {
      const byte1 = rxBuffer[0];
      const byte2 = rxBuffer[1];
      const opcode = byte1 & 0x0f;
      const masked = (byte2 & 0x80) !== 0;
      let payloadLen = byte2 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (rxBuffer.length < 4) return;
        payloadLen = rxBuffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (rxBuffer.length < 10) return;
        const bigLen = rxBuffer.readBigUInt64BE(2);
        if (bigLen > 1048576n) {
          client.close();
          return;
        }
        payloadLen = Number(bigLen);
        offset = 10;
      }

      const maskLen = masked ? 4 : 0;
      if (rxBuffer.length < offset + maskLen + payloadLen) return;

      let maskKey = null;
      if (masked) {
        maskKey = rxBuffer.subarray(offset, offset + 4);
        offset += 4;
      }

      const payload = Buffer.from(rxBuffer.subarray(offset, offset + payloadLen));
      if (masked && maskKey) {
        for (let i = 0; i < payload.length; i++) {
          payload[i] ^= maskKey[i & 3];
        }
      }

      rxBuffer = rxBuffer.subarray(offset + payloadLen);

      if (opcode === 0x8) {
        // Close
        if (!closed) {
          closed = true;
          try { socket.write(encodeWsFrame(0x8, Buffer.alloc(0))); } catch {}
          socket.end();
          onClose(client);
        }
        return;
      } else if (opcode === 0x9) {
        // Ping -> Pong
        try { socket.write(encodeWsFrame(0xA, payload)); } catch {}
      } else if (opcode === 0x1) {
        try {
          const msg = JSON.parse(payload.toString('utf8'));
          onMessage(client, msg);
        } catch {
          client.send({ type: 'error', message: 'Invalid JSON payload' });
        }
      }
    }
  });

  const handleDone = () => {
    if (!closed) {
      closed = true;
      onClose(client);
    }
  };

  socket.on('close', handleDone);
  socket.on('error', handleDone);
  return client;
}

export function createChessServer(rootDir = __dirname) {
  const clients = new Set();
  const rooms = new Map(); // code -> { code, host, guest, hostColor, guestColor, timeControl, isPublic, transport, createdAt }

  function generateRoomCode() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += alphabet[crypto.randomInt(0, alphabet.length)];
      }
      if (!rooms.has(code)) return code;
    }
    return crypto.randomBytes(3).toString('hex').toUpperCase();
  }

  function getPublicRooms() {
    const list = [];
    for (const room of rooms.values()) {
      if (room.isPublic && !room.guest) {
        list.push({
          code: room.code,
          hostName: room.host.name,
          timeControl: room.timeControl,
          colorPref: room.colorPref,
          transport: room.transport,
          createdAt: room.createdAt
        });
      }
    }
    return list;
  }

  function broadcastRoomsList() {
    const list = getPublicRooms();
    for (const c of clients) {
      c.send({ type: 'rooms_list', rooms: list });
    }
  }

  function leaveCurrentRoom(client) {
    if (!client.roomCode) return;
    const room = rooms.get(client.roomCode);
    client.roomCode = null;
    if (!room) return;

    const partner = room.host === client ? room.guest : room.host;
    if (partner) {
      partner.send({ type: 'peer_disconnected', code: room.code, name: client.name });
      partner.roomCode = null;
    }
    rooms.delete(room.code);
    broadcastRoomsList();
  }

  function handleWsMessage(client, msg) {
    const type = msg?.type;
    if (!type) return;

    if (type === 'list_rooms') {
      client.send({ type: 'rooms_list', rooms: getPublicRooms() });
      return;
    }

    if (type === 'create_room') {
      leaveCurrentRoom(client);
      const code = generateRoomCode();
      client.name = String(msg.playerName || 'Host').slice(0, 24);
      client.roomCode = code;

      const colorPref = ['w', 'b', 'random'].includes(msg.colorPref) ? msg.colorPref : 'random';
      const room = {
        code,
        host: client,
        guest: null,
        colorPref,
        hostColor: null,
        guestColor: null,
        timeControl: msg.timeControl || { label: '5+3', initialMs: 300000, incrementMs: 3000 },
        isPublic: msg.isPublic !== false,
        transport: msg.transport === 'webrtc' ? 'webrtc' : 'ws',
        createdAt: Date.now()
      };
      rooms.set(code, room);

      client.send({
        type: 'room_created',
        code,
        timeControl: room.timeControl,
        transport: room.transport,
        colorPref: room.colorPref
      });
      broadcastRoomsList();
      return;
    }

    if (type === 'join_room') {
      const code = String(msg.code || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        client.send({ type: 'error', message: `Room "${code}" not found` });
        return;
      }
      if (room.guest) {
        client.send({ type: 'error', message: `Room "${code}" is already full` });
        return;
      }
      if (room.host === client) {
        client.send({ type: 'error', message: 'Cannot join your own room' });
        return;
      }

      leaveCurrentRoom(client);
      client.name = String(msg.playerName || 'Guest').slice(0, 24);
      client.roomCode = code;
      room.guest = client;

      let hostColor = room.colorPref;
      if (hostColor === 'random') {
        hostColor = crypto.randomInt(0, 2) === 0 ? 'w' : 'b';
      }
      const guestColor = hostColor === 'w' ? 'b' : 'w';
      room.hostColor = hostColor;
      room.guestColor = guestColor;

      room.host.send({
        type: 'room_matched',
        code,
        role: 'host',
        color: hostColor,
        opponentName: room.guest.name,
        yourName: room.host.name,
        timeControl: room.timeControl,
        transport: room.transport
      });

      room.guest.send({
        type: 'room_matched',
        code,
        role: 'guest',
        color: guestColor,
        opponentName: room.host.name,
        yourName: room.guest.name,
        timeControl: room.timeControl,
        transport: room.transport
      });

      broadcastRoomsList();
      return;
    }

    if (type === 'leave_room') {
      leaveCurrentRoom(client);
      return;
    }

    // Relay room-scoped gameplay & WebRTC signaling messages
    const relayTypes = new Set([
      'move', 'clock_sync', 'resign', 'offer_draw', 'accept_draw', 'decline_draw',
      'rematch_request', 'rematch_accept', 'chat', 'signal'
    ]);

    if (relayTypes.has(type)) {
      if (!client.roomCode) {
        client.send({ type: 'error', message: 'Not inside an active room' });
        return;
      }
      const room = rooms.get(client.roomCode);
      if (!room) return;
      const partner = room.host === client ? room.guest : room.host;
      if (partner) {
        partner.send({ ...msg, fromName: client.name });
      }
    }
  }

  const server = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, rooms: rooms.size, clients: clients.size }));
      return;
    }

    let relPath = urlPath === '/' ? 'index.html' : decodeURIComponent(urlPath).replace(/^\/+/, '');
    const rootPath = path.resolve(rootDir);
    const resolved = path.resolve(rootPath, relPath);
    const relativePath = path.relative(rootPath, resolved);
    if (relativePath === '..' || relativePath.startsWith(`..${path.sep}`) || path.isAbsolute(relativePath)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    fs.stat(resolved, (err, stat) => {
      if (err || !stat.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not Found');
        return;
      }
      const ext = path.extname(resolved).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(resolved).pipe(res);
    });
  });

  server.on('upgrade', (req, socket) => {
    const upgrade = (req.headers.upgrade || '').toLowerCase();
    const key = req.headers['sec-websocket-key'];
    if (upgrade !== 'websocket' || !key) {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return;
    }

    const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
    const headers = [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '\r\n'
    ].join('\r\n');
    socket.write(headers);

    let client;
    client = attachWsClient(
      socket,
      (c, msg) => handleWsMessage(c, msg),
      (c) => {
        clients.delete(c);
        leaveCurrentRoom(c);
      }
    );
    clients.add(client);
  });

  return { server, rooms, clients };
}

// Start server when executed directly
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '0.0.0.0';
  const { server } = createChessServer(__dirname);
  server.listen(port, host, () => {
    console.log(`Grandmaster Chess Studio listening on http://localhost:${port}`);
  });
}
