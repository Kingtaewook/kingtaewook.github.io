// ============================================================
// 공통 유틸 — 온달 파티 아레나
// ============================================================
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const randi = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);
export const norm = (x, y) => {
  const l = Math.hypot(x, y);
  return l > 0.0001 ? [x / l, y / l] : [0, 0];
};

/** a - b 를 -PI..PI 로 정규화 */
export function angDiff(a, b) {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}
/** b 쪽으로 a를 부드럽게 회전 */
export function angMove(a, b, maxStep) {
  const d = angDiff(b, a);
  return a + clamp(d, -maxStep, maxStep);
}

export function hexToRgb(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
export function shade(hex, amt) {
  // amt: -1..1 (음수 어둡게, 양수 밝게)
  const [r, g, b] = hexToRgb(hex);
  const f = (c) => clamp(Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt)), 0, 255);
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

export const PLAYER_COLORS = [
  '#ff6b7d', '#5b9cff', '#3ee6a8', '#ffb347', '#b98cff', '#ff8ad8',
  '#5fd8ff', '#ffe14d', '#ff9a5c', '#8fe388', '#cfb3ff', '#f0f4ff',
];

export const BOT_NAMES = [
  '눈토끼', '펭귄', '루돌프', '붕어빵', '핫초코', '스키왕', '털모자', '호빵',
  '스노우맨', '미끌이', '소복이', '함박눈', '겨울별', '눈꽃', '붉은코', '얼음이',
  '장갑끼고', '썰매왕', '고드름', '눈싸움왕', '진돗개', '북극곰', '코트입고', '군밤',
];

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function roomCode() {
  let s = '';
  for (let i = 0; i < 4; i++) s += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
  return s;
}

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export function fmtTime(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
export function $(id) { return document.getElementById(id); }

export function toast(msg, ms = 2000) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add('hidden'), ms);
}
