// ============================================================
// 게임 공통 캔버스 유틸 (1280×720 논리 좌표)
// ============================================================
import { TAU, clamp, lerp, rand, pick, rgba, shade } from '../util.js';

export const CW = 1280;
export const CH = 720;
export const PW = 980; // 좌측 플레이필드 폭 (우측 순위표 영역과 분리)
export const SX = 996, SY = 20, SW = 268, SH = 648; // 순위표 패널 (하단 44px 는 생중계 티커)

export const FONT = "'Pretendard','Apple SD Gothic Neo','Noto Sans KR','Noto Sans CJK KR','Noto Color Emoji',sans-serif";
export const DISPLAY = "'PartyDisplay','Noto Sans CJK KR','Noto Color Emoji',sans-serif";
export const HEAVY = "'PartyHeavy','Noto Sans CJK KR','Noto Color Emoji',sans-serif";

export function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export function txt(ctx, s, x, y, o = {}) {
  const {
    size = 20, weight = 700, color = '#fff', align = 'left', baseline = 'middle',
    family = FONT, stroke = null, strokeW = 0, shadow = false, alpha = 1,
  } = o;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.font = `${weight} ${size}px ${family}`;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  if (shadow) {
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = Math.max(4, size * 0.3);
    ctx.shadowOffsetY = Math.max(1, size * 0.08);
  }
  if (stroke) {
    ctx.lineWidth = strokeW || Math.max(2, size * 0.16);
    ctx.strokeStyle = stroke;
    ctx.lineJoin = 'round';
    ctx.strokeText(String(s), x, y);
  }
  ctx.fillStyle = color;
  ctx.fillText(String(s), x, y);
  ctx.restore();
}

export function truncText(ctx, s, maxW) {
  if (ctx.measureText(s).width <= maxW) return s;
  let t = s;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t + '…';
}

export function pill(ctx, text, cx, cy, o = {}) {
  const {
    bg = 'rgba(8,14,32,0.72)', color = '#fff', size = 15, weight = 800, padX = 12,
    h = 26, border = null, family = FONT, align = 'center',
  } = o;
  ctx.save();
  ctx.font = `${weight} ${size}px ${family}`;
  const w = ctx.measureText(text).width + padX * 2;
  const x = align === 'center' ? cx - w / 2 : align === 'right' ? cx - w : cx;
  rr(ctx, x, cy - h / 2, w, h, h / 2);
  ctx.fillStyle = bg;
  ctx.fill();
  if (border) { ctx.strokeStyle = border; ctx.lineWidth = 1.5; ctx.stroke(); }
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w / 2, cy + 1);
  ctx.restore();
  return w;
}

