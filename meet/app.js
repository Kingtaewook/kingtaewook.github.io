/* ─────────────────────────────────────────────
   함께하장 · 실사 회의장  (app.js)
   - 로비(역할 3개) → 회의실(실제 화상·음성·화면공유)
   - 화상: 로그인 없이 입장되는 공개 Jitsi 인스턴스를 iframe/External API로 임베드
   ───────────────────────────────────────────── */
'use strict';

/* 공개 화상 서버 — 브라우저에서 로그인 없이 입장되는 것만 확인해 넣었다. */
const SERVERS = [
  { id: 'jitsi.4d2.org',      name: 'jitsi.4d2.org',      desc: '가장 먼저 시도 · 로그인 없이 바로 입장 (검증됨)', embed: true },
  { id: 'meet.systemli.org',  name: 'meet.systemli.org',  desc: '같은 방식의 예비 서버 · 로그인 없이 바로 입장 (검증됨)', embed: true },
  { id: 'fairmeeting.net',    name: 'fairmeeting.net',    desc: '예비 서버 · 무료 회의는 1시간 단위', embed: true },
  { id: 'meet.ffmuc.net',     name: 'meet.ffmuc.net',     desc: '임베드가 막혀 있어 새 탭에서 열립니다 (검증됨)', embed: false }
];

const LS = {
  name: 'hajang.name',
  role: 'hajang.role',
  server: 'hajang.server',
  recent: 'hajang.recent',
  notice: (room) => 'hajang.notice.' + room,
  title: (room) => 'hajang.title.' + room
};

const ROLE = {
  admin:       { ico: '👑', name: '관리자', cls: 'role-admin',       hint: '방을 열고 진행합니다. 먼저 입장하면 진행자 권한을 받습니다.' },
  lecturer:    { ico: '🎤', name: '강연자', cls: 'role-lecturer',    hint: '발표·강연 자리입니다. 관리자가 진행자 권한을 넘겨 줄 수 있습니다.' },
  participant: { ico: '🙋', name: '참여자', cls: 'role-participant', hint: '초대 링크로 들어오셨다면 이름만 적고 바로 입장하세요.' }
};

const $ = (id) => document.getElementById(id);

const state = {
  role: 'participant',
  name: '',
  room: '',
  title: '',
  notice: '',
  server: localStorage.getItem(LS.server) || SERVERS[0].id,
  invited: false,
  stream: null,
  audioCtx: null,
  meterRaf: 0,
  api: null,
  apiDomain: null,
  joined: false,
  joinTimer: 0,
  camId: '',
  micId: ''
};

/* ── 공통 유틸 ───────────────────────────── */

function toast(msg, ms = 2400) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), ms);
}

function makeRoomCode() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  const buf = new Uint8Array(8);
  (crypto.getRandomValues ? crypto.getRandomValues(buf) : buf.fill(Date.now() % 255));
  for (let i = 0; i < 8; i++) s += abc[buf[i] % abc.length];
  return 'hajang-' + s;
}

function normalizeRoom(input) {
  let v = (input || '').trim();
  if (!v) return '';
  if (/^https?:\/\//i.test(v)) {
    try { v = new URL(v).searchParams.get('room') || v; } catch (e) { /* ignore */ }
  }
  v = v.replace(/\s+/g, '-').replace(/[^\w\-]/g, '').toLowerCase();
  if (!v) return '';
  if (!/^hajang-/.test(v)) v = 'hajang-' + v.replace(/^hajang/, '');
  return v.slice(0, 60);
}

function roleBadge(el, role) {
  const r = ROLE[role] || ROLE.participant;
  el.className = 'badge ' + r.cls;
  el.textContent = r.ico + ' ' + r.name;
}

function siteBase() {
  return location.origin + location.pathname.replace(/index\.html$/, '');
}

function inviteLink(role) {
  const p = new URLSearchParams();
  p.set('room', state.room);
  p.set('role', role);
  if (state.title) p.set('t', state.title);
  if (state.notice) p.set('n', state.notice);
  return siteBase() + '?' + p.toString();
}

async function copyText(text, okMsg) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    toast(okMsg || '복사했습니다');
  } catch (e) {
    toast('복사가 막혀 있습니다. 주소창의 링크를 길게 눌러 복사해 주세요');
  }
}

