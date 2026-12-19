// ============================================================
// ControllerApp — 폰 컨트롤러 (+ 👀 관전/중계 모드)
//  ★ 선수로 참가: 닉네임 → 대기(팀/병과 선택) → 게임별 패드(조이스틱/버튼/핸들/연타/퀴즈)
//  ★ 관전 모드: ?spectate=1 또는 [👀 중계 화면만 보기] → SpectatorView
// ============================================================
import { ControllerTransport } from './transport.js';
import { $, clamp, pick, fmtTime, toast, esc } from './util.js';
import { GAME_BY_ID, GAME_LIST } from './games/index.js';
import { SpectatorView } from './spectate.js';

const NICK_POOL = ['눈토끼', '펭귄', '루돌프', '핫초코', '붕어빵', '털모자', '미끌이', '소복이', '눈꽃', '호빵', '스키왕', '군밤', '겨울별', '함박눈'];
const RING_LEN = 282.7;

export class ControllerApp {
  constructor(roomCode) {
    this.code = roomCode.toUpperCase();
    this.spectate = new URLSearchParams(location.search).get('spectate') === '1';
    this.id = null;
    this.joined = false;
    this.game = null;
    this.phase = 'connecting';
    this.lobby = null;
    this.nick = '';
    this.pad = null;
    this.fx = { shake: false, blizz: false };
    this._lastMoveAt = 0;
    document.body.classList.add('mode-controller');
    $('screenCtrl').classList.remove('hidden');
    // 화면 준비
    $('ctrlRoomCode').textContent = this.code;
    $('joinRoomCode').textContent = this.code;
    $('waitRoomCode').textContent = this.code;
    $('nickInput').value = pick(NICK_POOL);
    this._bindJoinScreen();
    this._bindWaitScreen();
    this._bindSpectate();
    this._showCtrl('ctrlConnecting');

    this.transport = new ControllerTransport(this.code, {
      onMessage: (msg) => this._onMessage(msg),
      onStatus: (s) => this._onStatus(s),
    });
    this.transport.connect();
  }

  // ---------------- helpers ----------------
  send(msg) { if (this.transport) this.transport.send(msg); }
  _showCtrl(id) {
    for (const s of ['ctrlConnecting', 'ctrlError', 'ctrlJoin', 'ctrlWait', 'ctrlGame', 'ctrlResult', 'ctrlBusy', 'ctrlSpectate']) {
      const el = $(s);
      if (el) el.classList.toggle('hidden', s !== id);
    }
  }
  _vib(n = 8) { try { navigator.vibrate && navigator.vibrate(n); } catch (e) { /* ignore */ } }

  _onStatus(s) {
    if (s === 'failed') {
      const reason = this.transport && this.transport.lastError;
      const title = $('ctrlError').querySelector('h2');
      if (reason === 'relay') {
        if (title) title.textContent = '인터넷 연결을 확인해 주세요';
        $('ctrlErrText').innerHTML = '연결 서버에 닿지 못했어요. Wi-Fi·모바일 데이터가 켜져 있는지 확인한 뒤 <b>다시 연결</b>을 눌러 주세요.';
      } else {
        if (title) title.textContent = '방을 찾지 못했어요';
        $('ctrlErrText').innerHTML = `큰 화면의 방 코드가 <b>${esc(this.code)}</b>인지 다시 확인해 주세요.<br>큰 화면에서 방이 열려 있는지 보고, 그래도 안 되면 <b>다시 연결</b>을 눌러 주세요.`;
      }
      this._showCtrl('ctrlError');
    } else if (s === 'disconnected') {
      toast('연결이 끊겼어요. 다시 연결해 주세요.');
    } else if (s === 'connecting-bc' || s === 'connecting-peer') {
      $('ctrlConnText').innerHTML = s === 'connecting-bc'
        ? `같은 기기 연결 확인 중…`
        : `인터넷으로 방을 찾는 중… 최대 15초 걸려요`;
    }
  }

  // ---------------- join screen ----------------
  _bindJoinScreen() {
    $('btnCtrlRetry').addEventListener('click', () => location.reload());
    $('btnDice').addEventListener('click', () => {
      let n = pick(NICK_POOL);
      for (let i = 0; i < 6 && n === $('nickInput').value; i++) n = pick(NICK_POOL);
      $('nickInput').value = n;
      this._vib(6);
    });
    $('btnJoinSubmit').addEventListener('click', () => {
      const name = ($('nickInput').value || '').trim().slice(0, 10) || pick(NICK_POOL);
      this.nick = name;
      this.send({ t: 'join', name });
      $('btnJoinSubmit').disabled = true;
      setTimeout(() => { $('btnJoinSubmit').disabled = false; }, 900);
    });
    $('btnSpectate').addEventListener('click', () => {
      this._enterSpectate();
    });
    $('btnBusyBack').addEventListener('click', () => {
      $('nickInput').value = pick(NICK_POOL);
      this._showCtrl('ctrlJoin');
    });
  }

  _bindWaitScreen() {
    for (const b of document.querySelectorAll('#teamPicker .tp-btn')) {
      b.addEventListener('click', () => {
        const team = b.dataset.team;
        this.send({ t: 'team', team });
        this._vib(6);
        if (this.lobby && this.lobby.you) this.lobby.you.team = team;
        this._renderWait();
      });
    }
    for (const b of document.querySelectorAll('#classPicker .cp-btn')) {
      b.addEventListener('click', () => {
        const cls = b.dataset.cls;
        this.send({ t: 'cls', cls });
        this._vib(6);
        if (this.lobby && this.lobby.you) this.lobby.you.cls = cls;
        this._renderWait();
      });
    }
  }

  _bindSpectate() {
    $('btnSpecExit').addEventListener('click', () => {
      this.send({ t: 'leave' });
      location.href = `${location.pathname}?room=${this.code}`;
    });
  }

  _enterSpectate() {
    this.spectate = true;
    this.send({ t: 'spectate' });
    this._showCtrl('ctrlSpectate');
    if (!this.specView) {
      this.specView = new SpectatorView($('specCanvas'));
      this.specView.start();
    }
  }