export function heartPath(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.36);
  ctx.bezierCurveTo(x - s * 0.64, y - s * 0.04, x - s * 0.42, y - s * 0.52, x, y - s * 0.18);
  ctx.bezierCurveTo(x + s * 0.42, y - s * 0.52, x + s * 0.64, y - s * 0.04, x, y + s * 0.36);
  ctx.closePath();
}
export function drawHeart(ctx, x, y, s, filled = true, color = '#ff5c6c') {
  heartPath(ctx, x, y, s);
  if (filled) {
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(10,16,36,0.55)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
}

/** 귀여운 파티 캐릭터 (원형 몸통 + 얼굴 + 흰 비니) */
export function drawChar(ctx, x, y, r, color, o = {}) {
  const { alpha = 1, flash = 0, lean = 0, shadow = true } = o;
  ctx.save();
  ctx.globalAlpha *= alpha;
  if (shadow) {
    ctx.fillStyle = 'rgba(10, 25, 55, 0.22)';
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.98, r * 0.92, r * 0.34, 0, 0, TAU);
    ctx.fill();
  }
  if (lean) {
    ctx.translate(x, y + r * 0.95);
    ctx.rotate(lean);
    ctx.translate(-x, -(y + r * 0.95));
  }
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.42, r * 0.12, x, y, r * 1.06);
  g.addColorStop(0, shade(color, 0.5));
  g.addColorStop(0.55, color);
  g.addColorStop(1, shade(color, -0.28));
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = Math.max(2, r * 0.15);
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.stroke();

  // 흰 비니 + 방울
  ctx.beginPath();
  ctx.arc(x, y - r * 0.18, r * 0.82, Math.PI * 1.06, Math.PI * 1.94);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y - r * 1.0, r * 0.2, 0, TAU);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // 눈 + 미소 + 볼
  const ey = y + r * 0.08;
  ctx.fillStyle = '#15213d';
  ctx.beginPath(); ctx.arc(x - r * 0.32, ey, r * 0.13, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(x + r * 0.32, ey, r * 0.13, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath(); ctx.arc(x - r * 0.36, ey - r * 0.05, r * 0.045, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(x + r * 0.28, ey - r * 0.05, r * 0.045, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#15213d';
  ctx.lineWidth = Math.max(1.5, r * 0.09);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(x, ey + r * 0.18, r * 0.26, Math.PI * 0.18, Math.PI * 0.82);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 120, 140, 0.4)';
  ctx.beginPath(); ctx.arc(x - r * 0.56, ey + r * 0.26, r * 0.13, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(x + r * 0.56, ey + r * 0.26, r * 0.13, 0, TAU); ctx.fill();

  if (flash > 0) {
    ctx.globalAlpha *= clamp(flash, 0, 1);
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill();
  }
  ctx.restore();
}

/** 눈사람 (완성형). x,y = 조립대 바닥 중심, scale 1 기준 높이 ~ 86 */
export function drawSnowman(ctx, x, y, s, o = {}) {
  const { tier = 3, tierProg = 0, color = '#5fd8ff', alpha = 1 } = o;
  if (tier <= 0 && tierProg <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  const ball = (cx, cy, r) => {
    const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r * 1.05);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.7, '#eaf4ff');
    g.addColorStop(1, '#bcd9f2');
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(120, 165, 210, 0.55)'; ctx.stroke();
  };
  const tiers = [ { dy: -20, r: 22 }, { dy: -50, r: 16 }, { dy: -74, r: 11.5 } ];
  for (let i = 0; i < 3; i++) {
    const t = tiers[i];
    let r = t.r;
    let cy = y + t.dy * s;
    if (i < tier) {
      ball(x, cy, r * s);
    } else if (i === tier && tierProg > 0) {
      const pr = r * s * clamp(0.45 + 0.55 * tierProg, 0.45, 1);
      ctx.globalAlpha *= 0.55 + 0.45 * tierProg;
      ball(x, y + (t.dy + (1 - tierProg) * 8) * s, pr);
      ctx.globalAlpha /= (0.55 + 0.45 * tierProg);
    }
  }
  if (tier >= 3) {
    // 당근 코
    const hx = x, hy = y - 74 * s;
    ctx.fillStyle = '#ff8a3c';
    ctx.beginPath();
    ctx.moveTo(hx + 6 * s, hy + 1 * s);
    ctx.lineTo(hx + 22 * s, hy + 4 * s);
    ctx.lineTo(hx + 6 * s, hy + 6 * s);
    ctx.closePath(); ctx.fill();
    // 눈
    ctx.fillStyle = '#1d2a44';
    ctx.beginPath(); ctx.arc(hx - 4 * s, hy - 2 * s, 1.6 * s, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(hx + 2.5 * s, hy - 2.5 * s, 1.6 * s, 0, TAU); ctx.fill();
    // 목도리
    ctx.strokeStyle = color;
    ctx.lineWidth = 5 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - 15 * s, y - 62 * s);
    ctx.quadraticCurveTo(x, y - 57 * s, x + 15 * s, y - 62 * s);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + 11 * s, y - 60 * s);
    ctx.lineTo(x + 15 * s, y - 47 * s);
    ctx.stroke();
    // 양동이 모자
    ctx.fillStyle = '#3a4a6e';
    ctx.beginPath();
    ctx.moveTo(x - 12 * s, y - 82 * s);
    ctx.lineTo(x + 12 * s, y - 82 * s);
    ctx.lineTo(x + 9 * s, y - 95 * s);
    ctx.lineTo(x - 9 * s, y - 95 * s);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#556a94';
    ctx.beginPath();
    ctx.ellipse(x, y - 82 * s, 12 * s, 3 * s, 0, 0, TAU);
    ctx.fill();
    // 팔 (나뭇가지)
    ctx.strokeStyle = '#7a5236';
    ctx.lineWidth = 2.6 * s;
    ctx.beginPath(); ctx.moveTo(x - 14 * s, y - 46 * s); ctx.lineTo(x - 30 * s, y - 56 * s); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 14 * s, y - 46 * s); ctx.lineTo(x + 30 * s, y - 56 * s); ctx.stroke();
  }
  ctx.restore();
}

