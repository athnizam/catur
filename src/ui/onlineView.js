// Online Arena UI: WebSocket Rooms, Open Lobby, WebRTC Auto-Signaling & Serverless Manual P2P, Chat

import { TIME_CONTROLS } from './clockView.js';

export class OnlineView {
  constructor(containerEl, mpClient, { onMatchStart, onSystemNotice } = {}) {
    this.container = containerEl;
    this.mp = mpClient;
    this.onMatchStart = onMatchStart || (() => {});
    this.onSystemNotice = onSystemNotice || (() => {});

    this.mode = 'ws'; // 'ws' | 'webrtc-auto' | 'webrtc-manual'
    this.rooms = [];
    this.chatLog = [];

    this._render();
    this._bindClientEvents();
  }

  _render() {
    const tcOptions = TIME_CONTROLS.filter(t => !t.unlimited).map(t =>
      `<option value="${t.id}" ${t.id === '5+3' ? 'selected' : ''}>${t.label} (${t.category})</option>`
    ).join('');

    this.container.innerHTML = `
      <div class="online-panel">
        <div class="online-status-bar">
          <span class="conn-dot" id="onlineConnDot"></span>
          <span class="conn-text" id="onlineConnText">Disconnected — choose WebSocket or WebRTC P2P</span>
        </div>

        <div class="subtabs">
          <button type="button" class="subtab-btn active" data-omode="ws">WebSocket Room</button>
          <button type="button" class="subtab-btn" data-omode="webrtc-auto">WebRTC (Auto)</button>
          <button type="button" class="subtab-btn" data-omode="webrtc-manual">WebRTC (Manual P2P)</button>
        </div>

        <div class="online-form-row">
          <label>Your Name
            <input type="text" id="onlinePlayerName" value="Player" maxlength="20" />
          </label>
          <label>Time Control
            <select id="onlineTimeControl">${tcOptions}</select>
          </label>
        </div>

        <!-- WebSocket / WebRTC-Auto Lobby Section -->
        <div id="onlineServerPane">
          <div class="online-server-row">
            <input type="text" id="onlineWsUrl" placeholder="ws://localhost:3000" />
            <button type="button" class="btn btn-sm" id="btnConnectWs">Connect</button>
          </div>

          <div class="online-actions-grid">
            <div class="online-card">
              <h4>Create Room</h4>
              <div class="online-form-row">
                <label>Play As
                  <select id="onlineColorPref">
                    <option value="random">Random</option>
                    <option value="w">White</option>
                    <option value="b">Black</option>
                  </select>
                </label>
                <label class="checkbox-inline">
                  <input type="checkbox" id="onlinePublicRoom" checked /> Public Lobby
                </label>
              </div>
              <button type="button" class="btn btn-gold btn-full" id="btnCreateRoom">Create Match Room</button>
              <div id="createdRoomBanner" class="room-code-banner hidden"></div>
            </div>

            <div class="online-card">
              <h4>Join by Code</h4>
              <div class="join-code-row">
                <input type="text" id="joinRoomCodeInput" placeholder="ROOM CODE (e.g. K4M9P2)" maxlength="8" />
                <button type="button" class="btn btn-primary" id="btnJoinRoom">Join</button>
              </div>
              <div class="sub-label" style="margin-top:10px;">Open Lobby Rooms <button type="button" class="link-btn" id="btnRefreshRooms">Refresh</button></div>
              <div id="openRoomsList" class="open-rooms-list">
                <div class="muted-hint">Connect to server to view open rooms.</div>
              </div>
            </div>
          </div>
        </div>

        <!-- Serverless Manual WebRTC P2P Section -->
        <div id="onlineManualPane" class="hidden">
          <div class="online-card">
            <h4>Serverless Peer-to-Peer (Copy/Paste SDP)</h4>
            <p class="muted-hint">Works over any static file host with zero WebSocket server. Host generates Offer, Guest pastes Offer to create Answer, Host pastes Answer.</p>
            <div class="online-form-row">
              <label>Host Plays As
                <select id="manualHostColor">
                  <option value="w">White</option>
                  <option value="b">Black</option>
                </select>
              </label>
              <button type="button" class="btn btn-gold" id="btnManualCreateOffer">1. Host: Generate Offer</button>
            </div>
            <label>Offer / Remote Offer Token
              <textarea id="manualOfferBox" rows="3" placeholder="Host: generated Offer appears here. Guest: paste Host's Offer here."></textarea>
            </label>
            <div class="btn-row">
              <button type="button" class="btn btn-sm" id="btnManualCopyOffer">Copy Offer</button>
              <button type="button" class="btn btn-primary btn-sm" id="btnManualAcceptOffer">2. Guest: Accept Offer & Create Answer</button>
            </div>
            <label style="margin-top:8px;">Answer Token
              <textarea id="manualAnswerBox" rows="3" placeholder="Guest: generated Answer appears here. Host: paste Guest's Answer here."></textarea>
            </label>
            <div class="btn-row">
              <button type="button" class="btn btn-sm" id="btnManualCopyAnswer">Copy Answer</button>
              <button type="button" class="btn btn-gold btn-sm" id="btnManualComplete">3. Host: Connect with Answer</button>
            </div>
          </div>
        </div>

        <!-- Active Match & Chat -->
        <div id="onlineActiveCard" class="online-card hidden">
          <div class="online-match-head">
            <span id="onlineMatchSummary">Active Online Match</span>
            <button type="button" class="btn btn-danger btn-xs" id="btnLeaveOnline">Leave Match</button>
          </div>
          <div id="onlineChatLog" class="chat-log"></div>
          <div class="chat-input-row">
            <input type="text" id="onlineChatInput" placeholder="Message opponent..." maxlength="240" />
            <button type="button" class="btn btn-sm" id="btnSendChat">Send</button>
          </div>
        </div>
      </div>
    `;

    const wsInput = this.container.querySelector('#onlineWsUrl');
    wsInput.value = this.mp.getDefaultWsUrl();

    this._bindDOMEvents();
  }

