// ============================================================
// 3. 🏎️ 서킷 카트 레이싱 (Circuit Kart Racing)
//    코너·부스터 패드가 있는 서킷 트랙 · 좌우 조향 + 액셀/부스터 · 2랩
// ============================================================
import { clamp, rand, pick, TAU, rgba, fmtTime, angDiff, shade } from '../util.js';
import {
  CW, CH, PW, FONT, DISPLAY, HEAVY, rr, txt, pill, drawPine, drawPickup,
  drawNightSky, drawStars, drawMountains, SnowFall, Particles, Confetti,
  drawTopHud, drawSidebar, drawCountdown,
} from './common.js';

const RC_ITEMS = {
  nitro: { ico: '🔥', name: '니트로 터보' },
  snowbomb: { ico: '❄️', name: '미끄럼 눈폭탄' },
  shield: { ico: '🛡️', name: '방어 쉴드' },
};
const RC_SKILL = { ico: '🔥', name: '드리프트 부스트' };

const TW = 92; // 트랙 폭
const HW = TW / 2;
const N = 300; // 균등 샘플 수
const TOTAL_LAPS = 2;
const MAX_TIME = 100;

const CTRL = [
  [150, 592], [480, 606], [800, 590], [888, 520], [904, 400],
  [852, 300], [744, 262], [668, 190], [692, 106], [560, 86],
  [360, 100], [206, 128], [122, 214], [104, 350], [118, 480],
];

function buildTrack(ctrl) {
  const dense = [];
  const n = ctrl.length;
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[(i - 1 + n) % n], p1 = ctrl[i], p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
    const steps = 24;
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      dense.push([x, y]);
    }
  }
  const cum = [0];
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1], b = dense[i % dense.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const L = cum[cum.length - 1];
  const PX = [], PY = [];
  let j = 0;
  for (let i = 0; i < N; i++) {
    const target = (i / N) * L;
    while (j < dense.length - 1 && cum[j + 1] < target) j++;
    const a = dense[j], b = dense[(j + 1) % dense.length];
    const seg = cum[j + 1] - cum[j] || 1;
    const f = (target - cum[j]) / seg;
    PX.push(a[0] + (b[0] - a[0]) * f);
    PY.push(a[1] + (b[1] - a[1]) * f);
  }
  const TX = [], TY = [], NX = [], NY = [], ANG = [];
  for (let i = 0; i < N; i++) {
    const a = (i - 1 + N) % N, b = (i + 1) % N;
    let dx = PX[b] - PX[a], dy = PY[b] - PY[a];
    const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    TX.push(dx); TY.push(dy); NX.push(-dy); NY.push(dx); ANG.push(Math.atan2(dy, dx));
  }
  return { PX, PY, TX, TY, NX, NY, ANG, L, ds: L / N, N };
}
const TRACK = buildTrack(CTRL);

const START_I = 12;
const PAD_IS = [46, 158, 232]; // 부스터 패드 위치(샘플 인덱스)
const PAD_POS = PAD_IS.map((i) => ({ x: TRACK.PX[i], y: TRACK.PY[i], ang: TRACK.ANG[i], i, flash: 0 }));

export default class RacingGame {
  constructor(host) {
    this.host = host;
    this.id = 'racing';
    this.sfx = host.sfx;
    this.phase = 'countdown';
    this.cd = 3.4;
    this.goFlash = 0;
    this.t = 0;
    this.tPlay = 0;
    this.done = false;
    this.ending = false;
    this.finishDelay = 0;
    this.finishCount = 0;
    this.firstFinishT = null;
    this.result = null;
    this.leaderId = null;
    this.lastLeadSay = -9;
    this.lastLapSay = -9;
    this.shake = 0;
    this.snow = new SnowFall(40, PW, CH);
    this.parts = new Particles(450);
    this.confetti = new Confetti();
    this.skids = [];
    this.floats = [];
    this.pickups = [];
    this.pickupT = 3.0;
    this.skillMax = 11;

    const players = host.players.slice(0, 8);
    this.karts = players.map((p, i) => {
      const row = Math.floor(i / 2);
      const side = i % 2 === 0 ? -1 : 1;
      const backPx = 30 + row * 34;
      const backIdx = Math.round(backPx / TRACK.ds);
      const gi = (START_I - backIdx + N) % N;
      const x = TRACK.PX[gi] + TRACK.NX[gi] * side * 17;
      const y = TRACK.PY[gi] + TRACK.NY[gi] * side * 17;
      return {
        id: p.id, name: p.name, color: p.color, isBot: !!p.isBot,
        x, y, angle: TRACK.ANG[gi], speed: 0,
        idx: gi, lastFrac: gi / N, cp: 0, lap: 0, lapStartT: 0, bestLap: null, lastLapT: 0,
        gauge: 0, boostT: 0, drifting: false, offRoad: false, offT: 0, padCd: 0,
        steer: 0, inputSteer: 0, finished: false, finishTime: 0, finishRank: 0,
        flash: 0, skidT: 0, dustT: 0,
        skillCd: 0, item: null, shieldT: 0, spinT: 0, spinDir: 1,
        bot: p.isBot ? {
          offset: rand(-15, 15), speedMul: rand(0.87, 0.995),
          boostDelay: rand(0.15, 0.7), wob: rand(TAU), mistakeT: rand(4, 9),
        } : null,
      };
    });
    this.byId = new Map(this.karts.map((k) => [k.id, k]));
    this._lastCd = 4;
  }

