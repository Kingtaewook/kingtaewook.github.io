// ============================================================
// 🎬 게임 시작 전 '움직이는 규칙·시범 브리핑'
//   - 대기실 미리보기 캔버스 / 시작 직전 전체 화면 브리핑 / 관전 중계
//   - 960×540 논리 좌표로 그려 어떤 크기로도 비율 그대로 스케일
// ============================================================
import { TAU, clamp, rand, lerp, rgba, shade } from '../util.js';
import { rr, txt, pill, drawChar, drawSnowman, drawHeart, DISPLAY, HEAVY, FONT } from './common.js';

export const BRIEFINGS = {
  snowball: {
    ico: '❄️', name: '눈싸움 배틀로얄', accent: '#5fd8ff',
    tagline: '좁아지는 자기장 속, 마지막 1인이 되어라!',
    steps: ['조이스틱으로 설원을 누비세요', '꾹 눌러 충전 → 떼면 눈덩이 발사!', '🎁 아이템 · ⚡스킬로 최후의 1인 생존!'],
    items: ['⛄ 대왕 눈덩이', '🧊 얼음 무적 방패', '🌪️ 눈폭풍 가속'],
    skill: '💨 눈보라 대시',
    tip: '❤️ 하트 3개 · 🌪️ 자기장이 점점 좁아져요!',
  },
  snowman: {
    ico: '⛄', name: '눈사람 만들기 배틀', accent: '#a8e6ff',
    tagline: '눈을 굴려 3단 눈사람을 가장 먼저 완성!',
    steps: ['눈밭을 돌며 눈덩이를 굴리세요 (0→100%)', '내 조립대에서 [쌓기]로 3단 완성!', '멀 땐 [대시] · 먼저 완성하면 우승!'],
    items: ['⛄ 대왕 눈덩이', '🧊 얼음 무적 방패', '🌪️ 눈폭풍 가속'],
    skill: '💨 눈보라 대시',
    tip: '⏱ 60초 · 완성도 점수로 순위를 매겨요!',
  },
  racing: {
    ico: '🏎️', name: '서킷 카트 레이싱', accent: '#ffb347',
    tagline: '코너와 부스터 패드가 있는 진짜 서킷 2랩!',
    steps: ['◀ ▶ 버튼으로 좌우 핸들 조향!', '코너에선 드리프트로 게이지 충전', '🔥 부스터 발사 · 2랩 먼저 결승선!'],
    items: ['🔥 니트로 터보', '❄️ 미끄럼 눈폭탄', '🛡️ 방어 쉴드'],
    skill: '🔥 드리프트 부스트',
    tip: '🟦 바닥 화살표는 부스터 패드! · 자동으로 달려요',
  },
  sprint: {
    ico: '🏃', name: '연타 스피드 달리기', accent: '#ff8f6b',
    tagline: '100m 직선 트랙, 양손 폭풍 연타 대결!',
    steps: ['👈👉 화면 양쪽을 번갈아 미친 듯이 연타!', '⚡ 게이지가 차면 부스터 버튼!', '🏁 100m 결승선을 가장 먼저!'],
    items: ['🤳 화면 흔들기', '🌨️ 눈보라 시야 방해', '💨 질주 부스트'],
    skill: '⚡ 피버 스킬 (5초 파워 2배)',
    tip: '💥 번갈아 누르면 콤보 보너스!',
  },
  tug: {
    ico: '🪢', name: '팀 줄다리기 · 난타전', accent: '#3ee6a8',
    tagline: '레드 vs 블루! 연타의 총력전!',
    steps: ['🔴🔵 팀을 고르고 폰을 미친 듯이 연타!', '🔥 파워 타임엔 2배로 당겨져요', '밧줄을 우리 쪽 결승선까지!'],
    items: ['🤳 화면 흔들기', '🌨️ 눈보라 시야 방해', '💪 팀 일제 당기기'],
    skill: '⚡ 피버 스킬 (5초 파워 2배)',
    tip: '⏱ 45초 · 밧줄을 더 넘어간 팀 승리!',
  },
  quiztug: {
    ico: '🧠', name: '팀 퀴즈 줄다리기', accent: '#b47cff',
    tagline: '초등학교 수준 퀴즈! 맞히면 밧줄이 쭉!',
    steps: ['초등 수준 4지선다 · OX 퀴즈!', '폰에서 ① ② ③ ④ 정답을 탭!', '빠를수록 보너스 · 맞히면 밧줄이 쭉!'],
    items: ['🤳 화면 흔들기', '🌨️ 눈보라 시야 방해', '📚 팀 학습 부스트'],
    skill: '⚡ 피버 스킬 (5초 정답 파워 2배)',
    tip: '❌ 오답은 기회 없음 · 팀 합작으로 당겨라!',
  },
  tactical: {
    ico: '🚩', name: '전술 거점 점령전', accent: '#ff8a3c',
    tagline: 'A·B·C 3거점을 차지하라! 팀 전술 작전!',
    steps: ['⚔️🛡️💨 병과를 고르고 조이스틱 이동', '거점에 아군이 많으면 점령!', '📡 [작전 발동]으로 팀 버프 · 목표 점수!'],
    items: ['💥 포격 공습', '💚 팀 긴급 회복', '🛰️ 레이더 은신'],
    skill: '⚔️ 전방 강타 · 🛡️ 철벽 방패 · 💨 고속 침투',
    tip: '🎯 목표 1200점 · ⏱ 90초 · 공격은 자동!',
  },
};

