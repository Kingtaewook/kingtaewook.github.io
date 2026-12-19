// ============================================================
// 실시간 통신 계층 v2
//  1) BroadcastChannel — 같은 브라우저/기기 안의 여러 탭 (즉시 연결, 우선 경로)
//  2) Trystero(nostr 공개 릴레이) — 폰 ↔ 큰 화면
//     · 시그널링: 공개 Nostr 릴레이 여러 곳에 동시 접속(계정·키·서버 불필요)
//     · 데이터: WebRTC P2P (STUN 은 Trystero 기본값 = Google/Cloudflare)
// 컨트롤러는 먼저 BroadcastChannel 핸드셰이크를 시도하고,
// 응답이 없으면 자동으로 공개 릴레이(Trystero) 로 넘어간다.
// ============================================================
import { joinRoom, getRelaySockets } from '../vendor/trystero/nostr.js';

const CH_PREFIX = 'ondal-party-v1-';
const ROOM_PREFIX = 'ondalparty-v1-';
const APP_ID = 'ondal-party-arena';
// 공개 Nostr 릴레이(WSS 443). 여러 곳에 동시에 붙어, 한 곳만 살아 있어도 서로를 찾는다.
// (2026-12-19 실측: 아래 6곳 모두 메시지 송수신 확인. damus·nostr.band 등은 속도 제한/응답 없음)
const RELAY_URLS = [
  'wss://nos.lol',
  'wss://relay.primal.net',
  'wss://relay.snort.social',
  'wss://relay.mostro.network',
  'wss://relay.nostr.com',
  'wss://nostr.mom',
];
const RELAY_TIMEOUT_MS = 15000;      // 컨트롤러: 방을 찾는 최대 대기 시간
const RELAY_READY_TIMEOUT_MS = 12000; // 호스트: 릴레이 연결 실패로 표시하기까지
const HELLO_EVERY_MS = 900;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 테스트용 ICE 설정 덮어쓰기(예: 헤드리스 브라우저에서 루프백 후보만 쓰도록 {iceServers: []})
// 일반 사용자에게는 Trystero 기본 STUN(Google·Cloudflare)이 그대로 쓰인다.
function relayConfig() {
  const cfg = { appId: APP_ID, relayUrls: RELAY_URLS };
  if (typeof window !== 'undefined' && window.__PARTY_RTC_CONFIG__) cfg.rtcConfig = window.__PARTY_RTC_CONFIG__;
  return cfg;
}

function openRelayCount() {
  let n = 0;
  try {
    const socks = getRelaySockets();
    for (const k in socks) {
      const s = socks[k];
      if (s && s.readyState === 1) n++;
    }
  } catch (e) { /* ignore */ }
  return n;
}

export class HostTransport {
  constructor(code, handlers = {}) {
    this.code = code;
    this.handlers = handlers; // { onLink, onMessage, onLinkClose, onStatus }
    this.bc = null;
    this.room = null;
    this.sendData = null;
    this.links = new Map();
    this.status = { bc: false, peer: 'connecting' };
    this._closed = false;
    this._readyTimer = null;
    this._errorTimer = null;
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
    this._startRelay();
  }

  _emitStatus() {
    this.handlers.onStatus && this.handlers.onStatus({ ...this.status });
  }

  _startRelay() {
    try {
      const room = joinRoom(relayConfig(), ROOM_PREFIX + this.code.toLowerCase());
      this.room = room;
      const [send, get] = room.makeAction('m');
      this.sendData = send;
      get((data, peerId) => this._onRelayData(peerId, data));
      room.onPeerJoin((peerId) => this._onRelayJoin(peerId));
      room.onPeerLeave((peerId) => this._removeLink('rt:' + peerId));
    } catch (e) {
      console.warn('[party] relay start failed:', e && e.message);
      this.status.peer = 'error';
      this._emitStatus();
      return;
    }
    // 공개 릴레이 중 하나라도 연결되면 원격 연결 준비 완료
    const check = () => {
      if (this._closed || this.status.peer === 'ready') return;
      if (openRelayCount() > 0) {
        this.status.peer = 'ready';
        this._emitStatus();
      }
    };
    check();
    this._readyTimer = setInterval(check, 700);
    this._errorTimer = setTimeout(() => {
      if (this._closed || this.status.peer === 'ready') return;
      this.status.peer = 'error';
      this._emitStatus();
    }, RELAY_READY_TIMEOUT_MS);
  }

  _onRelayJoin(peerId) {
    if (this._closed) return;
    const id = 'rt:' + peerId;
    if (this.links.has(id)) return;
    const link = {
      id,
      kind: 'relay',
      send: (msg) => { try { if (this.sendData) this.sendData(msg, peerId); } catch (e) { /* ignore */ } },
      close: () => { this._removeLink(id); },
    };
    this.links.set(id, link);
    this.handlers.onLink && this.handlers.onLink(link);
  }

