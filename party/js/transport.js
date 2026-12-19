// ============================================================
// 실시간 통신 계층
//  1) BroadcastChannel — 같은 브라우저/기기 안의 여러 탭 (테스트·같은 PC용, 즉시 연결)
//  2) PeerJS(WebRTC P2P) — 폰 ↔ 큰 화면 (인터넷 시그널링, 데이터는 P2P)
// 컨트롤러는 먼저 BroadcastChannel 핸드셰이크를 시도하고,
// 응답이 없으면 자동으로 PeerJS 로 넘어간다.
// ============================================================
const CH_PREFIX = 'ondal-party-v1-';
const PEER_PREFIX = 'ondalparty-v1-';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class HostTransport {
  constructor(code, handlers = {}) {
    this.code = code;
    this.handlers = handlers; // { onLink, onMessage, onLinkClose, onStatus }
    this.bc = null;
    this.peer = null;
    this.links = new Map();
    this.status = { bc: false, peer: 'connecting' };
    this._closed = false;
  }

  start() {
    try {
      this.bc = new BroadcastChannel(CH_PREFIX + this.code);
      this.bc.onmessage = (ev) => this._onBc(ev.data);
      this.status.bc = true;
    } catch (e) {
      this.status.bc = false;
    }
    this._emitStatus();
    this._startPeer();
  }

  _emitStatus() {
    this.handlers.onStatus && this.handlers.onStatus({ ...this.status });
  }

  _startPeer() {
    if (!window.Peer) {
      this.status.peer = 'offline';
      this._emitStatus();
      return;
    }
    try {
      const peer = new Peer(PEER_PREFIX + this.code.toLowerCase(), { debug: 0 });
      this.peer = peer;
      peer.on('open', () => {
        if (this._closed) return;
        this.status.peer = 'ready';
        this._emitStatus();
      });
      peer.on('error', (err) => {
        const type = err && err.type;
        console.warn('[party] host peer error:', type);
        if (this._closed) return;
        if (type === 'unavailable-id') {
          this.status.peer = 'unavailable';
        } else if (this.status.peer !== 'ready') {
          this.status.peer = 'error';
        }
        this._emitStatus();
      });
      peer.on('disconnected', () => {
        if (this._closed) return;
        // 시그널링 서버와 끊겨도 이미 맺어진 P2P 연결은 유지된다.
        try { peer.reconnect(); } catch (e) { /* ignore */ }
      });
      peer.on('connection', (conn) => this._onPeerConn(conn));
    } catch (e) {
      this.status.peer = 'error';
      this._emitStatus();
    }
  }

  _onPeerConn(conn) {
    if (this._closed) return;
    const id = 'peer:' + conn.peer;
    const old = this.links.get(id);
    if (old) this._removeLink(id);
    const link = {
      id,
      kind: 'peer',
      send: (msg) => { try { if (conn.open) conn.send(msg); } catch (e) { /* ignore */ } },
      close: () => { try { conn.close(); } catch (e) { /* ignore */ } },
    };
    this.links.set(id, link);
    this.handlers.onLink && this.handlers.onLink(link);
    conn.on('data', (data) => {
      if (this._closed) return;
      this.handlers.onMessage && this.handlers.onMessage(link, data);
    });
    const drop = () => this._removeLink(id);
    conn.on('close', drop);
    conn.on('error', drop);
  }

  _onBc(data) {
    if (this._closed || !data || data.__p !== 1 || !data.from) return;
    const cid = data.from;
    const id = 'bc:' + cid;
    let link = this.links.get(id);
    if (!link) {
      link = {
        id,
        kind: 'bc',
        send: (msg) => { try { this.bc.postMessage({ __p: 1, to: cid, msg }); } catch (e) { /* ignore */ } },
        close: () => this._removeLink(id),
      };
      this.links.set(id, link);
      this.handlers.onLink && this.handlers.onLink(link);
    }
    if (data.msg) this.handlers.onMessage && this.handlers.onMessage(link, data.msg);
  }

  _removeLink(id) {
    const link = this.links.get(id);
    if (!link) return;
    this.links.delete(id);
    this.handlers.onLinkClose && this.handlers.onLinkClose(link);
  }

  sendTo(linkOrId, msg) {
    const link = typeof linkOrId === 'string' ? this.links.get(linkOrId) : linkOrId;
    if (link) link.send(msg);
  }

  broadcast(msg) {
    for (const link of this.links.values()) link.send(msg);
  }

  close() {
    this._closed = true;
    for (const link of this.links.values()) { try { link.close(); } catch (e) { /* ignore */ } }
    this.links.clear();
    try { this.bc && this.bc.close(); } catch (e) { /* ignore */ }
    try { this.peer && this.peer.destroy(); } catch (e) { /* ignore */ }
    this.peer = null;
    this.bc = null;
  }
}

export class ControllerTransport {
  constructor(code, handlers = {}) {
    this.code = code;
    this.peerId = PEER_PREFIX + code.toLowerCase();
    this.handlers = handlers; // { onMessage, onStatus }
    this.clientId = 'c' + Math.random().toString(36).slice(2, 10);
    this.bc = null;
    this.peer = null;
    this.conn = null;
    this.mode = null; // 'bc' | 'peer'
    this._closed = false;
    this._onUnload = () => { if (this.mode) { try { this.send({ t: 'leave' }); } catch (e) { /* ignore */ } } };
    window.addEventListener('beforeunload', this._onUnload);
  }

