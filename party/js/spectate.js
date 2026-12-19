// ============================================================
// SpectatorView — 폰/태블릿용 '👀 관전·중계 모드'
//   Host 가 보내는 스냅샷(spec-*)을 받아 실시간 경기장 + 순위 + 자막을 그린다.
//   브리핑(spec-brief) 중에는 Host 와 같은 움직이는 규칙 브리핑을 보여준다.
// ============================================================
import { TAU, clamp, rgba, fmtTime } from './util.js';
import { rr, txt, pill, drawChar, drawSnowman, drawHeart, drawPickup, DISPLAY, HEAVY, FONT } from './games/common.js';
import { drawBriefing, BRIEFINGS } from './games/briefing.js';

const WORLD = {
  snowball: [980, 720], snowman: [980, 720], racing: [980, 720], sprint: [1280, 720],
  tug: [1280, 420], quiztug: [1280, 420], tactical: [980, 720],
};
const MEDALS = ['#ffd24d', '#cfd8e8', '#e3a06a'];
const TEAM_COLOR = { red: '#ff5568', blue: '#4d8bff' };

export class SpectatorView {
  constructor(canvas) {
    this.canvas = canvas;
    this.state = 'lobby'; // lobby | brief | game | result
    this.g = null;
    this.init = null;
    this.snap = null;
    this.lobby = null;
    this.result = null;
    this.ticker = { text: '', at: -9 };
    this.t0 = performance.now() / 1000;
    this.raf = null;
    this._loop = this._loop.bind(this);
  }

  start() { if (!this.raf) this.raf = requestAnimationFrame(this._loop); }
  stop() { if (this.raf) cancelAnimationFrame(this.raf); this.raf = null; }

  onMessage(msg) {
    if (!msg || !msg.t) return;
    switch (msg.t) {
      case 'spec-welcome': this.g = msg.game || this.g; break;
      case 'spec-lobby':
        this.state = 'lobby'; this.lobby = msg; this.g = msg.game; this.result = null; this.snap = null; break;
      case 'spec-brief':
        this.state = 'brief'; this.g = msg.game; break;
      case 'spec-init':
        this.init = msg; this.g = msg.g || this.g; break;
      case 'spec-go':
        this.state = 'game'; this.result = null; break;
      case 'spec-snap':
        this.snap = msg;
        if (msg.ticker && msg.ticker !== this.ticker.text) this.ticker = { text: msg.ticker, at: this._now() };
        if (this.state !== 'result' && this.state !== 'brief') this.state = 'game';
        break;
      case 'spec-result':
        if (msg.result) { this.result = msg.result; this.state = 'result'; }
        break;
      default: break;
    }
  }

  _now() { return performance.now() / 1000 - this.t0; }

  _loop(now) {
    this.raf = requestAnimationFrame(this._loop);
    const cvs = this.canvas;
    const cw = cvs.clientWidth, ch = cvs.clientHeight;
    if (!cw || !ch) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const bw = Math.round(cw * dpr), bh = Math.round(ch * dpr);
    if (cvs.width !== bw || cvs.height !== bh) { cvs.width = bw; cvs.height = bh; }
    const ctx = cvs.getContext('2d');
    const t = this._now();

    if (this.state === 'brief') {
      // 브리핑: 16:9 비율 유지 (레터박스)
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#091430';
      ctx.fillRect(0, 0, bw, bh);
      const sc = Math.min(bw / 960, bh / 540);
      ctx.translate((bw - 960 * sc) / 2, (bh - 540 * sc) / 2);
      drawBriefing(ctx, 960 * sc, 540 * sc, this.g || 'snowball', t);
      // 상단 관전 배지
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const bs = Math.max(11, Math.min(16, cw / 32));
      ctx.font = `800 ${bs}px ${FONT}`;
      const label = '👀 관전 중계';
      const tw = ctx.measureText(label).width + bs * 1.6;
      rr(ctx, 10, 10, tw, bs * 2.1, bs);
      ctx.fillStyle = 'rgba(7, 14, 34, 0.82)'; ctx.fill();
      ctx.strokeStyle = 'rgba(95,216,255,0.6)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#d9f1ff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(label, 10 + tw / 2, 10 + bs * 1.05 + 1);
      return;
    }

    const portrait = bh > bw * 1.05;
    const W = portrait ? 600 : 1000;
    const H = portrait ? 1000 : 600;
    ctx.setTransform(bw / W, 0, 0, bh / H, 0, 0);
    // 배경
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#081430');
    bg.addColorStop(1, '#060c1e');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    if (this.state === 'lobby' || !this.snap) {
      this._drawLobby(ctx, W, H, t, portrait);
      return;
    }

    const g = this.snap.g || this.g || 'snowball';
    const meta = BRIEFINGS[g] || BRIEFINGS.snowball;
    const accent = meta.accent;

    // ---- 헤더 ----
    const hh = portrait ? 58 : 50;
    ctx.fillStyle = 'rgba(6, 12, 30, 0.85)';
    ctx.fillRect(0, 0, W, hh);
    ctx.fillStyle = rgba(accent, 0.5);
    ctx.fillRect(0, hh - 2, W, 2);
    txt(ctx, `${meta.ico} ${meta.name}`, 12, hh / 2 + 1, { size: portrait ? 20 : 19, weight: 900, family: DISPLAY, color: '#fff' });
    // LIVE 배지
    const lb = portrait ? 78 : 84;
    rr(ctx, W - lb - 10, hh / 2 - 12, lb, 24, 12);
    ctx.fillStyle = '#e63b52'; ctx.fill();
    ctx.beginPath(); ctx.arc(W - lb + 2, hh / 2, 3.5, 0, TAU);
    ctx.fillStyle = `rgba(255,255,255,${(0.55 + 0.45 * Math.sin(t * 5)).toFixed(2)})`; ctx.fill();
    txt(ctx, 'LIVE 중계', W - 10 - lb / 2 + 6, hh / 2 + 1, { size: 11.5, weight: 900, color: '#fff', align: 'center' });

    // ---- 레이아웃 ----
    const tickH = portrait ? 46 : 38;
    const bodyTop = hh + 6;
    const bodyBot = H - tickH - 4;
    let fieldArea, listArea;
    if (portrait) {
      const fh = Math.round((bodyBot - bodyTop) * 0.52);
      fieldArea = { x: 8, y: bodyTop, w: W - 16, h: fh };
      listArea = { x: 8, y: bodyTop + fh + 8, w: W - 16, h: bodyBot - (bodyTop + fh + 8) };
    } else {
      const fw = Math.round((W - 18) * 0.69);
      fieldArea = { x: 6, y: bodyTop, w: fw, h: bodyBot - bodyTop };
      listArea = { x: fw + 12, y: bodyTop, w: W - fw - 18, h: bodyBot - bodyTop };
    }

    // ---- 필드 ----
    const [ww, wh] = WORLD[g] || [980, 720];
    const sc = Math.min(fieldArea.w / ww, fieldArea.h / wh);
    const fw = ww * sc, fh2 = wh * sc;
    const ox = fieldArea.x + (fieldArea.w - fw) / 2, oy = fieldArea.y + (fieldArea.h - fh2) / 2;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(sc, sc);
    ctx.beginPath(); ctx.rect(0, 0, ww, wh); ctx.clip();
    (FIELD[g] || FIELD.snowball)(ctx, this.snap, this.init, t, ww, wh);
    ctx.restore();
    rr(ctx, ox, oy, fw, fh2, 14);
    ctx.strokeStyle = rgba(accent, 0.4); ctx.lineWidth = 1.5; ctx.stroke();

    // 타이머 / 카운트다운 배지
    const cd = this.snap.cd || 0;
    if (cd > 0 && this.snap.phase === 'countdown') {
      txt(ctx, `${Math.ceil(cd)}`, ox + fw / 2, oy + fh2 / 2, {
        size: 110 * Math.min(1.2, sc * 1.4), weight: 900, family: HEAVY, color: '#fff', align: 'center',
        stroke: 'rgba(8,16,40,0.85)', strokeW: 10, shadow: true,
      });
    } else if (typeof this.snap.timer === 'number' && g !== 'quiztug') {
      pill(ctx, `⏱ ${fmtTime(this.snap.timer)}`, ox + fw - 10, oy + 16, {
        bg: 'rgba(6,12,28,0.8)', color: '#ffe08a', size: 13, h: 24, padX: 10, align: 'right', border: rgba(accent, 0.5),
      });
    }

    // ---- 순위 패널 ----
    this._drawList(ctx, listArea, g, accent, portrait);

    // ---- 결과 오버레이 ----
    if (this.state === 'result' && this.result) this._drawResult(ctx, W, H, portrait, accent);

    // ---- 하단 티커 ----
    this._drawTicker(ctx, W, H, tickH, t);
  }