  // ---------------- messages ----------------
  _onMessage(msg) {
    if (!msg || !msg.t) return;
    if (msg.t.startsWith && msg.t.startsWith('spec-')) {
      if (this.spectate) {
        if (msg.t === 'spec-welcome') { /* noop */ }
        if (!this.specView) { this.specView = new SpectatorView($('specCanvas')); this.specView.start(); }
        this.specView.onMessage(msg);
      }
      return;
    }
    switch (msg.t) {
      case 'welcome':
        this.id = msg.id;
        this.phase = msg.phase;
        if (this.spectate) { this._enterSpectate(); return; }
        $('joinRoomCode').textContent = msg.code || this.code;
        $('joinGame').textContent = msg.gameName ? `${msg.ico || ''} ${msg.gameName}` : '게임 준비 중…';
        if (msg.phase !== 'lobby') {
          // 이미 게임 중 → 참가 불가 안내 (관전은 가능)
          $('ctrlBusy').querySelector('.c-dim').innerHTML = '큰 화면에서 게임이 진행 중이에요.<br>잠시 후 다시 참가하거나, <b>관전 모드</b>로 볼 수 있어요!';
          this._showCtrl('ctrlBusy');
        } else {
          this._showCtrl('ctrlJoin');
        }
        break;
      case 'info':
        $('joinGame').textContent = `${msg.ico || ''} ${msg.gameName || ''}`.trim() || '게임 준비 중…';
        break;
      case 'full':
        toast(msg.reason || '방이 가득 찼어요!');
        this._showCtrl('ctrlJoin');
        break;
      case 'busy':
        this._showCtrl('ctrlBusy');
        break;
      case 'lobby':
        this._onLobby(msg);
        break;
      case 'briefing':
        this.phase = 'briefing';
        if (this.joined) {
          const pl = $('waitPulse');
          if (pl) pl.innerHTML = '<span></span> 🎬 규칙 브리핑 중… 곧 경기 시작!';
          this._showCtrl('ctrlWait');
        }
        break;
      case 'start':
        this._onStart(msg);
        break;
      case 'state':
        if (this.pad) this.pad.update(msg);
        this._applyFx(msg);
        break;
      case 'result':
        this._onResult(msg);
        break;
      case 'closed':
        $('ctrlErrText').textContent = '호스트가 방을 닫았어요.';
        this._showCtrl('ctrlError');
        break;
      default: break;
    }
  }

  _onLobby(msg) {
    this.joined = true;
    this.phase = 'lobby';
    this.lobby = msg;
    this.game = msg.game;
    if (this.game && GAME_BY_ID[this.game]) this.nick = msg.you?.name || this.nick;
    this.pad = null;
    const pl = $('waitPulse');
    if (pl) pl.innerHTML = '<span></span> 호스트가 시작하길 기다리는 중…';
    this._renderWait();
    this._showCtrl('ctrlWait');
  }

  _renderWait() {
    const L = this.lobby;
    if (!L) return;
    const meta = GAME_BY_ID[L.game] || {};
    const you = L.you || {};
    $('waitAvatar').textContent = (you.name || this.nick || '?').slice(0, 1);
    $('waitAvatar').style.background = you.color || '#5fd8ff';
    $('waitName').textContent = you.name || this.nick;
    $('waitGame').textContent = `${L.ico || meta.ico || ''} ${L.gameName || meta.name || ''}`;
    const how = meta.howto || [];
    $('waitHow').innerHTML = how.map((h) => `<div>${esc(h)}</div>`).join('') || '';
    // 팀 선택
    const tp = $('teamPicker');
    tp.classList.toggle('hidden', !L.teamGame);
    if (L.teamGame) {
      const cur = you.team || 'auto';
      for (const b of tp.querySelectorAll('.tp-btn')) b.classList.toggle('on', b.dataset.team === cur);
      const tc = L.teams || this._teamCountsLocal();
      $('tpRedN').textContent = `(${tc.red})`;
      $('tpBlueN').textContent = `(${tc.blue})`;
    }
    // 병과 선택
    const cp = $('classPicker');
    cp.classList.toggle('hidden', !L.hasClass);
    if (L.hasClass) {
      const cur = you.cls || 'assault';
      for (const b of cp.querySelectorAll('.cp-btn')) b.classList.toggle('on', b.dataset.cls === cur);
    }
  }

  _teamCountsLocal() {
    const c = { red: 0, blue: 0 };
    for (const p of (this.lobby?.players || [])) {
      const t = p.team === 'red' || p.team === 'blue' ? p.team : p.resolved;
      if (t === 'red') c.red++; else if (t === 'blue') c.blue++;
    }
    return c;
  }

  // ---------------- game start / pads ----------------
  _onStart(msg) {
    this.game = msg.game;
    this.phase = 'playing';
    if (!this.spectate) {
      $('padOverlay').classList.add('hidden');
      $('padArea').classList.remove('shaking');
      this.fx = { shake: false, blizz: false };
      this._applyFxDom();
      this._showCtrl('ctrlGame');
      this._buildPad(msg.game);
    }
  }

  _applyFx(st) {
    const shake = !!st.fxShake;
    const blizz = !!st.fxBlizz;
    if (shake !== this.fx.shake || blizz !== this.fx.blizz) {
      this.fx = { shake, blizz };
      this._applyFxDom();
      if (shake || blizz) this._vib(30);
    }
  }

  _applyFxDom() {
    $('padArea').classList.toggle('shaking', this.fx.shake);
    $('fxBlizzard').classList.toggle('hidden', !this.fx.blizz);
  }

  _buildPad(game) {
    const padArea = $('padArea');
    const head = $('padHead');
    padArea.innerHTML = '';
    head.innerHTML = '';
    if (this.pad && this.pad.destroy) this.pad.destroy();
    switch (game) {
      case 'snowball': this.pad = this._padSnowball(head, padArea); break;
      case 'snowman': this.pad = this._padSnowman(head, padArea); break;
      case 'racing': this.pad = this._padRacing(head, padArea); break;
      case 'sprint': this.pad = this._padSprint(head, padArea); break;
      case 'tug': this.pad = this._padTug(head, padArea); break;
      case 'quiztug': this.pad = this._padQuizTug(head, padArea); break;
      case 'tactical': this.pad = this._padTactical(head, padArea); break;
      default: this.pad = { update() {} };
    }
  }