function saveRecent(room, title) {
  let list = [];
  try { list = JSON.parse(localStorage.getItem(LS.recent) || '[]'); } catch (e) { list = []; }
  list = list.filter((r) => r.room !== room);
  list.unshift({ room, title: title || '', ts: Date.now() });
  localStorage.setItem(LS.recent, JSON.stringify(list.slice(0, 5)));
}

function renderRecent() {
  let list = [];
  try { list = JSON.parse(localStorage.getItem(LS.recent) || '[]'); } catch (e) { list = []; }
  const box = $('recentBox');
  const wrap = $('recentList');
  if (!list.length) { box.hidden = true; return; }
  wrap.innerHTML = '';
  list.forEach((r) => {
    const b = document.createElement('button');
    b.className = 'chip';
    b.textContent = (r.title || r.room) + ' · ' + r.room.replace('hajang-', '');
    b.addEventListener('click', () => {
      state.room = r.room;
      state.title = r.title || '';
      state.notice = localStorage.getItem(LS.notice(r.room)) || state.notice;
      state.invited = false;
      applyRoomToLobby();
      $('nameInput').focus();
    });
    wrap.appendChild(b);
  });
  box.hidden = false;
}

/* ── 로비 ────────────────────────────────── */

function setRole(role) {
  state.role = role in ROLE ? role : 'participant';
  document.querySelectorAll('.role').forEach((b) => {
    const on = b.dataset.role === state.role;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  $('roleHint').textContent = ROLE[state.role].hint;
  $('enterLabel').textContent = state.role === 'participant'
    ? '🙋 이름만 적고 바로 입장'
    : (state.role === 'admin' ? '👑 방 열고 입장하기' : '🎤 강연자로 입장하기');
  roleBadge($('jiRole'), state.role);
  localStorage.setItem(LS.role, state.role);
}

function applyRoomToLobby() {
  const hasRoom = !!state.room;
  $('createFields').hidden = hasRoom;
  $('joinInfo').hidden = !hasRoom;
  $('newRoom').hidden = !hasRoom;
  if (hasRoom) {
    $('jiTitle').textContent = state.title || '이름 없는 방';
    $('jiCode').textContent = state.room;
    roleBadge($('jiRole'), state.role);
    $('cardTitle').textContent = state.invited ? '초대받은 회의실이 있습니다' : '이 방으로 들어갑니다';
    $('cardSub').textContent = state.invited
      ? '이름만 적으면 바로 들어갑니다. 카메라·마이크는 입장 후 켜고 끌 수 있습니다.'
      : '역할을 확인하고 입장하세요.';
    $('inviteRow').hidden = false;
  } else {
    $('cardTitle').textContent = '어떤 자리로 들어가시나요?';
    $('cardSub').textContent = '역할을 고르고 이름만 적으면 바로 입장합니다.';
    $('inviteRow').hidden = true;

    // 방 만들기 / 코드로 입장 — 방이 정해지면 링크를 바로 만들 수 있다
    const preview = normalizeRoom($('roomInput').value);
    if (preview) {
      $('inviteRow').hidden = false;
    }
  }
}

function ensureRoomForLinks() {
  if (!state.room) {
    state.room = normalizeRoom($('roomInput').value) || makeRoomCode();
    state.title = ($('titleInput').value || '').trim() || '함께하장 모임';
    localStorage.setItem(LS.title(state.room), state.title);
    saveRecent(state.room, state.title);
    $('roomInput').value = state.room;
    $('titleInput').value = state.title;
  }
}

/* ── 장치 미리 확인 ───────────────────────── */

function stopPreview() {
  cancelAnimationFrame(state.meterRaf);
  if (state.audioCtx) { try { state.audioCtx.close(); } catch (e) {} state.audioCtx = null; }
  if (state.stream) {
    state.stream.getTracks().forEach((t) => t.stop());
    state.stream = null;
  }
  const v = $('preview');
  if (v) v.srcObject = null;
  $('previewOff').hidden = false;
  $('meterFill').style.width = '2%';
}

function fillDeviceSelects(devices) {
  const cams = devices.filter((d) => d.kind === 'videoinput');
  const mics = devices.filter((d) => d.kind === 'audioinput');
  const camSel = $('camSelect');
  const micSel = $('micSelect');
  const fill = (sel, items, current, emptyLabel) => {
    sel.innerHTML = '';
    if (!items.length) {
      const o = document.createElement('option');
      o.textContent = emptyLabel;
      sel.appendChild(o);
      return;
    }
    items.forEach((d, i) => {
      const o = document.createElement('option');
      o.value = d.deviceId;
      o.textContent = d.label || (d.kind === 'videoinput' ? '카메라 ' + (i + 1) : '마이크 ' + (i + 1));
      sel.appendChild(o);
    });
    if (current) sel.value = current;
  };
  fill(camSel, cams, state.camId, '카메라 없음');
  fill(micSel, mics, state.micId, '마이크 없음');
}

async function startPreview() {
  const st = $('deviceStatus');
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    st.textContent = '이 브라우저에서는 장치 확인을 지원하지 않습니다.';
    return;
  }
  st.textContent = '권한을 요청하는 중…';
  try {
    stopPreview();
    const constraints = {
      video: state.camId ? { deviceId: { exact: state.camId } } : true,
      audio: state.micId ? { deviceId: { exact: state.micId } } : true
    };
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    state.stream = stream;
    const v = $('preview');
    v.srcObject = stream;
    v.play().catch(() => {});
    $('previewOff').hidden = stream.getVideoTracks().length > 0 ? true : false;
    const devs = await navigator.mediaDevices.enumerateDevices();
    const vt = stream.getVideoTracks()[0];
    const at = stream.getAudioTracks()[0];
    if (vt) state.camId = vt.getSettings().deviceId || state.camId;
    if (at) state.micId = at.getSettings().deviceId || state.micId;
    fillDeviceSelects(devs);
    st.textContent = '카메라 ' + stream.getVideoTracks().length + '개 · 마이크 ' +
      stream.getAudioTracks().length + '개 연결됨. 이대로 입장해도 됩니다.';

    // 마이크 입력 레벨
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      state.audioCtx = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      const data = new Uint8Array(an.frequencyBinCount);
      const loop = () => {
        an.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length;
        const pct = Math.min(100, Math.max(2, (avg / 90) * 100));
        $('meterFill').style.width = pct + '%';
        state.meterRaf = requestAnimationFrame(loop);
      };
      loop();
    } catch (e) { /* 레벨 표시만 생략 */ }
  } catch (e) {
    const n = e && e.name ? e.name : '';
    if (n === 'NotAllowedError' || n === 'SecurityError') {
      st.textContent = '권한이 차단되어 있습니다. 주소창 옆 자물쇠에서 카메라·마이크를 허용해 주세요.';
    } else if (n === 'NotFoundError' || n === 'OverconstrainedError') {
      st.textContent = '카메라나 마이크 장치를 찾지 못했습니다. 장치를 연결한 뒤 다시 열어 주세요.';
    } else {
      st.textContent = '장치를 열지 못했습니다. 입장 후 회의실에서 다시 시도할 수 있습니다.';
    }
  }
}

