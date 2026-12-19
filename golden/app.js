/* ==========================================================================
   황금봉 — K-Market 시그널 PWA
   데이터: Kingtaewook/k-market 공개 JSON (golden.json · live.json · market_all.json)
   ========================================================================== */
(function () {
  'use strict';

  // ---------------------------------------------------------------- 상수
  const DATA_BASE = 'https://raw.githubusercontent.com/Kingtaewook/k-market/main/data/';
  const URLS = {
    golden: DATA_BASE + 'golden.json',
    live: DATA_BASE + 'live.json',
    market: DATA_BASE + 'market_all.json'
  };
  const REFRESH_SEC = 60;
  const PAGE = 80;
  const TFS = ['5', '60', 'd'];
  const TF_LABEL = { '5': '5분봉', '60': '60분봉', 'd': '일봉' };
  const DEF_FALLBACK = { d: { vx: 6, rise: 5 }, '60': { vx: 3, rise: 2 }, '5': { vx: 3, rise: 2 } };
  const AMT_500 = 500e8;                 // 500억 원
  const K = {
    tf: 'golden-pwa.tf', f500: 'golden-pwa.f500', fratio: 'golden-pwa.fratio',
    alarm: 'golden-pwa.alarm', inst: 'golden-pwa.installHidden'
  };

  // ---------------------------------------------------------------- 유틸
  const $ = (s) => document.querySelector(s);
  const nf0 = new Intl.NumberFormat('ko-KR');
  const nf1 = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });

  const lsGet = (k) => { try { return window.localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { window.localStorage.setItem(k, v); } catch (e) { /* 사생활 보호 모드 등 */ } };

  const round2 = (x) => Math.round(x * 100) / 100;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------------------------------------------------------------- 수급 기준 (순수 함수)
  // 500억↑ : 당일 거래대금 500억 원 이상
  function pass500(q) {
    return !!q && Number.isFinite(q.amtWon) && q.amtWon >= AMT_500;
  }
  // 5%당 150억↑ : 등락률 > 0 이고  거래대금(억) >= (등락률 / 5) * 150
  function needEokFor(chgPct) {
    return (round2(chgPct) / 5) * 150;
  }
  function passRatio(q) {
    if (!q || !Number.isFinite(q.amtWon)) return false;
    const cp = round2(q.chgPct);
    if (!(cp > 0)) return false;
    return (q.amtWon / 1e8) >= needEokFor(cp) - 1e-9;
  }
  function matchFilters(q, f500, fratio) {
    if (!f500 && !fratio) return true;
    if (f500 && !pass500(q)) return false;
    if (fratio && !passRatio(q)) return false;
    return true;
  }

  // ---------------------------------------------------------------- 상태
  const state = {
    golden: null, live: null, market: null,
    rows: { '5': [], '60': [], 'd': [] },
    loadedAt: null, loading: false, error: null,
    tf: '5', f500: false, fratio: false,
    alarm: lsGet(K.alarm) === '1',
    seen5: null,          // 이번 세션에서 이미 본 5분봉 키(code|bar)
    newKeys: new Set(),
    limit: PAGE,
    countdown: REFRESH_SEC,
    selectedCode: null,
    installEvt: null,
    standalone: false
  };
  const savedTf = lsGet(K.tf);
  if (TF_LABEL[savedTf]) state.tf = savedTf;
  state.f500 = lsGet(K.f500) === '1';
  state.fratio = lsGet(K.fratio) === '1';

  // ---------------------------------------------------------------- 포맷
  function fmtPrice(v) {
    return (v == null || !Number.isFinite(v)) ? '–' : nf0.format(Math.round(v));
  }
  function fmtPct(p) {
    if (p == null || !Number.isFinite(p)) return '–';
    const r = round2(p);
    if (Math.abs(r) < 0.005) return '0.00%';
    return (r > 0 ? '+' : '-') + Math.abs(r).toFixed(2) + '%';
  }
  function chgClass(p) {
    if (p == null || !Number.isFinite(p)) return 'flat';
    if (p > 0.0049) return 'up';
    if (p < -0.0049) return 'down';
    return 'flat';
  }
  function fmtAmt(won) {
    if (won == null || !Number.isFinite(won)) return '–';
    if (won >= 1e8) {
      const e = won / 1e8;
      return (e >= 100 ? nf0.format(Math.round(e)) : nf1.format(e)) + '억';
    }
    if (won >= 1e4) return nf0.format(Math.round(won / 1e4)) + '만';
    return nf0.format(Math.round(won)) + '원';
  }
  function fmtEokNum(eok) {
    if (eok == null || !Number.isFinite(eok)) return '–';
    const r = Math.round(eok * 10) / 10;
    return (r >= 100 ? nf0.format(Math.round(r * 10) / 10) : nf1.format(r)) + '억';
  }
  function fmtVx(v) {
    if (v == null || !Number.isFinite(v)) return '–';
    return (v >= 100 ? nf0.format(Math.round(v)) : nf1.format(v)) + '배';
  }
  function fmtStamp(iso) {
    const s = String(iso || '');
    if (s.length < 16) return s || '–';
    return s.slice(5, 7) + '.' + s.slice(8, 10) + ' ' + s.slice(11, 16);
  }
  function fmtBar(bar, tf) {
    const b = String(bar || '');
    if (tf === 'd') return b.length >= 10 ? b.slice(5, 7) + '/' + b.slice(8, 10) + ' 일봉' : b;
    if (b.length >= 12) {
      const today = String((state.golden && state.golden.today) || '').replace(/-/g, '');
      const day = b.slice(4, 8) === today ? '' : b.slice(4, 6) + '/' + b.slice(6, 8) + ' ';
      return day + b.slice(8, 10) + ':' + b.slice(10, 12) + ' 봉';
    }
    return b;
  }
  function fmtBarFull(bar, tf) {
    const b = String(bar || '');
    if (tf === 'd') return b.length >= 10 ? b.replace(/-/g, '.') + ' 일봉' : b;
    if (b.length >= 12) return b.slice(0, 4) + '.' + b.slice(4, 6) + '.' + b.slice(6, 8) + ' ' + b.slice(8, 10) + ':' + b.slice(10, 12) + ' 봉';
    return b;
  }
  function fmtClock(d) {
    try {
      return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(d);
    } catch (e) { return ''; }
  }

  // ---------------------------------------------------------------- 데이터 가공
  function normalizeDef(def) {
    const out = {};
    TFS.forEach((tf) => {
      const d = (def && def[tf]) || DEF_FALLBACK[tf];
      out[tf] = { vx: Number(d && d.vx) || DEF_FALLBACK[tf].vx, rise: Number(d && d.rise) || DEF_FALLBACK[tf].rise };
    });
    return out;
  }

  // 종목의 당일 시세 — live.json 우선, 없으면 market_all.json 종가 기준
  function quoteOf(code) {
    const lv = state.live && state.live.rows && state.live.rows[code];
    if (Array.isArray(lv) && Number.isFinite(+lv[0])) {
      return { price: +lv[0], chgPct: (+lv[1] || 0) * 100, amtWon: Number.isFinite(+lv[2]) ? +lv[2] : 0, src: 'live' };
    }
    const m = state.market;
    const mr = m && m.rows && m.rows[code];
    if (Array.isArray(mr)) {
      const f = Array.isArray(m.fields) ? m.fields : ['close', 'chg', 'r1w', 'r1m', 'r3m', 'pos52', 'hi52', 'lo52', 'amount', 'marcap', 'last_date'];
      const iC = f.indexOf('close'), iG = f.indexOf('chg'), iA = f.indexOf('amount');
      if (iC >= 0 && mr[iC] != null && Number.isFinite(+mr[iC])) {
        return { price: +mr[iC], chgPct: (+mr[iG] || 0) * 100, amtWon: Number.isFinite(+mr[iA]) ? +mr[iA] : 0, src: 'close' };
      }
    }
    return null;
  }

  function cmpRow(a, b) {
    const da = a.days == null ? 99 : a.days, db = b.days == null ? 99 : b.days;
    if (da !== db) return da - db;
    const aa = a.ago == null ? 99 : a.ago, ab = b.ago == null ? 99 : b.ago;
    if (aa !== ab) return aa - ab;
    return b.vx - a.vx;
  }

  function ingest() {
    const g = state.golden;
    const buckets = { '5': [], '60': [], 'd': [] };
    if (!g || !Array.isArray(g.rows)) { state.rows = buckets; return; }
    const def = normalizeDef(g.def);
    for (const h of g.rows) {
      const d = def[h.tf];
      if (!d) continue;
      // 키움 「황금봉」 수식 — 거래량 배수·상승률이 기준 이상인 봉만 신호로 쓴다
      if (!(h.vx >= d.vx - 1e-9 && h.rise >= d.rise - 1e-9)) continue;
      const q = quoteOf(h.code);
      buckets[h.tf].push({
        key: h.tf + '|' + h.code + '|' + h.bar,
        tf: h.tf, code: h.code, name: h.name, bar: h.bar, date: h.date,
        ago: h.ago, days: h.days,
        c: +h.c, vx: +h.vx, rise: +h.rise, amt: +h.amt, n: +h.n || 1, vs: +h.vs,
        thin: !!h.thin,
        q: q,
        p500: pass500(q),
        pratio: passRatio(q)
      });
    }
    TFS.forEach((tf) => buckets[tf].sort(cmpRow));
    state.rows = buckets;
  }

  function filteredRows(tf) {
    return state.rows[tf].filter((r) => matchFilters(r.q, state.f500, state.fratio));
  }
  function findRow(tf, code) {
    return state.rows[tf].find((r) => r.code === code) || null;
  }

  // ---------------------------------------------------------------- 새 5분봉 감지 · 알림
  function isNewRow(r) {
    return r.tf === '5' && state.newKeys.has(r.code + '|' + r.bar);
  }
  function detectNew5() {
    const r5 = state.rows['5'] || [];
    const keys = r5.map((r) => r.code + '|' + r.bar);
    if (state.seen5 === null) {
      // 첫 로드 = 기준선. 이때 이미 있던 신호로는 알리지 않는다.
      state.seen5 = new Set(keys);
      state.newKeys = new Set();
      return 0;
    }
    const fresh = keys.filter((k) => !state.seen5.has(k));
    if (!fresh.length) { state.newKeys = new Set(); return 0; }
    fresh.forEach((k) => state.seen5.add(k));
    if (state.seen5.size > 2500) state.seen5 = new Set(Array.from(state.seen5).slice(-2000));
    state.newKeys = new Set(fresh);
    const newRows = r5.filter((r) => state.newKeys.has(r.code + '|' + r.bar));
    if (!newRows.length) return 0;
    if (state.alarm) fireAlarm(newRows);
    else toast('새 5분봉 황금봉 <b>' + newRows.length + '종목</b>이 잡혔어요', 3600);
    return newRows.length;
  }

  let audioCtx = null;
  function getAudio() {
    try {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        audioCtx = new AC();
      }
      if (audioCtx.state === 'suspended') audioCtx.resume();
      return audioCtx;
    } catch (e) { return null; }
  }
  function playBeep() {
    const ctx = getAudio();
    if (!ctx) return false;
    try {
      const t0 = ctx.currentTime + 0.03;
      [[880, 0], [1318.51, 0.15], [1760, 0.30]].forEach(([freq, off]) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(freq, t0 + off);
        g.gain.setValueAtTime(0.0001, t0 + off);
        g.gain.exponentialRampToValueAtTime(0.24, t0 + off + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + off + 0.14);
        o.connect(g); g.connect(ctx.destination);
        o.start(t0 + off); o.stop(t0 + off + 0.17);
      });
      return true;
    } catch (e) { return false; }
  }
  function playVibrate(pattern) {
    if (typeof navigator.vibrate !== 'function') return false;
    try { return navigator.vibrate(pattern) !== false; } catch (e) { return false; }
  }
  function fireAlarm(newRows) {
    playBeep();
    playVibrate([160, 80, 160, 80, 240]);
    const names = newRows.slice(0, 3).map((r) => r.name).join(', ');
    toast('새 5분봉 황금봉 <b>' + newRows.length + '종목</b> · ' + esc(names) + (newRows.length > 3 ? ' 외' : ''), 4200);
  }
  function testAlarm() {
    getAudio();
    const s = playBeep();
    const v = playVibrate([140, 70, 140]);
    if (!s && !v) { toast('이 브라우저에서는 소리·진동 알림을 지원하지 않아요', 3000); return; }
    const parts = [];
    if (s) parts.push('소리');
    if (v) parts.push('진동');
    toast('알림 테스트 · ' + parts.join('·') + (parts.length > 1 ? '이' : '가') + ' 울렸어요', 2600);
  }

  // ---------------------------------------------------------------- 토스트
  let toastTimer = null;
  function toast(html, ms) {
    const el = $('#toast');
    if (!el) return;
    el.innerHTML = html;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), ms || 2600);
  }

  // ---------------------------------------------------------------- 데이터 요청
  function fetchJSON(url) {
    return fetch(url, { cache: 'no-cache', headers: { 'Accept': 'application/json' } }).then((r) => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  function refresh(manual) {
    if (state.loading) return Promise.resolve();
    state.loading = true;
    state.error = null;
    spinRefresh(true);
    renderLivebar();
    updateCountdown();

    const safe = (u) => fetchJSON(u).then((v) => ({ ok: true, v }), (e) => ({ ok: false, e }));
    return Promise.all([safe(URLS.golden), safe(URLS.live), safe(URLS.market)]).then(([g, l, m]) => {
      if (g.ok && g.v && Array.isArray(g.v.rows)) state.golden = g.v;
      if (l.ok && l.v && l.v.rows) state.live = l.v;
      if (m.ok && m.v && m.v.rows) state.market = m.v;

      if (!g.ok || !state.golden) {
        state.error = state.golden
          ? '최신 황금봉을 불러오지 못했어요 · 잠시 후 자동으로 다시 시도할게요'
          : '황금봉 데이터를 불러오지 못했어요 · 네트워크를 확인하고 다시 시도해 주세요';
      } else if (!l.ok || !m.ok) {
        state.error = '시세 데이터를 일부 불러오지 못했어요 · 다음 갱신에 다시 시도할게요';
      } else {
        state.error = null;
      }

      let newCount = 0;
      if (g.ok && state.golden) {
        ingest();
        newCount = detectNew5();
        state.loadedAt = new Date();
      }
      state.loading = false;
      state.countdown = REFRESH_SEC;
      spinRefresh(false);
      render();

      if (manual) {
        if (state.error) toast(state.error, 3000);
        else if (!newCount) toast('최신 자료를 확인했어요 · ' + esc(fmtStamp(state.golden.updated_at)) + ' 스캔', 2200);
      }
    });
  }

  function spinRefresh(on) {
    const b = $('#btn-refresh');
    if (b) b.classList.toggle('spin', !!on);
  }

  // ---------------------------------------------------------------- 렌더: LIVE 바
  function renderLivebar() {
    const bar = $('#livebar');
    if (!bar) return;
    const g = state.golden;
    const liveNow = !!(g && g.closed === false);
    bar.classList.toggle('is-live', liveNow && !state.loading);
    bar.classList.toggle('is-loading', !!state.loading);
    $('#live-tag-txt').textContent = !g ? 'LIVE' : (liveNow ? 'LIVE' : '장 마감');

    const t = $('#live-time');
    if (!g) {
      t.textContent = state.loading ? '불러오는 중…' : (state.error ? '불러오지 못했어요' : '–');
      t.removeAttribute('title');
    } else {
      const stamp = fmtStamp(g.updated_at);
      t.innerHTML = '<b>' + esc(stamp) + '</b> 스캔' + (liveNow ? ' · 장중' : '');
      t.title = '데이터 갱신 ' + String(g.updated_at || '') + ' · 마지막 확인 ' + (state.loadedAt ? fmtClock(state.loadedAt) : '–');
    }
  }

  function updateCountdown() {
    const el = $('#countdown'), prog = $('#live-prog');
    if (!el) return;
    if (state.loading) { el.textContent = '갱신 중…'; return; }
    if (!state.golden) { el.textContent = state.error ? '대기' : '–'; if (prog) prog.style.transform = 'scaleX(0)'; return; }
    el.textContent = Math.max(0, state.countdown) + '초 후 갱신';
    if (prog) prog.style.transform = 'scaleX(' + Math.max(0, Math.min(1, state.countdown / REFRESH_SEC)) + ')';
  }

  // ---------------------------------------------------------------- 렌더: 탭 · 필터 · 기준줄
  function renderTabs() {
    TFS.forEach((tf) => {
      const tab = document.getElementById('tab-' + tf);
      const on = tf === state.tf;
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
      const n = state.golden ? filteredRows(tf).length : null;
      document.getElementById('cnt-' + tf).textContent = n == null ? '–' : nf0.format(n);
    });
    $('#list').setAttribute('aria-labelledby', 'tab-' + state.tf);
  }

  function renderFilters() {
    $('#f500').setAttribute('aria-pressed', state.f500 ? 'true' : 'false');
    $('#fratio').setAttribute('aria-pressed', state.fratio ? 'true' : 'false');
    const total = state.rows[state.tf].length;
    const shown = filteredRows(state.tf).length;
    let left = '전체 황금봉';
    if (state.f500 && state.fratio) left = '적용 기준 · <b>500억↑</b> + <b>5%당 150억↑</b> 교집합';
    else if (state.f500) left = '적용 기준 · <b>거래대금 500억↑</b>';
    else if (state.fratio) left = '적용 기준 · <b>등락률 5%당 거래대금 150억↑</b>';
    $('#crit-left').innerHTML = state.golden ? left : '전체 황금봉';
    let right = '';
    if (state.golden) {
      right = (state.f500 || state.fratio)
        ? total + '종목 중 <b>' + shown + '종목</b>'
        : '<b>' + total + '</b>종목';
    }
    $('#crit-right').innerHTML = right;
  }

  // ---------------------------------------------------------------- 렌더: 목록
  function metaHTML(r) {
    const parts = [];
    parts.push('<span class="mi">' + esc(fmtBar(r.bar, r.tf)) + '</span>');
    parts.push('<span class="mi">거래량 <b>' + esc(fmtVx(r.vx)) + '</b></span>');
    parts.push('<span class="mi rise">봉 ' + (r.rise > 0 ? '+' : '') + r.rise.toFixed(1) + '%</span>');
    if (r.n > 1) parts.push('<span class="mi">' + r.n + '회</span>');
    return parts.join('<span class="sep">·</span>');
  }

  function badgesHTML(r) {
    let out = '';
    if (r.p500) out += '<span class="badge"><svg class="ic"><use href="#i-check"/></svg>500억↑</span>';
    if (r.pratio) out += '<span class="badge"><svg class="ic"><use href="#i-check"/></svg>5%당 150억↑</span>';
    return out;
  }

  function cardHTML(r) {
    const q = r.q;
    const isNew = isNewRow(r);
    const cls = q ? chgClass(q.chgPct) : 'flat';
    const price = q ? fmtPrice(q.price) : fmtPrice(r.c);
    const chg = q ? fmtPct(q.chgPct) : '–';
    return '<button type="button" class="card' + (isNew ? ' is-new' : '') + '" data-code="' + esc(r.code) + '" aria-label="' + esc(r.name + ' ' + TF_LABEL[r.tf] + ' 황금봉 상세 보기') + '">'
      + '<div class="c-top">'
      +   '<div class="c-id">'
      +     '<div class="c-name"><span class="nm">' + esc(r.name) + '</span><span class="c-code">' + esc(r.code) + '</span>' + (isNew ? '<span class="new-badge">NEW</span>' : '') + (r.thin ? '<span class="c-flag">거래 적음</span>' : '') + '</div>'
      +     '<div class="c-meta">' + metaHTML(r) + '</div>'
      +   '</div>'
      +   '<div class="c-quote">'
      +     '<div class="c-price">' + esc(price) + '</div>'
      +     '<div class="c-chg ' + cls + '">' + esc(chg) + '</div>'
      +   '</div>'
      + '</div>'
      + '<div class="c-bot">'
      +   '<span class="c-amt">당일 거래대금<b>' + esc(q ? fmtAmt(q.amtWon) : '–') + '</b></span>'
      +   '<span class="c-badges">' + badgesHTML(r) + '</span>'
      + '</div>'
      + '</button>';
  }

  function emptyHTML() {
    if (!state.golden) {
      if (state.loading) return '';
      return '<div class="empty"><div class="em-ic"><svg class="ic"><use href="#i-candle"/></svg></div>'
        + '<h3>데이터를 불러오지 못했어요</h3><p>네트워크 연결을 확인한 뒤 다시 시도해 주세요.</p>'
        + '<button type="button" class="btn gold sm" id="btn-retry">다시 불러오기</button></div>';
    }
    const filteredOn = state.f500 || state.fratio;
    const tfName = TF_LABEL[state.tf];
    if (filteredOn) {
      const cond = state.f500 && state.fratio ? '500억↑와 5%당 150억↑을 모두 충족하는'
        : state.f500 ? '거래대금 500억↑인' : '등락률 5%당 150억↑을 충족하는';
      return '<div class="empty"><div class="em-ic"><svg class="ic"><use href="#i-candle"/></svg></div>'
        + '<h3>' + tfName + ' ' + cond + ' 황금봉이 없어요</h3>'
        + '<p>필터를 끄면 지금 잡힌 ' + tfName + ' 황금봉 ' + state.rows[state.tf].length + '종목을 모두 볼 수 있어요.</p>'
        + '<button type="button" class="btn ghost sm" id="btn-clear-filter">필터 끄기</button></div>';
    }
    return '<div class="empty"><div class="em-ic"><svg class="ic"><use href="#i-candle"/></svg></div>'
      + '<h3>지금은 ' + tfName + ' 황금봉이 없어요</h3><p>장이 열리면 5분마다 새 신호를 다시 확인해요.</p></div>';
  }

  function renderList() {
    const list = $('#list');
    if (!state.golden && state.loading) {
      list.innerHTML = '<div class="sk"></div><div class="sk"></div><div class="sk"></div>';
      return;
    }
    if (!state.golden) { list.innerHTML = emptyHTML(); return; }
    const rows = filteredRows(state.tf);
    if (!rows.length) { list.innerHTML = emptyHTML(); return; }
    const slice = rows.slice(0, state.limit);
    let html = slice.map(cardHTML).join('');
    if (rows.length > slice.length) {
      html += '<button type="button" class="more-btn" id="btn-more">더 보기 · 남은 ' + nf0.format(rows.length - slice.length) + '종목</button>';
    }
    list.innerHTML = html;
  }

  function renderNotice() {
    const el = $('#notice');
    if (!state.error) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.innerHTML = '<span>' + esc(state.error) + '</span>' + (state.golden ? '' : '<button type="button" id="btn-retry-2">다시 시도</button>');
  }

  function renderFoot() {
    const g = state.golden, lv = state.live;
    let s = 'K-Market 공개 데이터 · 장중 5분마다 갱신';
    if (g) s += ' · 황금봉 ' + fmtStamp(g.updated_at) + ' 스캔';
    if (lv) s += ' · 시세 ' + fmtStamp(lv.updated_at) + ' 기준';
    $('#foot-note').textContent = s;
  }

  // ---------------------------------------------------------------- 렌더: 설치 · 설정
  function isStandalone() {
    return state.standalone || window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  }
  function renderInstall() {
    const banner = $('#install-banner');
    const show = !!(state.installEvt && !isStandalone() && lsGet(K.inst) !== '1');
    banner.hidden = !show;
  }
  function renderSettings() {
    $('#sw-alarm').setAttribute('aria-checked', state.alarm ? 'true' : 'false');
    const btn = $('#btn-install'), stateEl = $('#install-state');
    if (isStandalone()) {
      stateEl.textContent = '이미 홈 화면 앱으로 실행 중이에요';
      btn.hidden = true;
    } else if (state.installEvt) {
      stateEl.textContent = '설치 버튼을 누르면 바로 설치 창이 열려요';
      btn.hidden = false;
    } else {
      stateEl.textContent = '브라우저 메뉴에서도 홈 화면에 추가할 수 있어요';
      btn.hidden = false;
    }
  }
  async function promptInstall() {
    const ev = state.installEvt;
    if (ev) {
      state.installEvt = null;
      try {
        ev.prompt();
        const choice = await ev.userChoice;
        if (choice && choice.outcome === 'accepted') toast('홈 화면에 추가하는 중이에요');
      } catch (e) { /* 무시 */ }
      renderInstall(); renderSettings();
      return;
    }
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent || '');
    toast(ios ? 'Safari 공유 버튼 → ‘홈 화면에 추가’를 눌러 주세요' : '브라우저 오른쪽 ⋮ 메뉴 → ‘홈 화면에 추가’를 눌러 주세요', 3800);
  }

  // ---------------------------------------------------------------- 시트 (상세 · 설정)
  let openSheetEl = null;
  let lastFocus = null;

  function showSheet(el) {
    lastFocus = document.activeElement;
    $('#scrim').hidden = false;
    el.hidden = false;
    el.style.animation = 'none';
    void el.offsetWidth;            // 애니메이션 재시작
    el.style.animation = '';
    document.documentElement.classList.add('no-scroll');
    openSheetEl = el;
    requestAnimationFrame(() => {
      const f = el.querySelector('[data-close-detail],[data-close-settings],button:not([disabled])');
      if (f) { try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); } }
    });
  }
  function hideSheet() {
    const scrim = $('#scrim'), sheet = $('#sheet'), settings = $('#settings');
    if (scrim.hidden && sheet.hidden && settings.hidden) return;
    scrim.hidden = true; sheet.hidden = true; settings.hidden = true;
    document.documentElement.classList.remove('no-scroll');
    openSheetEl = null;
    if (state.selectedCode) { state.selectedCode = null; }
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* 무시 */ } }
    lastFocus = null;
  }

  function critRatioHTML(r) {
    const q = r.q;
    const ok = passRatio(q);
    const cp = q ? round2(q.chgPct) : null;
    let body = '';
    if (!q) {
      body += '<p class="crit-eq">시세 정보가 없어 계산할 수 없어요</p>';
    } else if (!(cp > 0)) {
      body += '<p class="crit-eq">등락률 <b>' + esc(fmtPct(cp)) + '</b> → 기준은 등락률이 <b>플러스</b>일 때 성립해요</p>';
    } else {
      const need = needEokFor(cp);
      const amtE = q.amtWon / 1e8;
      const pct = (amtE / need) * 100;
      const w = Math.max(0, Math.min(100, pct));
      const pctTxt = pct >= 1000 ? nf0.format(Math.round(pct)) + '%' : Math.round(pct) + '%';
      body += '<p class="crit-eq">등락률 <b>' + esc(fmtPct(cp)) + '</b> → 필요 거래대금 <b>' + esc(fmtEokNum(need)) + '</b></p>'
        + '<div class="bar"><i style="width:' + w.toFixed(1) + '%"></i></div>'
        + '<p class="crit-now">현재 <b>' + esc(fmtAmt(q.amtWon)) + '</b> · 충족률 <b>' + esc(pctTxt) + '</b>'
        + (ok ? '' : ' · ' + esc(fmtEokNum(Math.max(0, need - amtE))) + ' 부족') + '</p>';
    }
    return '<section class="crit"><div class="crit-head"><h3>5%당 150억 기준</h3>'
      + '<span class="pill ' + (ok ? 'ok' : 'no') + '">' + (ok ? '충족' : '미충족') + '</span></div>' + body + '</section>';
  }

  function crit500HTML(r) {
    const q = r.q;
    const ok = pass500(q);
    let body = '';
    if (!q) {
      body += '<p class="crit-eq">시세 정보가 없어 계산할 수 없어요</p>';
    } else {
      const amtE = q.amtWon / 1e8;
      const w = Math.max(0, Math.min(100, (amtE / 500) * 100));
      body += '<p class="crit-eq">기준 <b>500억↑</b> → 현재 <b>' + esc(fmtAmt(q.amtWon)) + '</b>'
        + (ok ? ' · <b>충족</b> (+' + esc(fmtEokNum(amtE - 500)) + ')' : ' · <b>' + esc(fmtEokNum(500 - amtE)) + ' 부족</b>') + '</p>'
        + '<div class="bar cool"><i style="width:' + w.toFixed(1) + '%"></i></div>'
        + '<p class="crit-now">500억 기준 대비 <b>' + Math.round((amtE / 500) * 100) + '%</b></p>';
    }
    return '<section class="crit"><div class="crit-head"><h3>500억 기준</h3>'
      + '<span class="pill ' + (ok ? 'ok' : 'no') + '">' + (ok ? '충족' : '미충족') + '</span></div>' + body + '</section>';
  }

  function detailHTML(r) {
    const q = r.q;
    const isNew = isNewRow(r);
    const cls = q ? chgClass(q.chgPct) : 'flat';
    const agoTxt = r.ago === 0 ? '최근 봉' : (r.ago > 0 ? r.ago + '봉 전' : '');
    const g = state.golden || {};

    let html = '<div class="sheet-head"><div>'
      + '<div class="sheet-tags"><span class="tag gold">' + esc(TF_LABEL[r.tf]) + ' 황금봉</span>'
      + (isNew ? '<span class="tag new">NEW</span>' : '')
      + (agoTxt ? '<span class="tag">' + esc(agoTxt) + '</span>' : '')
      + (r.thin ? '<span class="tag">거래 적음</span>' : '')
      + '</div>'
      + '<h2 id="sheet-title">' + esc(r.name) + '<span class="code">' + esc(r.code) + '</span></h2>'
      + '</div>'
      + '<button type="button" class="icon-btn" data-close-detail aria-label="상세 닫기"><svg class="ic"><use href="#i-close"/></svg></button></div>';

    html += '<div class="sheet-body">';
    if (q) {
      html += '<div class="price-row"><div class="price-big">' + esc(fmtPrice(q.price)) + '<span class="won">원</span></div>'
        + '<div class="chg-big ' + cls + '">' + esc(fmtPct(q.chgPct)) + '<span class="cap">전일 대비</span></div></div>';
    } else {
      html += '<div class="price-row"><div class="price-big">' + esc(fmtPrice(r.c)) + '<span class="won">원</span></div>'
        + '<div class="chg-big flat"><span class="cap">신호 봉 종가 · 시세 없음</span></div></div>';
    }

    html += '<div class="stat-grid">'
      + '<div><span>당일 거래대금</span><b>' + esc(q ? fmtAmt(q.amtWon) : '–') + '</b></div>'
      + '<div><span>봉 상승률</span><b class="' + (r.rise > 0 ? 'up' : 'flat') + '">' + (r.rise > 0 ? '+' : '') + r.rise.toFixed(1) + '%</b></div>'
      + '<div><span>거래량</span><b>' + esc(fmtVx(r.vx)) + '</b></div>'
      + '</div>';

    html += critRatioHTML(r);
    html += crit500HTML(r);

    html += '<dl class="facts">'
      + '<div><dt>출현 봉</dt><dd>' + esc(fmtBarFull(r.bar, r.tf)) + '</dd></div>'
      + '<div><dt>포착</dt><dd>' + (r.n > 1 ? r.n + '회 포착 · ' : '1회 포착 · ') + '마지막 스캔 ' + esc(fmtStamp(g.updated_at)) + '</dd></div>'
      + '<div><dt>봉 거래대금</dt><dd>' + esc(fmtAmt(r.amt)) + '</dd></div>'
      + '<div><dt>시세 기준</dt><dd>' + (q ? (q.src === 'live' ? '실시간 시세 ' + esc(fmtStamp(state.live && state.live.updated_at)) : '종가 시세 ' + esc(state.market && state.market.as_of ? String(state.market.as_of).replace(/-/g, '.') : '')) : '시세 없음') + '</dd></div>'
      + '</dl>';

    const code = encodeURIComponent(r.code);
    html += '<div class="ext">'
      + '<a class="btn ghost" href="https://m.stock.naver.com/domestic/stock/' + code + '/total" target="_blank" rel="noopener noreferrer">네이버 증권<svg class="ic"><use href="#i-ext"/></svg></a>'
      + '<a class="btn ghost" href="https://tossinvest.com/stocks/A' + code + '" target="_blank" rel="noopener noreferrer">토스증권<svg class="ic"><use href="#i-ext"/></svg></a>'
      + '</div>';
    html += '<p class="fine">수급 기준은 당일 등락률(전일 대비)과 당일 거래대금으로 계산해요. 봉 상승률·거래량·봉 거래대금은 신호가 잡힌 봉(' + esc(fmtBar(r.bar, r.tf)) + ') 기준이에요.</p>';
    html += '</div>';
    return html;
  }

  function renderDetail() {
    if (!state.selectedCode) return;
    const row = findRow(state.tf, state.selectedCode);
    const sc = $('#sheet-content');
    if (!row) { sc.innerHTML = ''; return; }
    sc.innerHTML = detailHTML(row);
  }

  function openDetail(code) {
    state.selectedCode = code;
    renderDetail();
    showSheet($('#sheet'));
  }

  function openSettings() {
    renderSettings();
    showSheet($('#settings'));
  }

  // ---------------------------------------------------------------- 전체 렌더
  function render() {
    renderLivebar();
    updateCountdown();
    renderTabs();
    renderFilters();
    renderList();
    renderNotice();
    renderFoot();
    renderInstall();
    if (openSheetEl === $('#sheet')) renderDetail();
    if (openSheetEl === $('#settings')) renderSettings();
  }

  // ---------------------------------------------------------------- 이벤트
  function bindEvents() {
    $('#btn-refresh').addEventListener('click', () => refresh(true));
    $('#btn-settings').addEventListener('click', openSettings);
    $('#btn-about').addEventListener('click', openSettings);
    $('#btn-test').addEventListener('click', testAlarm);

    $('#sw-alarm').addEventListener('click', () => {
      state.alarm = !state.alarm;
      lsSet(K.alarm, state.alarm ? '1' : '0');
      if (state.alarm) { getAudio(); toast('알림을 켰어요 · 새 5분봉 황금봉이 잡히면 소리와 진동으로 알려드려요', 2800); }
      else toast('알림을 껐어요');
      renderSettings();
    });

    $('#btn-install').addEventListener('click', promptInstall);
    $('#btn-install-banner').addEventListener('click', promptInstall);
    $('#install-x').addEventListener('click', () => { lsSet(K.inst, '1'); renderInstall(); });

    // 타임프레임 탭
    $('#tabs').addEventListener('click', (e) => {
      const b = e.target.closest('.tab');
      if (!b) return;
      setTf(b.dataset.tf);
    });
    $('#tabs').addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const i = TFS.indexOf(state.tf);
      const n = e.key === 'ArrowRight' ? (i + 1) % TFS.length : (i + TFS.length - 1) % TFS.length;
      setTf(TFS[n]);
      document.getElementById('tab-' + TFS[n]).focus();
    });

    // 수급 필터 토글
    $('#f500').addEventListener('click', () => {
      state.f500 = !state.f500; lsSet(K.f500, state.f500 ? '1' : '0');
      state.limit = PAGE; renderTabs(); renderFilters(); renderList();
    });
    $('#fratio').addEventListener('click', () => {
      state.fratio = !state.fratio; lsSet(K.fratio, state.fratio ? '1' : '0');
      state.limit = PAGE; renderTabs(); renderFilters(); renderList();
    });

    // 목록 클릭 (카드 · 더 보기 · 빈 상태 버튼)
    $('#list').addEventListener('click', (e) => {
      const card = e.target.closest('.card');
      if (card) { openDetail(card.dataset.code); return; }
      if (e.target.closest('#btn-more')) { state.limit += PAGE; renderList(); return; }
      if (e.target.closest('#btn-clear-filter')) {
        state.f500 = false; state.fratio = false;
        lsSet(K.f500, '0'); lsSet(K.fratio, '0');
        state.limit = PAGE; renderTabs(); renderFilters(); renderList(); return;
      }
      if (e.target.closest('#btn-retry')) refresh(true);
    });

    $('#notice').addEventListener('click', (e) => { if (e.target.closest('#btn-retry-2')) refresh(true); });

    // 시트 닫기
    $('#scrim').addEventListener('click', hideSheet);
    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-close-detail]') || e.target.closest('[data-close-settings]')) hideSheet();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && openSheetEl) { hideSheet(); return; }
      if (e.key === 'Tab' && openSheetEl) trapFocus(e);
    });

    // 앱 설치
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.installEvt = e;
      renderInstall();
      if (openSheetEl === $('#settings')) renderSettings();
    });
    window.addEventListener('appinstalled', () => {
      state.installEvt = null;
      toast('홈 화면에 황금봉 앱을 설치했어요', 2600);
      renderInstall();
    });
    window.matchMedia('(display-mode: standalone)').addEventListener?.('change', () => { renderInstall(); });

    // 화면이 다시 켜지면 조금 오래 비어 있었을 때 바로 갱신
    let hiddenAt = 0;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { hiddenAt = Date.now(); return; }
      if (hiddenAt && Date.now() - hiddenAt > 25000) { state.countdown = REFRESH_SEC; refresh(false); }
      hiddenAt = 0;
    });
  }

  function trapFocus(e) {
    const nodes = openSheetEl.querySelectorAll('a[href],button:not([disabled]),[tabindex]:not([tabindex="-1"])');
    if (!nodes.length) return;
    const first = nodes[0], last = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function setTf(tf) {
    if (!TF_LABEL[tf] || tf === state.tf) return;
    state.tf = tf; lsSet(K.tf, tf); state.limit = PAGE;
    renderTabs(); renderFilters(); renderList();
    const top = $('#tabs').getBoundingClientRect().top + window.scrollY - 104;
    if (window.scrollY > top) window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }

  // ---------------------------------------------------------------- 카운트다운
  function startTicker() {
    setInterval(() => {
      if (document.hidden || state.loading) return;
      if (state.countdown > 0) state.countdown--;
      if (state.countdown <= 0) { state.countdown = 0; updateCountdown(); refresh(false); return; }
      updateCountdown();
    }, 1000);
  }

  // ---------------------------------------------------------------- 시작
  function init() {
    bindEvents();
    render();
    refresh(false);
    startTicker();
  }

  // QA·단위 검증용 (읽기 전용 노출)
  window.GoldenCore = {
    pass500, passRatio, needEokFor, matchFilters,
    round2,
    quote: (price, chgPct, amtEok) => ({ price: price, chgPct: chgPct, amtWon: Math.round(amtEok * 1e8), src: 'test' }),
    filteredRows, ingest, state: () => state
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  // 서비스 워커
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => { /* 등록 실패해도 앱은 그대로 동작 */ });
    });
  }
})();