  // ===== 공용 조이스틱 / 버튼 =====
  _setupJoystick(baseEl, knobEl) {
    let pid = null, cx = 0, cy = 0, R = 56;
    const move = (e) => {
      const dx = e.clientX - cx, dy = e.clientY - cy;
      const l = Math.hypot(dx, dy);
      const k = l > R ? R / l : 1;
      knobEl.style.transform = `translate(${(dx * k).toFixed(1)}px, ${(dy * k).toFixed(1)}px)`;
      this._sendMove((dx * k) / R, (dy * k) / R, false);
    };
    baseEl.addEventListener('pointerdown', (e) => {
      if (pid !== null) return;
      pid = e.pointerId;
      try { baseEl.setPointerCapture(pid); } catch (err) { /* ignore */ }
      const r = baseEl.getBoundingClientRect();
      cx = r.left + r.width / 2; cy = r.top + r.height / 2; R = r.width * 0.34;
      baseEl.classList.add('active');
      e.preventDefault();
      move(e);
    });
    baseEl.addEventListener('pointermove', (e) => { if (e.pointerId === pid) { e.preventDefault(); move(e); } });
    const end = (e) => {
      if (e.pointerId !== pid) return;
      pid = null;
      knobEl.style.transform = 'translate(0px, 0px)';
      baseEl.classList.remove('active');
      this._sendMove(0, 0, true);
    };
    baseEl.addEventListener('pointerup', end);
    baseEl.addEventListener('pointercancel', end);
    baseEl.addEventListener('lostpointercapture', end);
  }

  _sendMove(x, y, force) {
    const now = performance.now();
    this._pendingMove = [x, y];
    const fire = () => {
      const [px, py] = this._pendingMove || [0, 0];
      this._lastMoveAt = performance.now();
      this.send({ t: 'move', x: Math.round(px * 100) / 100, y: Math.round(py * 100) / 100 });
    };
    if (force) {
      if (this._pmTimer) { clearTimeout(this._pmTimer); this._pmTimer = null; }
      fire();
      return;
    }
    const elapsed = now - this._lastMoveAt;
    if (elapsed >= 45) { fire(); }
    else if (!this._pmTimer) {
      this._pmTimer = setTimeout(() => { this._pmTimer = null; fire(); }, 46 - elapsed);
    }
  }