/* ── 회의실 ──────────────────────────────── */

function updateUrl() {
  const p = new URLSearchParams();
  if (state.room) p.set('room', state.room);
  p.set('role', state.role);
  if (state.title) p.set('t', state.title);
  if (state.notice) p.set('n', state.notice);
  try { history.replaceState(null, '', siteBase() + '?' + p.toString()); } catch (e) {}
}

function showRoom() {
  stopPreview();
  $('lobby').hidden = true;
  $('room').hidden = false;
  $('tbRoomName').textContent = state.title || state.room;
  document.title = (state.title || '회의실') + ' · 함께하장';
  roleBadge($('tbRole'), state.role);
  $('liveDot').classList.remove('on');

  const canEditNotice = state.role === 'admin' || state.role === 'lecturer';
  $('noticeEdit').hidden = !canEditNotice;
  $('noticeBtn').hidden = !canEditNotice;
  renderNotice();
}

function renderNotice() {
  const bar = $('noticeBar');
  if (state.notice) {
    $('noticeText').textContent = state.notice;
    bar.hidden = false;
  } else {
    bar.hidden = true;
  }
}

function showLobby() {
  $('room').hidden = true;
  $('lobby').hidden = false;
  $('liveDot').classList.remove('on');
  state.joined = false;
  document.title = '함께하장 · 실사 회의장';
  applyRoomToLobby();
  renderRecent();
}