  _drawLobby(ctx, W, H, t, portrait) {
    const meta = BRIEFINGS[this.lobby?.game || this.g || 'snowball'] || BRIEFINGS.snowball;
    const cx = W / 2;
    txt(ctx, '👀 관전·중계 모드', cx, H * 0.16, { size: portrait ? 26 : 28, weight: 900, family: DISPLAY, color: '#d9f1ff', align: 'center' });
    txt(ctx, '큰 화면 없이도 폰으로 경기 중계를 실시간으로 볼 수 있어요!', cx, H * 0.16 + 34, { size: 14, weight: 700, color: '#9fb4d6', align: 'center' });
    const y = H * 0.3;
    rr(ctx, 24, y, W - 48, portrait ? 250 : 210, 22);
    ctx.fillStyle = 'rgba(15, 27, 56, 0.8)'; ctx.fill();
    ctx.strokeStyle = rgba(meta.accent, 0.45); ctx.lineWidth = 2; ctx.stroke();
    txt(ctx, `${meta.ico} ${meta.name}`, cx, y + 40, { size: portrait ? 26 : 24, weight: 900, family: DISPLAY, color: '#fff', align: 'center' });
    txt(ctx, meta.tagline, cx, y + 72, { size: 14, weight: 700, color: '#b9cdea', align: 'center' });
    txt(ctx, '곧 경기가 시작돼요! 잠시만 기다려 주세요 🎬', cx, y + 104, { size: 15, weight: 800, color: '#ffe08a', align: 'center' });
    // 참가자 칩
    const players = this.lobby?.players || [];
    if (players.length) {
      const perRow = portrait ? 3 : 6;
      const cw = (W - 80) / perRow;
      players.slice(0, perRow * 2).forEach((p, i) => {
        const px = 40 + (i % perRow) * cw, py = y + 134 + Math.floor(i / perRow) * 34;
        rr(ctx, px + 4, py, cw - 8, 28, 14);
        ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fill();
        ctx.beginPath(); ctx.arc(px + 20, py + 14, 6, 0, TAU);
        ctx.fillStyle = p.color; ctx.fill();
        txt(ctx, (p.name || '').slice(0, 6), px + 32, py + 15, { size: 12.5, weight: 800, color: '#eef5ff' });
      });
    }
    // 하단 LIVE 표시
    const pulse = 0.5 + 0.5 * Math.sin(t * 4);
    ctx.beginPath(); ctx.arc(cx - 46, H - 60, 5, 0, TAU);
    ctx.fillStyle = `rgba(230, 59, 82, ${0.4 + 0.6 * pulse})`; ctx.fill();
    txt(ctx, '실시간 중계 연결됨 · 게임이 시작되면 자동으로 경기장이 표시됩니다', cx + 6, H - 59, { size: 12.5, weight: 700, color: '#9fb4d6', align: 'center' });
  }