// ---------------- 미니 시범 데모 (500×300) ----------------
const DEMO = {
  snowball(ctx, t) {
    const p = (t % 6) / 6;
    rr(ctx, 0, 0, 500, 300, 18); ctx.fillStyle = '#dcecfb'; ctx.fill();
    const zr = 152 - 34 * p;
    ctx.save();
    ctx.beginPath(); ctx.arc(250, 150, zr, 0, TAU);
    ctx.strokeStyle = '#5fd8ff'; ctx.lineWidth = 4; ctx.shadowColor = '#5fd8ff'; ctx.shadowBlur = 10; ctx.stroke();
    ctx.restore();
    const bx = 388, by = 148 + Math.sin(t * 2.2) * 6;
    drawChar(ctx, bx, by, 18, '#5b9cff');
    drawHeart(ctx, bx, by - 34, 14, p < 0.48, '#ff5c6c');
    let ax = 118, ay = 182;
    if (p > 0.55) { const k = clamp((p - 0.55) / 0.24, 0, 1); ax = lerp(118, 252, k); ay = lerp(182, 238, k); }
    if (p > 0.86) { const k = (p - 0.86) / 0.14; ax = lerp(252, 430, k); ay = lerp(238, 220, k); }
    if (p > 0.86) { txt(ctx, '💨', ax - 24, ay, { size: 22, align: 'center' }); }
    drawChar(ctx, ax, ay, 18, '#ffb347');
    if (p > 0.06 && p < 0.38) {
      const c = (p - 0.06) / 0.32;
      ctx.beginPath(); ctx.arc(ax, ay, 26, -Math.PI / 2, -Math.PI / 2 + TAU * c);
      ctx.strokeStyle = c > 0.9 ? '#ffd24d' : '#5fd8ff'; ctx.lineWidth = 4.5; ctx.lineCap = 'round'; ctx.stroke();
      const br = 5 + 12 * c;
      ctx.beginPath(); ctx.arc(ax + 26, ay, br, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.strokeStyle = '#7aa8d8'; ctx.lineWidth = 2; ctx.stroke();
      txt(ctx, '꾹 눌러 충전!', ax, ay - 32, { size: 13, weight: 900, color: '#16233d', align: 'center', stroke: 'rgba(255,255,255,0.8)', strokeW: 3 });
    }
    if (p >= 0.38 && p < 0.48) {
      const k = (p - 0.38) / 0.1;
      const sx = lerp(ax + 24, bx - 12, k), sy = lerp(ay, by, k);
      ctx.beginPath(); ctx.arc(sx, sy, 12, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.strokeStyle = '#7aa8d8'; ctx.lineWidth = 2; ctx.stroke();
    }
    if (p >= 0.47 && p < 0.56) txt(ctx, '💥', bx, by - 12, { size: 34, align: 'center' });
    if (p >= 0.56 && p < 0.85) {
      txt(ctx, '🎁', 252, 268, { size: 28, align: 'center' });
      if (p > 0.76) txt(ctx, '⛄', ax, ay - 30, { size: 20, align: 'center' });
    }
    pill(ctx, '🕹️ 조이스틱 이동', 82, 272, { bg: 'rgba(8,14,34,0.72)', color: '#eaf3ff', size: 13, h: 26 });
    pill(ctx, '꾹 → 떼면 발사!', 392, 34, { bg: 'rgba(8,14,34,0.72)', color: '#ffe08a', size: 13, h: 26 });
  },

  snowman(ctx, t) {
    const p = (t % 6) / 6;
    rr(ctx, 0, 0, 500, 300, 18); ctx.fillStyle = '#e2effd'; ctx.fill();
    // 눈 더미
    for (const [x, y] of [[106, 186], [250, 90], [250, 250]]) {
      ctx.beginPath(); ctx.arc(x, y, 30, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.strokeStyle = 'rgba(120,165,215,0.5)'; ctx.lineWidth = 2; ctx.stroke();
    }
    // 조립대
    ctx.beginPath(); ctx.ellipse(395, 200, 48, 16, 0, 0, TAU); ctx.fillStyle = '#f3f9ff'; ctx.fill();
    ctx.strokeStyle = '#ff6b7d'; ctx.lineWidth = 3; ctx.stroke();
    let ax, ay, carry = 0, tier = 0, tierProg = 0;
    if (p < 0.42) {
      const k = p / 0.42; const a = t * 4.4;
      ax = 106 + Math.cos(a) * 32; ay = 186 + Math.sin(a) * 24; carry = k;
      if (Math.random() < 0.3) txt(ctx, '❄', ax + rand(-20, 20), ay + rand(-16, 16), { size: 10, color: '#8fd0ff', align: 'center' });
    } else if (p < 0.56) {
      const k = (p - 0.42) / 0.14; ax = lerp(138, 388, k); ay = 196; carry = 1;
      txt(ctx, '💨', ax - 22, ay, { size: 20, align: 'center' });
    } else {
      ax = 392; ay = 214;
      const tot = clamp((p - 0.56) / 0.34, 0, 1) * 3;
      tier = Math.min(3, Math.floor(tot));
      tierProg = tier >= 3 ? 0 : tot - tier;
    }
    drawSnowman(ctx, 395, 192, 0.7, { tier, tierProg, color: '#ff6b7d' });
    drawChar(ctx, ax, ay, 16, '#ff6b7d');
    if (carry > 0.02) {
      const br = 4 + 11 * carry;
      ctx.beginPath(); ctx.arc(ax + 22, ay + 6, br, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.strokeStyle = '#7aa8d8'; ctx.lineWidth = 2; ctx.stroke();
      txt(ctx, `${Math.round(carry * 100)}%`, ax, ay - 28, { size: 12, weight: 900, color: '#16233d', align: 'center', stroke: 'rgba(255,255,255,0.85)', strokeW: 3 });
    }
    if (tier >= 3 && p > 0.9) txt(ctx, '🎉 완성!!', 395, 74, { size: 22, weight: 900, color: '#d64558', align: 'center', stroke: '#fff', strokeW: 4 });
    pill(ctx, '눈밭을 굴려 0→100%', 102, 272, { bg: 'rgba(8,14,34,0.72)', color: '#eaf3ff', size: 13, h: 26 });
    pill(ctx, '조립대에서 [쌓기]!', 400, 36, { bg: 'rgba(8,14,34,0.72)', color: '#8dffcf', size: 13, h: 26 });
  },

  racing(ctx, t) {
    rr(ctx, 0, 0, 500, 300, 18); ctx.fillStyle = '#dcecfb'; ctx.fill();
    // 타원 서킷
    ctx.save();
    ctx.beginPath(); ctx.ellipse(250, 165, 195, 92, 0, 0, TAU);
    ctx.lineWidth = 62; ctx.strokeStyle = '#ffffff'; ctx.stroke();
    ctx.lineWidth = 48; ctx.strokeStyle = '#2e3858'; ctx.stroke();
    ctx.setLineDash([16, 20]); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.stroke();
    ctx.restore();
    // 부스터 패드
    const padU = 0.25;
    const padX = 250 + Math.cos(padU * TAU) * 195, padY = 165 + Math.sin(padU * TAU) * 92;
    for (let k = 0; k < 2; k++) {
      ctx.save(); ctx.translate(padX - 8 + k * 12, padY); ctx.rotate(Math.PI / 2);
      ctx.beginPath(); ctx.moveTo(-8, -9); ctx.lineTo(4, 0); ctx.lineTo(-8, 9); ctx.lineTo(-2, 9); ctx.lineTo(10, 0); ctx.lineTo(-2, -9); ctx.closePath();
      ctx.fillStyle = `rgba(95, 216, 255, ${0.55 + 0.4 * Math.sin(t * 6 + k)})`; ctx.fill(); ctx.restore();
    }
    // 카트 3대
    const colors = ['#ff6b7d', '#5b9cff', '#ffb347'];
    colors.forEach((col, i) => {
      const u = (t * 0.22 + i * 0.14) % 1;
      const ang = u * TAU;
      const x = 250 + Math.cos(ang) * 195, y = 165 + Math.sin(ang) * 92;
      const tang = Math.atan2(Math.cos(ang) * 92, -Math.sin(ang) * 195);
      const boosting = i === 0 && (u > 0.25 && u < 0.36);
      ctx.save(); ctx.translate(x, y); ctx.rotate(tang);
      if (boosting) txt(ctx, '🔥', -20, 0, { size: 16, align: 'center' });
      rr(ctx, -13, -8, 26, 16, 6); ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 4, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill();
      ctx.restore();
    });
    // 게이지
    rr(ctx, 24, 20, 150, 14, 7); ctx.fillStyle = 'rgba(8,14,34,0.65)'; ctx.fill();
    rr(ctx, 24, 20, 150 * ((t * 0.35) % 1), 14, 7); ctx.fillStyle = '#ffb347'; ctx.fill();
    txt(ctx, '🔥 부스터 게이지', 182, 27, { size: 13, weight: 800, color: '#16233d' });
    pill(ctx, '◀ ▶ 핸들 조향', 92, 272, { bg: 'rgba(8,14,34,0.72)', color: '#eaf3ff', size: 13, h: 26 });
    pill(ctx, '코너=드리프트 충전', 396, 272, { bg: 'rgba(8,14,34,0.72)', color: '#ffe08a', size: 13, h: 26 });
  },

  sprint(ctx, t) {
    rr(ctx, 0, 0, 500, 300, 18); ctx.fillStyle = '#c2533a'; ctx.fill();
    for (let i = 0; i <= 4; i++) { ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(0, 24 + i * 64, 500, 2); }
    // 결승선
    for (let r = 0; r < 20; r++) { ctx.fillStyle = r % 2 === 0 ? '#fff' : '#141a2a'; ctx.fillRect(448, 24 + r * 13, 12, 13); }
    const cols = ['#ff6b7d', '#5fd8ff', '#ffe14d', '#8fe388'];
    for (let i = 0; i < 4; i++) {
      const y = 24 + i * 64 + 32;
      const ph = (t * (0.18 + i * 0.025) + i * 0.21) % 1;
      const x = 36 + ph * 396;
      ctx.fillStyle = rgba(cols[i], 0.3); ctx.fillRect(36, y - 14, x - 36, 28);
      drawChar(ctx, x, y, 14, cols[i], { shadow: false });
      const sw = Math.sin(t * 22 + i) * 5;
      ctx.save(); ctx.strokeStyle = '#1a2440'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x - 4, y + 12); ctx.lineTo(x - 4 - sw, y + 22); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + 4, y + 12); ctx.lineTo(x + 4 + sw, y + 22); ctx.stroke(); ctx.restore();
      if (i === 0) {
        const leftOn = Math.floor(t * 7) % 2 === 0;
        txt(ctx, '👈', 20, y, { size: 16, align: 'center', alpha: leftOn ? 1 : 0.25 });
        txt(ctx, '👉', 462, y, { size: 16, align: 'center', alpha: leftOn ? 0.25 : 1 });
      }
      if (i === 1 && ph > 0.4 && ph < 0.62) { txt(ctx, '🔥', x - 20, y, { size: 16, align: 'center' }); txt(ctx, '⚡', x + 20, y - 16, { size: 16, align: 'center' }); }
    }
    pill(ctx, '👈👉 양손 번갈아 연타!', 122, 16, { bg: 'rgba(8,14,34,0.78)', color: '#ffe08a', size: 13, h: 26 });
    pill(ctx, '🏁 100m', 408, 16, { bg: 'rgba(8,14,34,0.78)', color: '#fff', size: 13, h: 26 });
  },

  tug(ctx, t) {
    rr(ctx, 0, 0, 500, 300, 18); ctx.fillStyle = '#dcecfb'; ctx.fill();
    const cx = 250;
    // 결승선
    ctx.setLineDash([6, 6]); ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,85,104,0.8)'; ctx.beginPath(); ctx.moveTo(cx - 130, 92); ctx.lineTo(cx - 130, 250); ctx.stroke();
    ctx.strokeStyle = 'rgba(77,139,255,0.8)'; ctx.beginPath(); ctx.moveTo(cx + 130, 92); ctx.lineTo(cx + 130, 250); ctx.stroke();
    ctx.setLineDash([]);
    // 밧줄
    ctx.strokeStyle = '#7a4e25'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(20, 172); ctx.lineTo(480, 172); ctx.stroke();
    // 글자
    const flagX = cx + Math.sin(t * 1.3) * 78;
    ctx.beginPath(); ctx.arc(flagX, 172, 10, 0, TAU); ctx.fillStyle = '#ffd24d'; ctx.fill(); ctx.strokeStyle = '#8a5a1f'; ctx.lineWidth = 2.5; ctx.stroke();
    // 캐릭터들
    for (let s = 0; s < 2; s++) {
      for (let i = 0; i < 3; i++) {
        const dirn = s === 0 ? 1 : -1;
        const x = s === 0 ? 130 + i * 40 : 370 - i * 40;
        const y = 218;
        const pull = 0.5 + 0.5 * Math.sin(t * 12 + i * 1.3 + s * 2);
        ctx.save(); ctx.translate(x, y + 16); ctx.rotate(dirn * (0.08 + pull * 0.25)); ctx.translate(-x, -(y + 16));
        drawChar(ctx, x, y, 17, s === 0 ? '#ff6b7d' : '#5b9cff', { shadow: false });
        ctx.restore();
        if (s === 0 && pull > 0.75) txt(ctx, '💪', x - 18, y - 14, { size: 14, align: 'center' });
        if (s === 1 && pull > 0.75) txt(ctx, '💪', x + 18, y - 14, { size: 14, align: 'center' });
      }
    }
    // 파워 타임
    const surge = Math.sin(t * 1.6) > 0.55;
    if (surge) txt(ctx, '🔥 파워 타임! ×2', cx, 60, { size: 24, weight: 900, family: HEAVY, color: '#f0562c', align: 'center', stroke: '#fff', strokeW: 5 });
    pill(ctx, '🔴 레드팀', 72, 104, { bg: 'rgba(255,85,104,0.25)', color: '#c13044', size: 14, h: 28, border: '#ff5568' });
    pill(ctx, '🔵 블루팀', 428, 104, { bg: 'rgba(77,139,255,0.25)', color: '#2851c4', size: 14, h: 28, border: '#4d8bff' });
    pill(ctx, '💪 연타로 당기기!', 130, 276, { bg: 'rgba(8,14,34,0.78)', color: '#ffe08a', size: 13, h: 26 });
    pill(ctx, '⚡피버 · 🎁아이템', 382, 276, { bg: 'rgba(8,14,34,0.78)', color: '#eaf3ff', size: 13, h: 26 });
  },

  quiztug(ctx, t) {
    rr(ctx, 0, 0, 500, 300, 18); ctx.fillStyle = '#dcecfb'; ctx.fill();
    // 퀴즈 카드
    rr(ctx, 40, 14, 420, 118, 16); ctx.fillStyle = 'rgba(12, 22, 52, 0.94)'; ctx.fill();
    ctx.strokeStyle = 'rgba(180,140,255,0.6)'; ctx.lineWidth = 2; ctx.stroke();
    txt(ctx, '7 × 8 = ?', 250, 52, { size: 30, weight: 900, family: DISPLAY, color: '#fff', align: 'center' });
    const opts = ['54', '56', '48', '64'];
    const reveal = Math.floor(t / 3) % 2 === 1;
    opts.forEach((o, i) => {
      const ox = 60 + (i % 2) * 196, oy = 76 + Math.floor(i / 2) * 26;
      rr(ctx, ox, oy, 184, 22, 7);
      ctx.fillStyle = reveal && i === 1 ? 'rgba(62,230,168,0.4)' : 'rgba(255,255,255,0.09)'; ctx.fill();
      if (reveal && i === 1) { ctx.strokeStyle = '#58f0bd'; ctx.lineWidth = 1.5; ctx.stroke(); }
      txt(ctx, `${i + 1}. ${o}${reveal && i === 1 ? '  ✓' : ''}`, ox + 12, oy + 12, { size: 13, weight: 800, color: reveal && i === 1 ? '#c9ffef' : '#dbe8fb' });
    });
    // 밧줄 + 깃발
    ctx.strokeStyle = '#7a4e25'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(30, 214); ctx.lineTo(470, 214); ctx.stroke();
    const flagX = 250 + Math.sin(t * 1.1) * 70;
    ctx.beginPath(); ctx.arc(flagX, 214, 10, 0, TAU); ctx.fillStyle = '#ffd24d'; ctx.fill();
    for (let s = 0; s < 2; s++) {
      for (let i = 0; i < 3; i++) {
        const x = s === 0 ? 112 + i * 40 : 388 - i * 40;
        drawChar(ctx, x, 252, 15, s === 0 ? '#ff6b7d' : '#5b9cff', { shadow: false });
        if (reveal && s === 0) txt(ctx, '⭕', x, 230, { size: 12, align: 'center' });
      }
    }
    pill(ctx, '폰에서 ① ② ③ ④ 선택!', 122, 278, { bg: 'rgba(8,14,34,0.78)', color: '#ffe08a', size: 13, h: 24 });
    pill(ctx, '정답이면 밧줄이 쭉!', 388, 278, { bg: 'rgba(8,14,34,0.78)', color: '#eaf3ff', size: 13, h: 24 });
  },

  tactical(ctx, t) {
    rr(ctx, 0, 0, 500, 300, 18); ctx.fillStyle = '#102a3a'; ctx.fill();
    ctx.strokeStyle = 'rgba(110,200,230,0.1)'; ctx.lineWidth = 1;
    for (let x = 0; x < 500; x += 36) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 300); ctx.stroke(); }
    for (let y = 0; y < 300; y += 36) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(500, y); ctx.stroke(); }
    const pts = [{ id: 'A', x: 250, y: 96 }, { id: 'B', x: 120, y: 210 }, { id: 'C', x: 380, y: 210 }];
    const redBase = { x: 42, y: 150 }, blueBase = { x: 458, y: 150 };
    pts.forEach((P, i) => {
      const owned = Math.sin(t * 0.8 + i * 2.1) > 0.1 ? (i === 1 ? 'blue' : 'red') : (i === 1 ? 'red' : 'blue');
      const col = owned === 'red' ? '#ff5568' : '#4d8bff';
      ctx.beginPath(); ctx.arc(P.x, P.y, 38, 0, TAU); ctx.fillStyle = rgba(col, 0.22); ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.setLineDash([6, 5]); ctx.stroke(); ctx.setLineDash([]);
      const g = (t * 0.45 + i * 0.3) % 1;
      ctx.beginPath(); ctx.arc(P.x, P.y, 33, -Math.PI / 2, -Math.PI / 2 + TAU * g); ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.stroke();
      txt(ctx, P.id, P.x, P.y + 1, { size: 24, weight: 900, family: HEAVY, color: '#fff', align: 'center', stroke: 'rgba(5,12,24,0.7)', strokeW: 4 });
    });
    // 기지
    for (const [b, col] of [[redBase, '#ff5568'], [blueBase, '#4d8bff']]) {
      ctx.beginPath(); ctx.arc(b.x, b.y, 18, 0, TAU); ctx.fillStyle = rgba(col, 0.3); ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.stroke();
      txt(ctx, col === '#ff5568' ? '🔴' : '🔵', b.x, b.y, { size: 15, align: 'center' });
    }
    // 유닛들 (기지 → 거점 이동)
    for (let i = 0; i < 8; i++) {
      const team = i < 4 ? 0 : 1;
      const base = team === 0 ? redBase : blueBase;
      const P = pts[i % 3];
      const k = (t * (0.28 + (i % 3) * 0.04) + i * 0.23) % 1;
      const x = lerp(base.x, P.x, k) + Math.cos(k * TAU + i) * 10;
      const y = lerp(base.y, P.y, k) + Math.sin(k * TAU + i) * 10;
      ctx.beginPath(); ctx.arc(x, y, 9, 0, TAU);
      ctx.fillStyle = team === 0 ? '#ff6b7d' : '#5b9cff'; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    // 핑 화살표
    const pk = (t % 2.4) / 2.4;
    if (pk < 0.5) {
      const k = pk / 0.5;
      ctx.save(); ctx.globalAlpha = 1 - k;
      ctx.beginPath(); ctx.arc(pts[0].x, pts[0].y, 38 + k * 44, 0, TAU); ctx.strokeStyle = '#ffd24d'; ctx.lineWidth = 3; ctx.stroke();
      ctx.restore();
    }
    pill(ctx, '🚨 레드팀 총공격 발령!', 250, 30, { bg: 'rgba(6,12,28,0.85)', color: '#ffd24d', size: 15, h: 28, padX: 14, border: '#ffb347' });
    pill(ctx, '🚩 거점 점령 · 📡작전 · 🎁보급 상자', 250, 280, { bg: 'rgba(8,14,34,0.8)', color: '#eaf3ff', size: 12.5, h: 24 });
  },
};