function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
    const found = document.querySelector('script[src="' + src + '"]');
    if (found) {
      if (window.JitsiMeetExternalAPI) return resolve();
      found.addEventListener('load', () => resolve());
      found.addEventListener('error', () => reject(new Error('script error')));
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('script error'));
    document.head.appendChild(s);
  });
}

function jitsiHash(domain, room) {
  const q = [
    'userInfo.displayName=' + encodeURIComponent('"' + state.name + '"'),
    'config.prejoinConfig.enabled=false',
    'config.prejoinPageEnabled=false',
    'config.startWithAudioMuted=false',
    'config.startWithVideoMuted=false',
    'config.disableDeepLinking=true',
    'config.defaultLanguage=ko',
    'config.subject=' + encodeURIComponent(state.title || '')
  ];
  return 'https://' + domain + '/' + encodeURIComponent(room) + '#' + q.join('&');
}

function connecting(on, msg) {
  const box = $('connecting');
  box.hidden = !on;
  if (msg) $('connectingText').textContent = msg;
  if (on) {
    if (!$('connecting').querySelector('.fallback')) {
      const btn = document.createElement('button');
      btn.className = 'btn-ghost fallback';
      btn.style.marginTop = '14px';
      btn.textContent = '문제가 있나요? 이 방을 새 탭에서 열기';
      btn.addEventListener('click', () => {
        window.open(jitsiHash(state.server, state.room), '_blank', 'noopener');
      });
      box.appendChild(btn);
    }
  }
}

function disposeApi() {
  clearTimeout(state.joinTimer);
  if (state.api) {
    try { state.api.dispose(); } catch (e) {}
    state.api = null;
  }
  $('videoWrap').innerHTML = '';
}

async function connectRoom() {
  const server = SERVERS.find((s) => s.id === state.server) || SERVERS[0];
  state.server = server.id;
  localStorage.setItem(LS.server, server.id);

  connecting(true, '회의실 연결 중…');
  $('connecting').querySelector('.connecting-sub').textContent =
    '처음 한 번만 카메라·마이크 허용을 눌러 주세요.';

  if (!server.embed) {
    window.open(jitsiHash(server.id, state.room), '_blank', 'noopener');
    bumpConnecting('새 탭에서 회의실을 열었습니다. 이 화면은 그대로 두어도 됩니다.');
    return;
  }

  // 1) External API 로 붙여 연결 상태까지 확인
  try {
    await loadScriptOnce('https://' + server.id + '/external_api.js');
    disposeApi();
    const options = {
      roomName: state.room,
      parentNode: $('videoWrap'),
      width: '100%',
      height: '100%',
      userInfo: { displayName: state.name },
      configOverwrite: {
        prejoinConfig: { enabled: false },
        prejoinPageEnabled: false,
        startWithAudioMuted: false,
        startWithVideoMuted: false,
        disableDeepLinking: true,
        defaultLanguage: 'ko',
        enableWelcomePage: false,
        requireDisplayName: false,
        disableInviteFunctions: true,
        enableEmailInStats: false,
        disableThirdPartyRequests: true,
        subject: state.title || '',
        hideConferenceSubject: true,
        constraints: {
          video: state.camId ? { deviceId: { exact: state.camId }, height: { ideal: 720, max: 1080 } } : { height: { ideal: 720, max: 1080 } },
          audio: state.micId ? { deviceId: { exact: state.micId } } : true
        }
      },
      interfaceConfigOverwrite: {
        DEFAULT_BACKGROUND: '#0f0d0b',
        MOBILE_APP_PROMO: false,
        SHOW_JITSI_WATERMARK: false,
        DISABLE_JOIN_LEAVE_NOTIFICATIONS: true,
        HIDE_INVITE_MORE_HEADER: true,
        TOOLBAR_ALWAYS_VISIBLE: true
      }
    };
    const api = new window.JitsiMeetExternalAPI(server.id, options);
    state.api = api;
    state.apiDomain = server.id;

    api.addEventListener('videoConferenceJoined', () => {
      state.joined = true;
      clearTimeout(state.joinTimer);
      connecting(false);
      $('liveDot').classList.add('on');
      toast('회의실에 들어왔습니다 · ' + (ROLE[state.role].name), 2000);
    });
    api.addEventListener('participantRoleChanged', (e) => {
      if (e && e.role === 'moderator') {
        toast('진행자 권한이 켜졌습니다', 2600);
      }
    });
    api.addEventListener('videoConferenceLeft', () => {
      if (state.joined) leaveRoom(true);
    });
    api.addEventListener('readyToClose', () => {
      state.joined = false;
    });

    state.joinTimer = setTimeout(() => {
      if (!state.joined) {
        bumpConnecting('연결이 평소보다 늦어지고 있습니다. 카메라·마이크 허용을 눌렀는지 확인해 주세요.');
      }
    }, 18000);

    // 안전장치: Jitsi 화면이 이미 떠 있는데 'joined' 이벤트가 늦게 오는 경우에도
    // 덮개가 회의실을 가리지 않도록 9초 뒤에는 걷는다.
    setTimeout(() => { if (!state.joined) { connecting(false); } }, 9000);
  } catch (e) {
    // 2) 실패하면 순수 iframe 으로 붙인다
    fallbackIframe(server.id);
  }
}