  _drawList(ctx, a, g, accent, portrait) {
    const rows = (this.snap && this.snap.rows) || [];
    rr(ctx, a.x, a.y, a.w, a.h, 16);
    ctx.fillStyle = 'rgba(8, 16, 38, 0.82)'; ctx.fill();
    ctx.strokeStyle = 'rgba(140, 190, 255, 0.2)'; ctx.lineWidth = 1.5; ctx.stroke();
    const title = g === 'tactical' ? '📡 실시간 전황' : (g === 'snowman' ? '⛄ 완성도 순위' : '🏆 실시간 순위');
    txt(ctx, title, a.x + 14, a.y + 22, { size: 15, weight: 800, color: '#eaf3ff' });
    // 게임별 요약 줄
    let top = a.y + 42;
    if (g === 'tug' || g === 'quiztug') {
      const pts = g === 'tug' ? `🔴 파워 ${Math.round((this.snap.redP || 0) * 100)}%  🔵 ${Math.round((this.snap.blueP || 0) * 100)}%` : `🔴 정답 ${this.snap.redPts || 0}  🔵 ${this.snap.bluePts || 0}`;
      txt(ctx, pts, a.x + a.w - 14, a.y + 22, { size: 12.5, weight: 800, color: '#ffe08a', align: 'right' });
    } else if (g === 'tactical') {
      txt(ctx, `🔴 ${this.snap.redScore || 0} : 🔵 ${this.snap.blueScore || 0}`, a.x + a.w - 14, a.y + 22, { size: 13, weight: 900, color: '#ffe08a', align: 'right', family: HEAVY });
    } else if (g === 'racing') {
      const lead = rows[0];
      if (lead) txt(ctx, `1위 ${lead.name}`, a.x + a.w - 14, a.y + 22, { size: 12.5, weight: 800, color: '#ffe08a', align: 'right' });
    }

    const n = rows.length;
    if (!n) {
      txt(ctx, '선수 정보를 기다리는 중…', a.x + a.w / 2, a.y + a.h / 2, { size: 13, color: '#7e93b5', align: 'center' });
      return;
    }
    const avail = a.h - (top - a.y) - 10;
    const gap = n > 8 ? 3 : 5;
    const rowH = clamp(Math.floor((avail - gap * (n - 1)) / n), 22, portrait ? 50 : 40);
    let y = top;
    rows.forEach((r, i) => {
      const x = a.x + 10, w = a.w - 20;
      rr(ctx, x, y, w, rowH, 9);
      ctx.fillStyle = i === 0 ? rgba(accent, 0.2) : (i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.02)');
      ctx.fill();
      const rk = r.r || i + 1;
      if (rk <= 3) {
        ctx.beginPath(); ctx.arc(x + 15, y + rowH / 2, Math.min(11, rowH * 0.32), 0, TAU);
        ctx.fillStyle = MEDALS[rk - 1]; ctx.fill();
        txt(ctx, String(rk), x + 15, y + rowH / 2 + 1, { size: Math.min(12, rowH * 0.36), weight: 900, family: HEAVY, color: '#1a2440', align: 'center' });
      } else {
        txt(ctx, String(rk), x + 15, y + rowH / 2 + 1, { size: Math.min(12.5, rowH * 0.38), weight: 800, color: '#93a8ca', align: 'center' });
      }
      ctx.beginPath(); ctx.arc(x + 31, y + rowH / 2, 4.5, 0, TAU);
      ctx.fillStyle = r.color || '#fff'; ctx.fill();
      const rightW = r.v ? 58 : 0;
      ctx.save();
      ctx.font = `800 ${Math.min(13, rowH * 0.38)}px ${FONT}`;
      let nm = r.name;
      const maxW = w - 40 - rightW - 8;
      while (ctx.measureText(nm).width > maxW && nm.length > 1) nm = nm.slice(0, -1);
      ctx.restore();
      txt(ctx, nm, x + 41, y + rowH / 2 + 1, { size: Math.min(13, rowH * 0.38), weight: 800, color: '#eef5ff' });
      if (r.v) txt(ctx, String(r.v), x + w - 8, y + rowH / 2 + 1, { size: Math.min(11.5, rowH * 0.3), weight: 800, color: '#bfd2ef', align: 'right' });
      if (typeof r.b === 'number') {
        rr(ctx, x + 41, y + rowH - 5, w - 50, 2.5, 1.5);
        ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fill();
        rr(ctx, x + 41, y + rowH - 5, Math.max(2, (w - 50) * clamp(r.b, 0, 1)), 2.5, 1.5);
        ctx.fillStyle = r.color || accent; ctx.fill();
      }
      y += rowH + gap;
    });
  }

  _drawResult(ctx, W, H, portrait, accent) {
    const res = this.result;
    ctx.save();
    ctx.fillStyle = 'rgba(4, 8, 20, 0.66)';
    ctx.fillRect(0, 0, W, H);
    const cw = Math.min(W - 40, 460), chh = Math.min(H - 140, 420);
    const cx = (W - cw) / 2, cy = (H - chh) / 2;
    rr(ctx, cx, cy, cw, chh, 22);
    ctx.fillStyle = 'rgba(14, 26, 58, 0.96)'; ctx.fill();
    ctx.strokeStyle = rgba(accent, 0.6); ctx.lineWidth = 2; ctx.stroke();
    txt(ctx, res.kicker || '결과', W / 2, cy + 30, { size: 13, weight: 800, color: accent, align: 'center' });
    txt(ctx, res.title || '결과', W / 2, cy + 64, { size: 28, weight: 900, family: DISPLAY, color: '#fff', align: 'center' });
    txt(ctx, res.winner || '', W / 2, cy + 96, { size: 15, weight: 800, color: '#ffe08a', align: 'center' });
    const rows = (res.rows || []).slice(0, 5);
    rows.forEach((r, i) => {
      const ry = cy + 124 + i * 40;
      rr(ctx, cx + 18, ry, cw - 36, 34, 10);
      ctx.fillStyle = i === 0 ? 'rgba(255, 200, 80, 0.2)' : 'rgba(255,255,255,0.06)'; ctx.fill();
      txt(ctx, `${r.rank}`, cx + 38, ry + 18, { size: 15, weight: 900, family: HEAVY, color: '#ffe08a', align: 'center' });
      ctx.beginPath(); ctx.arc(cx + 58, ry + 17, 6, 0, TAU); ctx.fillStyle = r.color || '#fff'; ctx.fill();
      ctx.save(); ctx.font = `800 14px ${FONT}`;
      let nm = r.name; while (ctx.measureText(nm).width > cw - 230 && nm.length > 1) nm = nm.slice(0, -1);
      ctx.restore();
      txt(ctx, nm, cx + 70, ry + 18, { size: 14, weight: 800, color: '#eef5ff' });
      txt(ctx, (r.value || '').length > 20 ? (r.value || '').slice(0, 20) + '…' : (r.value || ''), cx + cw - 26, ry + 18, { size: 11.5, weight: 700, color: '#bfd2ef', align: 'right' });
    });
    txt(ctx, '👀 관전 중계 · 다음 판은 호스트가 시작하면 자동으로 이어집니다', W / 2, cy + chh - 22, { size: 11.5, weight: 700, color: '#9fb4d6', align: 'center' });
    ctx.restore();
  }