  _onRelayData(peerId, data) {
    if (this._closed || !data) return;
    const link = this.links.get('rt:' + peerId);
    if (!link) return;
    this.handlers.onMessage && this.handlers.onMessage(link, data);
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
        close: () => { this._removeLink(id); },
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
    clearInterval(this._readyTimer);
    clearTimeout(this._errorTimer);
    this.links.clear();
    try { this.bc && this.bc.close(); } catch (e) { /* ignore */ }
    try { this.room && this.room.leave(); } catch (e) { /* ignore */ }
    this.room = null;
    this.sendData = null;
    this.bc = null;
  }
}

export class ControllerTransport {
  constructor(code, handlers = {}) {
    this.code = code;
    this.handlers = handlers; // { onMessage, onStatus }
    this.clientId = 'c' + Math.random().toString(36).slice(2, 10);
    this.bc = null;
    this.room = null;
    this.sendData = null;
    this.mode = null;        // 'bc' | 'relay'
    this.lastError = null;   // 'relay'(릴레이 연결 실패) | 'not-found'(방을 못 찾음)
    this._hostPeer = null;
    this._welcomed = false;
    this._closed = false;
    this._onUnload = () => {
      if (this.mode && this._welcomed) { try { this.send({ t: 'leave' }); } catch (e) { /* ignore */ } }
    };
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
      this._welcomed = true;
      this._status('connected-bc');
      return true;
    }
    if (this._closed) return false;
    this._status('connecting-peer');
    const okRelay = await this._connectRelay();
    if (okRelay) {
      this.mode = 'relay';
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

  _connectRelay() {
    return new Promise((resolve) => {
      let done = false;
      let relayOpened = false;
      let helloTimer = null;
      let pollTimer = null;
      let deadline = null;
      let room = null;

      const finish = (ok) => {
        if (done) return;
        done = true;
        clearInterval(helloTimer);
        clearInterval(pollTimer);
        clearTimeout(deadline);
        if (ok) {
          this._welcomed = true;
          resolve(true);
          return;
        }
        // 실패 이유: 릴레이 소켓조차 못 열었으면 'relay', 열렸는데 응답이 없으면 'not-found'
        this.lastError = relayOpened ? 'not-found' : 'relay';
        try { room && room.leave(); } catch (e) { /* ignore */ }
        if (this.room === room) this.room = null;
        this.sendData = null;
        this._hostPeer = null;
        resolve(false);
      };

      try {
        room = joinRoom(relayConfig(), ROOM_PREFIX + this.code.toLowerCase());
      } catch (e) {
        console.warn('[party] relay join failed:', e && e.message);
        finish(false);
        return;
      }
      this.room = room;
      const [send, get] = room.makeAction('m');
      this.sendData = send;

      const hello = () => {
        if (done || this._closed) return;
        try { send({ t: 'hello' }); } catch (e) { /* ignore */ }
      };

      get((data, peerId) => {
        if (this._closed || !data) return;
        if (!done) {
          // 호스트의 welcome 이 오면 연결 완료. 그 전에 오는 다른 참가자의 인사 등은 무시.
          if (data.t === 'welcome') {
            this._hostPeer = peerId;
            finish(true);
            this._handleHostData(data);
          }
          return;
        }
        this._handleHostData(data);
      });

      room.onPeerJoin((peerId) => {
        if (this._closed || done) return;
        // 새로 붙은 상대에게 바로 인사(호스트면 welcome 으로 답해 준다)
        try { send({ t: 'hello' }, peerId); } catch (e) { /* ignore */ }
      });

      room.onPeerLeave((peerId) => {
        if (this._closed) return;
        // 호스트가 나갔을 때만 끊김 안내
        if (done && this.mode === 'relay' && this._hostPeer && peerId === this._hostPeer) {
          this.handlers.onStatus && this.handlers.onStatus('disconnected');
        }
      });

      const poll = () => {
        if (!relayOpened && openRelayCount() > 0) relayOpened = true;
      };
      poll();
      pollTimer = setInterval(poll, 500);
      helloTimer = setInterval(hello, HELLO_EVERY_MS);
      deadline = setTimeout(() => {
        if (done) return;
        poll();
        finish(false);
      }, RELAY_TIMEOUT_MS);
    });
  }

  send(msg) {
    if (this._closed) return;
    if (this.mode === 'bc' && this.bc) {
      try { this.bc.postMessage({ __p: 1, from: this.clientId, msg }); } catch (e) { /* ignore */ }
    } else if (this.mode === 'relay' && this.sendData) {
      // 다른 참가자 기기로 새지 않도록 호스트에게만 보낸다
      try { this.sendData(msg, this._hostPeer || undefined); } catch (e) { /* ignore */ }
    }
  }

  close() {
    this._closed = true;
    window.removeEventListener('beforeunload', this._onUnload);
    try { this.bc && this.bc.close(); } catch (e) { /* ignore */ }
    try { this.room && this.room.leave(); } catch (e) { /* ignore */ }
    this.bc = null;
    this.room = null;
    this.sendData = null;
  }
}