function bumpConnecting(msg) {
  $('connectingText').textContent = msg;
}

function fallbackIframe(domain) {
  disposeApi();
  connecting(true, '회의실 연결 중…');
  const iframe = document.createElement('iframe');
  iframe.src = jitsiHash(domain, state.room);
  iframe.allow = 'camera; microphone; display-capture; fullscreen; autoplay; clipboard-write; speaker-selection';
  iframe.allowFullscreen = true;
  iframe.referrerPolicy = 'origin';
  iframe.addEventListener('load', () => {
    setTimeout(() => {
      connecting(false);
      state.joined = true;
      $('liveDot').classList.add('on');
    }, 1200);
  });
  $('videoWrap').innerHTML = '';
  $('videoWrap').appendChild(iframe);
  state.apiDomain = domain;
}

function leaveRoom(silent) {
  clearTimeout(state.joinTimer);
  disposeApi();
  state.joined = false;
  showLobby();
  if (!silent) toast('회의실에서 나왔습니다');
  saveRecent(state.room, state.title);
}

/* ── 모달: 공지 / 서버 ────────────────────── */

function openNotice() {
  $('noticeInput').value = state.notice || '';
  $('noticeModal').hidden = false;
  setTimeout(() => $('noticeInput').focus(), 60);
}

function saveNotice() {
  state.notice = $('noticeInput').value.trim().slice(0, 160);
  if (state.notice) localStorage.setItem(LS.notice(state.room), state.notice);
  else localStorage.removeItem(LS.notice(state.room));
  $('noticeModal').hidden = true;
  renderNotice();
  updateUrl();
  toast(state.notice ? '공지를 올렸습니다 · 새로 복사하는 초대 링크에 함께 담깁니다' : '공지를 지웠습니다', 2800);
}

function renderServerList() {
  const box = $('serverList');
  box.innerHTML = '';
  SERVERS.forEach((s) => {
    const b = document.createElement('button');
    b.className = 'server-item' + (s.id === state.server ? ' is-on' : '');
    b.innerHTML = '<div><div class="s-name">' + s.name + '</div><div class="s-desc">' + s.desc + '</div></div>' +
      '<span class="s-check">' + (s.id === state.server ? '✓' : '') + '</span>';
    b.addEventListener('click', () => {
      if (s.id === state.server) { $('serverModal').hidden = true; return; }
      state.server = s.id;
      localStorage.setItem(LS.server, s.id);
      $('serverModal').hidden = true;
      if (!$('room').hidden) {
        disposeApi();
        state.joined = false;
        connectRoom();
        toast(s.name + ' 로 다시 연결합니다', 2200);
      }
    });
    box.appendChild(b);
  });
}

/* ── 초기화 ──────────────────────────────── */

function readUrl() {
  const p = new URLSearchParams(location.search);
  const room = normalizeRoom(p.get('room') || '');
  const role = p.get('role') || '';
  if (room) {
    state.room = room;
    state.invited = true;
    state.title = (p.get('t') || localStorage.getItem(LS.title(room)) || '').trim();
    if (!state.title) state.title = '초대받은 모임';
    state.notice = (p.get('n') || localStorage.getItem(LS.notice(room)) || '').trim();
    if (role in ROLE) state.role = role;
  } else if (role in ROLE) {
    state.role = role;
  }
}