/** 소나무 */
export function drawPine(ctx, x, y, s, dark = true) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = dark ? '#243a5e' : '#2f4c78';
  for (let i = 0; i < 3; i++) {
    const w = (26 - i * 5) * s;
    const h = (20 - i * 2) * s;
    const top = (-44 + i * 14) * s;
    ctx.beginPath();
    ctx.moveTo(0, top);
    ctx.lineTo(w, top + h * 1.7);
    ctx.lineTo(-w, top + h * 1.7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(235,245,255,0.85)';
    ctx.beginPath();
    ctx.moveTo(0, top);
    ctx.lineTo(w * 0.62, top + h * 1.12);
    ctx.quadraticCurveTo(0, top + h * 0.95, -w * 0.62, top + h * 1.12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = dark ? '#243a5e' : '#2f4c78';
  }
  ctx.fillStyle = '#5a4229';
  ctx.fillRect(-3 * s, -6 * s, 6 * s, 8 * s);
  ctx.restore();
}

/** 별이 반짝이는 겨울밤 배경 */
export function drawNightSky(ctx, W, H, top = '#0a1736', mid = '#122a5c', bot = '#1c3f7c') {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, top);
  g.addColorStop(0.55, mid);
  g.addColorStop(1, bot);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}
const STARS = Array.from({ length: 70 }, () => ({
  x: Math.random(), y: Math.random() * 0.45, r: rand(0.8, 2.2), ph: rand(TAU),
}));
export function drawStars(ctx, W, H, t) {
  ctx.save();
  for (const s of STARS) {
    const a = 0.35 + 0.5 * Math.abs(Math.sin(s.ph + t * 1.2));
    ctx.globalAlpha = a;
    ctx.fillStyle = '#dfeeff';
    ctx.beginPath();
    ctx.arc(s.x * W, s.y * H, s.r, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

export function drawMountains(ctx, W, baseY, color = '#162b55', snow = '#dbe9fb') {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-20, baseY);
  const peaks = 7;
  for (let i = 0; i <= peaks; i++) {
    const x = (W / peaks) * i;
    const h = 90 + 60 * Math.sin(i * 2.3 + 1) * Math.sin(i * 0.9 + 0.4);
    ctx.lineTo(x - W / peaks / 2, baseY - Math.abs(h));
    ctx.lineTo(x, baseY - 20);
  }
  ctx.lineTo(W + 20, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = snow;
  ctx.globalAlpha = 0.85;
  for (let i = 0; i < peaks; i++) {
    const x = (W / peaks) * (i + 0.5);
    const h = Math.abs(90 + 60 * Math.sin((i + 1) * 2.3 + 1) * Math.sin((i + 1) * 0.9 + 0.4));
    ctx.beginPath();
    ctx.moveTo(x, baseY - h);
    ctx.lineTo(x + 26, baseY - h + 30);
    ctx.lineTo(x + 8, baseY - h + 22);
    ctx.lineTo(x, baseY - h + 32);
    ctx.lineTo(x - 9, baseY - h + 22);
    ctx.lineTo(x - 26, baseY - h + 30);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** 눈 내림 파티클 */
export class SnowFall {
  constructor(n = 70, w = CW, h = CH) {
    this.w = w; this.h = h;
    this.flakes = Array.from({ length: n }, () => this._mk(true));
  }
  _mk(anyY) {
    return {
      x: rand(-40, this.w + 40), y: anyY ? rand(0, this.h) : -10,
      r: rand(1.2, 3.4), v: rand(18, 56), drift: rand(-16, 16), ph: rand(TAU), a: rand(0.25, 0.75),
    };
  }
  update(dt) {
    for (const f of this.flakes) {
      f.y += f.v * dt;
      f.x += (f.drift + Math.sin(f.ph + f.y * 0.02) * 14) * dt;
      if (f.y > this.h + 10) Object.assign(f, this._mk(false));
      if (f.x < -50) f.x = this.w + 40;
      if (f.x > this.w + 50) f.x = -40;
    }
  }
  draw(ctx) {
    ctx.save();
    ctx.fillStyle = '#ffffff';
    for (const f of this.flakes) {
      ctx.globalAlpha = f.a;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
}

/** 간단한 파티클 시스템 */
export class Particles {
  constructor(max = 400) { this.list = []; this.max = max; }
  burst(x, y, o = {}) {
    const {
      n = 10, colors = ['#ffffff'], speed = [60, 240], life = [0.3, 0.8], size = [2, 6],
      gravity = 0, dir = null, spread = TAU, shape = 'circle', drag = 0,
    } = o;
    for (let i = 0; i < n; i++) {
      const ang = dir === null ? rand(spread) : dir + rand(-spread / 2, spread / 2);
      const sp = rand(speed[0], speed[1]);
      this.list.push({
        x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
        life: rand(life[0], life[1]), maxLife: 0, size: rand(size[0], size[1]),
        color: pick(colors), gravity, shape, drag, rot: rand(TAU), vrot: rand(-8, 8),
      });
      const p = this.list[this.list.length - 1];
      p.maxLife = p.life;
    }
    if (this.list.length > this.max) this.list.splice(0, this.list.length - this.max);
  }
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.life -= dt;
      if (p.life <= 0) { this.list.splice(i, 1); continue; }
      p.vy += p.gravity * dt;
      if (p.drag) { const f = Math.exp(-p.drag * dt); p.vx *= f; p.vy *= f; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
    }
  }
  draw(ctx) {
    ctx.save();
    for (const p of this.list) {
      const a = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      if (p.shape === 'rect') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.size, -p.size * 0.55, p.size * 2, p.size * 1.1);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + 0.5 * a), 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

/** 색종이 (게임 종료 축하) */
export class Confetti {
  constructor() { this.list = []; }
  burst(n = 90) {
    const colors = ['#ff6b7d', '#ffd24d', '#3ee6a8', '#5fd8ff', '#b98cff', '#ff9a5c', '#ffffff'];
    for (let i = 0; i < n; i++) {
      this.list.push({
        x: rand(CW), y: rand(-140, -10), vx: rand(-40, 40), vy: rand(90, 240),
        w: rand(6, 12), h: rand(8, 16), rot: rand(TAU), vrot: rand(-6, 6),
        color: pick(colors), ph: rand(TAU),
      });
    }
  }
  update(dt) {
    for (const c of this.list) {
      c.y += c.vy * dt;
      c.x += (c.vx + Math.sin(c.ph + c.y * 0.02) * 50) * dt;
      c.rot += c.vrot * dt;
    }
    this.list = this.list.filter((c) => c.y < CH + 30);
  }
  draw(ctx) {
    ctx.save();
    for (const c of this.list) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.restore();
    }
    ctx.restore();
  }
}

/** 상단 공통 HUD: 제목 + 방코드 + 타이머 */
export function drawTopHud(ctx, title, icon, o = {}) {
  const { code = '', timer = '', accent = '#5fd8ff', center = null } = o;
  ctx.save();
  // 제목 pill
  ctx.font = `800 17px ${FONT}`;
  const tw = ctx.measureText(title).width;
  rr(ctx, 16, 14, tw + 74, 38, 19);
  ctx.fillStyle = 'rgba(7, 14, 34, 0.68)';
  ctx.fill();
  ctx.strokeStyle = rgba(accent, 0.4);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  txt(ctx, icon, 40, 34, { size: 20, align: 'center' });
  txt(ctx, title, 60, 34, { size: 17, weight: 800, color: '#eef5ff' });
  if (code) {
    const txtCode = `방 ${code}`;
    ctx.font = `800 13px ${FONT}`;
    const cw = ctx.measureText(txtCode).width + 20;
    rr(ctx, 16 + tw + 82, 19, cw, 28, 14);
    ctx.fillStyle = 'rgba(7, 14, 34, 0.55)';
    ctx.fill();
    txt(ctx, txtCode, 16 + tw + 82 + cw / 2, 34, { size: 13, weight: 800, color: '#9fb4d6', align: 'center' });
  }
  if (center) {
    // 중앙 타이머 / 라운드 표시
    const cw = 128;
    rr(ctx, CW / 2 - cw / 2, 10, cw, 44, 22);
    ctx.fillStyle = 'rgba(7, 14, 34, 0.72)';
    ctx.fill();
    ctx.strokeStyle = rgba(accent, 0.45);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    txt(ctx, center, CW / 2, 33, { size: 24, weight: 900, color: '#fff', align: 'center', family: HEAVY });
  }
  ctx.restore();
}

/** 우측 순위표 패널 (분할 레이아웃 게임용) */
export function drawSidebar(ctx, title, rows, o = {}) {
  const { accent = '#5fd8ff', icon = '🏆', empty = '참가자 없음' } = o;
  ctx.save();
  rr(ctx, SX, SY, SW, SH, 22);
  ctx.fillStyle = 'rgba(8, 16, 38, 0.8)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(140, 190, 255, 0.2)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // 헤더
  txt(ctx, icon, SX + 26, SY + 30, { size: 20, align: 'center' });
  txt(ctx, title, SX + 44, SY + 30, { size: 17, weight: 800, color: '#eaf3ff' });
  const hg = ctx.createLinearGradient(SX + 16, 0, SX + SW - 16, 0);
  hg.addColorStop(0, rgba(accent, 0.7));
  hg.addColorStop(1, rgba(accent, 0));
  ctx.fillStyle = hg;
  ctx.fillRect(SX + 16, SY + 50, SW - 32, 2);

  const n = rows.length;
  if (!n) {
    txt(ctx, empty, SX + SW / 2, SY + SH / 2, { size: 15, color: '#7e93b5', align: 'center' });
    ctx.restore();
    return;
  }
  const top = SY + 62;
  const avail = SH - 74;
  const gap = n > 9 ? 3 : 5;
  const rowH = clamp(Math.floor((avail - gap * (n - 1)) / n), 30, 54);
  const totalH = rowH * n + gap * (n - 1);
  let y = top + Math.max(0, (avail - totalH) / 2);

  const medal = ['#ffd24d', '#cfd8e8', '#e3a06a'];
  rows.forEach((r, i) => {
    const h = rowH;
    const x = SX + 12;
    const w = SW - 24;
    rr(ctx, x, y, w, h, 12);
    if (r.highlight) {
      const g = ctx.createLinearGradient(x, 0, x + w, 0);
      g.addColorStop(0, rgba(accent, 0.28));
      g.addColorStop(1, rgba(accent, 0.05));
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.055)' : 'rgba(255,255,255,0.02)';
    }
    ctx.fill();
    if (r.highlight) { ctx.strokeStyle = rgba(accent, 0.5); ctx.lineWidth = 1.4; ctx.stroke(); }

    // 순위
    const rk = r.rank || i + 1;
    if (rk <= 3) {
      ctx.beginPath(); ctx.arc(x + 20, y + h / 2, Math.min(13, h * 0.34), 0, TAU);
      ctx.fillStyle = medal[rk - 1]; ctx.fill();
      txt(ctx, String(rk), x + 20, y + h / 2 + 1, { size: Math.min(14, h * 0.38), weight: 900, color: '#1a2440', align: 'center', family: HEAVY });
    } else {
      txt(ctx, String(rk), x + 20, y + h / 2 + 1, { size: Math.min(15, h * 0.4), weight: 800, color: '#93a8ca', align: 'center' });
    }
    // 컬러 점
    ctx.beginPath(); ctx.arc(x + 38, y + h / 2, 5, 0, TAU);
    ctx.fillStyle = r.color || '#fff'; ctx.fill();

    const showHearts = typeof r.hearts === 'number';
    const rightText = r.value !== undefined && r.value !== null ? String(r.value) : '';
    ctx.font = `800 ${Math.min(15, h * 0.36)}px ${FONT}`;
    const rw = rightText ? ctx.measureText(rightText).width + 8 : 0;
    const heartsW = showHearts ? 3 * 13 + 2 : 0;
    const nameMax = w - 48 - rw - heartsW - 10;
    const nameStr = truncText(ctx, r.name, Math.max(30, nameMax));
    txt(ctx, nameStr, x + 50, y + h / 2 + 1, { size: Math.min(15, h * 0.36), weight: 800, color: r.dead ? '#7d8fae' : '#f0f6ff' });

    if (showHearts) {
      const hx = x + 50 + Math.min(ctx.measureText(nameStr).width, nameMax) + 12;
      for (let k = 0; k < 3; k++) {
        drawHeart(ctx, hx + k * 13, y + h / 2, 11, k < r.hearts, '#ff5c6c');
      }
    }
    if (rightText) {
      txt(ctx, rightText, x + w - 8, y + h / 2 + 1, { size: Math.min(13, h * 0.32), weight: 800, color: r.dead ? '#6d7f9d' : '#bfd2ef', align: 'right' });
    }
    // 진행 막대
    if (typeof r.bar === 'number') {
      const bw = w - 60;
      rr(ctx, x + 50, y + h - 6, bw, 3.5, 2);
      ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fill();
      rr(ctx, x + 50, y + h - 6, Math.max(3, bw * clamp(r.bar, 0, 1)), 3.5, 2);
      ctx.fillStyle = r.dead ? '#5d6f8e' : (r.color || accent); ctx.fill();
    }
    y += h + gap;
  });
  ctx.restore();
}

/** 필드 아이템 상자 🎁 */
export function drawPickup(ctx, x, y, t, o = {}) {
  const bob = Math.sin(t * 4 + x * 0.05) * 3;
  ctx.save();
  ctx.fillStyle = 'rgba(0,10,30,0.22)';
  ctx.beginPath();
  ctx.ellipse(x, y + 20, 16, 6, 0, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y + bob, 23 + Math.sin(t * 5) * 2, 0, TAU);
  ctx.strokeStyle = o.color || 'rgba(255, 220, 120, 0.9)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([5, 5]);
  ctx.lineDashOffset = -t * 30;
  ctx.stroke();
  ctx.setLineDash([]);
  rr(ctx, x - 15, y - 15 + bob, 30, 30, 8);
  const g = ctx.createLinearGradient(0, y - 15 + bob, 0, y + 15 + bob);
  g.addColorStop(0, '#ffe08a');
  g.addColorStop(1, '#ff9a3c');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.stroke();
  txt(ctx, '🎁', x, y + bob + 1, { size: 20, align: 'center' });
  ctx.restore();
}

/** 화면 하단 생중계 자막 티커 (모든 게임 공통) */
export function drawTicker(ctx, items, now) {
  const H = 44, y = CH - H;
  ctx.save();
  const g = ctx.createLinearGradient(0, y - 14, 0, CH);
  g.addColorStop(0, 'rgba(4, 9, 22, 0)');
  g.addColorStop(0.3, 'rgba(4, 9, 22, 0.9)');
  g.addColorStop(1, 'rgba(4, 9, 22, 0.98)');
  ctx.fillStyle = g;
  ctx.fillRect(0, y - 14, CW, H + 14);
  ctx.fillStyle = 'rgba(140, 190, 255, 0.25)';
  ctx.fillRect(0, y, CW, 1.5);
  // LIVE 배지
  const pulse = 0.55 + 0.45 * Math.sin(now * 5);
  rr(ctx, 14, y + 9, 92, 26, 13);
  ctx.fillStyle = '#e63b52';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(31, y + 22, 4.5, 0, TAU);
  ctx.fillStyle = `rgba(255,255,255,${pulse.toFixed(2)})`;
  ctx.fill();
  txt(ctx, 'LIVE 중계', 56, y + 22, { size: 12.5, weight: 900, color: '#fff', align: 'center' });
  const latest = items && items.length ? items[items.length - 1] : null;
  if (latest) {
    const age = Math.max(0, now - latest.ts);
    const slide = Math.max(0, 1 - age / 0.28);
    ctx.beginPath();
    ctx.rect(112, y, CW - 124, H);
    ctx.clip();
    ctx.translate(slide * 46, 0);
    ctx.globalAlpha = Math.min(1, 0.45 + age * 3);
    txt(ctx, '📣', 128, y + 22, { size: 17, align: 'center' });
    txt(ctx, latest.text, 150, y + 22, { size: 18.5, weight: 800, color: latest.color || '#f2f8ff' });
  }
  ctx.restore();
}

/** 카운트다운 큰 숫자 (3·2·1·GO) */
export function drawCountdown(ctx, cd, o = {}) {
  if (cd === null || cd === undefined || cd <= 0) return;
  const { cx = CW / 2, cy = CH / 2, label = null } = o;
  const showGo = cd <= 0.999 && cd > 0 ? false : null;
  let num, scale, sub;
  if (cd > 2.0) { num = '3'; sub = '준비…'; scale = 1 - (cd - 2); }
  else if (cd > 1.0) { num = '2'; sub = '가즈아!'; scale = 1 - (cd - 1); }
  else if (cd > 0.0) { num = '1'; sub = '출발 준비!'; scale = 1 - cd; }
  else { num = 'GO!'; sub = ''; scale = 1; }
  const t = clamp(scale, 0, 1);
  ctx.save();
  ctx.globalAlpha = 0.92;
  // 배경 비네트
  const g = ctx.createRadialGradient(cx, cy, 40, cx, cy, 340);
  g.addColorStop(0, 'rgba(5,10,26,0.55)');
  g.addColorStop(1, 'rgba(5,10,26,0)');
  ctx.fillStyle = g;
  ctx.fillRect(cx - 360, cy - 360, 720, 720);
  const pop = 1 + Math.sin(clamp(1 - scale, 0, 1) * Math.PI) * 0.25;
  ctx.translate(cx, cy);
  ctx.scale(pop, pop);
  txt(ctx, num, 0, 0, { size: 190, weight: 900, family: HEAVY, color: num === 'GO!' ? '#8dffcf' : '#ffffff', align: 'center', stroke: 'rgba(8,16,40,0.85)', strokeW: 14, shadow: true });
  if (sub) txt(ctx, sub, 0, 104, { size: 26, weight: 800, color: '#ffe08a', align: 'center', stroke: 'rgba(8,16,40,0.8)', strokeW: 6 });
  if (label) txt(ctx, label, 0, -140, { size: 22, weight: 800, color: '#d7e6ff', align: 'center', stroke: 'rgba(8,16,40,0.8)', strokeW: 5 });
  ctx.restore();
}
