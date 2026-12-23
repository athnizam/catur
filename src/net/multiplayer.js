// Unified Online Multiplayer Client supporting:
// 1. WebSocket Rooms (via server.js)
// 2. WebRTC DataChannel P2P (Auto-signaled over WebSocket OR Serverless Manual Copy/Paste SDP)

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' }
];

export class MultiplayerClient {
  constructor() {
    this.listeners = new Map();
    this.ws = null;
    this.wsConnected = false;

    this.pc = null;
    this.dc = null;
    this.transport = 'ws'; // 'ws' | 'webrtc' | 'webrtc-manual'
    this.roomCode = null;
    this.role = null;
    this.localColor = null;
    this.playerName = 'Player';
    this.opponentName = 'Opponent';
    this.state = 'idle'; // 'idle' | 'connecting' | 'waiting' | 'connected'
  }

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return () => this.listeners.get(event)?.delete(fn);
  }

  emit(event, data) {
    const set = this.listeners.get(event);
    if (set) {
      for (const fn of set) fn(data);
    }
  }

  getDefaultWsUrl() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${location.host}`;
  }

  connectWS(url = this.getDefaultWsUrl()) {
    return new Promise((resolve, reject) => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        resolve();
        return;
      }
      this.disconnectWS();
      this.state = 'connecting';
      this.emit('status', { state: 'connecting', message: `Connecting to ${url}...` });

      let settled = false;
      const ws = new WebSocket(url);
      this.ws = ws;

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try { ws.close(); } catch {}
          reject(new Error('WebSocket server unreachable (static hosting? Use Manual WebRTC P2P).'));
        }
      }, 3500);

      ws.onopen = () => {
        clearTimeout(timer);
        this.wsConnected = true;
        this.state = 'idle';
        this.emit('ws_open', { url });
        this.emit('status', { state: 'ws_ready', message: 'Connected to Arena server' });
        ws.send(JSON.stringify({ type: 'list_rooms' }));
        if (!settled) { settled = true; resolve(); }
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          this._handleWsMessage(msg);
        } catch {
          // Ignore malformed server message
        }
      };

      ws.onerror = () => {
        clearTimeout(timer);
        this.wsConnected = false;
        if (!settled) {
          settled = true;
          this.state = 'idle';
          reject(new Error('Unable to connect to WebSocket server'));
        }
      };

      ws.onclose = () => {
        clearTimeout(timer);
        this.wsConnected = false;
        this.emit('ws_close', {});
        if (this.state === 'waiting') {
          this.state = 'idle';
          this.emit('status', { state: 'idle', message: 'Disconnected from Arena server' });
        }
      };
    });
  }

  disconnectWS() {
    if (this.ws) {
      try { this.ws.close(); } catch {}
      this.ws = null;
    }
    this.wsConnected = false;
  }

  _sendWS(obj) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(obj));
      return true;
    }
    return false;
  }

  listRooms() {
    return this._sendWS({ type: 'list_rooms' });
  }

  createRoom({ playerName, colorPref = 'random', timeControl, isPublic = true, transport = 'ws' }) {
    this.playerName = playerName || 'Player';
    this.transport = transport;
    return this._sendWS({
      type: 'create_room',
      playerName: this.playerName,
      colorPref,
      timeControl,
      isPublic,
      transport
    });
  }

  joinRoom({ code, playerName }) {
    this.playerName = playerName || 'Guest';
    return this._sendWS({
      type: 'join_room',
      code: String(code || '').trim().toUpperCase(),
      playerName: this.playerName
    });
  }

  leaveMatch() {
    this._sendWS({ type: 'leave_room' });
    this._closePeerConnection();
    this.roomCode = null;
    this.role = null;
    this.localColor = null;
    this.state = 'idle';
    this.emit('status', { state: 'idle', message: 'Left online match' });
  }

  _handleWsMessage(msg) {
    switch (msg.type) {
      case 'rooms_list':
        this.emit('rooms', msg.rooms || []);
        break;
      case 'room_created':
        this.roomCode = msg.code;
        this.role = 'host';
        this.transport = msg.transport || 'ws';
        this.state = 'waiting';
        this.emit('room_created', msg);
        this.emit('status', { state: 'waiting', message: `Room ${msg.code} open — waiting for opponent...` });
        break;
      case 'room_matched':
        this.roomCode = msg.code;
        this.role = msg.role;
        this.localColor = msg.color;
        this.opponentName = msg.opponentName;
        this.transport = msg.transport || 'ws';
        if (this.transport === 'webrtc') {
          this.state = 'connecting';
          this.emit('status', { state: 'connecting', message: `Matched with ${msg.opponentName}. Establishing WebRTC P2P tunnel...` });
          this._startAutoWebRTC(msg);
        } else {
          this.state = 'connected';
          this.emit('matched', msg);
          this.emit('status', { state: 'connected', message: `Connected vs ${msg.opponentName} (WebSocket)` });
        }
        break;
      case 'signal':
        this._handleRemoteSignal(msg.signal);
        break;
      case 'peer_disconnected':
        this.emit('peer_disconnected', msg);
        this.state = 'idle';
        this.emit('status', { state: 'disconnected', message: `${msg.name || 'Opponent'} disconnected` });
        break;
      case 'error':
        this.emit('error', msg.message || 'Server error');
        break;
      default:
        // Game messages over WS
        this._handleIncomingGamePacket(msg);
        break;
    }
  }

  _handleIncomingGamePacket(msg) {
    switch (msg.type) {
      case 'move': this.emit('move', msg); break;
      case 'clock_sync': this.emit('clock_sync', msg); break;
      case 'resign': this.emit('resign', msg); break;
      case 'offer_draw': this.emit('draw_offer', msg); break;
      case 'accept_draw': this.emit('draw_accept', msg); break;
      case 'decline_draw': this.emit('draw_decline', msg); break;
      case 'rematch_request': this.emit('rematch_request', msg); break;
      case 'rematch_accept': this.emit('rematch_accept', msg); break;
      case 'chat': this.emit('chat', msg); break;
      case 'webrtc_hello':
        if (this.transport === 'webrtc-manual' && msg.opponentName) {
          this.opponentName = msg.opponentName;
          this.emit('matched', {
            code: 'P2P-DIRECT',
            color: this.localColor,
            yourName: this.playerName,
            opponentName: this.opponentName,
            timeControl: msg.timeControl,
            transport: 'webrtc-manual'
          });
        }
        break;
    }
  }

  // Send gameplay packet over active transport (WebRTC DataChannel or WebSocket)
  sendPacket(packet) {
    if ((this.transport === 'webrtc' || this.transport === 'webrtc-manual') &&
        this.dc && this.dc.readyState === 'open') {
      this.dc.send(JSON.stringify(packet));
      return true;
    }
    return this._sendWS(packet);
  }

  sendMove(moveData) {
    return this.sendPacket({ type: 'move', ...moveData });
  }

  sendResign() {
    return this.sendPacket({ type: 'resign' });
  }

  sendDrawOffer() {
    return this.sendPacket({ type: 'offer_draw' });
  }

  sendDrawAccept() {
    return this.sendPacket({ type: 'accept_draw' });
  }

  sendDrawDecline() {
    return this.sendPacket({ type: 'decline_draw' });
  }

  sendRematchRequest() {
    return this.sendPacket({ type: 'rematch_request' });
  }

  sendRematchAccept() {
    return this.sendPacket({ type: 'rematch_accept' });
  }

  sendChat(text) {
    return this.sendPacket({ type: 'chat', text: String(text).slice(0, 300), sender: this.playerName });
  }

  // --- WebRTC Setup (Auto-signaled over WS) ---
  _closePeerConnection() {
    if (this.dc) {
      try { this.dc.close(); } catch {}
      this.dc = null;
    }
    if (this.pc) {
      try { this.pc.close(); } catch {}
      this.pc = null;
    }
  }

  _wireDataChannel(dc, onOpenCallback) {
    this.dc = dc;
    dc.onopen = () => {
      this.state = 'connected';
      if (onOpenCallback) onOpenCallback();
    };
    dc.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        this._handleIncomingGamePacket(msg);
      } catch {}
    };
    dc.onclose = () => {
      if (this.state === 'connected') {
        this.state = 'idle';
        this.emit('peer_disconnected', { name: this.opponentName });
        this.emit('status', { state: 'disconnected', message: 'WebRTC DataChannel closed' });
      }
    };
  }

  async _startAutoWebRTC(matchInfo) {
    this._closePeerConnection();
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    this.pc = pc;

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this._sendWS({ type: 'signal', signal: { kind: 'ice', candidate: ev.candidate } });
      }
    };

    const onDcReady = () => {
      this.emit('matched', matchInfo);
      this.emit('status', { state: 'connected', message: `P2P WebRTC connected vs ${matchInfo.opponentName}` });
    };

    if (this.role === 'host') {
      const dc = pc.createDataChannel('chess-sync', { ordered: true });
      this._wireDataChannel(dc, onDcReady);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this._sendWS({ type: 'signal', signal: { kind: 'sdp', sdp: pc.localDescription } });
    } else {
      pc.ondatachannel = (ev) => {
        this._wireDataChannel(ev.channel, onDcReady);
      };
    }
  }

  async _handleRemoteSignal(signal) {
    if (!this.pc || !signal) return;
    try {
      if (signal.kind === 'sdp') {
        await this.pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        if (signal.sdp.type === 'offer') {
          const answer = await this.pc.createAnswer();
          await this.pc.setLocalDescription(answer);
          this._sendWS({ type: 'signal', signal: { kind: 'sdp', sdp: this.pc.localDescription } });
        }
      } else if (signal.kind === 'ice' && signal.candidate) {
        await this.pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
      }
    } catch (err) {
      this.emit('error', `WebRTC signaling error: ${err.message}`);
    }
  }

  // --- Serverless Manual WebRTC P2P (Copy/Paste compressed SDP tokens) ---
  _waitForIceComplete(pc, timeoutMs = 2500) {
    return new Promise((resolve) => {
      if (pc.iceGatheringState === 'complete') {
        resolve();
        return;
      }
      const done = () => {
        clearTimeout(t);
        pc.removeEventListener('icegatheringstatechange', check);
        resolve();
      };
      const check = () => {
        if (pc.iceGatheringState === 'complete') done();
      };
      const t = setTimeout(done, timeoutMs);
      pc.addEventListener('icegatheringstatechange', check);
    });
  }

  async createManualOffer({ playerName, color = 'w', timeControl }) {
    this._closePeerConnection();
    this.transport = 'webrtc-manual';
    this.role = 'host';
    this.playerName = playerName || 'Host';
    this.localColor = color;

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    this.pc = pc;
    const dc = pc.createDataChannel('chess-sync', { ordered: true });
    this._wireDataChannel(dc, () => {
      dc.send(JSON.stringify({ type: 'webrtc_hello', opponentName: this.playerName, timeControl }));
      this.emit('status', { state: 'connected', message: 'P2P WebRTC connected (Direct)!' });
    });

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await this._waitForIceComplete(pc);

    const payload = {
      sdp: pc.localDescription,
      hostName: this.playerName,
      hostColor: color,
      timeControl
    };
    return btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
  }

  async acceptManualOffer(offerToken, { playerName }) {
    this._closePeerConnection();
    const decoded = JSON.parse(decodeURIComponent(escape(atob(offerToken.trim()))));
    this.transport = 'webrtc-manual';
    this.role = 'guest';
    this.playerName = playerName || 'Guest';
    this.opponentName = decoded.hostName || 'Host';
    this.localColor = decoded.hostColor === 'w' ? 'b' : 'w';

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    this.pc = pc;

    pc.ondatachannel = (ev) => {
      this._wireDataChannel(ev.channel, () => {
        ev.channel.send(JSON.stringify({ type: 'webrtc_hello', opponentName: this.playerName }));
        this.emit('matched', {
          code: 'P2P-DIRECT',
          color: this.localColor,
          yourName: this.playerName,
          opponentName: this.opponentName,
          timeControl: decoded.timeControl,
          transport: 'webrtc-manual'
        });
        this.emit('status', { state: 'connected', message: `P2P WebRTC connected vs ${this.opponentName}` });
      });
    };

    await pc.setRemoteDescription(new RTCSessionDescription(decoded.sdp));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await this._waitForIceComplete(pc);

    const answerPayload = {
      sdp: pc.localDescription,
      guestName: this.playerName
    };
    return btoa(unescape(encodeURIComponent(JSON.stringify(answerPayload))));
  }

  async completeManualAnswer(answerToken) {
    if (!this.pc) throw new Error('No active offer waiting for an answer');
    const decoded = JSON.parse(decodeURIComponent(escape(atob(answerToken.trim()))));
    this.opponentName = decoded.guestName || 'Guest';
    await this.pc.setRemoteDescription(new RTCSessionDescription(decoded.sdp));
  }
}