function bindEvents() {
  document.querySelectorAll('.role').forEach((b) => {
    b.addEventListener('click', () => setRole(b.dataset.role));
  });

  const nameInput = $('nameInput');
  state.name = localStorage.getItem(LS.name) || '';
  nameInput.value = state.name;
  nameInput.addEventListener('input', () => { nameInput.classList.remove('bad'); });
  nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') enter(); });

  const roomInput = $('roomInput');
  roomInput.addEventListener('input', () => {
    const v = normalizeRoom(roomInput.value);
    $('inviteRow').hidden = !(v || state.room);
  });
  $('titleInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') enter(); });

  $('enterBtn').addEventListener('click', enter);

  $('newRoom').addEventListener('click', () => {
    state.room = '';
    state.title = '';
    state.notice = '';
    state.invited = false;
    $('roomInput').value = '';
    $('titleInput').value = '';
    applyRoomToLobby();
    $('roomInput').focus();
  });

  $('copyParticipant').addEventListener('click', () => {
    ensureRoomForLinks();
    updateUrl();
    copyText(inviteLink('participant'), '참여자 초대 링크를 복사했습니다 · 카톡에 붙여 보내세요');
  });
  $('copyLecturer').addEventListener('click', () => {
    ensureRoomForLinks();
    updateUrl();
    copyText(inviteLink('lecturer'), '강연자 초대 링크를 복사했습니다');
  });
  $('copyBtn').addEventListener('click', () => {
    copyText(inviteLink(state.role === 'admin' ? 'participant' : state.role), '초대 링크를 복사했습니다 · 카톡에 붙여 보내세요');
  });

  const devBox = $('deviceBox');
  devBox.addEventListener('toggle', () => {
    if (devBox.open) startPreview();
    else stopPreview();
  });
  $('camSelect').addEventListener('change', () => {
    state.camId = $('camSelect').value;
    startPreview();
  });
  $('micSelect').addEventListener('change', () => {
    state.micId = $('micSelect').value;
    startPreview();
  });

  $('leaveBtn').addEventListener('click', () => leaveRoom(false));
  $('noticeBtn').addEventListener('click', openNotice);
  $('noticeEdit').addEventListener('click', openNotice);
  $('noticeSave').addEventListener('click', saveNotice);
  $('noticeClear').addEventListener('click', () => { $('noticeInput').value = ''; saveNotice(); });
  $('serverBtn').addEventListener('click', () => { renderServerList(); $('serverModal').hidden = false; });
  $('serverClose').addEventListener('click', () => { $('serverModal').hidden = true; });

  [$('noticeModal'), $('serverModal')].forEach((m) => {
    m.addEventListener('click', (e) => { if (e.target === m) m.hidden = true; });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    $('noticeModal').hidden = true;
    $('serverModal').hidden = true;
  });

  window.addEventListener('beforeunload', () => {
    stopPreview();
    disposeApi();
  });
}

function enter() {
  const name = $('nameInput').value.trim();
  if (!name) {
    $('nameInput').classList.add('bad');
    $('nameInput').focus();
    toast('이름을 먼저 적어 주세요');
    return;
  }
  state.name = name.slice(0, 24);
  localStorage.setItem(LS.name, state.name);

  if (!state.room) {
    const typed = normalizeRoom($('roomInput').value);
    state.room = typed || makeRoomCode();
    state.title = ($('titleInput').value || '').trim() || (typed ? '함께하장 모임' : '새 회의실');
    if ($('titleInput').value.trim()) localStorage.setItem(LS.title(state.room), state.title);
  }
  if (!state.title) state.title = localStorage.getItem(LS.title(state.room)) || '함께하장 모임';

  saveRecent(state.room, state.title);
  updateUrl();
  showRoom();
  connectRoom();
}

function registerPWA() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  let deferred = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    $('installBtnWrap').hidden = false;
  });
  $('installBtn').addEventListener('click', async () => {
    if (!deferred) { toast('브라우저 메뉴의 "홈 화면에 추가"를 눌러 주세요', 3000); return; }
    deferred.prompt();
    try { await deferred.userChoice; } catch (e) {}
    deferred = null;
    $('installBtnWrap').hidden = true;
  });
}

function init() {
  readUrl();
  bindEvents();
  setRole(state.role);
  applyRoomToLobby();
  renderRecent();
  registerPWA();

  // 초대 링크로 들어왔으면 이름 칸으로 바로
  if (state.invited) {
    $('nameInput').focus();
  }
}

document.addEventListener('DOMContentLoaded', init);