  _drawTicker(ctx, W, H, th, t) {
    const y = H - th;
    ctx.save();
    ctx.fillStyle = 'rgba(4, 9, 22, 0.95)';
    ctx.fillRect(0, y, W, th);
    ctx.fillStyle = 'rgba(140, 190, 255, 0.25)';
    ctx.fillRect(0, y, W, 1.5);
    rr(ctx, 8, y + (th - 22) / 2, 70, 22, 11);
    ctx.fillStyle = '#e63b52'; ctx.fill();
    txt(ctx, 'LIVE', 43, y + th / 2 + 1, { size: 11, weight: 900, color: '#fff', align: 'center' });
    const text = this.ticker.text || '중계 준비 중…';
    const age = Math.max(0, this._now() - this.ticker.at);
    ctx.save();
    ctx.beginPath(); ctx.rect(86, y, W - 92, th); ctx.clip();
    ctx.globalAlpha = Math.min(1, 0.5 + age * 3);
    ctx.font = `800 13px ${FONT}`;
    let s = text;
    while (ctx.measureText(s).width > W - 104 && s.length > 2) s = s.slice(0, -2);
    ctx.fillStyle = '#f2f8ff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(s, 88 + Math.max(0, 1 - age / 0.3) * 20, y + th / 2 + 1);
    ctx.restore();
    ctx.restore();
  }
}