  _getSelectedTimeControl() {
    const id = this.container.querySelector('#onlineTimeControl').value;
    return TIME_CONTROLS.find(t => t.id === id) || TIME_CONTROLS[6];
  }

  _bindDOMEvents() {
    const q = (sel) => this.container.querySelector(sel);

    this.container.querySelectorAll('[data-omode]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.mode = btn.dataset.omode;
        this.container.querySelectorAll('[data-omode]').forEach(b => b.classList.toggle('active', b === btn));
        const isManual = this.mode === 'webrtc-manual';
        q('#onlineServerPane').classList.toggle('hidden', isManual);
        q('#onlineManualPane').classList.toggle('hidden', !isManual);
      });
    });

    q('#btnConnectWs').addEventListener('click', async () => {
      const url = q('#onlineWsUrl').value.trim() || this.mp.getDefaultWsUrl();
      try {
        await this.mp.connectWS(url);
      } catch (err) {
        this.onSystemNotice(err.message, 'error');
      }
    });

    q('#btnCreateRoom').addEventListener('click', async () => {
      const url = q('#onlineWsUrl').value.trim() || this.mp.getDefaultWsUrl();
      try {
        if (!this.mp.wsConnected) await this.mp.connectWS(url);
        this.mp.createRoom({
          playerName: q('#onlinePlayerName').value.trim() || 'Player',
          colorPref: q('#onlineColorPref').value,
          timeControl: this._getSelectedTimeControl(),
          isPublic: q('#onlinePublicRoom').checked,
          transport: this.mode === 'webrtc-auto' ? 'webrtc' : 'ws'
        });
      } catch (err) {
        this.onSystemNotice(err.message, 'error');
      }
    });

    q('#btnJoinRoom').addEventListener('click', async () => {
      const code = q('#joinRoomCodeInput').value.trim().toUpperCase();
      if (!code) return;
      const url = q('#onlineWsUrl').value.trim() || this.mp.getDefaultWsUrl();
      try {
        if (!this.mp.wsConnected) await this.mp.connectWS(url);
        this.mp.joinRoom({
          code,
          playerName: q('#onlinePlayerName').value.trim() || 'Guest'
        });
      } catch (err) {
        this.onSystemNotice(err.message, 'error');
      }
    });

    q('#btnRefreshRooms').addEventListener('click', async () => {
      const url = q('#onlineWsUrl').value.trim() || this.mp.getDefaultWsUrl();
      try {
        if (!this.mp.wsConnected) await this.mp.connectWS(url);
        this.mp.listRooms();
      } catch (err) {
        this.onSystemNotice(err.message, 'error');
      }
    });

    // Manual WebRTC P2P flow
    q('#btnManualCreateOffer').addEventListener('click', async () => {
      try {
        const token = await this.mp.createManualOffer({
          playerName: q('#onlinePlayerName').value.trim() || 'Host',
          color: q('#manualHostColor').value,
          timeControl: this._getSelectedTimeControl()
        });
        q('#manualOfferBox').value = token;
        this.onSystemNotice('Offer token created! Send it to your opponent.', 'info');
      } catch (err) {
        this.onSystemNotice(err.message, 'error');
      }
    });

    q('#btnManualCopyOffer').addEventListener('click', () => {
      navigator.clipboard?.writeText(q('#manualOfferBox').value);
      this.onSystemNotice('Offer copied to clipboard', 'info');
    });

    q('#btnManualAcceptOffer').addEventListener('click', async () => {
      const offer = q('#manualOfferBox').value.trim();
      if (!offer) return this.onSystemNotice('Paste the host Offer token first', 'error');
      try {
        const answer = await this.mp.acceptManualOffer(offer, {
          playerName: q('#onlinePlayerName').value.trim() || 'Guest'
        });
        q('#manualAnswerBox').value = answer;
        this.onSystemNotice('Answer created! Send it back to the host.', 'info');
      } catch (err) {
        this.onSystemNotice(`Invalid offer: ${err.message}`, 'error');
      }
    });

    q('#btnManualCopyAnswer').addEventListener('click', () => {
      navigator.clipboard?.writeText(q('#manualAnswerBox').value);
      this.onSystemNotice('Answer copied to clipboard', 'info');
    });

    q('#btnManualComplete').addEventListener('click', async () => {
      const ans = q('#manualAnswerBox').value.trim();
      if (!ans) return this.onSystemNotice('Paste the guest Answer token first', 'error');
      try {
        await this.mp.completeManualAnswer(ans);
      } catch (err) {
        this.onSystemNotice(`Invalid answer: ${err.message}`, 'error');
      }
    });

    q('#btnLeaveOnline').addEventListener('click', () => {
      this.mp.leaveMatch();
      q('#onlineActiveCard').classList.add('hidden');
      q('#createdRoomBanner').classList.add('hidden');
    });

    const sendChat = () => {
      const inp = q('#onlineChatInput');
      const txt = inp.value.trim();
      if (!txt) return;
      if (this.mp.sendChat(txt)) {
        this.appendChat(this.mp.playerName, txt, true);
        inp.value = '';
      }
    };
    q('#btnSendChat').addEventListener('click', sendChat);
    q('#onlineChatInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') sendChat();
    });
  }

  _bindClientEvents() {
    const q = (sel) => this.container.querySelector(sel);

    this.mp.on('status', ({ state, message }) => {
      const dot = q('#onlineConnDot');
      const txt = q('#onlineConnText');
      if (dot) dot.dataset.state = state;
      if (txt) txt.textContent = message;
    });

    this.mp.on('room_created', (msg) => {
      const banner = q('#createdRoomBanner');
      banner.classList.remove('hidden');
      banner.innerHTML = `
        <span>Room Code: <strong>${msg.code}</strong></span>
        <button type="button" class="btn btn-xs" id="btnCopyRoomCode">Copy</button>
      `;
      banner.querySelector('#btnCopyRoomCode').addEventListener('click', () => {
        navigator.clipboard?.writeText(msg.code);
        this.onSystemNotice(`Copied room code ${msg.code}`, 'info');
      });
    });

    this.mp.on('rooms', (rooms) => {
      this.rooms = rooms;
      const list = q('#openRoomsList');
      if (!rooms || rooms.length === 0) {
        list.innerHTML = `<div class="muted-hint">No open rooms right now. Create one!</div>`;
        return;
      }
      list.innerHTML = rooms.map(r => `
        <div class="open-room-item">
          <div>
            <strong>${this._esc(r.hostName)}</strong>
            <span class="room-meta">${this._esc(r.code)} • ${this._esc(r.timeControl?.label || '5+3')} • ${r.transport === 'webrtc' ? 'WebRTC' : 'WS'}</span>
          </div>
          <button type="button" class="btn btn-xs btn-primary" data-join="${this._esc(r.code)}">Join</button>
        </div>
      `).join('');

      list.querySelectorAll('[data-join]').forEach(btn => {
        btn.addEventListener('click', () => {
          this.mp.joinRoom({
            code: btn.dataset.join,
            playerName: q('#onlinePlayerName').value.trim() || 'Guest'
          });
        });
      });
    });

    this.mp.on('matched', (info) => {
      q('#createdRoomBanner').classList.add('hidden');
      q('#onlineActiveCard').classList.remove('hidden');
      q('#onlineMatchSummary').textContent = `${info.yourName} (${info.color === 'w' ? 'White' : 'Black'}) vs ${info.opponentName} [${info.code}]`;
      this.chatLog = [];
      q('#onlineChatLog').innerHTML = `<div class="chat-sys">Connected via ${info.transport.toUpperCase()}. Good luck!</div>`;
      this.onMatchStart(info);
    });

    this.mp.on('chat', (msg) => {
      this.appendChat(msg.sender || msg.fromName || 'Opponent', msg.text, false);
    });

    this.mp.on('error', (errMsg) => {
      this.onSystemNotice(errMsg, 'error');
    });
  }

  appendChat(sender, text, isSelf) {
    const log = this.container.querySelector('#onlineChatLog');
    if (!log) return;
    const div = document.createElement('div');
    div.className = `chat-msg ${isSelf ? 'self' : 'peer'}`;
    div.innerHTML = `<span class="chat-sender">${this._esc(sender)}:</span> ${this._esc(text)}`;
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
  }

  _esc(s) {
    return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
}
