// ============================================================
// HostApp — 큰 화면(TV·PC·프로젝터)
//  · 방 생성 + QR + 대기실(게임 선택/봇/참가자) + 움직이는 규칙 미리보기
//  · 시작 전 브리핑(5초 자동/버튼) → 게임 루프 → 결과
//  · 생중계 자막 티커 · 관전자에게 상태 스냅샷 브로드캐스트
// ============================================================
import { HostTransport } from './transport.js';
import { sfx } from './sfx.js';
import {
  $, clamp, rand, pick, roomCode, toast, PLAYER_COLORS, BOT_NAMES, esc,
} from './util.js';
import { GAME_LIST, GAME_BY_ID, createGame } from './games/index.js';
import { drawBriefing } from './games/briefing.js';
import { drawTicker } from './games/common.js';

const TICKER_KEEP = 5;
const BRIEF_SECONDS = 5.0;
const STATE_HZ = 0.08;   // 컨트롤러 상태 전송 주기
const SNAP_HZ = 0.3;     // 관전 스냅샷 전송 주기

export class HostApp {
  constructor() {
    this.phase = 'landing'; // landing | lobby | briefing | playing | result
    this.code = '';
    this.transport = null;
    this.players = [];
    this.spectators = new Map();
    this.gameId = 'snowball';
    this.game = null;
    this.sfx = sfx;
    this.ticker = [];
    this.clock = 0;
    this._lastNow = 0;
    this._stateAcc = 0;
    this._snapAcc = 0;
    this._briefT = 0;
    this._briefLeft = BRIEF_SECONDS;
    this.lastSnap = null;
    this.lastResult = null;
    this._botSeq = 0;
    this._lastSay = -9;
    this._joinedNotified = new Set();
    this.maxPlayersByGame = Object.fromEntries(GAME_LIST.map((g) => [g.id, g.maxPlayers]));

    this.canvas = $('hostCanvas');
    this.briefCanvas = $('briefCanvas');
    this.demoCanvas = $('lobbyDemo');

    this._bindLanding();
    this._bindLobby();
    this._bindGameOverlay();
    this._renderShowcaseStatic();
    this._show('screenLanding');
    this._raf = requestAnimationFrame((t) => this._loop(t));
    window.__party = this;
  }