  _bindPress(el, onDown, onUp) {
    let pid = null;
    el.addEventListener('pointerdown', (e) => {
      if (pid !== null) return;
      pid = e.pointerId;
      try { el.setPointerCapture(pid); } catch (err) { /* ignore */ }
      el.classList.add('pressed');
      e.preventDefault();
      if (onDown) onDown(e);
    });
    const up = (e) => {
      if (e.pointerId !== pid) return;
      pid = null;
      el.classList.remove('pressed');
      if (onUp) onUp(e);
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
  }

  _miniActionsHtml(extraStyle = '') {
    return `<div class="mini-actions" style="${extraStyle}">
      <button class="mini-btn skill-busy" id="miniSkill" type="button"><span class="mb-ico">⚡</span><span class="mb-txt">스킬</span></button>
      <button class="mini-btn item empty" id="miniItem" type="button"><span class="mb-ico">🎁</span><span class="mb-txt">없음</span></button>
    </div>`;
  }

  _bindMini(root) {
    const skillEl = root.querySelector('#miniSkill');
    const itemEl = root.querySelector('#miniItem');
    if (skillEl) {
      skillEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        skillEl.classList.add('pressed');
        this.send({ t: 'skill' });
        this._vib(14);
        setTimeout(() => skillEl.classList.remove('pressed'), 140);
      });
    }
    if (itemEl) {
      itemEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        itemEl.classList.add('pressed');
        this.send({ t: 'item' });
        this._vib(14);
        setTimeout(() => itemEl.classList.remove('pressed'), 140);
      });
    }
    return { skillEl, itemEl };
  }

  _updateMini(m, st) {
    const { skillEl, itemEl } = m;
    if (skillEl) {
      const cd = st.skillCd || 0, max = st.skillMax || 12;
      const ready = !!st.skillReady;
      skillEl.classList.toggle('skill-ready', ready);
      skillEl.classList.toggle('skill-busy', !ready);
      skillEl.querySelector('.mb-ico').textContent = st.skillIco || '⚡';
      skillEl.querySelector('.mb-txt').textContent = ready ? (st.skillName || '스킬') : `${cd}초`;
      if (!ready) {
        const pct = clamp(1 - cd / max, 0, 1);
        skillEl.style.background = `conic-gradient(rgba(120,220,255,0.55) ${Math.round(pct * 360)}deg, rgba(255,255,255,0.08) 0)`;
      } else skillEl.style.background = '';
    }
    if (itemEl) {
      const has = !!st.item;
      itemEl.classList.toggle('has', has);
      itemEl.classList.toggle('empty', !has);
      itemEl.querySelector('.mb-ico').textContent = has ? (st.itemIco || '🎁') : '🎁';
      const nm = st.itemName || '';
      itemEl.querySelector('.mb-txt').textContent = has ? (nm.length > 4 ? nm.slice(0, 4) + '…' : nm) : '없음';
    }
  }

  _padOverlay(show, emoji, title, sub = '') {
    const ov = $('padOverlay');
    if (!show) { ov.classList.add('hidden'); return; }
    ov.innerHTML = `<div><div class="po-emoji">${emoji}</div><div class="po-title">${title}</div>${sub ? `<div class="po-sub">${sub}</div>` : ''}</div>`;
    ov.classList.remove('hidden');
  }

  _countdownCheck(st) {
    if (st.phase === 'countdown' && (st.cd || 0) > 0.05) {
      this._padOverlay(true, `${Math.ceil(st.cd)}`, '곧 시작!', '큰 화면을 봐 주세요!');
      return true;
    }
    return false;
  }

  // ===== 1. ❄️ 눈싸움 =====
  _padSnowball(head, area) {
    head.innerHTML = `<div class="ph-title">❄️ 눈싸움</div>
      <div class="ph-chips"><span class="chip sb-hearts" id="sbHearts">❤️❤️❤️</span><span class="chip time" id="sbTimer">⏱</span><span class="chip rank" id="sbRank">-위</span></div>`;
    area.innerHTML = `
      <div class="sb-tip" id="sbTip">조이스틱 이동 · 꾹 눌러 충전 → 떼면 발사!</div>
      ${this._miniActionsHtml()}
      <div class="joy-zone"><div class="joy-base" id="joy"><div class="joy-knob" id="joyKnob"></div></div></div>
      <div class="act-zone">
        <button class="btn-round charge" id="btnCharge" type="button">
          <svg class="btn-ring" viewBox="0 0 100 100"><circle class="ring-bg" cx="50" cy="50" r="45"/><circle class="ring-fg" id="chargeRing" cx="50" cy="50" r="45" stroke-dasharray="${RING_LEN}" stroke-dashoffset="${RING_LEN}"/></svg>
          <span class="br-ico">❄️</span><span id="chargeTxt">꾹 눌러<br>눈덩이</span>
        </button>
      </div>`;
    const mini = this._bindMini(area);
    this._setupJoystick(area.querySelector('#joy'), area.querySelector('#joyKnob'));
    const btn = area.querySelector('#btnCharge');
    this._bindPress(btn, () => { this.send({ t: 'hold', on: true }); this._vib(8); }, () => { this.send({ t: 'hold', on: false }); });
    const elH = document.getElementById('sbHearts'), elT = document.getElementById('sbTimer'), elR = document.getElementById('sbRank');
    const elTip = area.querySelector('#sbTip'), ring = area.querySelector('#chargeRing'), chTxt = area.querySelector('#chargeTxt');
    let lastAlive = true;
    return {
      update: (st) => {
        this._updateMini(mini, st);
        elH.textContent = '❤️'.repeat(Math.max(0, st.hearts)) + '🤍'.repeat(Math.max(0, 3 - st.hearts));
        elT.textContent = `⏱ ${fmtTime(st.timer)}`;
        elR.textContent = `${st.rank}위 / ${st.total}`;
        ring.setAttribute('stroke-dashoffset', String(RING_LEN * (1 - (st.charge || 0))));
        ring.style.stroke = st.charging && st.charge >= 0.99 ? '#ffd24d' : '';
        chTxt.innerHTML = st.charging ? (st.charge >= 0.99 ? '최대!! 떼면<br>발사!' : '떼면 발사!') : '꾹 눌러<br>눈덩이';
        btn.classList.toggle('pressed', !!st.charging);
        let tip = '조이스틱 이동 · 꾹 눌러 충전 → 떼면 발사!';
        if (st.out) tip = '🥶 자기장 밖!! 어서 안쪽으로!';
        else if (st.shield) tip = '🧊 얼음 무적 방패 작동 중!';
        else if (st.storm) tip = '🌪️ 눈폭풍 가속 중!';
        else if (st.giant) tip = '⛄ 대왕 눈덩이 장전 완료!';
        elTip.textContent = tip;
        if (this._countdownCheck(st)) { lastAlive = st.alive; return; }
        if (!st.alive) {
          this._padOverlay(true, '💀', '탈락!', `당신의 순위는 ${st.place || st.rank}위 · 큰 화면에서 관전!`);
        } else {
          this._padOverlay(false);
        }
        lastAlive = st.alive;
      },
    };
  }

  // ===== 2. ⛄ 눈사람 =====
  _padSnowman(head, area) {
    head.innerHTML = `<div class="ph-title">⛄ 눈사람</div>
      <div class="ph-chips"><span class="chip" id="smTierChip">0/3단</span><span class="chip time" id="smTimer">⏱</span><span class="chip rank" id="smRank">-위</span></div>`;
    area.innerHTML = `
      <div class="sm-carry">
        <div class="sm-row"><span>🧊 내 눈덩이</span><div class="bar"><i id="smCarry"></i></div><b id="smCarryTx">0%</b></div>
        <div class="sm-row"><span>⛄ 완성도</span><div class="bar tier"><i id="smPct"></i></div><b id="smPctTx">0%</b></div>
      </div>
      ${this._miniActionsHtml('top:64px')}
      <div class="joy-zone"><div class="joy-base" id="joy"><div class="joy-knob" id="joyKnob"></div></div></div>
      <div class="act-zone">
        <button class="btn-round stack" id="btnAct" type="button">
          <svg class="btn-ring" viewBox="0 0 100 100"><circle class="ring-bg" cx="50" cy="50" r="45"/><circle class="ring-fg" id="actRing" cx="50" cy="50" r="45" stroke-dasharray="${RING_LEN}" stroke-dashoffset="0"/></svg>
          <span class="br-ico" id="actIco">⛄</span><span id="actTxt">쌓기 / 대시</span>
        </button>
      </div>`;
    const mini = this._bindMini(area);
    this._setupJoystick(area.querySelector('#joy'), area.querySelector('#joyKnob'));
    const btn = area.querySelector('#btnAct');
    btn.addEventListener('pointerdown', (e) => { e.preventDefault(); btn.classList.add('pressed'); this.send({ t: 'action' }); this._vib(10); setTimeout(() => btn.classList.remove('pressed'), 130); });
    const el = (id) => document.getElementById(id);
    return {
      update: (st) => {
        this._updateMini(mini, st);
        el('smTierChip').textContent = `${st.tier}/3단`;
        el('smTimer').textContent = `⏱ ${fmtTime(st.timer)}`;
        el('smRank').textContent = `${st.rank}위 / ${st.total}`;
        el('smCarry').style.width = `${clamp(st.carry, 0, 100)}%`;
        el('smCarryTx').textContent = `${st.carry}%`;
        el('smPct').style.width = `${clamp(st.pct, 0, 100)}%`;
        el('smPctTx').textContent = `${Math.round(st.pct)}%`;
        const stack = st.action === 'stack';
        btn.classList.toggle('stack', stack);
        btn.classList.toggle('charge', !stack);
        btn.classList.toggle('disabled', !stack && !st.dashReady);
        el('actIco').textContent = stack ? '⛄' : '⚡';
        el('actTxt').innerHTML = stack ? '쌓기!' : (st.dashReady ? '대시' : `대시 ${Math.ceil((st.dashCd || 0) * 2.4)}초`);
        el('actRing').setAttribute('stroke-dashoffset', String(RING_LEN * clamp(st.dashCd || 0, 0, 1)));
        if (this._countdownCheck(st)) return;
        if (st.complete) this._padOverlay(true, '⛄', '3단 완성!!', '눈사람 장인 탄생!');
        else this._padOverlay(false);
      },
    };
  }

  // ===== 3. 🏎️ 서킷 카트 레이싱 =====
  _padRacing(head, area) {
    head.innerHTML = `<div class="ph-title">🏎️ 카트 레이싱</div>
      <div class="ph-chips"><span class="chip" id="rcLap">1/2랩</span><span class="chip rank" id="rcRank">-위</span><span class="chip time" id="rcTime">⏱</span></div>`;
    area.innerHTML = `
      <div class="race-hud"><span>🔥</span><div class="bar"><i id="rcGauge"></i></div><b id="rcGaugeTx">0%</b></div>
      <div class="race-lapinfo" id="rcInfo">자동으로 달려요 · ◀ ▶ 조향 · 게이지가 차면 부스터!</div>
      ${this._miniActionsHtml('top:52px')}
      <div class="race-steer">
        <button class="steer-btn" id="steerL" type="button">◀<small>좌회전</small></button>
        <button class="steer-btn" id="steerR" type="button">▶<small>우회전</small></button>
      </div>
      <div class="race-boost">
        <button class="btn-round fire" id="btnBoost" type="button">
          <svg class="btn-ring" viewBox="0 0 100 100"><circle class="ring-bg" cx="50" cy="50" r="45"/><circle class="ring-fg" id="rcRing" cx="50" cy="50" r="45" stroke-dasharray="${RING_LEN}" stroke-dashoffset="${RING_LEN}"/></svg>
          <span class="br-ico">🔥</span><span id="rcBoostTx">부스터</span>
        </button>
      </div>`;
    const mini = this._bindMini(area);
    // 조향 (좌/우 동시에 누르면 0)
    const st = { L: false, R: false };
    let cur = 0;
    const sync = () => {
      const v = st.R && !st.L ? 1 : st.L && !st.R ? -1 : 0;
      if (v !== cur) { cur = v; this.send({ t: 'steer', v }); }
    };
    const bindSteer = (el, key) => {
      let pid = null;
      el.addEventListener('pointerdown', (e) => {
        if (pid !== null) return;
        pid = e.pointerId;
        try { el.setPointerCapture(pid); } catch (err) { /* ignore */ }
        st[key] = true; el.classList.add('on'); e.preventDefault(); this._vib(6);
        sync();
      });
      const up = (e) => {
        if (e.pointerId !== pid) return;
        pid = null; st[key] = false; el.classList.remove('on'); sync();
      };
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('lostpointercapture', up);
    };
    bindSteer(area.querySelector('#steerL'), 'L');
    bindSteer(area.querySelector('#steerR'), 'R');
    const bBtn = area.querySelector('#btnBoost');
    bBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); bBtn.classList.add('pressed'); this.send({ t: 'boost' }); this._vib(16); setTimeout(() => bBtn.classList.remove('pressed'), 130); });
    const el = (id) => document.getElementById(id);
    return {
      update: (s) => {
        this._updateMini(mini, s);
        el('rcLap').textContent = `${s.lap}/${s.totalLaps}랩`;
        el('rcRank').textContent = `${s.rank}위 / ${s.total}`;
        el('rcTime').textContent = `⏱ ${fmtTime(s.timer)}`;
        el('rcGauge').style.width = `${clamp(s.gauge, 0, 100)}%`;
        el('rcGaugeTx').textContent = `${s.gauge}%`;
        el('rcRing').setAttribute('stroke-dashoffset', String(RING_LEN * (1 - clamp(s.gauge, 0, 100) / 100)));
        bBtn.classList.toggle('ready', !!s.boostReady);
        bBtn.classList.toggle('disabled', !s.boostReady && !s.boosting);
        el('rcBoostTx').textContent = s.boosting ? '부스팅!!' : (s.boostReady ? '발사!' : '부스터');
        let info = '자동으로 달려요 · ◀ ▶ 조향 · 게이지가 차면 부스터!';
        if (s.drift) info = '💨 드리프트 중! 게이지 충전 ↑';
        if (s.off) info = '⚠️ 코스 이탈! 빨리 트랙으로!';
        if (s.spin) info = '❄️ 미끄럼! 조향이 흔들려요!';
        if (s.finished) info = `🏁 완주! ${s.place}위 — 큰 화면에서 결과를 봐 주세요!`;
        el('rcInfo').textContent = info;
        if (this._countdownCheck(s)) return;
        if (s.finished) this._padOverlay(true, '🏁', `완주! ${s.place}위`, '이제 큰 화면에서 중계를 봐 주세요!');
        else this._padOverlay(false);
      },
    };
  }

  // ===== 4. 🏃 연타 스피드 달리기 =====
  _padSprint(head, area) {
    head.innerHTML = `<div class="ph-title">🏃 연타 달리기</div>
      <div class="ph-chips"><span class="chip" id="spDist">0m</span><span class="chip rank" id="spRank">-위</span><span class="chip time" id="spTime">⏱</span></div>`;
    area.innerHTML = `
      <div class="sprint-hud">
        <div class="sh-line"><span id="spSpd">0.0 m/s</span><span id="spRank2">1위 / 6</span></div>
        <div class="bar"><i id="spProg"></i></div>
      </div>
      <div class="sprint-combo" id="spCombo">🔥 콤보 x3</div>
      ${this._miniActionsHtml('top:86px')}
      <div class="sprint-zone left" id="tapL"><div class="sz-ico">👈</div><div class="sz-label">왼손</div><div class="sz-sub">번갈아 연타!</div></div>
      <div class="sprint-zone right" id="tapR"><div class="sz-ico">👉</div><div class="sz-label">오른손</div><div class="sz-sub">번갈아 연타!</div></div>
      <button class="btn-boost" id="btnBoost" type="button"><span class="bb-ico">⚡</span><span id="spBoostTx">부스터</span></button>`;
    const mini = this._bindMini(area);
    const bindTap = (el, hand) => {
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.send({ t: 'tap', hand });
        this._vib(7);
        el.classList.add('hit');
        clearTimeout(el._ht);
        el._ht = setTimeout(() => el.classList.remove('hit'), 110);
      });
    };
    bindTap(area.querySelector('#tapL'), 'L');
    bindTap(area.querySelector('#tapR'), 'R');
    const bBtn = area.querySelector('#btnBoost');
    bBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.send({ t: 'boost' }); this._vib(18); bBtn.style.transform = 'translateX(-50%) scale(0.9)'; setTimeout(() => { bBtn.style.transform = ''; }, 120); });
    const el = (id) => document.getElementById(id);
    return {
      update: (s) => {
        this._updateMini(mini, s);
        el('spDist').textContent = `${Math.round(s.progress)}m`;
        el('spRank').textContent = `${s.rank}위 / ${s.total}`;
        el('spTime').textContent = `⏱ ${fmtTime(s.timer)}`;
        el('spSpd').textContent = `💨 ${s.speed.toFixed(1)} m/s`;
        el('spRank2').textContent = `${s.rank}위 / ${s.total}`;
        el('spProg').style.width = `${clamp(s.progress, 0, 100)}%`;
        const cEl = el('spCombo');
        cEl.textContent = s.fever ? `⚡ 피버! ${s.feverLeft}초 파워 2배 🔥` : `🔥 콤보 x${s.combo}`;
        cEl.classList.toggle('on', s.fever || s.combo >= 2);
        bBtn.classList.toggle('ready', !!s.boostReady);
        el('spBoostTx').textContent = s.boosting ? '부스팅!!' : (s.boostReady ? '발사!' : '부스터');
        if (this._countdownCheck(s)) return;
        if (s.finished) this._padOverlay(true, '🏁', `완주! ${s.place}위`, '큰 화면에서 포토 피니시를 확인!');
        else this._padOverlay(false);
      },
    };
  }

  // ===== 5. 🪢 팀 줄다리기 =====
  _padTug(head, area) {
    head.innerHTML = `<div class="ph-title">🪢 팀 줄다리기</div>
      <div class="ph-chips"><span class="chip red" id="tgTeamChip">🔴 레드</span><span class="chip time" id="tgTime">⏱</span><span class="chip rank" id="tgFeverChip" style="display:none">⚡ 피버!</span></div>`;
    area.innerHTML = `
      <div class="tug-wrap red" id="tugWrap">
        <div class="surge-banner hidden" id="tugSurge">🔥 파워 타임! 지금 당겨라!!</div>
        ${this._miniActionsHtml()}
        <div class="tug-which" id="tugWhich">🔴 레드팀</div>
        <div class="tug-gauge">
          <div class="tg-bar"><div class="tg-knob" id="tgKnob"></div></div>
          <div class="tg-labels"><span>🔴 레드 결승</span><span id="tgPct">50%</span><span>🔵 블루 결승</span></div>
        </div>
        <div class="tug-contrib" id="tugContrib">내 파워 0</div>
        <button class="tug-btn" id="tugBtn" type="button"><span class="tb-ico">💪</span><span id="tugBtnTx">당기기!</span></button>
      </div>`;
    const mini = this._bindMini(area);
    const btn = area.querySelector('#tugBtn');
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.send({ t: 'pull' });
      this._vib(6);
      btn.classList.add('down');
      clearTimeout(btn._dt);
      btn._dt = setTimeout(() => btn.classList.remove('down'), 70);
    });
    const el = (id) => document.getElementById(id);
    return {
      update: (s) => {
        this._updateMini(mini, s);
        const wrap = el('tugWrap');
        wrap.classList.toggle('red', s.myTeam === 'red');
        wrap.classList.toggle('blue', s.myTeam === 'blue');
        el('tgTeamChip').textContent = s.myTeam === 'red' ? '🔴 레드팀' : '🔵 블루팀';
        el('tgTeamChip').className = `chip ${s.myTeam === 'red' ? 'red' : 'blue'}`;
        el('tugWhich').textContent = s.myTeam === 'red' ? '🔴 레드팀' : '🔵 블루팀';
        el('tgTime').textContent = `⏱ ${fmtTime(s.timer)}`;
        el('tgKnob').style.left = `${clamp(50 - (s.rope || 0) * 50, 2, 98)}%`;
        el('tgPct').textContent = `${Math.round(50 - (s.rope || 0) * 50)}%`;
        el('tugContrib').textContent = `💪 내 파워 ${s.contribution} · ${s.myPulls}회${s.fever ? ' · ⚡ 피버 중!' : ''}`;
        el('tugSurge').classList.toggle('hidden', !s.surge);
        btn.classList.toggle('surge', !!s.surge);
        el('tugBtnTx').textContent = s.surge ? '지금 당겨!!' : '당기기!';
        el('tgFeverChip').style.display = s.fever ? '' : 'none';
        if (this._countdownCheck(s)) return;
        if (s.ending) this._padOverlay(true, s.winnerTeam === s.myTeam ? '🏆' : '💪', s.winnerTeam === s.myTeam ? '우리 팀 승리!!' : '아쉬워요!', s.winnerTeam === s.myTeam ? '밧줄을 끝까지 당겼다!' : '다음 판에 다시 도전!');
        else this._padOverlay(false);
      },
    };
  }

  // ===== 6. 🧠 팀 퀴즈 줄다리기 =====
  _padQuizTug(head, area) {
    head.innerHTML = `<div class="ph-title">🧠 팀 퀴즈</div>
      <div class="ph-chips"><span class="chip red" id="qtTeamChip">🔴 레드</span><span class="chip" id="qtQNum">Q-</span><span class="chip time" id="qtTimer">⏱</span></div>`;
    area.innerHTML = `
      <div class="quiz-wrap">
        <div class="quiz-top">
          <div class="quiz-qmeta"><span id="qtCat">문제</span><span id="qtFever"></span></div>
          <div class="quiz-timer"><i id="qtTimerBar"></i></div>
          <div class="quiz-mini-rope"><i id="qtRope"></i></div>
          <div class="quiz-q" id="qtText">문제 불러오는 중…</div>
        </div>
        <div class="mini-actions" style="position:static; align-self:flex-end; margin-top:2px;">${this._miniActionsHtml().replace('<div class="mini-actions" style="">', '').replace('</div>', '')}</div>
        <div class="quiz-opts mc4" id="qtOpts"></div>
        <div class="quiz-foot" id="qtFoot">정답을 고르면 바로 제출! 빠를수록 보너스!</div>
      </div>`;
    // 위 replace 방식은 취약 → 직접 재구성
    area.querySelector('.mini-actions').innerHTML = `
      <button class="mini-btn skill-busy" id="miniSkill" type="button"><span class="mb-ico">⚡</span><span class="mb-txt">스킬</span></button>
      <button class="mini-btn item empty" id="miniItem" type="button"><span class="mb-ico">🎁</span><span class="mb-txt">없음</span></button>`;
    const mini = this._bindMini(area);
    const el = (id) => document.getElementById(id);
    let curQ = -2;
    let curOpts = [];
    const buildOpts = (s) => {
      const box = el('qtOpts');
      curOpts = s.qOpts || [];
      box.className = `quiz-opts ${s.qType === 'ox' ? 'ox' : 'mc4'}`;
      box.innerHTML = '';
      curOpts.forEach((o, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'qopt';
        if (s.qType === 'ox') b.innerHTML = `<span>${esc(o)}</span>`;
        else b.innerHTML = `<span class="qo-num">${i + 1}</span><span>${esc(o)}</span>`;
        b.dataset.opt = String(i);
        b.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          if (b.disabled) return;
          this.send({ t: 'answer', opt: i });
          this._vib(15);
          for (const x of box.children) x.disabled = true;
          b.classList.add('picked');
        });
        box.appendChild(b);
      });
    };
    let lastReveal = false;
    return {
      update: (s) => {
        this._updateMini(mini, s);
        const teamChip = el('qtTeamChip');
        teamChip.textContent = s.myTeam === 'red' ? '🔴 레드팀' : '🔵 블루팀';
        teamChip.className = `chip ${s.myTeam === 'red' ? 'red' : 'blue'}`;
        el('qtQNum').textContent = `Q${s.qNum || 0} / ${s.qTotal || 0}`;
        el('qtTimer').textContent = s.round === 'reveal' ? '정답!' : `⏱ ${Math.ceil(s.roundT || 0)}초`;
        el('qtTimerBar').style.width = `${clamp((s.roundT || 0) / (s.roundLimit || 10) * 100, 0, 100)}%`;
        el('qtRope').style.left = `${clamp(50 - (s.rope || 0) * 50, 3, 97)}%`;
        el('qtCat').textContent = `${s.qCat || ''} · Q${s.qNum || 0}`;
        el('qtFever').textContent = s.fever ? `⚡ 피버! ${s.feverLeft}초 파워 2배` : '';
        el('qtFever').style.color = s.fever ? '#ffe08a' : '#cfe0f8';
        el('qtText').textContent = s.qText || '문제 불러오는 중…';
        if (s.qIdx !== curQ) {
          curQ = s.qIdx;
          lastReveal = false;
          buildOpts(s);
          el('qtFoot').textContent = '정답을 고르면 바로 제출! 빠를수록 보너스 · ⚡피버 중이면 2배!';
          el('qtFoot').className = 'quiz-foot';
        }
        const box = el('qtOpts');
        const reveal = s.round === 'reveal';
        const children = Array.from(box.children);
        if (s.round === 'question') {
          children.forEach((b, i) => {
            b.disabled = s.answered;
            b.classList.toggle('picked', s.myAnswer === i);
            b.classList.remove('correct', 'wrong', 'dim');
          });
          if (s.answered) {
            el('qtFoot').textContent = '✅ 제출 완료! 정답 공개를 기다리는 중…';
            el('qtFoot').className = 'quiz-foot';
          }
        } else if (reveal) {
          children.forEach((b, i) => {
            b.disabled = true;
            b.classList.toggle('correct', i === s.correctIdx);
            b.classList.toggle('wrong', i === s.myAnswer && i !== s.correctIdx);
            b.classList.toggle('dim', i !== s.correctIdx && i !== s.myAnswer);
          });
          if (s.myAnswer < 0) {
            el('qtFoot').textContent = `⏰ 시간 초과! 정답은 ${s.correctIdx >= 0 ? (s.qType === 'ox' ? s.qOpts[s.correctIdx] : s.correctIdx + 1 + '번') : '-'} · 🔴 +${s.deltaRed} 🔵 +${s.deltaBlue}`;
            el('qtFoot').className = 'quiz-foot bad';
          } else if (s.myCorrect) {
            const myDelta = s.myTeam === 'red' ? s.deltaRed : s.deltaBlue;
            el('qtFoot').textContent = `✅ 정답!! ${s.myTeam === 'red' ? '🔴' : '🔵'} 팀 +${myDelta} · 🔴 ${s.redPts} : 🔵 ${s.bluePts}`;
            el('qtFoot').className = 'quiz-foot good';
          } else {
            el('qtFoot').textContent = `❌ 아쉬워요! 🔴 +${s.deltaRed} 🔵 +${s.deltaBlue}`;
            el('qtFoot').className = 'quiz-foot bad';
          }
        }
        if (this._countdownCheck(s)) return;
        if (s.ending) this._padOverlay(true, s.winnerTeam === s.myTeam ? '🏆' : '💪', s.winnerTeam === s.myTeam ? '우리 팀 승리!!' : '아쉬워요!', `정답 파워 🔴 ${s.redPts} : 🔵 ${s.bluePts}`);
        else this._padOverlay(false);
      },
    };
  }

  // ===== 7. 🚩 전술 거점 점령전 =====
  _padTactical(head, area) {
    head.innerHTML = `<div class="ph-title">🚩 전술 거점</div>
      <div class="ph-chips"><span class="chip red" id="tcTeamChip">🔴 레드</span><span class="chip time" id="tcScore">0 : 0</span><span class="chip time" id="tcTime">⏱</span></div>`;
    area.innerHTML = `
      <div class="tac-top">
        <div class="sm-row"><span>❤️ 체력</span><div class="bar"><i id="tcHp" style="background:linear-gradient(90deg,#ff8f8f,#ff5568)"></i></div><b id="tcHpTx">100</b></div>
        <div class="tc-chips"><span class="chip" id="tcA">A 중립</span><span class="chip" id="tcB">B 중립</span><span class="chip" id="tcC">C 중립</span><span class="chip rank" id="tcBuff" style="display:none"></span></div>
      </div>
      ${this._miniActionsHtml('top:92px')}
      <div class="joy-zone"><div class="joy-base" id="joy"><div class="joy-knob" id="joyKnob"></div></div></div>
      <div class="act-zone">
        <button class="btn-round" id="tcCmdBtn" type="button">
          <svg class="btn-ring" viewBox="0 0 100 100"><circle class="ring-bg" cx="50" cy="50" r="45"/><circle class="ring-fg" id="tcCmdRing" cx="50" cy="50" r="45" stroke-dasharray="${RING_LEN}" stroke-dashoffset="0"/></svg>
          <span class="br-ico">📡</span><span id="tcCmdTx">작전 발동</span>
        </button>
      </div>
      <div id="cmdSheet" class="cmd-sheet hidden">
        <div class="cs-title">📡 팀 작전을 고르세요 <small>팀 공용 15초 쿨다운</small></div>
        <button class="cs-btn" data-cmd="assault" type="button"><b>🚨 총공격</b><small>팀 전체 공격력 · 이동속도 ↑ (8초)</small></button>
        <button class="cs-btn" data-cmd="holdA" type="button"><b>🛡️ A사수</b><small>A거점 철벽 방어 · 점령속도 ↑ (9초)</small></button>
        <button class="cs-btn" data-cmd="flank" type="button"><b>🌀 우회기동</b><small>이동속도 ↑ · 취약 거점 우회 (8초)</small></button>
        <button class="cs-btn cancel" data-cmd="cancel" type="button">✕ 닫기</button>
      </div>`;
    const mini = this._bindMini(area);
    this._setupJoystick(area.querySelector('#joy'), area.querySelector('#joyKnob'));
    const el = (id) => document.getElementById(id);
    const sheet = el('cmdSheet');
    let cmdReadyNow = false;
    const cmdBtn = el('tcCmdBtn');
    cmdBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!cmdReadyNow) { this._vib(20); return; }
      cmdBtn.classList.add('pressed'); setTimeout(() => cmdBtn.classList.remove('pressed'), 120);
      sheet.classList.remove('hidden');
      this._vib(10);
    });
    for (const b of sheet.querySelectorAll('.cs-btn')) {
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const cmd = b.dataset.cmd;
        sheet.classList.add('hidden');
        if (cmd !== 'cancel') { this.send({ t: 'cmd', cmd }); this._vib(25); }
      });
    }
    const buffName = { assault: '🚨 총공격', holdA: '🛡️ A사수', flank: '🌀 우회기동' };
    return {
      update: (s) => {
        this._updateMini(mini, s);
        const chip = el('tcTeamChip');
        chip.textContent = s.team === 'red' ? '🔴 레드' : '🔵 블루';
        chip.className = `chip ${s.team === 'red' ? 'red' : 'blue'}`;
        el('tcScore').textContent = `🔴 ${s.redScore} : 🔵 ${s.blueScore}`;
        el('tcTime').textContent = `⏱ ${fmtTime(s.timer)}`;
        el('tcHp').style.width = `${clamp((s.hp / s.maxHp) * 100, 0, 100)}%`;
        el('tcHpTx').textContent = `${s.hp}`;
        const ptTxt = (id, own, gTeam) => {
          const c = own === 'red' ? '🔴' : own === 'blue' ? '🔵' : '⚪';
          return `${id} ${c}${gTeam && gTeam !== own ? '⚠️' : ''}`;
        };
        el('tcA').textContent = ptTxt('A', s.ownerA, s.gATeam);
        el('tcB').textContent = ptTxt('B', s.ownerB, s.gBTeam);
        el('tcC').textContent = ptTxt('C', s.ownerC, s.gCTeam);
        const bf = el('tcBuff');
        if (s.buff) { bf.style.display = ''; bf.textContent = `${buffName[s.buff] || s.buff} ${s.buffLeft}초`; }
        else bf.style.display = 'none';
        cmdReadyNow = !!s.cmdReady;
        cmdBtn.classList.toggle('stack', cmdReadyNow);
        cmdBtn.classList.toggle('disabled', !cmdReadyNow);
        el('tcCmdTx').textContent = cmdReadyNow ? '작전 발동!' : `쿨 ${s.cmdCd}초`;
        el('tcCmdRing').setAttribute('stroke-dashoffset', String(RING_LEN * clamp((s.cmdCd || 0) / 15, 0, 1)));
        if (!cmdReadyNow) sheet.classList.add('hidden');
        if (this._countdownCheck(s)) return;
        if (!s.alive && !s.ending) this._padOverlay(true, '💀', '쓰러졌어요!', `${s.respawn}초 후 기지에서 부활합니다!`);
        else if (s.ending) this._padOverlay(true, s.winnerTeam === s.team ? '🏆' : '💪', s.winnerTeam === s.team ? '우리 팀 승리!!' : '아쉬워요!', `🔴 ${s.redScore} : 🔵 ${s.blueScore}`);
        else this._padOverlay(false);
      },
    };
  }

  // ---------------- result ----------------
  _onResult(msg) {
    this.phase = 'result';
    this._padOverlay(false);
    $('padArea').classList.remove('shaking');
    $('fxBlizzard').classList.add('hidden');
    const won = msg.teamWon === true || msg.rank === 1;
    $('resEmoji').textContent = won ? '🏆' : (msg.rank <= 3 ? '🎉' : '💪');
    $('resRank').textContent = msg.teamWon === true && msg.team ? '팀 승리!' : (msg.rank ? `${msg.rank}위` : '결과');
    $('resLine').innerHTML = `${esc(msg.kicker || '')}<br><b>${esc(msg.value || '')}</b>${msg.winner ? `<br>${esc(msg.winner)}` : ''}`;
    $('resMsg').textContent = '호스트가 다음 판을 준비 중… 큰 화면을 봐 주세요!';
    this._showCtrl('ctrlResult');
  }
}