  // ---------------- input ----------------
  input(pid, msg) {
    const k = this.byId.get(pid);
    if (!k) return;
    if (msg.t === 'steer') {
      k.inputSteer = clamp(Number(msg.v) || 0, -1, 1);
    } else if (msg.t === 'boost') {
      this._tryBoost(k);
    } else if (msg.t === 'skill') {
      this._useSkill(k);
    } else if (msg.t === 'item') {
      this._useItem(k);
    }
  }

  _useSkill(k) {
    if (this.phase !== 'play' || k.finished || this.ending || k.skillCd > 0) return;
    k.skillCd = this.skillMax;
    k.boostT = Math.max(k.boostT, 1.25);
    k.speed = Math.max(k.speed, 385);
    k.gauge = Math.min(100, k.gauge + 30);
    this.sfx.boost();
    this.host.say(`⚡ ${k.name} '${RC_SKILL.name}' 발동!`, { minGap: 0.35 });
    this.parts.burst(k.x - Math.cos(k.angle) * 16, k.y - Math.sin(k.angle) * 16, {
      n: 18, colors: ['#ffd24d', '#ff8a3c', '#5fd8ff', '#ffffff'], speed: [70, 280], life: [0.22, 0.5], size: [2.5, 6],
      dir: k.angle + Math.PI, spread: 0.9, drag: 1.5,
    });
  }

  _useItem(k) {
    if (this.phase !== 'play' || k.finished || this.ending || !k.item) return;
    const key = k.item;
    k.item = null;
    const def = RC_ITEMS[key];
    if (key === 'nitro') {
      k.boostT = Math.max(k.boostT, 3.0);
      k.speed = Math.max(k.speed, 420);
      this.floats.push({ x: k.x, y: k.y - 40, text: '🔥 니트로 터보!', color: '#ffd24d', size: 20, life: 1.2, max: 1.2 });
      this.host.say(`🎁 ${k.name} '${def.name}' 사용!`, { minGap: 0.35 });
    } else if (key === 'snowbomb') {
      const rk = this.ranking();
      const myPos = rk.findIndex((x) => x.id === k.id);
      let target = rk[Math.max(0, myPos - 1)];
      if (target === k) target = rk[1] || rk[0];
      if (target && target !== k) {
        if (target.shieldT > 0) {
          this.floats.push({ x: target.x, y: target.y - 40, text: '🛡️ 쉴드가 막았다!', color: '#9fe3ff', size: 18, life: 1.2, max: 1.2 });
          this.host.say(`🛡️ ${target.name}의 방어 쉴드가 눈폭탄을 막았다!`, { minGap: 0.4 });
        } else {
          target.spinT = 2.4;
          target.spinDir = pick([-1, 1]);
          target.boostT = 0;
          this.floats.push({ x: target.x, y: target.y - 40, text: '❄️ 미끄럼!', color: '#9fe3ff', size: 20, life: 1.4, max: 1.4 });
          this.parts.burst(target.x, target.y, { n: 26, colors: ['#ffffff', '#9fe3ff', '#5fd8ff'], speed: [60, 260], life: [0.3, 0.7], size: [2, 5.5], drag: 1.6 });
          this.host.say(`🎁 ${k.name} '${def.name}' → ${target.name} 미끄러짐!`, { minGap: 0.35 });
        }
      }
      this.sfx.boost();
    } else if (key === 'shield') {
      k.shieldT = 6;
      this.floats.push({ x: k.x, y: k.y - 40, text: '🛡️ 방어 쉴드!', color: '#9fe3ff', size: 20, life: 1.2, max: 1.2 });
      this.host.say(`🎁 ${k.name} '${def.name}' 사용!`, { minGap: 0.35 });
    }
    this.sfx.deposit();
    this.parts.burst(k.x, k.y, { n: 14, colors: ['#ffe08a', '#ffffff', k.color], speed: [50, 210], life: [0.25, 0.5], size: [2, 5], drag: 2 });
  }

  _tryBoost(k) {
    if (this.phase !== 'play' || k.finished || this.ending) return;
    if (k.gauge < 100 || k.boostT > 0) return;
    k.gauge = 0;
    k.boostT = 2.3;
    k.speed = Math.max(k.speed, 380);
    this.sfx.boost();
    this._say(`🔥 ${k.name} 부스터 발사!!`, 0);
    this.parts.burst(k.x - Math.cos(k.angle) * 18, k.y - Math.sin(k.angle) * 18, {
      n: 14, colors: ['#ffd24d', '#ff8a3c', '#ff5540', '#ffffff'], speed: [70, 260],
      life: [0.22, 0.5], size: [2.5, 6], dir: k.angle + Math.PI, spread: 0.9, drag: 1.4,
    });
  }

  _say(text, minGap = 0.55) {
    this.host.say && this.host.say(text, { minGap });
  }

  _rescue(k, announce = true) {
    const i = k.idx;
    k.x = TRACK.PX[i]; k.y = TRACK.PY[i];
    k.angle = TRACK.ANG[i];
    k.speed = 85; k.boostT = 0; k.offT = 0; k.offRoad = false;
    k.drifting = false;
    this.parts.burst(k.x, k.y, { n: 16, colors: ['#ffffff', '#e3f3ff', k.color], speed: [40, 170], life: [0.25, 0.55], size: [2, 4.5] });
    if (announce) this._say(`🧯 ${k.name} 코스로 복귀!`, 0.8);
  }