/**
 * 브리핑 화면 그리기 (960×540 논리 좌표 → W×H 에 맞춰 스케일)
 */
export function drawBriefing(ctx, W, H, gameId, t) {
  const B = BRIEFINGS[gameId] || BRIEFINGS.snowball;
  ctx.save();
  ctx.scale(W / 960, H / 540);
  // 배경
  const bg = ctx.createLinearGradient(0, 0, 0, 540);
  bg.addColorStop(0, '#0a1636');
  bg.addColorStop(0.55, '#0d1f47');
  bg.addColorStop(1, '#091430');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 960, 540);
  const glow = ctx.createRadialGradient(240, 250, 30, 240, 250, 480);
  glow.addColorStop(0, rgba(B.accent, 0.22));
  glow.addColorStop(1, rgba(B.accent, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 960, 540);

  // 헤더
  const kp = pill(ctx, '🎬 게임 규칙 브리핑', 152, 42, { bg: rgba(B.accent, 0.16), color: '#d9f1ff', size: 14, h: 28, padX: 14, border: rgba(B.accent, 0.5) });
  txt(ctx, `${B.ico} ${B.name}`, 28, 92, { size: 40, weight: 900, family: DISPLAY, color: '#ffffff', stroke: 'rgba(4,10,26,0.7)', strokeW: 6 });
  txt(ctx, B.tagline, 30, 130, { size: 18, weight: 700, color: '#b9cdea' });

  // 데모 패널 (좌측)
  const dx = 28, dy = 154, dw = 512, dh = 344;
  rr(ctx, dx, dy + 5, dw, dh, 22); ctx.fillStyle = 'rgba(0, 0, 0, 0.35)'; ctx.fill();
  rr(ctx, dx, dy, dw, dh, 22); ctx.fillStyle = 'rgba(10, 20, 46, 0.9)'; ctx.fill();
  ctx.save();
  rr(ctx, dx, dy, dw, dh, 22); ctx.clip();
  const innerW = 500, innerH = 300;
  const sc = Math.min((dw - 16) / innerW, (dh - 16) / innerH);
  ctx.translate(dx + (dw - innerW * sc) / 2, dy + (dh - innerH * sc) / 2);
  ctx.scale(sc, sc);
  ctx.beginPath(); ctx.rect(0, 0, innerW, innerH); ctx.clip();
  (DEMO[gameId] || DEMO.snowball)(ctx, t);
  ctx.restore();
  rr(ctx, dx, dy, dw, dh, 22); ctx.strokeStyle = rgba(B.accent, 0.55); ctx.lineWidth = 2.5; ctx.stroke();
  // LIVE 배지
  pill(ctx, '● LIVE 시범', dx + dw - 10, dy + 22, { bg: 'rgba(230, 59, 82, 0.92)', color: '#fff', size: 12, h: 22, padX: 10, align: 'right' });

  // 우측 3단계 가이드
  const rx = 560, rw = 372;
  let y = 154;
  B.steps.forEach((s, i) => {
    const h = 80;
    rr(ctx, rx, y, rw, h, 16);
    ctx.fillStyle = i === 0 ? rgba(B.accent, 0.14) : 'rgba(255,255,255,0.055)';
    ctx.fill();
    ctx.strokeStyle = rgba(B.accent, 0.35); ctx.lineWidth = 1.5; ctx.stroke();
    ctx.beginPath(); ctx.arc(rx + 34, y + h / 2, 20, 0, TAU);
    ctx.fillStyle = B.accent; ctx.fill();
    txt(ctx, String(i + 1), rx + 34, y + h / 2 + 1, { size: 22, weight: 900, family: HEAVY, color: '#06122a', align: 'center' });
    // 두 줄 자동 줄바꿈
    const size = 17.5;
    ctx.font = `800 ${size}px ${FONT}`;
    if (ctx.measureText(s).width <= rw - 84) {
      txt(ctx, s, rx + 66, y + h / 2 + 1, { size, weight: 800, color: '#eef5ff' });
    } else {
      // 공백/경계에서 나누기
      let cut = Math.ceil(s.length / 2);
      while (cut < s.length && ctx.measureText(s.slice(0, cut)).width > rw - 84) cut--;
      const l1 = s.slice(0, cut).trim();
      const l2 = s.slice(cut).trim();
      txt(ctx, l1, rx + 66, y + h / 2 - 10, { size, weight: 800, color: '#eef5ff' });
      txt(ctx, l2, rx + 66, y + h / 2 + 13, { size, weight: 800, color: '#eef5ff' });
    }
    y += h + 8;
  });

  // 아이템 / 스킬 요약
  y += 2;
  rr(ctx, rx, y, rw, 92, 16);
  ctx.fillStyle = 'rgba(255, 210, 100, 0.08)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255, 210, 100, 0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
  txt(ctx, '🎁 필드 아이템', rx + 16, y + 22, { size: 14.5, weight: 900, color: '#ffe08a' });
  txt(ctx, B.items.join(' · '), rx + 16, y + 46, { size: 13.5, weight: 800, color: '#e8f1ff' });
  txt(ctx, `⚡ 고유 스킬  ${B.skill}`, rx + 16, y + 72, { size: 13.5, weight: 800, color: '#bff1ff' });

  // 하단 팁
  txt(ctx, B.tip, 28, 522, { size: 15, weight: 700, color: rgba(B.accent, 0.95) });
  ctx.restore();
}