  _status(s) {
    this.handlers.onStatus && this.handlers.onStatus(s);
  }

  _handleHostData(msg) {
    if (this._closed || !msg) return;
    this.handlers.onMessage && this.handlers.onMessage(msg);
  }

  async connect() {
    this._status('connecting-bc');
    const okBc = await this._tryBc();
    if (okBc) {
      this.mode = 'bc';
      this._status('connected-bc');
      return true;
    }
    if (this._closed) return false;
    this._status('connecting-peer');
    const okPeer = await this._connectPeer();
    if (okPeer) {
      this.mode = 'peer';
      this._status('connected-peer');
      return true;
    }
    if (!this._closed) this._status('failed');
    return false;
  }

  _tryBc() {
    return new Promise((resolve) => {
      let bc = null;
      try { bc = new BroadcastChannel(CH_PREFIX + this.code); } catch (e) { return resolve(false); }
      let done = false;
      let timer = null;
      let to = null;
      const finish = (ok) => {
        if (done) return;
        done = true;
        clearInterval(timer);
        clearTimeout(to);
        if (ok) this.bc = bc;
        else { try { bc.close(); } catch (e) { /* ignore */ } this.bc = null; }
        resolve(ok);
      };
      bc.onmessage = (ev) => {
        const d = ev.data;
        if (d && d.__p === 1 && d.to === this.clientId && d.msg) {
          if (d.msg.t === 'welcome' && !done) {
            // welcome 처리 중 바로 send() 할 수 있도록 모드를 먼저 확정
            this.mode = 'bc';
            finish(true);
            this._handleHostData(d.msg);
          } else {
            this._handleHostData(d.msg);
          }
        }
      };
      const say = () => { try { bc.postMessage({ __p: 1, from: this.clientId, msg: { t: 'hello' } }); } catch (e) { /* ignore */ } };
      say();
      timer = setInterval(say, 220);
      to = setTimeout(() => finish(false), 1200);
    });
  }

  async _connectPeer() {
    if (!window.Peer) return false;
    let peer;
    try { peer = new Peer(undefined, { debug: 0 }); } catch (e) { return false; }
    this.peer = peer;
    peer.on('error', (err) => {
      const t = err && err.type;
      // peer-unavailable 은 아래 연결 재시도에서 처리
      if (t && t !== 'peer-unavailable') console.warn('[party] controller peer error:', t);
    });
    const opened = await new Promise((resolve) => {
      let done = false;
      const fin = (v) => { if (!done) { done = true; clearTimeout(t); resolve(v); } };
      const t = setTimeout(() => fin(false), 8000);
      peer.on('open', () => fin(true));
      peer.on('error', () => fin(false));
    });
    if (!opened || this._closed) {
      try { peer.destroy(); } catch (e) { /* ignore */ }
      this.peer = null;
      return false;
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      if (this._closed) return false;
      const ok = await this._peerAttempt(peer, 6500);
      if (ok) return true;
      if (this._closed) return false;
      await sleep(1300);
    }
    try { peer.destroy(); } catch (e) { /* ignore */ }
    this.peer = null;
    return false;
  }

  _peerAttempt(peer, timeoutMs) {
    return new Promise((resolve) => {
      let conn = null;
      let done = false;
      let helloTimer = null;
      const finish = (ok) => {
        if (done) return;
        done = true;
        clearTimeout(to);
        clearInterval(helloTimer);
        if (ok) this.conn = conn;
        else { try { conn && conn.close(); } catch (e) { /* ignore */ } }
        resolve(ok);
      };
      const to = setTimeout(() => finish(false), timeoutMs);
      try {
        conn = peer.connect(this.peerId, { reliable: true, serialization: 'json' });
        this._lastConn = conn;
      } catch (e) {
        return finish(false);
      }
      const hello = () => { try { if (conn.open) conn.send({ t: 'hello' }); } catch (e) { /* ignore */ } };
      conn.on('open', () => { hello(); helloTimer = setInterval(hello, 1000); });
      conn.on('data', (data) => {
        if (done) return;
        if (data && data.t === 'welcome') {
          this.mode = 'peer';
          finish(true);
          this._handleHostData(data);
        } else {
          this._handleHostData(data);
        }
      });
      conn.on('error', () => finish(false));
      conn.on('close', () => {
        if (!done) finish(false);
        else if (!this._closed && this.mode === 'peer' && this.handlers.onStatus) this.handlers.onStatus('disconnected');
      });
    });
  }

  send(msg) {
    if (this._closed) return;
    if (this.mode === 'bc' && this.bc) {
      try { this.bc.postMessage({ __p: 1, from: this.clientId, msg }); } catch (e) { /* ignore */ }
    } else if (this.mode === 'peer' && this.conn) {
      try { if (this.conn.open) this.conn.send(msg); } catch (e) { /* ignore */ }
    }
  }

  close() {
    this._closed = true;
    window.removeEventListener('beforeunload', this._onUnload);
    try { this.bc && this.bc.close(); } catch (e) { /* ignore */ }
    try { this.conn && this.conn.close(); } catch (e) { /* ignore */ }
    try { this.peer && this.peer.destroy(); } catch (e) { /* ignore */ }
    this.bc = null; this.conn = null; this.peer = null;
  }
}