  // ---------------- landing ----------------
  _bindLanding() {
    $('btnHost').addEventListener('click', () => {
      sfx.ensure(); sfx.click();
      this.createRoom();
    });
    $('btnJoinOpen').addEventListener('click', () => {
      $('joinBox').classList.toggle('hidden');
      if (!$('joinBox').classList.contains('hidden')) $('codeInput').focus();
    });
    const go = () => {
      const code = ($('codeInput').value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code.length !== 4) { toast('4자리 방 코드를 입력해 주세요'); return; }
      location.href = `${location.pathname}?room=${code}`;
    };
    $('btnJoinGo').addEventListener('click', go);
    $('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  }

  _renderShowcaseStatic() {
    // 랜딩의 게임 카드 문구/아이콘은 정적 HTML 로 유지 (별도 작업 없음)
  }

  _show(id) {
    for (const s of ['screenLanding', 'screenLobby', 'screenBriefing', 'screenGame']) {
      const el = $(s);
      if (el) el.classList.toggle('hidden', s !== id);
    }
    document.body.classList.toggle('in-game', id === 'screenGame' || id === 'screenBriefing');
  }

  // ---------------- room ----------------
  createRoom() {
    this.code = roomCode();
    this.players = [];
    this.spectators.clear();
    this.ticker = [];
    this._lastSay = -9;
    this.gameId = 'snowball';
    this.phase = 'lobby';
    this._botSeq = 0;
    this.botNamePool = BOT_NAMES.slice().sort(() => Math.random() - 0.5);
    this._connectTransport();
    this._show('screenLobby');
    this._renderRoomMeta();
    this._renderLobby();
  }

  _connectTransport() {
    if (this.transport) { try { this.transport.close(); } catch (e) { /* ignore */ } }
    this.transport = new HostTransport(this.code, {
      onMessage: (link, msg) => this._onMessage(link, msg),
      onLinkClose: (link) => this._onLinkClose(link),
      onStatus: (st) => this._onTransportStatus(st),
    });
    this.transport.start();
  }

  _onTransportStatus(st) {
    const el = $('connPill');
    if (!el) return;
    el.classList.remove('pill-wait', 'pill-ok', 'pill-err');
    if (st.peer === 'ready') {
      el.textContent = '🟢 연결 준비 완료 · 폰 원격 + 같은 기기';
      el.classList.add('pill-ok');
    } else if (st.peer === 'connecting') {
      el.textContent = '🟡 연결 서버 연결 중…';
      el.classList.add('pill-wait');
    } else if (st.peer === 'unavailable') {
      el.textContent = '🟠 방 코드 충돌 · 새 코드 생성 중…';
      el.classList.add('pill-wait');
      // 아직 아무도 없으면 새 코드로 재시도
      if (this.phase === 'lobby' && this.players.length === 0) {
        setTimeout(() => {
          if (this.phase === 'lobby' && this.players.length === 0 && this.code === this.code) {
            this._regenRoomCode();
          }
        }, 400);
      }
    } else {
      el.textContent = '🟠 원격 연결 서버에 닿지 못했어요 · 인터넷 확인 후 새로고침';
      el.classList.add('pill-err');
    }
  }

  _regenRoomCode() {
    const code = roomCode();
    this.code = code;
    this.transport?.close();
    this.spectators.clear();
    this._connectTransport();
    this._renderRoomMeta();
    toast('새 방 코드로 준비했어요!');
  }

  _renderRoomMeta() {
    $('roomCode').textContent = this.code;
    const url = `${location.origin}${location.pathname}?room=${this.code}`;
    this.joinUrl = url;
    $('joinUrl').textContent = url;
    // QR (qrcode-generator: 전역 qrcode)
    try {
      const qr = window.qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      const svg = qr.createSvgTag({ cellSize: 6, margin: 1, scalable: true });
      $('qrImg').innerHTML = svg;
    } catch (e) {
      console.warn('QR 생성 실패', e);
    }
  }

  // ---------------- message handling ----------------
  _onMessage(link, msg) {
    if (!msg || !msg.t) return;
    const t = msg.t;
    if (t === 'hello') {
      const meta = GAME_BY_ID[this.gameId];
      link.send({
        t: 'welcome', id: link.id, code: this.code, phase: this.phase,
        game: this.gameId, gameName: meta ? meta.name : '', ico: meta ? meta.ico : '',
        canJoin: this.phase === 'lobby', canSpectate: true,
      });
      return;
    }
    if (t === 'spectate') { this._addSpectator(link); return; }
    if (t === 'join') { this._onJoin(link, msg); return; }
    if (t === 'leave') { this._dropLink(link); return; }

    // 참가자 메시지
    const p = this.players.find((x) => x.id === link.id);
    if (!p) return;
    if (t === 'team') {
      const team = msg.team === 'red' || msg.team === 'blue' ? msg.team : 'auto';
      p.team = team;
      if (this.phase === 'lobby') this._broadcastLobby();
      return;
    }
    if (t === 'cls') {
      if (['assault', 'guard', 'scout'].includes(msg.cls)) {
        p.cls = msg.cls;
        if (this.phase === 'lobby') this._broadcastLobby();
      }
      return;
    }
    if (this.phase === 'playing' && this.game) {
      this.game.input(p.id, msg);
    }
  }

  _onJoin(link, msg) {
    const meta = GAME_BY_ID[this.gameId];
    if (this.phase !== 'lobby') {
      link.send({ t: 'busy', phase: this.phase });
      return;
    }
    if (this.players.length >= meta.maxPlayers) {
      link.send({ t: 'full', reason: `${meta.name}은(는) 최대 ${meta.maxPlayers}명까지 참가할 수 있어요` });
      return;
    }
    const rawName = String(msg.name || '').trim().slice(0, 10) || '플레이어';
    let name = rawName;
    let n = 2;
    while (this.players.some((p) => p.name === name)) name = `${rawName.slice(0, 8)}${n++}`;
    const usedColors = new Set(this.players.map((p) => p.color));
    const color = PLAYER_COLORS.find((c) => !usedColors.has(c)) || pick(PLAYER_COLORS);
    const player = {
      id: link.id, name, color, team: 'auto', cls: 'assault', isBot: false, link, disconnected: false,
    };
    this.players.push(player);
    link.playerId = player.id;
    sfx.join();
    this.toastSay(`👋 ${name}님이 입장했어요!`);
    this._broadcastLobby();
    this._sendSpecLobby();
    this._renderLobby();
  }

  _dropLink(link) {
    this.spectators.delete(link.id);
    const idx = this.players.findIndex((p) => p.id === link.id);
    if (idx >= 0) {
      const p = this.players[idx];
      if (this.phase === 'lobby') {
        this.players.splice(idx, 1);
        this._broadcastLobby();
        this._renderLobby();
      } else {
        p.link = null;
        p.disconnected = true;
      }
    }
  }

  _onLinkClose(link) {
    this._dropLink(link);
  }

  _addSpectator(link) {
    this.spectators.set(link.id, link);
    link.send({ t: 'spec-welcome', code: this.code, phase: this.phase, game: this.gameId, gameName: (GAME_BY_ID[this.gameId] || {}).name || '' });
    this._sendCurrentViewToSpec(link);
    this._renderLobby();
    this.toastSay('👀 관전자가 중계 화면으로 입장했어요!');
  }

  _sendCurrentViewToSpec(link) {
    if (this.phase === 'lobby') {
      link.send({ t: 'spec-lobby', ...this._lobbyPayload(false) });
    } else if (this.phase === 'briefing') {
      link.send({ t: 'spec-brief', game: this.gameId });
    } else if ((this.phase === 'playing' || this.phase === 'result') && this.game) {
      link.send({ t: 'spec-init', ...this.game.getSpectateInit() });
      if (this.lastSnap) link.send({ t: 'spec-snap', ...this.lastSnap, ticker: this._lastTickerText() });
      if (this.phase === 'result' && this.lastResult) link.send({ t: 'spec-result', result: this.lastResult });
    }
  }

  // ---------------- lobby UI ----------------
  _bindLobby() {
    $('btnCopy').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(this.joinUrl); toast('🔗 참가 링크를 복사했어요!'); }
      catch (e) { toast('링크: ' + this.joinUrl, 3500); }
    });
    $('btnSound').addEventListener('click', () => {
      sfx.setEnabled(!sfx.enabled);
      if (sfx.enabled) sfx.ensure();
      this._renderSoundBtn();
    });
    this._renderSoundBtn();
    $('btnHome').addEventListener('click', () => {
      if (this.transport) this.transport.close();
      this.transport = null;
      $('connPill');
      location.href = location.pathname;
    });
    $('btnBot1').addEventListener('click', () => this.addBots(1));
    $('btnBot4').addEventListener('click', () => this.addBots(4));
    $('btnBotFill').addEventListener('click', () => this.addBots(99));
    $('btnStart').addEventListener('click', () => this.startBriefing());