  // ---------------- update ----------------
  update(dt) {
    dt = Math.min(dt, 0.05);
    this.t += dt;
    this.snow.update(dt);
    this.parts.update(dt);
    this.confetti.update(dt);
    this.shake = Math.max(0, this.shake - dt * 30);
    for (const p of PAD_POS) p.flash = Math.max(0, p.flash - dt * 3);
    for (let i = this.skids.length - 1; i >= 0; i--) {
      this.skids[i].life -= dt;
      if (this.skids[i].life <= 0) this.skids.splice(i, 1);
    }
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i]; f.life -= dt; f.y -= dt * 30;
      if (f.life <= 0) this.floats.splice(i, 1);
    }

    if (this.phase === 'countdown') {
      this.cd -= dt;
      const n = Math.ceil(this.cd);
      if (n !== this._lastCd && n > 0 && n <= 3) { this._lastCd = n; this.sfx.count(); }
      if (this.cd <= 0) {
        this.phase = 'play';
        this.goFlash = 0.9;
        this.sfx.go();
        this._say('🏎️ 서킷 카트 레이싱 시작! 2랩의 승부!', 0);
      }
      return;
    }
    if (this.goFlash > 0) this.goFlash -= dt;

    if (this.phase === 'play') {
      this.tPlay += dt;
      for (const k of this.karts) {
        k.flash = Math.max(0, k.flash - dt * 4);
        k.padCd = Math.max(0, k.padCd - dt);
        if (k.skillCd > 0) k.skillCd = Math.max(0, k.skillCd - dt);
        if (k.shieldT > 0) k.shieldT = Math.max(0, k.shieldT - dt);
        if (k.spinT > 0) k.spinT = Math.max(0, k.spinT - dt);
        if (k.finished || this.ending) {
          k.steer = 0;
          k.speed *= Math.exp(-1.1 * dt);
          if (k.bot) { /* noop */ }
        } else {
          if (k.isBot) this._botThink(k, dt);
          else k.steer = k.inputSteer;
          if (k.spinT > 0) { k.steer = k.spinDir * 0.55; }
          const absS = Math.abs(k.steer);
          const maxS = (k.boostT > 0 ? 432 : 294) * (k.isBot && !k.finished ? k.bot.speedMul : 1) * (k.spinT > 0 ? 0.45 : 1);
          const targetMax = maxS * (1 - 0.24 * absS);
          if (k.speed < targetMax) k.speed += (k.boostT > 0 ? 640 : 310) * dt;
          else k.speed += (targetMax - k.speed) * Math.min(1, dt * 6.5);
          if (k.offRoad) k.speed *= Math.exp(-1.9 * dt);
          k.speed = clamp(k.speed, 0, 470);
          const turnRate = 3.3 * (0.42 + 0.58 * clamp(k.speed / 294, 0, 1));
          k.drifting = absS > 0.15 && k.speed > 160;
          k.angle += k.steer * turnRate * (k.drifting ? 1.13 : 1) * dt;
          if (k.boostT > 0) k.boostT -= dt;
          if (k.drifting) {
            k.gauge = Math.min(100, k.gauge + 18 * dt);
            k.skidT -= dt;
            if (k.skidT <= 0) {
              k.skidT = 0.045;
              for (const sgn of [-1, 1]) {
                this.skids.push({
                  x: k.x + Math.cos(k.angle + Math.PI / 2) * 9 * sgn - Math.cos(k.angle) * 12,
                  y: k.y + Math.sin(k.angle + Math.PI / 2) * 9 * sgn - Math.sin(k.angle) * 12,
                  angle: k.angle, life: 0.9, max: 0.9,
                });
              }
            }
          }
          k.x += Math.cos(k.angle) * k.speed * dt;
          k.y += Math.sin(k.angle) * k.speed * dt;

          // 트랙 밖 / 경계 이탈
          if (k.x < 22 || k.x > PW - 22 || k.y < 18 || k.y > CH - 18) this._rescue(k);

          // 부스터 패드
          if (k.padCd <= 0 && !k.offRoad) {
            for (const pad of PAD_POS) {
              if (Math.hypot(k.x - pad.x, k.y - pad.y) < 34) {
                k.padCd = 0.95;
                k.boostT = Math.max(k.boostT, 1.15);
                k.gauge = Math.min(100, k.gauge + 32);
                k.speed = Math.max(k.speed, 372);
                pad.flash = 1;
                this.sfx.pad();
                this.parts.burst(k.x, k.y, { n: 10, colors: ['#5fd8ff', '#ffffff', '#ffe08a'], speed: [60, 240], life: [0.2, 0.45], size: [2, 4.5], dir: k.angle + Math.PI, spread: 1.0 });
                break;
              }
            }
          }
          if (k.boostT > 0 && Math.random() < dt * 34) {
            this.parts.burst(k.x - Math.cos(k.angle) * 16, k.y - Math.sin(k.angle) * 16, {
              n: 1, colors: ['#ffd24d', '#ff8a3c', '#ff5540', '#fff3c4'], speed: [50, 160], life: [0.18, 0.4], size: [2, 4.5],
              dir: k.angle + Math.PI, spread: 0.7, drag: 2,
            });
          }
          if (k.offRoad && Math.random() < dt * 20) {
            this.parts.burst(k.x, k.y + 10, { n: 1, colors: ['#ffffff', '#cfe4fb'], speed: [20, 80], life: [0.2, 0.45], size: [1.5, 3.5], gravity: 30 });
          }
        }

        // 트랙 진행(가장 가까운 샘플) 추적
        this._trackKart(k, dt);
        // 오프로드 지속 → 구조
        if (!k.finished && !this.ending) {
          if (k.offRoad) { k.offT += dt; if (k.offT > 1.15) this._rescue(k); }
          else k.offT = 0;
        }
      }

      // 카트끼리 가벼운 충돌
      for (let i = 0; i < this.karts.length; i++) {
        for (let j = i + 1; j < this.karts.length; j++) {
          const a = this.karts[i], b = this.karts[j];
          const dx = b.x - a.x, dy = b.y - a.y;
          const d = Math.hypot(dx, dy);
          if (d > 0.01 && d < 26) {
            const push = (26 - d) / 2;
            const nx = dx / d, ny = dy / d;
            a.x -= nx * push; a.y -= ny * push;
            b.x += nx * push; b.y += ny * push;
            a.speed *= 0.985; b.speed *= 0.985;
          }
        }
      }

      // 🎁 트랙 위 아이템 상자
      this.pickupT -= dt;
      if (this.pickups.length < 3 && this.pickupT <= 0) {
        this.pickupT = rand(5.5, 8.0);
        for (let tries = 0; tries < 12; tries++) {
          const i = 26 + Math.floor(Math.random() * (N - 60));
          let bad = false;
          for (const padI of PAD_IS) {
            const dd = Math.abs(padI - i);
            if (dd < 12 || dd > N - 12) { bad = true; break; }
          }
          if (!bad) {
            for (const pk of this.pickups) {
              const dd = Math.abs(pk.i - i);
              if (dd < 18 || dd > N - 18) { bad = true; break; }
            }
          }
          if (bad) continue;
          this.pickups.push({ i, x: TRACK.PX[i], y: TRACK.PY[i], life: 24 });
          break;
        }
      }
      for (let j = this.pickups.length - 1; j >= 0; j--) {
        const pk = this.pickups[j];
        pk.life -= dt;
        if (pk.life <= 0) { this.pickups.splice(j, 1); continue; }
        for (const k of this.karts) {
          if (k.item || k.finished) continue;
          if (Math.hypot(k.x - pk.x, k.y - pk.y) < 32) {
            const keys = Object.keys(RC_ITEMS);
            const key = keys[Math.floor(Math.random() * keys.length)];
            k.item = key;
            this.pickups.splice(j, 1);
            this.sfx.join();
            this.host.say(`🎁 ${k.name} '${RC_ITEMS[key].name}' 획득!`, { minGap: 0.35 });
            this.floats.push({ x: k.x, y: k.y - 44, text: `🎁 ${RC_ITEMS[key].name}`, color: '#ffe08a', size: 17, life: 1.2, max: 1.2 });
            this.parts.burst(pk.x, pk.y, { n: 14, colors: ['#ffe08a', '#ffffff', k.color], speed: [50, 210], life: [0.25, 0.55], size: [2, 5], drag: 2 });
            if (k.isBot) this._useItem(k);
            break;
          }
        }
      }

      // 선두 역전 중계
      const ranked = this.ranking();
      const lead = ranked[0];
      if (lead && lead.id !== this.leaderId) {
        if (this.leaderId !== null && this.tPlay > 1.2 && this.tPlay - this.lastLeadSay > 1.6) {
          this._say(`🔄 선두 역전! ${lead.name} 1위 탈환!`, 0);
          this.lastLeadSay = this.tPlay;
        }
        this.leaderId = lead.id;
      }

      // 종료 조건
      const allDone = this.karts.every((k) => k.finished);
      const timeout = this.tPlay >= MAX_TIME;
      const afterFirst = this.firstFinishT !== null && this.tPlay >= this.firstFinishT + 8.0;
      if (!this.ending && (allDone || timeout || afterFirst)) this._endRace();
    }

    if (this.finishDelay > 0) {
      this.finishDelay -= dt;
      if (this.finishDelay <= 0 && !this.done) {
        this.done = true;
        this.result = this._buildResult();
        this.sfx.win();
      }
    }
  }

  _trackKart(k, dt) {
    let best = k.idx, bd = Infinity;
    for (let o = -24; o <= 24; o++) {
      const i = (k.idx + o + N) % N;
      const dx = TRACK.PX[i] - k.x, dy = TRACK.PY[i] - k.y;
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = i; }
    }
    const prevFrac = k.lastFrac;
    const frac = best / N;
    k.idx = best;
    const centerDist = Math.sqrt(bd);
    k.offRoad = centerDist > HW - 2;

    // 체크포인트 (앞으로 1/4, 1/2, 3/4 통과)
    if (prevFrac < 0.25 && frac >= 0.25 && frac < 0.5) k.cp = Math.max(k.cp, 1);
    else if (prevFrac < 0.5 && frac >= 0.5 && frac < 0.75) k.cp = Math.max(k.cp, 2);
    else if (prevFrac < 0.75 && frac >= 0.75 && frac < 0.99) k.cp = Math.max(k.cp, 3);

    // 결승선 통과 (0.85 → 0.15 로 앞으로 랩)
    if (prevFrac > 0.8 && frac < 0.2) {
      if (k.cp >= 3 && !k.finished) {
        k.lap++;
        k.cp = 0;
        const lapT = this.tPlay - k.lapStartT;
        k.lapStartT = this.tPlay;
        k.lastLapT = lapT;
        if (!k.bestLap || lapT < k.bestLap) k.bestLap = lapT;
        if (k.lap >= TOTAL_LAPS) {
          k.finished = true;
          k.finishTime = this.tPlay;
          k.finishRank = ++this.finishCount;
          if (this.firstFinishT === null) this.firstFinishT = this.tPlay;
          this.sfx.lap();
          this.confetti.burst(50);
          this._say(`🏆 ${k.name} 결승선 통과! ${k.finishRank}위 (${k.finishTime.toFixed(2)}초)`, 0);
          this.floats.push({ x: k.x, y: k.y - 40, text: `🏁 ${k.finishRank}위!`, color: '#ffe08a', size: 20, life: 1.4, max: 1.4 });
        } else {
          this.sfx.lap();
          this._say(`🏁 ${k.name} ${k.lap}랩 완료! (${lapT.toFixed(1)}초)`, 0.7);
          if (k.lap === TOTAL_LAPS - 1 && this.tPlay - this.lastLapSay > 2) {
            this.lastLapSay = this.tPlay;
            this._say('🔥 마지막 랩! 결승선까지 달려라!', 0);
          }
        }
      } else if (k.cp < 3) {
        // 앞으로 안 돌고 건너뛴 경우(역주행 등) → 체크포인트 리셋
        k.cp = 0;
      }
    } else if (prevFrac < 0.2 && frac > 0.8) {
      // 뒤로 지나감 → 랩 취소
      if (k.lap > 0 && !k.finished) k.lap--;
      k.cp = 0;
    }
    k.lastFrac = frac;
  }

  _botThink(k, dt) {
    const b = k.bot;
    const speedK = clamp(k.speed / 294, 0, 1);
    const la = Math.round(12 + speedK * 10);
    const ti = (k.idx + la) % N;
    // 가끔 약간의 실수(코스를 넓게) — 봇마다 개성
    b.mistakeT -= dt;
    if (b.mistakeT <= 0) { b.mistakeT = rand(5, 10); b.wob = rand(TAU); }
    const off = b.offset + Math.sin(this.tPlay * 0.8 + b.wob) * 6;
    const tx = TRACK.PX[ti] + TRACK.NX[ti] * off;
    const ty = TRACK.PY[ti] + TRACK.NY[ti] * off;
    const want = Math.atan2(ty - k.y, tx - k.x);
    const diff = angDiff(want, k.angle);
    k.steer = clamp(diff * 2.5, -1, 1);
    // 부스터: 게이지 100 & 코너가 완만할 때
    if (k.gauge >= 100 && k.boostT <= 0) {
      b.boostDelay -= dt;
      if (b.boostDelay <= 0 && Math.abs(diff) < 0.4) {
        this._tryBoost(k);
        b.boostDelay = rand(0.2, 0.8);
      }
    }
    // 스킬: 직선에서 드리프트 부스트
    if (k.skillCd <= 0 && k.boostT <= 0 && Math.abs(diff) < 0.32 && Math.random() < dt * 0.9) {
      this._useSkill(k);
    }
  }

  _endRace() {
    if (this.ending) return;
    this.ending = true;
    const rest = this.karts.filter((k) => !k.finished).sort((a, b) => {
      const pa = a.lap + a.lastFrac, pb = b.lap + b.lastFrac;
      return pb - pa;
    });
    for (const k of rest) { k.finishRank = ++this.finishCount; }
    this.finishDelay = 2.4;
  }

  ranking() {
    return this.karts.slice().sort((a, b) => {
      if (a.finished && b.finished) return a.finishRank - b.finishRank;
      if (a.finished) return -1;
      if (b.finished) return 1;
      const pa = a.lap + a.lastFrac, pb = b.lap + b.lastFrac;
      return pb - pa;
    });
  }

  getStateFor(pid) {
    const k = this.byId.get(pid);
    if (!k) return null;
    const rk = this.ranking().findIndex((x) => x.id === pid) + 1;
    return {
      g: 'racing',
      phase: this.phase,
      cd: this.phase === 'countdown' ? Math.max(0, this.cd) : 0,
      go: this.goFlash > 0 ? 1 : 0,
      timer: Math.max(0, MAX_TIME - this.tPlay),
      speed: Math.round(k.speed),
      speedPct: clamp(k.speed / 432, 0, 1),
      lap: Math.min(TOTAL_LAPS, k.lap + 1),
      lapsDone: k.lap,
      totalLaps: TOTAL_LAPS,
      frac: k.lastFrac,
      rank: rk,
      total: this.karts.length,
      gauge: Math.round(k.gauge),
      boostReady: k.gauge >= 100 && k.boostT <= 0 && !k.finished,
      boosted: k.boostT > 0,
      drift: k.drifting,
      off: k.offRoad,
      finished: k.finished,
      place: k.finishRank || 0,
      ending: !!this.ending,
      skillCd: Math.ceil(k.skillCd), skillMax: this.skillMax, skillReady: k.skillCd <= 0 && !k.finished && !this.ending,
      skillName: RC_SKILL.name, skillIco: RC_SKILL.ico,
      item: k.item || '', itemName: k.item ? RC_ITEMS[k.item].name : '', itemIco: k.item ? RC_ITEMS[k.item].ico : '',
      shield: k.shieldT > 0, spin: k.spinT > 0,
    };
  }

  _buildResult() {
    const ranked = this.ranking();
    const rows = ranked.map((k, i) => ({
      rank: i + 1, playerId: k.id, name: k.name, color: k.color,
      value: k.finished && k.finishTime > 0
        ? `${k.finishTime.toFixed(2)}초${k.bestLap ? ` · 베스트랩 ${k.bestLap.toFixed(1)}초` : ''}`
        : `DNF · ${k.lap}랩 ${Math.round(k.lastFrac * 100)}%`,
    }));
    const w = ranked[0];
    return {
      kicker: '🏎️ 서킷 카트 레이싱 · 2랩',
      title: '체커 플래그!',
      winner: w ? `🏆 ${w.name} 우승!` : '',
      winnerId: w ? w.id : null,
      rows,
    };
  }

  // ---------------- spectator ----------------
  getSpectateInit() {
    const pts = [];
    for (let i = 0; i < N; i += 4) pts.push([Math.round(TRACK.PX[i]), Math.round(TRACK.PY[i])]);
    return {
      g: 'racing', PW, CH, tw: TW, laps: TOTAL_LAPS,
      track: pts,
      start: { x: TRACK.PX[START_I], y: TRACK.PY[START_I], ang: TRACK.ANG[START_I] },
      pads: PAD_POS.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y), ang: p.ang })),
      karts: this.karts.map((k) => ({ id: k.id, name: k.name, color: k.color })),
    };
  }

  getSnapshot() {
    return {
      g: 'racing', phase: this.phase, cd: Math.max(0, this.cd), timer: Math.max(0, MAX_TIME - this.tPlay),
      ending: this.ending,
      karts: this.karts.map((k) => ({
        id: k.id, x: Math.round(k.x), y: Math.round(k.y), a: Math.round(k.angle * 100) / 100,
        lap: k.lap, frac: Math.round(k.lastFrac * 100) / 100, fin: k.finished ? 1 : 0, fr: k.finishRank,
        boost: k.boostT > 0 ? 1 : 0, sp: Math.round(k.speed),
      })),
      rows: this.ranking().map((k, i) => ({
        r: i + 1, id: k.id, name: k.name, color: k.color,
        v: k.finished && k.finishTime > 0 ? `${k.finishTime.toFixed(1)}초` : `${Math.min(k.lap + 1, TOTAL_LAPS)}랩 ${Math.round(k.lastFrac * 100)}%`,
        b: clamp((k.lap + k.lastFrac) / TOTAL_LAPS, 0, 1),
      })),
    };
  }

  // ---------------- render ----------------
  render(ctx, time) {
    ctx.save();
    if (this.shake > 0.2) ctx.translate(rand(-1, 1) * this.shake, rand(-1, 1) * this.shake);

    // 배경: 겨울밤 설원
    drawNightSky(ctx, PW, CH, '#07122c', '#0f2858', '#173b74');
    drawStars(ctx, PW, 330, time);
    drawMountains(ctx, PW, 290, '#152a54', '#dcebfd');
    // 설원 바닥
    const snowG = ctx.createLinearGradient(0, 250, 0, CH);
    snowG.addColorStop(0, '#dcecfc');
    snowG.addColorStop(1, '#b9d7f2');
    rr(ctx, 0, 250, PW, CH - 250, 0);
    ctx.fillStyle = snowG;
    ctx.fill();
    // 눈결 반짝임
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    for (let i = 0; i < 60; i++) {
      const sx = (i * 149.3) % PW, sy = 260 + ((i * 97.7) % 450);
      ctx.globalAlpha = 0.25 + 0.35 * Math.abs(Math.sin(time * 1.4 + i));
      ctx.beginPath(); ctx.arc(sx, sy, 1.6, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // 가장자리 소나무
    for (const [px, py, s] of [[30, 690, 1.05], [950, 692, 1.1], [34, 300, 0.8], [946, 320, 0.78], [488, 694, 0.85], [900, 60, 0.75], [80, 70, 0.7]]) {
      drawPine(ctx, px, py, s);
    }

    // ---- 트랙 그리기 ----
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(TRACK.PX[0], TRACK.PY[0]);
      for (let i = 1; i < N; i++) ctx.lineTo(TRACK.PX[i], TRACK.PY[i]);
      ctx.closePath();
    };
    // 바깥 눈둑 그림자 / 눈둑
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    path();
    ctx.lineWidth = TW + 30;
    ctx.strokeStyle = 'rgba(40, 75, 125, 0.25)';
    ctx.save(); ctx.translate(0, 8); ctx.stroke(); ctx.restore();
    path();
    ctx.lineWidth = TW + 22;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    // 노면
    path();
    ctx.lineWidth = TW;
    ctx.strokeStyle = '#2a3350';
    ctx.stroke();
    path();
    ctx.lineWidth = TW - 10;
    ctx.strokeStyle = '#323c5e';
    ctx.stroke();
    // 중앙 점선
    ctx.setLineDash([20, 26]);
    ctx.lineDashOffset = -time * 40;
    path();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // 연석 (빨강/흰색)
    const drawCurb = (side) => {
      const step = 5;
      for (let i = 0; i < N; i += step) {
        const j = (i + step) % N;
        const k = (i / step) % 2;
        const h0 = HW + 1, h1 = HW + 10;
        const a = [TRACK.PX[i] + side * TRACK.NX[i] * h0, TRACK.PY[i] + side * TRACK.NY[i] * h0];
        const b = [TRACK.PX[j] + side * TRACK.NX[j] * h0, TRACK.PY[j] + side * TRACK.NY[j] * h0];
        const c = [TRACK.PX[j] + side * TRACK.NX[j] * h1, TRACK.PY[j] + side * TRACK.NY[j] * h1];
        const d = [TRACK.PX[i] + side * TRACK.NX[i] * h1, TRACK.PY[i] + side * TRACK.NY[i] * h1];
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(d[0], d[1]);
        ctx.closePath();
        ctx.fillStyle = k === 0 ? '#ff5568' : '#f4f8ff';
        ctx.fill();
      }
    };
    drawCurb(1); drawCurb(-1);

    // 결승선 체커
    ctx.save();
    ctx.translate(TRACK.PX[START_I], TRACK.PY[START_I]);
    ctx.rotate(TRACK.ANG[START_I]);
    const cells = 8, cell = (HW * 2) / cells;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < cells; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#101828';
        ctx.fillRect(-7 + r * 7, -HW + c * cell, 7, cell);
      }
    }
    ctx.restore();

    // 부스터 패드 (바닥 화살표)
    for (const pad of PAD_POS) {
      ctx.save();
      ctx.translate(pad.x, pad.y);
      ctx.rotate(pad.ang);
      const pulse = 0.6 + 0.4 * Math.sin(time * 6 + pad.i);
      ctx.shadowColor = '#5fd8ff';
      ctx.shadowBlur = 16 + pad.flash * 22;
      for (let k = 0; k < 3; k++) {
        const ox = -22 + k * 17 + ((time * 40) % 17);
        ctx.beginPath();
        ctx.moveTo(ox, -20);
        ctx.lineTo(ox + 12, 0);
        ctx.lineTo(ox, 20);
        ctx.lineTo(ox + 6, 20);
        ctx.lineTo(ox + 18, 0);
        ctx.lineTo(ox + 6, -20);
        ctx.closePath();
        ctx.globalAlpha = (0.45 + 0.5 * pulse) * (1 - k * 0.18);
        ctx.fillStyle = pad.flash > 0 ? '#ffe08a' : '#5fd8ff';
        ctx.fill();
      }
      ctx.restore();
    }

    // 🎁 아이템 상자
    for (const pk of this.pickups) drawPickup(ctx, pk.x, pk.y, time);

    // 스키드마크
    for (const s of this.skids) {
      const a = clamp(s.life / s.max, 0, 1);
      ctx.save();
      ctx.globalAlpha = a * 0.45;
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.fillStyle = '#0d1322';
      ctx.fillRect(-8, -1.8, 16, 3.6);
      ctx.restore();
    }

    // 카트들
    for (const k of this.karts) {
      const bob = Math.sin(time * 20 + k.idx) * (k.speed > 60 ? 0.6 : 0);
      ctx.save();
      // 그림자
      ctx.fillStyle = 'rgba(5, 10, 25, 0.35)';
      ctx.beginPath();
      ctx.ellipse(k.x + 2, k.y + 5, 17, 10, k.angle, 0, TAU);
      ctx.fill();
      ctx.translate(k.x, k.y + bob);
      ctx.rotate(k.angle);
      // 부스터 불꽃
      if (k.boostT > 0) {
        const fl = 20 + Math.sin(time * 40) * 6;
        const g = ctx.createLinearGradient(-14, 0, -14 - fl, 0);
        g.addColorStop(0, 'rgba(255, 224, 120, 0.95)');
        g.addColorStop(0.5, 'rgba(255, 130, 50, 0.8)');
        g.addColorStop(1, 'rgba(255, 60, 40, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-14, -7);
        ctx.lineTo(-14 - fl, 0);
        ctx.lineTo(-14, 7);
        ctx.closePath();
        ctx.fill();
      }
      // 바퀴 4개
      ctx.fillStyle = '#121722';
      for (const [wx, wy] of [[10, -11], [10, 11], [-10, -11], [-10, 11]]) {
        rr(ctx, wx - 5, wy - 3.2, 10, 6.4, 2.5);
        ctx.fill();
      }
      // 차체
      const cg = ctx.createLinearGradient(-16, -10, 16, 10);
      cg.addColorStop(0, shade(k.color, 0.35));
      cg.addColorStop(0.5, k.color);
      cg.addColorStop(1, shade(k.color, -0.3));
      rr(ctx, -16, -10, 32, 20, 7);
      ctx.fillStyle = cg;
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.stroke();
      // 앞코 / 스포일러
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      rr(ctx, 10, -7, 5, 14, 2.5); ctx.fill();
      ctx.fillStyle = '#101828';
      rr(ctx, -19, -10, 5, 20, 2); ctx.fill();
      // 드라이버 헬멧
      ctx.beginPath(); ctx.arc(-1, 0, 5.6, 0, TAU);
      ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.lineWidth = 1.6; ctx.strokeStyle = shade(k.color, -0.45); ctx.stroke();
      ctx.beginPath(); ctx.arc(1.2, 0, 2.4, 0, TAU); ctx.fillStyle = '#1b2744'; ctx.fill();
      ctx.restore();

      if (k.flash > 0) {
        ctx.save(); ctx.globalAlpha = k.flash * 0.6;
        ctx.beginPath(); ctx.arc(k.x, k.y, 24, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill();
        ctx.restore();
      }
      // 🛡️ 방어 쉴드
      if (k.shieldT > 0) {
        ctx.save();
        ctx.globalAlpha = 0.65 + 0.3 * Math.sin(time * 8);
        ctx.beginPath(); ctx.arc(k.x, k.y, 25, 0, TAU);
        ctx.fillStyle = 'rgba(140, 225, 255, 0.22)'; ctx.fill();
        ctx.strokeStyle = '#a8ecff'; ctx.lineWidth = 3.5; ctx.shadowColor = '#5fdcff'; ctx.shadowBlur = 12; ctx.stroke();
        ctx.restore();
      }
      // ❄️ 미끄럼 회전
      if (k.spinT > 0) {
        ctx.save();
        ctx.translate(k.x, k.y);
        ctx.rotate(time * 9 * k.spinDir);
        ctx.font = '18px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('❄️', 0, -26);
        ctx.restore();
      }
    }

    // 이름표 (번호 + 닉네임)
    const ranked = this.ranking();
    const rankOf = new Map(ranked.map((k, i) => [k.id, i + 1]));
    for (const k of this.karts) {
      const rk = rankOf.get(k.id);
      const ty = k.y - 26;
      ctx.save();
      ctx.font = `800 12px ${FONT}`;
      const label = `${rk}. ${k.name}`;
      const w = ctx.measureText(label).width + 20;
      rr(ctx, k.x - w / 2, ty - 10, w, 20, 10);
      ctx.fillStyle = rk === 1 ? 'rgba(255, 205, 80, 0.92)' : 'rgba(8, 14, 34, 0.78)';
      ctx.fill();
      ctx.strokeStyle = rgba(k.color, 0.95);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = rk === 1 ? '#2a1c00' : '#f2f8ff';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(label, k.x, ty + 1);
      ctx.restore();
    }

    // 파티클 + 플로팅
    this.parts.draw(ctx);
    for (const f of this.floats) {
      const a = clamp(f.life / f.max, 0, 1);
      txt(ctx, f.text, f.x, f.y, { size: f.size || 18, weight: 900, color: f.color, align: 'center', stroke: 'rgba(8,14,34,0.85)', strokeW: 5, alpha: a });
    }
    this.snow.draw(ctx);
    this.confetti.draw(ctx);

    // HUD
    drawTopHud(ctx, '서킷 카트 레이싱', '🏎️', {
      code: this.host.code, accent: '#ffb347',
      center: fmtTime(MAX_TIME - Math.min(MAX_TIME, this.tPlay)),
    });
    const lead = ranked[0];
    pill(ctx, `🏁 ${TOTAL_LAPS}랩 · 선두 ${lead ? Math.min(TOTAL_LAPS, lead.lap + (lead.finished ? 1 : 0) === TOTAL_LAPS && lead.finished ? TOTAL_LAPS : lead.lap + 1) : 1}/${TOTAL_LAPS}랩`, PW - 18, 34, {
      bg: 'rgba(7,14,34,0.68)', color: '#ffe08a', size: 14.5, h: 32, padX: 14, border: 'rgba(255,210,100,0.45)', align: 'right',
    });
    txt(ctx, '◀ ▶ 핸들로 조향 · 🔥 게이지가 차면 부스터 · 바닥 화살표는 부스터 패드!', PW / 2, 66, {
      size: 13, weight: 700, color: 'rgba(215, 235, 255, 0.85)', align: 'center', stroke: 'rgba(8,14,34,0.65)', strokeW: 4,
    });

    // 사이드바
    const rows = ranked.map((k, i) => ({
      rank: i + 1, name: k.name, color: k.color,
      value: k.finished && k.finishTime > 0 ? `${k.finishTime.toFixed(1)}초` : `${Math.min(TOTAL_LAPS, k.lap + 1)}랩 ${Math.round(k.lastFrac * 100)}%`,
      bar: clamp((k.lap + k.lastFrac) / TOTAL_LAPS, 0, 1),
      highlight: i === 0,
    }));
    drawSidebar(ctx, '실시간 순위', rows, { accent: '#ffb347', icon: '🏁' });

    // 종료 직전 결승 안내
    if (this.ending && !this.done) {
      ctx.save();
      rr(ctx, PW / 2 - 190, 150, 380, 66, 20);
      ctx.fillStyle = 'rgba(8, 16, 38, 0.88)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 210, 100, 0.6)';
      ctx.lineWidth = 2;
      ctx.stroke();
      txt(ctx, `🏆 ${lead ? lead.name : ''} 우승!`, PW / 2, 183, { size: 30, weight: 900, family: HEAVY, color: '#ffe08a', align: 'center' });
      ctx.restore();
    }

    if (this.phase === 'countdown') {
      drawCountdown(ctx, this.cd, { cx: PW / 2, cy: 370, label: '🏎️ 서킷 카트 레이싱 · 2랩' });
    } else if (this.goFlash > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(this.goFlash / 0.9, 0, 1);
      txt(ctx, 'GO!', PW / 2, 370, { size: 180, weight: 900, family: HEAVY, color: '#8dffcf', align: 'center', stroke: 'rgba(8,16,40,0.85)', strokeW: 14, shadow: true });
      ctx.restore();
    }

    ctx.restore();
  }
}