// ============================================================
// 게임별 미니 경기장 렌더러 (각자 자기 월드 좌표계에서 그림)
// ============================================================
const FIELD = {
  snowball(ctx, s, init, t, w, h) {
    const f = (init && init.field) || { AX: 46, AY: 76, AW: 888, AH: 600 };
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#0d2148'); bg.addColorStop(1, '#1b3f79');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    rr(ctx, f.AX, f.AY, f.AW, f.AH, 44);
    ctx.fillStyle = '#dcecfb'; ctx.fill();
    // 자기장
    const z = s.zone || { x: 490, y: 360, r: 400 };
    ctx.save();
    rr(ctx, f.AX, f.AY, f.AW, f.AH, 44); ctx.clip();
    ctx.beginPath();
    ctx.rect(f.AX, f.AY, f.AW, f.AH); ctx.arc(z.x, z.y, z.r, 0, TAU, true);
    ctx.fillStyle = 'rgba(52, 108, 205, 0.34)'; ctx.fill('evenodd');
    ctx.restore();
    ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, TAU);
    ctx.strokeStyle = '#5fd8ff'; ctx.lineWidth = 5; ctx.shadowColor = '#5fd8ff'; ctx.shadowBlur = 14; ctx.stroke(); ctx.shadowBlur = 0;
    // 상자
    for (const pk of s.pickups || []) drawPickup(ctx, pk.x, pk.y, t);
    // 눈덩이
    for (const b of s.balls || []) {
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r || 8, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill();
      ctx.strokeStyle = '#7aa8d8'; ctx.lineWidth = 2; ctx.stroke();
    }
    // 캐릭터
    for (const e of s.ents || []) {
      if (!e.al) continue;
      if (e.ch) { ctx.beginPath(); ctx.arc(e.x, e.y, 26, -Math.PI / 2, -Math.PI / 2 + TAU * 0.7); ctx.strokeStyle = '#ffd24d'; ctx.lineWidth = 4; ctx.stroke(); }
      drawChar(ctx, e.x, e.y, 17, e.c, { shadow: false });
      for (let k = 0; k < 3; k++) drawHeart(ctx, e.x - 13 + k * 13, e.y - 30, 11, k < e.h, '#ff5c6c');
      const nm = (s.rows.find((r) => r.id === e.id) || {}).name || '';
      if (nm) pill(ctx, nm.slice(0, 5), e.x, e.y - 46, { bg: 'rgba(8,14,34,0.75)', size: 11, h: 18, padX: 6, border: rgba(e.c, 0.9) });
    }
    if (s.winner) txt(ctx, `🏆 ${s.winner} 우승!`, w / 2, 40, { size: 34, weight: 900, family: HEAVY, color: '#ffe08a', align: 'center', stroke: 'rgba(6,12,28,0.9)', strokeW: 8 });
  },

  snowman(ctx, s, init, t, w, h) {
    ctx.fillStyle = '#0d2148'; ctx.fillRect(0, 0, w, h);
    rr(ctx, 30, 56, 920, 636, 44); ctx.fillStyle = '#e2effd'; ctx.fill();
    for (const pl of s.piles || []) {
      const k = 0.45 + 0.55 * (pl.a / 100);
      ctx.beginPath(); ctx.arc(pl.x, pl.y, 34 * k, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.strokeStyle = 'rgba(120,165,215,0.5)'; ctx.lineWidth = 2; ctx.stroke();
    }
    for (const e of s.ents || []) {
      ctx.beginPath(); ctx.ellipse(e.padX, e.padY, 46, 15, 0, 0, TAU); ctx.fillStyle = '#f3f9ff'; ctx.fill();
      ctx.strokeStyle = e.c; ctx.lineWidth = 3; ctx.stroke();
      drawSnowman(ctx, e.padX, e.padY - 2, 0.6, { tier: e.ti, tierProg: e.tp / 100, color: e.c });
      pill(ctx, (e.name || '').slice(0, 5), e.padX, e.padY + 26, { bg: 'rgba(8,14,34,0.74)', size: 10.5, h: 17, padX: 6, border: rgba(e.c, 0.9) });
    }
    for (const pk of s.pickups || []) drawPickup(ctx, pk.x, pk.y, t);
    for (const e of s.ents || []) {
      drawChar(ctx, e.x, e.y, 14, e.c, { shadow: false });
      if (e.ca > 1) {
        const br = 4 + 9 * (e.ca / 100);
        ctx.beginPath(); ctx.arc(e.x + 16, e.y + 4, br, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill();
        ctx.strokeStyle = '#7aa8d8'; ctx.lineWidth = 2; ctx.stroke();
      }
    }
    if (s.winner && s.ending) txt(ctx, `🏆 ${s.winner} 우승!`, w / 2, 36, { size: 34, weight: 900, family: HEAVY, color: '#ffe08a', align: 'center', stroke: 'rgba(6,12,28,0.9)', strokeW: 8 });
  },

  racing(ctx, s, init, t, w, h) {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#0d2148'); bg.addColorStop(1, '#b9d7f2');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    const pts = (init && init.track) || [];
    if (pts.length > 2) {
      const path = () => { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); };
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      path(); ctx.lineWidth = (init.tw || 92) + 22; ctx.strokeStyle = '#ffffff'; ctx.stroke();
      path(); ctx.lineWidth = init.tw || 92; ctx.strokeStyle = '#2e3858'; ctx.stroke();
      path(); ctx.lineWidth = 3; ctx.setLineDash([16, 20]); ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.stroke(); ctx.setLineDash([]);
      if (init.start) {
        ctx.save(); ctx.translate(init.start.x, init.start.y); ctx.rotate(init.start.ang);
        for (let r = 0; r < 2; r++) for (let c = 0; c < 8; c++) { ctx.fillStyle = (r + c) % 2 === 0 ? '#fff' : '#101828'; ctx.fillRect(-7 + r * 7, -46 + c * 11.5, 7, 11.5); }
        ctx.restore();
      }
      for (const pad of init.pads || []) {
        ctx.save(); ctx.translate(pad.x, pad.y); ctx.rotate(pad.ang);
        ctx.beginPath(); ctx.moveTo(-14, -18); ctx.lineTo(0, 0); ctx.lineTo(-14, 18); ctx.lineTo(-6, 18); ctx.lineTo(8, 0); ctx.lineTo(-6, -18); ctx.closePath();
        ctx.fillStyle = `rgba(95,216,255,${(0.6 + 0.4 * Math.sin(t * 6)).toFixed(2)})`; ctx.fill(); ctx.restore();
      }
    }
    const colors = {};
    for (const k of (init && init.karts) || []) colors[k.id] = { c: k.color, n: k.name };
    for (const k of s.karts || []) {
      const info = colors[k.id] || { c: '#fff', n: '' };
      if (k.boost) txt(ctx, '🔥', k.x - Math.cos(k.a) * 20, k.y - Math.sin(k.a) * 20, { size: 15, align: 'center' });
      ctx.save(); ctx.translate(k.x, k.y); ctx.rotate(k.a);
      rr(ctx, -14, -9, 28, 18, 6); ctx.fillStyle = info.c; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
      ctx.restore();
      pill(ctx, info.n.slice(0, 5), k.x, k.y - 22, { bg: 'rgba(8,14,34,0.78)', size: 10.5, h: 17, padX: 6, border: rgba(info.c, 0.95) });
    }
    if (s.winner && s.ending) txt(ctx, `🏁 ${s.winner} 우승!`, w / 2, 40, { size: 34, weight: 900, family: HEAVY, color: '#ffe08a', align: 'center', stroke: 'rgba(6,12,28,0.9)', strokeW: 8 });
  },

  sprint(ctx, s, init, t, w, h) {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#0d2148'); bg.addColorStop(1, '#1b3a68');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    const runners = (s.runners || []).slice().sort((a, b) => a.lane - b.lane);
    const n = Math.max(1, runners.length);
    const top = 96, bot = h - 40;
    const laneH = (bot - top) / n;
    for (let i = 0; i < n; i++) {
      const y = top + i * laneH;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(194, 83, 58, 0.92)' : 'rgba(172, 70, 48, 0.92)';
      ctx.fillRect(0, y, w, laneH);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillRect(0, y, w, 2);
    }
    // 결승선
    for (let r = 0; r < n * 6; r++) {
      ctx.fillStyle = r % 2 === 0 ? '#fff' : '#141a2a';
      ctx.fillRect(1220, top + r * (bot - top) / (n * 6), 12, (bot - top) / (n * 6));
    }
    for (let m = 20; m < 100; m += 20) {
      const x = 220 + (1220 - 220) * (m / 100);
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(x, top, 2, bot - top);
      txt(ctx, `${m}m`, x, top - 12, { size: 13, weight: 700, color: 'rgba(210,232,255,0.75)', align: 'center' });
    }
    const rankOf = new Map((s.rows || []).map((r, i) => [r.id, r.r || i + 1]));
    runners.forEach((r) => {
      const y = top + r.lane * laneH + laneH / 2;
      const x = 220 + (1220 - 220) * clamp(r.pr / 100, 0, 1);
      // 라벨
      rr(ctx, 8, y - 18, 200, 36, 10); ctx.fillStyle = 'rgba(7,14,34,0.82)'; ctx.fill();
      txt(ctx, `${rankOf.get(r.id) || '-'}`, 24, y + 1, { size: 16, weight: 900, family: HEAVY, color: '#ffe08a', align: 'center' });
      ctx.beginPath(); ctx.arc(42, y, 5, 0, TAU); ctx.fillStyle = r.c; ctx.fill();
      ctx.save(); ctx.font = `800 15px ${FONT}`;
      let nm = r.name; while (ctx.measureText(nm).width > 118 && nm.length > 1) nm = nm.slice(0, -1);
      ctx.restore();
      txt(ctx, nm, 54, y + 1, { size: 15, weight: 800, color: '#eef5ff' });
      txt(ctx, r.fin ? (r.ft > 0 ? `${r.ft.toFixed(1)}초` : '완주') : `${r.pr.toFixed(0)}m`, 202, y + 1, { size: 11.5, weight: 800, color: r.fin ? '#ffe08a' : '#bfd2ef', align: 'right' });
      // 진행 잔광
      ctx.fillStyle = rgba(r.c, 0.25); ctx.fillRect(220, y - laneH * 0.22, Math.max(0, x - 220), laneH * 0.44);
      if (r.bo) txt(ctx, '🔥', x - 20, y, { size: 18, align: 'center' });
      if (r.fv) txt(ctx, '⚡', x + 20, y - 12, { size: 16, align: 'center' });
      drawChar(ctx, x, y, Math.min(17, laneH * 0.32), r.c, { shadow: false });
      if (r.fin) txt(ctx, '🏁', x + 22, y - 14, { size: 16, align: 'center' });
    });
    if (s.winner && s.ending) txt(ctx, `🏆 ${s.winner} 우승!`, w / 2, 44, { size: 38, weight: 900, family: HEAVY, color: '#ffe08a', align: 'center', stroke: 'rgba(6,12,28,0.9)', strokeW: 8 });
  },

  tug(ctx, s, init, t, w, h) {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#0b1f48'); sky.addColorStop(0.6, '#2a5494'); sky.addColorStop(1, '#d4e7fc');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
    const ropeY = 210, feetY = 300;
    // 결승선
    ctx.setLineDash([8, 8]); ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255,85,104,0.85)'; ctx.beginPath(); ctx.moveTo(640 - 230, ropeY - 20); ctx.lineTo(640 - 230, feetY + 34); ctx.stroke();
    ctx.strokeStyle = 'rgba(77,139,255,0.85)'; ctx.beginPath(); ctx.moveTo(640 + 230, ropeY - 20); ctx.lineTo(640 + 230, feetY + 34); ctx.stroke();
    ctx.setLineDash([]);
    // 밧줄
    ctx.strokeStyle = '#7a4e25'; ctx.lineWidth = 9; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(24, ropeY); ctx.lineTo(w - 24, ropeY); ctx.stroke();
    ctx.strokeStyle = '#c9955a'; ctx.lineWidth = 4; ctx.setLineDash([9, 12]);
    ctx.beginPath(); ctx.moveTo(24, ropeY - 2); ctx.lineTo(w - 24, ropeY - 2); ctx.stroke(); ctx.setLineDash([]);
    // 선수
    const players = (init && init.players) || [];
    const pullOf = new Map((s.players || []).map((p) => [p.id, p]));
    for (const team of ['red', 'blue']) {
      const arr = players.filter((p) => p.team === team);
      const n = arr.length;
      const spacing = n > 1 ? Math.min(74, 430 / (n - 1)) : 0;
      arr.forEach((p, i) => {
        const offset = (n - 1) * spacing / 2 - i * spacing;
        const x = team === 'red' ? 348 + offset : 932 - offset;
        const live = pullOf.get(p.id) || { pull: 0 };
        const dir = team === 'red' ? 1 : -1;
        ctx.save();
        ctx.translate(x, feetY + 12);
        ctx.rotate(dir * (0.08 + live.pull * 0.28));
        ctx.translate(-x, -(feetY + 12));
        drawChar(ctx, x, feetY - 6, 18, p.color, { shadow: false });
        ctx.strokeStyle = TEAM_COLOR[team]; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(x - 14, feetY + 6); ctx.quadraticCurveTo(x, feetY + 11, x + 14, feetY + 6); ctx.stroke();
        ctx.restore();
        if (live.fever) txt(ctx, '⚡', x + 18, feetY - 28, { size: 16, align: 'center' });
        pill(ctx, (p.name || '').slice(0, 5), x, feetY - 38, { bg: 'rgba(6,12,28,0.75)', size: 10.5, h: 17, padX: 6, border: rgba(TEAM_COLOR[team], 0.9) });
      });
    }
    // 깃발
    const fx = 640 - (s.rope || 0) * 230;
    ctx.beginPath(); ctx.arc(fx, ropeY, 12, 0, TAU); ctx.fillStyle = '#ffd24d'; ctx.fill();
    ctx.strokeStyle = '#8a5a1f'; ctx.lineWidth = 2.5; ctx.stroke();
    // 파워 타임 / 팀 파워
    if (s.surge) txt(ctx, '🔥 파워 타임! ×2', 640, 44, { size: 28, weight: 900, family: HEAVY, color: '#ffd24d', align: 'center', stroke: 'rgba(40,15,0,0.9)', strokeW: 6 });
    pill(ctx, `🔴 레드 ${Math.round((s.redP || 0) * 100)}%`, 22, 32, { bg: 'rgba(255,85,104,0.25)', color: '#ffd0d6', size: 14, h: 28, padX: 12, border: '#ff6b7d', align: 'left' });
    pill(ctx, `🔵 블루 ${Math.round((s.blueP || 0) * 100)}%`, w - 22, 32, { bg: 'rgba(77,139,255,0.25)', color: '#cfe0ff', size: 14, h: 28, padX: 12, border: '#6fa0ff', align: 'right' });
    if (s.winnerTeam && s.ending) {
      const col = TEAM_COLOR[s.winnerTeam];
      txt(ctx, `${s.winnerTeam === 'red' ? '🔴' : '🔵'} ${s.winnerTeam === 'red' ? '레드팀' : '블루팀'} 승리!`, 640, 120, { size: 46, weight: 900, family: HEAVY, color: col, align: 'center', stroke: 'rgba(5,10,24,0.92)', strokeW: 10 });
    }
  },

  quiztug(ctx, s, init, t, w, h) {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#0b1f48'); bg.addColorStop(1, '#c9dff8');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    // 퀴즈 카드
    rr(ctx, 50, 6, w - 100, 186, 20); ctx.fillStyle = 'rgba(12,22,52,0.95)'; ctx.fill();
    ctx.strokeStyle = 'rgba(180,140,255,0.55)'; ctx.lineWidth = 2.5; ctx.stroke();
    const reveal = s.round === 'reveal';
    pill(ctx, `${s.qCat || ''}`, 78, 30, { bg: 'rgba(180,124,255,0.22)', color: '#e0d0ff', size: 14, h: 26, padX: 12, align: 'left', border: 'rgba(180,124,255,0.5)' });
    txt(ctx, `Q${s.qNum || 0} / ${s.qTotal || 0}`, 300, 30, { size: 14, weight: 800, color: '#9fb4d6' });
    // 라운드 타이머
    const tbW = 200, tbX = w - 80 - tbW;
    rr(ctx, tbX, 24, tbW, 11, 5); ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
    rr(ctx, tbX, 24, Math.max(3, tbW * clamp((s.roundT || 0) / (s.roundLimit || 10), 0, 1)), 11, 5);
    ctx.fillStyle = reveal ? '#3ee6a8' : '#5fd8ff'; ctx.fill();
    txt(ctx, s.qText || '', w / 2, 76, { size: (s.qText || '').length > 26 ? 28 : 34, weight: 900, family: DISPLAY, color: '#fff', align: 'center' });
    const opts = s.qOpts || [];
    if (s.qType === 'ox') {
      opts.forEach((o, i) => {
        const ox = w / 2 - 250 + i * 260, oy = 106, ow = 240, oh = 68;
        rr(ctx, ox, oy, ow, oh, 16);
        const cor = reveal && i === s.correctIdx;
        ctx.fillStyle = cor ? 'rgba(62,230,168,0.35)' : (i === 0 ? 'rgba(77,139,255,0.22)' : 'rgba(255,85,104,0.22)'); ctx.fill();
        ctx.strokeStyle = cor ? '#58f0bd' : 'rgba(255,255,255,0.3)'; ctx.lineWidth = cor ? 4 : 2; ctx.stroke();
        txt(ctx, o + (cor ? ' ✓' : ''), ox + ow / 2, oy + oh / 2 + 1, { size: 38, weight: 900, family: HEAVY, color: i === 0 ? '#b7d0ff' : '#ffb3bb', align: 'center' });
      });
    } else {
      const bw = (w - 140 - 18) / 4;
      opts.forEach((o, i) => {
        const ox = 70 + i * (bw + 6), oy = 112, oh = 56;
        const cor = reveal && i === s.correctIdx;
        rr(ctx, ox, oy, bw, oh, 12);
        ctx.fillStyle = cor ? 'rgba(62,230,168,0.35)' : 'rgba(255,255,255,0.08)'; ctx.fill();
        ctx.strokeStyle = cor ? '#58f0bd' : 'rgba(160,190,255,0.25)'; ctx.lineWidth = cor ? 3.5 : 1.5; ctx.stroke();
        txt(ctx, `${i + 1}. ${o}${cor ? ' ✓' : ''}`, ox + bw / 2, oy + oh / 2 + 1, { size: 20, weight: 800, color: cor ? '#d9fff2' : '#eef5ff', align: 'center' });
      });
    }
    if (reveal) {
      pill(ctx, `🔴 +${s.redPts}  🔵 +${s.bluePts}`, w - 70, 30, { bg: 'rgba(6,12,28,0.7)', color: '#ffe08a', size: 14, h: 26, align: 'right', padX: 10 });
    }
    // 밧줄
    const ropeY = 290, feetY = 366;
    ctx.setLineDash([8, 7]); ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255,85,104,0.85)'; ctx.beginPath(); ctx.moveTo(640 - 230, ropeY - 12); ctx.lineTo(640 - 230, feetY + 24); ctx.stroke();
    ctx.strokeStyle = 'rgba(77,139,255,0.85)'; ctx.beginPath(); ctx.moveTo(640 + 230, ropeY - 12); ctx.lineTo(640 + 230, feetY + 24); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#7a4e25'; ctx.lineWidth = 9; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(24, ropeY); ctx.lineTo(w - 24, ropeY); ctx.stroke();
    const players = (init && init.players) || [];
    const pullOf = new Map((s.players || []).map((p) => [p.id, p.pull || 0]));
    for (const team of ['red', 'blue']) {
      const arr = players.filter((p) => p.team === team);
      const n = arr.length, spacing = n > 1 ? Math.min(66, 380 / (n - 1)) : 0;
      arr.forEach((p, i) => {
        const offset = (n - 1) * spacing / 2 - i * spacing;
        const x = team === 'red' ? 350 + offset : 930 - offset;
        const dir = team === 'red' ? 1 : -1;
        const pull = pullOf.get(p.id) || 0;
        ctx.save(); ctx.translate(x, feetY + 8); ctx.rotate(dir * (0.06 + pull * 0.28)); ctx.translate(-x, -(feetY + 8));
        drawChar(ctx, x, feetY - 8, 15, p.color, { shadow: false });
        ctx.restore();
        pill(ctx, (p.name || '').slice(0, 5), x, feetY - 34, { bg: 'rgba(6,12,28,0.74)', size: 10.5, h: 16, padX: 6, border: rgba(TEAM_COLOR[team], 0.9) });
      });
    }
    const fx = 640 - (s.rope || 0) * 230;
    ctx.beginPath(); ctx.arc(fx, ropeY, 12, 0, TAU); ctx.fillStyle = '#ffd24d'; ctx.fill(); ctx.strokeStyle = '#8a5a1f'; ctx.lineWidth = 2.5; ctx.stroke();
    pill(ctx, `🔴 ${s.redPts || 0}`, 70, ropeY, { bg: 'rgba(255,85,104,0.25)', color: '#ffd0d6', size: 14, h: 28, padX: 10, border: '#ff6b7d' });
    pill(ctx, `🔵 ${s.bluePts || 0}`, w - 70, ropeY, { bg: 'rgba(77,139,255,0.25)', color: '#cfe0ff', size: 14, h: 28, padX: 10, border: '#6fa0ff' });
    if (s.winnerTeam && s.ending) {
      const col = TEAM_COLOR[s.winnerTeam];
      txt(ctx, `${s.winnerTeam === 'red' ? '🔴' : '🔵'} ${s.winnerTeam === 'red' ? '레드팀' : '블루팀'} 승리!`, 640, 200, { size: 40, weight: 900, family: HEAVY, color: col, align: 'center', stroke: 'rgba(5,10,24,0.92)', strokeW: 9 });
    }
  },

  tactical(ctx, s, init, t, w, h) {
    ctx.fillStyle = '#0b1c2a'; ctx.fillRect(0, 0, w, h);
    rr(ctx, 24, 64, 932, 636, 26); ctx.fillStyle = '#102a3a'; ctx.fill();
    ctx.strokeStyle = 'rgba(120,200,230,0.25)'; ctx.lineWidth = 2; ctx.stroke();
    const pts = (init && init.points) || [];
    const bases = (init && init.bases) || { red: { x: 84, y: 372 }, blue: { x: 896, y: 372 } };
    for (const team of ['red', 'blue']) {
      const b = bases[team];
      ctx.beginPath(); ctx.arc(b.x, b.y, 26, 0, TAU); ctx.fillStyle = rgba(TEAM_COLOR[team], 0.3); ctx.fill();
      ctx.strokeStyle = TEAM_COLOR[team]; ctx.lineWidth = 3; ctx.stroke();
      txt(ctx, team === 'red' ? '🔴' : '🔵', b.x, b.y, { size: 18, align: 'center' });
    }
    (s.points || []).forEach((sp, i) => {
      const def = pts[i] || { id: sp.id, x: 490, y: 300, r: 86 };
      const col = sp.o ? TEAM_COLOR[sp.o] : null;
      ctx.beginPath(); ctx.arc(def.x, def.y, def.r, 0, TAU);
      ctx.fillStyle = col ? rgba(col, 0.24) : 'rgba(140,190,230,0.1)'; ctx.fill();
      ctx.setLineDash([9, 7]); ctx.strokeStyle = col || 'rgba(180,220,255,0.4)'; ctx.lineWidth = 2.5; ctx.stroke(); ctx.setLineDash([]);
      if (sp.g > 0.5 && sp.c) {
        ctx.beginPath(); ctx.arc(def.x, def.y, def.r - 7, -Math.PI / 2, -Math.PI / 2 + TAU * (sp.g / 100));
        ctx.strokeStyle = TEAM_COLOR[sp.c]; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.stroke();
      }
      txt(ctx, sp.id, def.x, def.y - 6, { size: 42, weight: 900, family: HEAVY, color: '#fff', align: 'center', stroke: 'rgba(5,12,24,0.7)', strokeW: 6 });
      txt(ctx, `🔴 ${sp.rn}  🔵 ${sp.bn}`, def.x, def.y + 30, { size: 15, weight: 800, color: '#eaf3ff', align: 'center' });
    });
    const info = new Map(((init && init.units) || []).map((u) => [u.id, u]));
    for (const u of s.units || []) {
      if (!u.al) continue;
      const inf = info.get(u.id) || { color: '#fff', team: u.te };
      const tc = TEAM_COLOR[u.te];
      ctx.beginPath(); ctx.arc(u.x, u.y, 14, 0, TAU); ctx.fillStyle = shade2(tc); ctx.fill();
      ctx.strokeStyle = tc; ctx.lineWidth = 3; ctx.stroke();
      ctx.beginPath(); ctx.arc(u.x, u.y, 9, 0, TAU); ctx.fillStyle = inf.color; ctx.fill();
      const hk = clamp(u.hp / u.m, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(u.x - 15, u.y - 24, 30, 5);
      ctx.fillStyle = hk > 0.5 ? '#3ee6a8' : hk > 0.25 ? '#ffd24d' : '#ff5568'; ctx.fillRect(u.x - 15, u.y - 24, 30 * hk, 5);
    }
    // 점수
    rr(ctx, w / 2 - 170, 10, 340, 44, 22); ctx.fillStyle = 'rgba(6,12,28,0.85)'; ctx.fill();
    txt(ctx, `🔴 ${s.redScore || 0}`, w / 2 - 92, 33, { size: 22, weight: 900, family: HEAVY, color: '#ffb3bb', align: 'center' });
    txt(ctx, `:`, w / 2, 33, { size: 20, weight: 900, color: '#fff', align: 'center' });
    txt(ctx, `${s.blueScore || 0} 🔵`, w / 2 + 92, 33, { size: 22, weight: 900, family: HEAVY, color: '#b7d0ff', align: 'center' });
    txt(ctx, `목표 ${s.target || 1200}`, w / 2, 72, { size: 13, weight: 800, color: '#ffe08a', align: 'center' });
    if (s.banner) {
      const tc = TEAM_COLOR[s.banner.team] || '#fff';
      rr(ctx, w / 2 - 250, 96, 500, 54, 16); ctx.fillStyle = 'rgba(6,12,28,0.92)'; ctx.fill();
      ctx.strokeStyle = tc; ctx.lineWidth = 3; ctx.stroke();
      txt(ctx, s.banner.text, w / 2, 124, { size: 25, weight: 900, family: HEAVY, color: '#fff', align: 'center', shadow: true });
    }
    if (s.winnerTeam && s.ending) {
      const col = TEAM_COLOR[s.winnerTeam];
      txt(ctx, `🏆 ${s.winnerTeam === 'red' ? '레드팀' : '블루팀'} 승리!`, w / 2, 360, { size: 64, weight: 900, family: HEAVY, color: col, align: 'center', stroke: 'rgba(5,10,24,0.92)', strokeW: 12 });
    }
  },
};

function shade2(hex) {
  return rgba(hex, 0.55);
}