    // 게임 선택 카드
    const gp = $('gamePick');
    gp.innerHTML = '';
    for (const g of GAME_LIST) {
      const b = document.createElement('button');
      b.className = 'gpick';
      b.dataset.id = g.id;
      b.style.setProperty('--gc', g.color);
      b.innerHTML = `<span class="gp-ico">${g.ico}</span><span class="gp-txt"><span class="gp-name">${esc(g.name)}</span><span class="gp-sub">${esc(g.sub)}</span></span>`;
      b.addEventListener('click', () => this.selectGame(g.id));
      gp.appendChild(b);
    }
  }

  _renderSoundBtn() {
    $('btnSound').textContent = sfx.enabled ? '🔊 소리 켜짐' : '🔇 소리 꺼짐';
  }

  selectGame(id) {
    const g = GAME_BY_ID[id];
    if (!g) return;
    if (this.players.length > g.maxPlayers) {
      toast(`${g.name}은 최대 ${g.maxPlayers}명까지예요. 봇을 줄이거나 잠시 기다려 주세요.`);
      return;
    }
    this.gameId = id;
    sfx.click();
    this._renderLobby();
  }

  addBots(n) {
    const max = this.maxPlayersByGame[this.gameId] || 12;
    const names = this.botNamePool || BOT_NAMES.slice();
    let added = 0;
    for (let i = 0; i < n && this.players.length < max; i++) {
      let name = names.find((nm) => !this.players.some((p) => p.name === nm));
      if (!name) {
        this._botSeq++;
        name = `봇${this._botSeq}`;
      }
      const usedColors = new Set(this.players.map((p) => p.color));
      const color = PLAYER_COLORS.find((c) => !usedColors.has(c)) || pick(PLAYER_COLORS);
      this.players.push({
        id: `bot-${++this._botSeq}-${Date.now().toString(36)}`, name, color, team: 'auto',
        cls: pick(['assault', 'guard', 'scout']), isBot: true, link: null, disconnected: false,
      });
      added++;
    }
    if (added) {
      sfx.join();
      this._broadcastLobby();
      this._sendSpecLobby();
      this._renderLobby();
    } else {
      toast('참가자가 가득 찼어요!');
    }
  }

  removeBot(id) {
    const i = this.players.findIndex((p) => p.id === id && p.isBot);
    if (i < 0) return;
    this.players.splice(i, 1);
    this._broadcastLobby();
    this._sendSpecLobby();
    this._renderLobby();
  }

  _teamCounts() {
    const c = { red: 0, blue: 0 };
    for (const p of this.players) if (p.team === 'red' || p.team === 'blue') c[p.team]++;
    const map = new Map();
    for (const p of this.players) if (p.team === 'red' || p.team === 'blue') map.set(p.id, p.team);
    for (const p of this.players) {
      if (p.team === 'red' || p.team === 'blue') continue;
      const t = c.red <= c.blue ? 'red' : 'blue';
      c[t]++;
      map.set(p.id, t);
    }
    return { map, red: c.red, blue: c.blue };
  }

  _resolveTeams() {
    const { map } = this._teamCounts();
    for (const p of this.players) {
      if (p.team !== 'red' && p.team !== 'blue') p.team = map.get(p.id) || 'red';
    }
  }

  _lobbyPayload(forPlayers = true) {
    const meta = GAME_BY_ID[this.gameId];
    const tc = this._teamCounts();
    const players = this.players.map((p) => ({
      id: p.id, name: p.name, color: p.color, isBot: p.isBot,
      team: meta.teamGame ? p.team : '',
      resolved: meta.teamGame ? tc.map.get(p.id) : '',
      cls: p.cls,
    }));
    return {
      game: this.gameId, gameName: meta.name, ico: meta.ico, teamGame: !!meta.teamGame, hasClass: !!meta.hasClass,
      maxPlayers: meta.maxPlayers, code: this.code, players, teams: { red: tc.red, blue: tc.blue },
    };
  }

  _broadcastLobby() {
    if (this.phase !== 'lobby') return;
    const base = this._lobbyPayload();
    for (const p of this.players) {
      if (p.isBot || !p.link) continue;
      p.link.send({
        t: 'lobby', ...base, you: { id: p.id, name: p.name, team: p.team, cls: p.cls, color: p.color },
      });
    }
    // 아직 참가 전인 링크에도 방 정보(게임 이름/인원)를 알려준다
    const meta = GAME_BY_ID[this.gameId];
    for (const link of this.transport ? this.transport.links.values() : []) {
      if (this.players.some((p) => p.id === link.id)) continue;
      link.send({ t: 'info', game: this.gameId, gameName: meta.name, ico: meta.ico, canJoin: true, count: this.players.length });
    }
  }

  _sendSpecLobby() {
    if (!this.spectators.size) return;
    const msg = { t: 'spec-lobby', ...this._lobbyPayload(false), phase: 'lobby' };
    for (const link of this.spectators.values()) link.send(msg);
  }

  _renderLobby() {
    const meta = GAME_BY_ID[this.gameId];
    const max = meta.maxPlayers;
    // 게임 카드 상태
    for (const el of $('gamePick').children) {
      const g = GAME_BY_ID[el.dataset.id];
      el.classList.toggle('active', g.id === this.gameId);
      el.classList.toggle('locked', g.maxPlayers < this.players.length && g.id !== this.gameId);
    }
    $('gameNote').textContent = meta.teamGame ? '팀 대항전' : (meta.maxPlayers <= 8 ? `최대 ${meta.maxPlayers}명` : '개인전');
    $('gameDesc').innerHTML = meta.desc;

    // 참가자
    const tc = this._teamCounts();
    const grid = $('playerGrid');
    grid.innerHTML = '';
    const makeChip = (p) => {
      const div = document.createElement('div');
      div.className = 'pchip';
      const team = meta.teamGame ? tc.map.get(p.id) : null;
      const clsIco = meta.hasClass ? ({ assault: '⚔️', guard: '🛡️', scout: '💨' }[p.cls] || '') : '';
      div.innerHTML = `
        <span class="pav" style="background:${p.color}">${esc((p.name || '?').slice(0, 1))}</span>
        <span class="pname">${esc(p.name)}</span>
        ${meta.teamGame ? `<span class="ptag t-${team}">${team === 'red' ? '🔴' : '🔵'}</span>` : (p.isBot ? `<span class="ptag">🤖</span>` : '')}
        ${p.isBot ? `<button class="px" title="봇 빼기">✕</button>` : ''}`;
      if (p.isBot) div.querySelector('.px').addEventListener('click', () => this.removeBot(p.id));
      return div;
    };
    for (const p of this.players) grid.appendChild(makeChip(p));
    const emptySlots = Math.max(0, max - this.players.length);
    for (let i = 0; i < emptySlots; i++) {
      const d = document.createElement('div');
      d.className = 'pchip empty';
      d.textContent = '빈 자리';
      grid.appendChild(d);
    }
    $('playerCount').textContent = `${this.players.length} / ${max}`;

    // 관전자 pill
    let sp = document.getElementById('specPill');
    if (!sp) {
      sp = document.createElement('span');
      sp.id = 'specPill';
      sp.className = 'pill';
      $('connPill').parentNode.insertBefore(sp, $('connPill'));
    }
    if (this.spectators.size > 0) {
      sp.classList.remove('hidden');
      sp.textContent = `👀 관전 ${this.spectators.size}`;
    } else sp.classList.add('hidden');

    // 봇 버튼 / 시작 버튼
    const full = this.players.length >= max;
    $('btnBot1').disabled = full;
    $('btnBot4').disabled = full;
    $('btnBotFill').disabled = full;
    const canStart = this.players.length >= 2;
    $('btnStart').disabled = !canStart;
    const hint = $('lobHint');
    hint.classList.toggle('warn', !canStart);
    if (!canStart) {
      hint.textContent = '참가자를 기다리는 중… 🤖 AI 봇을 추가하면 혼자서도 바로 시작할 수 있어요!';
    } else if (meta.teamGame) {
      hint.textContent = `🎬 선택한 게임: ${meta.ico} ${meta.name} · 🔴 레드 ${tc.red}명 vs 🔵 블루 ${tc.blue}명 — [게임 시작]을 누르면 규칙 브리핑이 나와요!`;
    } else {
      hint.textContent = `🎬 선택한 게임: ${meta.ico} ${meta.name} — [게임 시작]을 누르면 움직이는 규칙 브리핑이 나와요!`;
    }
  }

  // ---------------- briefing ----------------
  startBriefing() {
    if (this.players.length < 2) {
      toast('최소 2명이 필요해요! AI 봇을 추가해 보세요 🤖');
      return;
    }
    const meta = GAME_BY_ID[this.gameId];
    if (this.players.length > meta.maxPlayers) return;
    sfx.ensure();
    this.phase = 'briefing';
    this._briefT = 0;
    this._briefLeft = BRIEF_SECONDS;
    $('briefCount').textContent = Math.ceil(this._briefLeft);
    this._show('screenBriefing');
    // 컨트롤러 / 관전자 알림
    for (const p of this.players) {
      if (!p.isBot && p.link) p.link.send({ t: 'briefing', game: this.gameId });
    }
    for (const link of this.spectators.values()) link.send({ t: 'spec-brief', game: this.gameId });
  }

  _drawBriefCanvas() {
    const canvas = this.briefCanvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = canvas.clientWidth || 1280, ch = canvas.clientHeight || 720;
    const bw = Math.max(2, Math.round(cw * dpr)), bh = Math.max(2, Math.round(ch * dpr));
    if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#091430';
    ctx.fillRect(0, 0, bw, bh);
    const sc = Math.min(bw / 960, bh / 540);
    ctx.translate((bw - 960 * sc) / 2, (bh - 540 * sc) / 2);
    drawBriefing(ctx, 960 * sc, 540 * sc, this.gameId, this.clock);
    // 브리핑에도 하단 생중계 티커 표시 (16:9 영역 기준)
    if (this.ticker.length) {
      ctx.setTransform(sc, 0, 0, sc, (bw - 960 * sc) / 2, (bh - 540 * sc) / 2);
      ctx.save();
      ctx.translate(0, 540 - 720 * 0.5);
      ctx.scale(0.75, 0.75);
      drawTicker(ctx, this.ticker.slice(-1), this.clock);
      ctx.restore();
    }
  }

  // ---------------- game ----------------
  beginGame() {
    if (this.phase !== 'briefing' && this.phase !== 'result') return;
    if (this.players.length < 2) return;
    const meta = GAME_BY_ID[this.gameId];
    if (meta.teamGame) this._resolveTeams();
    // 연결 끊긴 참가자(봇 아님)는 제외
    this.players = this.players.filter((p) => p.isBot || p.link);
    this.phase = 'playing';
    this.lastSnap = null;
    this.lastResult = null;
    this._stateAcc = 0;
    this._snapAcc = 0;
    $('resultOverlay').classList.add('hidden');
    this._show('screenGame');
    this.game = createGame(this.gameId, this);
    this.say(`🎬 ${meta.ico} ${meta.name} 생중계 시작!`, { minGap: 0 });
    try { this.canvas.focus && this.canvas.focus(); } catch (e) { /* ignore */ }
    const init = this.game.getSpectateInit ? this.game.getSpectateInit() : null;

    for (const p of this.players) {
      if (p.isBot || !p.link) continue;
      p.link.send({ t: 'start', game: this.gameId, you: { id: p.id, name: p.name, color: p.color, team: p.team } });
    }
    for (const link of this.spectators.values()) {
      if (init) link.send({ t: 'spec-init', ...init });
      link.send({ t: 'spec-go', game: this.gameId });
    }
    this._snapAcc = SNAP_HZ; // 첫 스냅샷 즉시
  }

  _onGameDone() {
    this.phase = 'result';
    const res = this.game.result;
    this.lastResult = res;
    const res$ = res.rows.map((r) => ({
      rank: r.rank, name: r.name, color: r.color, value: r.value,
    }));
    $('resKicker').textContent = res.kicker || 'GAME OVER';
    $('resTitle').textContent = res.title || '결과';
    $('resWinner').textContent = res.winner || '';
    $('resTable').innerHTML = res$.map((r) => `
      <div class="res-row ${r.rank === 1 ? 'top1' : ''}">
        <span class="res-rank">${r.rank}</span>
        <span class="res-dot" style="background:${r.color}"></span>
        <span class="res-name">${esc(r.name)}</span>
        <span class="res-val">${esc(r.value || '')}</span>
      </div>`).join('');
    $('resultOverlay').classList.remove('hidden');
    sfx.win();

    // 컨트롤러에 결과 전송
    for (const p of this.players) {
      if (p.isBot || !p.link) continue;
      const row = res.rows.find((r) => r.playerId === p.id);
      const teamWon = res.winnerTeam ? p.team === res.winnerTeam : res.winnerId === p.id;
      p.link.send({
        t: 'result', g: this.gameId, kicker: res.kicker, title: res.title, winner: res.winner,
        rank: row ? row.rank : 0, total: res.rows.length,
        value: row ? row.value : '', teamWon, team: p.team, name: p.name,
        gRow: res.rows.slice(0, 3).map((r) => ({ rank: r.rank, name: r.name, value: r.value })),
      });
    }
    // 관전자
    if (this.spectators.size) {
      const snap = this.game.getSnapshot ? this.game.getSnapshot() : null;
      for (const link of this.spectators.values()) {
        link.send({ t: 'spec-result', result: res });
        if (snap) link.send({ t: 'spec-snap', ...snap, ticker: this._lastTickerText() });
      }
    }
  }

  _bindGameOverlay() {
    $('btnReplay').addEventListener('click', () => {
      sfx.click();
      // 같은 게임 바로 다시 (게임 내부 3·2·1 카운트다운)
      this.phase = 'result';
      this.beginGame();
    });
    $('btnToLobby').addEventListener('click', () => {
      sfx.click();
      this.backToLobby();
    });
    $('btnBriefGo').addEventListener('click', () => {
      sfx.click();
      if (this.phase === 'briefing') this.beginGame();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && (this.phase === 'playing' || this.phase === 'result')) {
        if (this.phase === 'playing') { if (!window.confirm('게임을 중단하고 로비로 돌아갈까요?')) return; }
        this.backToLobby();
      }
      if (e.key === 'Enter' && this.phase === 'briefing') this.beginGame();
    });
  }

  backToLobby() {
    this.game = null;
    this.phase = 'lobby';
    this.lastSnap = null;
    this.lastResult = null;
    // 나간(연결 끊긴) 사람 정리
    this.players = this.players.filter((p) => p.isBot || p.link);
    for (const p of this.players) { p.team = p.team === 'red' || p.team === 'blue' ? p.team : 'auto'; }
    this._show('screenLobby');
    this._renderLobby();
    this._broadcastLobby();
    this._sendSpecLobby();
  }

  // ---------------- ticker (생중계 자막) ----------------
  say(text, opts = {}) {
    const { minGap = 0.45, color = null } = opts;
    if (!text) return;
    const now = this.clock;
    if (minGap > 0 && now - this._lastSay < minGap) return;
    this._lastSay = now;
    this.ticker.push({ text, color, ts: now });
    if (this.ticker.length > TICKER_KEEP) this.ticker.shift();
  }

  _lastTickerText() {
    return this.ticker.length ? this.ticker[this.ticker.length - 1].text : '';
  }

  toastSay(text) { this.say(text, { minGap: 0.2 }); }

  // ---------------- main loop ----------------
  _loop(now) {
    this._raf = requestAnimationFrame((t) => this._loop(t));
    const dt = Math.min(0.05, Math.max(0, (now - (this._lastNow || now)) / 1000));
    this._lastNow = now;
    this.clock += dt;

    if (this.phase === 'lobby') {
      this._drawLobbyDemo(dt);
      return;
    }
    if (this.phase === 'briefing') {
      this._briefT += dt;
      this._briefLeft -= dt;
      const cEl = $('briefCount');
      if (cEl) cEl.textContent = String(Math.max(0, Math.ceil(this._briefLeft)));
      this._drawBriefCanvas();
      if (this._briefLeft <= 0) this.beginGame();
      return;
    }
    if ((this.phase === 'playing' || this.phase === 'result') && this.game) {
      if (this.phase === 'playing') this.game.update(dt);
      else this.game.update(dt * 0.6);
      if (this.phase === 'playing' && this.game.done) this._onGameDone();
      this._drawGameCanvas();
      this._pump(dt);
    }
  }

  _drawLobbyDemo(dt) {
    const canvas = this.demoCanvas;
    if (!canvas || !canvas.clientWidth) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const bw = Math.max(2, Math.round(canvas.clientWidth * dpr)), bh = Math.max(2, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, bw, bh);
    const sc = Math.min(bw / 960, bh / 540);
    ctx.translate((bw - 960 * sc) / 2, (bh - 540 * sc) / 2);
    drawBriefing(ctx, 960 * sc, 540 * sc, this.gameId, this.clock);
  }

  _drawGameCanvas() {
    const canvas = this.canvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = canvas.clientWidth || 1280, ch = canvas.clientHeight || 720;
    const bw = Math.max(2, Math.round(cw * dpr)), bh = Math.max(2, Math.round(ch * dpr));
    if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(canvas.width / 1280, 0, 0, canvas.height / 720, 0, 0);
    ctx.clearRect(0, 0, 1280, 720);
    this.game.render(ctx, this.clock);
    if (this.ticker.length) drawTicker(ctx, this.ticker.slice(-1), this.clock);
  }

  _pump(dt) {
    this._stateAcc += dt;
    if (this._stateAcc >= STATE_HZ) {
      this._stateAcc = 0;
      if (this.phase === 'playing') {
        for (const p of this.players) {
          if (p.isBot || !p.link) continue;
          const st = this.game.getStateFor(p.id);
          if (st) p.link.send({ t: 'state', ...st });
        }
      }
    }
    this._snapAcc += dt;
    if (this._snapAcc >= SNAP_HZ) {
      this._snapAcc = 0;
      this._sendSnap();
    }
  }

  _sendSnap() {
    if (!this.game || !this.game.getSnapshot) return;
    const snap = this.game.getSnapshot();
    if (!snap) return;
    snap.ticker = this._lastTickerText();
    this.lastSnap = snap;
    for (const link of this.spectators.values()) link.send({ t: 'spec-snap', ...snap });
  }
}
