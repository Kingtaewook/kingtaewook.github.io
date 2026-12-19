// ============================================================
// 2. ⛄ 눈사람 만들기 배틀 (Snowman Builder)
//    설원을 굴려 눈을 모으고(0→100%) 내 조립대에서 쌓아 3단 눈사람 완성!
//    제한시간 60초 · 먼저 완성하면 즉시 우승 · 시간 종료 시 완성도 점수 순위
// ============================================================
import { clamp, rand, pick, dist, norm, TAU, rgba, lerp, fmtTime } from '../util.js';
import {
  CW, CH, PW, FONT, DISPLAY, HEAVY, rr, txt, pill, drawChar, drawSnowman, drawPickup,
  drawNightSky, drawStars, drawMountains, SnowFall, Particles, Confetti, drawTopHud, drawSidebar, drawCountdown,
} from './common.js';

const SM_ITEMS = {
  giant: { ico: '⛄', name: '대왕 눈덩이' },
  shield: { ico: '🧊', name: '얼음 무적 방패' },
  storm: { ico: '🌪️', name: '눈폭풍 가속' },
};
const SM_SKILL = { ico: '💨', name: '눈보라 대시' };

const FX = 30, FY = 56, FW = 920, FH = 636;
const MAX_TIME = 60;
const ROLL_RATE = 44; // %/s
const PLAYER_R = 16;

const PAD_TOP_XS = [100, 256, 412, 568, 724, 880];
const PAD_TOP_Y = 154, PAD_BOT_Y = 624;
const PAD_ORDER = [
  [0, 'top'], [0, 'bot'], [5, 'top'], [5, 'bot'], [1, 'top'], [1, 'bot'],
  [4, 'top'], [4, 'bot'], [2, 'top'], [2, 'bot'], [3, 'top'], [3, 'bot'],
];
const PILE_POS = [
  [190, 266], [390, 262], [590, 269], [790, 264],
  [186, 386], [392, 390], [590, 384], [788, 390],
  [196, 504], [396, 508], [588, 502], [786, 506],
];

export default class SnowmanGame {
  constructor(host) {
    this.host = host;
    this.id = 'snowman';
    this.sfx = host.sfx;
    this.phase = 'countdown';
    this.cd = 3.4;
    this.goFlash = 0;
    this.t = 0;
    this.tPlay = 0;
    this.done = false;
    this.ending = false;
    this.finishDelay = 0;
    this.completedBy = null;
    this.completeOrder = [];
    this.result = null;
    this.snow = new SnowFall(50, PW, CH);
    this.parts = new Particles(500);
    this.floats = [];
    this.confetti = new Confetti();
    this.pickups = [];
    this.pickupT = 3.0;
    this.skillMax = 11;

    this.piles = PILE_POS.map(([x, y], i) => ({
      x: x + rand(-8, 8), y: y + rand(-8, 8), amt: 100, r: 38, drainT: 0, pulse: 0, ph: rand(TAU),
    }));

    this.ents = host.players.map((p, i) => {
      const slot = PAD_ORDER[i % PAD_ORDER.length];
      const pad = { x: PAD_TOP_XS[slot[0]], y: slot[1] === 'top' ? PAD_TOP_Y : PAD_BOT_Y, top: slot[1] === 'top' };
      const sy = pad.y + (pad.top ? 46 : -46);
      const e = {
        id: p.id, name: p.name, color: p.color, isBot: !!p.isBot,
        pad, x: pad.x, y: sy, angle: pad.top ? Math.PI / 2 : -Math.PI / 2,
        mx: 0, my: 0, dvx: 0, dvy: 0,
        carry: 0, tier: 0, tierProg: 0, dashCd: 0, actionLock: 0,
        flash: 0, bob: rand(TAU), sprayT: 0, complete: false, finishRank: 0,
        skillCd: 0, item: null, stormT: 0, dashFreeT: 0,
        bot: p.isBot ? {
          goingPad: false, rollingPile: null, orbitA: 0, orbitDir: pick([-1, 1]),
          goal: rand(72, 96), speedMul: rand(0.86, 1.0), rollSkill: rand(0.78, 1.0), think: rand(0, 0.3), lastPile: -1,
        } : null,
      };
      return e;
    });
    this.byId = new Map(this.ents.map((e) => [e.id, e]));
    this._lastCd = 4;
  }

  total(e) { return e.tier * 100 + e.tierProg; }
  pct(e) { return clamp(this.total(e) / 3, 0, 100); }

  input(pid, msg) {
    const e = this.byId.get(pid);
    if (!e || this.phase !== 'play' || this.ending) return;
    if (msg.t === 'move') {
      const x = Number(msg.x) || 0, y = Number(msg.y) || 0;
      const l = Math.hypot(x, y);
      const k = l > 1 ? 1 / l : 1;
      e.mx = x * k; e.my = y * k;
    } else if (msg.t === 'action') {
      this._doAction(e);
    } else if (msg.t === 'skill') {
      this._useSkill(e);
    } else if (msg.t === 'item') {
      this._useItem(e);
    }
  }

  _useSkill(e) {
    if (this.phase !== 'play' || this.ending || e.complete || e.skillCd > 0 || e.actionLock > 0) return;
    e.skillCd = this.skillMax;
    let dx = Math.cos(e.angle), dy = Math.sin(e.angle);
    if (Math.hypot(e.mx, e.my) > 0.25) { const [nx, ny] = norm(e.mx, e.my); dx = nx; dy = ny; }
    e.dvx = dx * 920; e.dvy = dy * 920;
    e.actionLock = 0.12;
    e.angle = Math.atan2(dy, dx);
    this.sfx.dash();
    this.host.say(`⚡ ${e.name} '${SM_SKILL.name}' 발동!`, { minGap: 0.35 });
    this.parts.burst(e.x, e.y, {
      n: 22, colors: ['#ffffff', '#9fe3ff', '#5fd8ff', e.color], speed: [60, 280], life: [0.25, 0.55], size: [2, 5],
      dir: Math.atan2(-dy, -dx), spread: 1.2, drag: 2,
    });
  }

  _useItem(e) {
    if (this.phase !== 'play' || this.ending || !e.item) return;
    const key = e.item;
    e.item = null;
    const def = SM_ITEMS[key];
    if (key === 'giant') {
      e.carry = 100;
      this.floats.push({ x: e.x, y: e.y - 38, text: '⛄ 눈덩이 가득!', color: '#ffe08a', size: 20, life: 1.0, max: 1.0 });
    } else if (key === 'shield') {
      e.dashFreeT = 6;
      this.floats.push({ x: e.x, y: e.y - 38, text: '🧊 무한 대시!', color: '#9fe3ff', size: 20, life: 1.0, max: 1.0 });
    } else if (key === 'storm') {
      e.stormT = 6;
      this.floats.push({ x: e.x, y: e.y - 38, text: '🌪️ 눈폭풍!', color: '#bff1ff', size: 20, life: 1.0, max: 1.0 });
    }
    this.sfx.deposit();
    this.host.say(`🎁 ${e.name} '${def.name}' 사용!`, { minGap: 0.35 });
    this.parts.burst(e.x, e.y, { n: 14, colors: ['#ffe08a', '#ffffff', e.color], speed: [50, 210], life: [0.25, 0.5], size: [2, 5], drag: 2 });
  }

  _doAction(e) {
    if (this.phase !== 'play' || this.ending || e.actionLock > 0 || e.complete) return;
    const near = dist(e.x, e.y, e.pad.x, e.pad.y) < 66;
    if (near && e.carry >= 18) {
      // 쌓기!
      const dep = Math.round(e.carry);
      const beforeTier = e.tier;
      e.tierProg += e.carry;
      e.carry = 0;
      while (e.tierProg >= 100 && e.tier < 3) { e.tier++; e.tierProg -= 100; }
      if (e.tier >= 3) { e.tier = 3; e.tierProg = 0; }
      e.actionLock = 0.28;
      e.flash = 1;
      this.parts.burst(e.pad.x, e.pad.y - 16 - e.tier * 22, {
        n: 16, colors: ['#ffffff', '#d6efff', e.color, '#ffe08a'],
        speed: [50, 230], life: [0.3, 0.7], size: [2, 5], gravity: 260,
      });
      this.floats.push({ x: e.pad.x, y: e.pad.y - 66, text: `+${dep}`, color: '#bff1ff', size: 20, life: 0.9, max: 0.9 });
      if (e.tier > beforeTier && e.tier < 3) {
        this.sfx.deposit();
        this.floats.push({ x: e.pad.x, y: e.pad.y - 92, text: `${e.tier}단 완성!`, color: '#8dffcf', size: 22, life: 1.1, max: 1.1 });
      } else if (e.tier >= 3) {
        this._complete(e);
      } else {
        this.sfx.deposit();
      }
      if (e.isBot) { e.bot.goingPad = false; e.bot.rollingPile = null; e.bot.goal = rand(72, 96); }
    } else {
      // 대시
      if (e.dashCd > 0 && e.dashFreeT <= 0) return;
      let dx = Math.cos(e.angle), dy = Math.sin(e.angle);
      if (Math.hypot(e.mx, e.my) > 0.25) { const [nx, ny] = norm(e.mx, e.my); dx = nx; dy = ny; }
      e.dvx = dx * 560; e.dvy = dy * 560;
      if (e.dashFreeT <= 0) e.dashCd = 2.4;
      e.actionLock = 0.2;
      e.angle = Math.atan2(dy, dx);
      this.sfx.dash();
      this.parts.burst(e.x, e.y, {
        n: 12, colors: ['#ffffff', '#d6efff', '#9edcff'], speed: [40, 180], life: [0.2, 0.5], size: [1.5, 4],
        dir: Math.atan2(-dy, -dx), spread: 1.2, drag: 2.5,
      });
    }
  }

  _complete(e) {
    e.complete = true;
    e.finishRank = this.completeOrder.length + 1;
    this.completeOrder.push(e.id);
    this.floats.push({ x: e.pad.x, y: e.pad.y - 116, text: '⛄ 완성!!', color: '#ffe08a', size: 30, life: 1.6, max: 1.6 });
    this.parts.burst(e.pad.x, e.pad.y - 70, {
      n: 46, colors: ['#ffffff', '#ffe08a', e.color, '#8dffcf', '#5fd8ff'],
      speed: [80, 340], life: [0.5, 1.1], size: [2, 6], gravity: 140, drag: 1.2,
    });
    this.confetti.burst(70);
    this.sfx.complete();
    if (!this.ending) {
      this.ending = true;
      this.completedBy = e;
      this.finishDelay = 1.9;
    }
  }

  update(dt) {
    dt = Math.min(dt, 0.05);
    this.t += dt;
    this.snow.update(dt);
    this.parts.update(dt);
    this.confetti.update(dt);
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.life -= dt; f.y -= dt * 26;
      if (f.life <= 0) this.floats.splice(i, 1);
    }
    for (const pl of this.piles) pl.pulse = Math.max(0, pl.pulse - dt * 3);

    if (this.phase === 'countdown') {
      this.cd -= dt;
      const n = Math.ceil(this.cd);
      if (n !== this._lastCd && n > 0 && n <= 3) { this._lastCd = n; this.sfx.count(); }
      if (this.cd <= 0) {
        this.phase = 'play';
        this.goFlash = 0.9;
        this.sfx.go();
      }
      return;
    }
    if (this.goFlash > 0) this.goFlash -= dt;

    if (this.phase === 'play') {
      this.tPlay += dt;

      // 더미 재생성
      for (const pl of this.piles) {
        if (pl.drainT > 0) pl.drainT -= dt;
        else pl.amt = Math.min(100, pl.amt + 8 * dt);
      }

      for (const e of this.ents) {
        e.flash = Math.max(0, e.flash - dt * 3.5);
        e.actionLock -= dt;
        e.dashCd = Math.max(0, e.dashCd - dt);
        if (e.skillCd > 0) e.skillCd = Math.max(0, e.skillCd - dt);
        if (e.stormT > 0) e.stormT = Math.max(0, e.stormT - dt);
        if (e.dashFreeT > 0) e.dashFreeT = Math.max(0, e.dashFreeT - dt);
        if (e.isBot && this.phase === 'play') this._botThink(e, dt);
        if (this.ending || e.complete) { e.mx = 0; e.my = 0; }

        const mag = Math.min(1, Math.hypot(e.mx, e.my));
        const [nx, ny] = norm(e.mx, e.my);
        const speedMul = (e.isBot ? e.bot.speedMul : 1) * (e.stormT > 0 ? 1.38 : 1);
        const speed = 214 * (1 - 0.26 * (e.carry / 100)) * speedMul;
        const oldX = e.x, oldY = e.y;
        e.x += (nx * speed * mag + e.dvx) * dt;
        e.y += (ny * speed * mag + e.dvy) * dt;
        const df = Math.exp(-4.6 * dt);
        e.dvx *= df; e.dvy *= df;
        e.x = clamp(e.x, FX + 20, FX + FW - 20);
        e.y = clamp(e.y, FY + 20, FY + FH - 20);
        const moved = Math.hypot(e.x - oldX, e.y - oldY) / Math.max(dt, 0.0001);
        if (mag > 0.2) e.angle = Math.atan2(ny, nx);
        else if (Math.hypot(e.dvx, e.dvy) > 60) e.angle = Math.atan2(e.dvy, e.dvx);

        // 눈 굴리기: 움직이면서 눈 더미 위를 지나면 손에 든 눈덩이가 커진다
        if (!e.complete && e.carry < 100 && moved > 28) {
          for (const pl of this.piles) {
            if (pl.amt <= 1) continue;
            if (dist(e.x, e.y, pl.x, pl.y) < 46) {
              const rate = ROLL_RATE * (e.isBot ? e.bot.rollSkill : 1) * (e.stormT > 0 ? 1.5 : 1);
              const gain = Math.min(rate * dt, 100 - e.carry, pl.amt);
              e.carry += gain;
              pl.amt -= gain;
              pl.drainT = 0.35;
              pl.pulse = 1;
              e.sprayT -= dt;
              if (e.sprayT <= 0) {
                e.sprayT = 0.05;
                this.parts.burst(pl.x + rand(-16, 16), pl.y + rand(-10, 10), {
                  n: 2, colors: ['#ffffff', '#e3f3ff'], speed: [20, 90], life: [0.2, 0.45], size: [1.5, 3.5],
                  dir: e.angle + Math.PI, spread: 1.6,
                });
              }
              if (e.carry >= 100 && e.carryOldShown !== true) {
                this.floats.push({ x: e.x, y: e.y - 34, text: '가득!', color: '#bff1ff', size: 17, life: 0.8, max: 0.8 });
                e.carryOldShown = true;
              }
              break;
            }
          }
        }
        if (e.carry < 90) e.carryOldShown = false;
      }

      // 🎁 아이템 상자 스폰 / 획득
      this.pickupT -= dt;
      if (this.pickups.length < 3 && this.pickupT <= 0) {
        this.pickupT = rand(6.5, 9.5);
        for (let tries = 0; tries < 10; tries++) {
          const px = rand(FX + 50, FX + FW - 50), py = rand(FY + 90, FY + FH - 60);
          let ok = true;
          for (const e of this.ents) if (dist(px, py, e.pad.x, e.pad.y) < 74) { ok = false; break; }
          if (!ok) continue;
          this.pickups.push({ x: px, y: py, life: 20 });
          break;
        }
      }
      for (let i = this.pickups.length - 1; i >= 0; i--) {
        const pk = this.pickups[i];
        pk.life -= dt;
        if (pk.life <= 0) { this.pickups.splice(i, 1); continue; }
        for (const e of this.ents) {
          if (e.complete || e.item) continue;
          if (dist(e.x, e.y, pk.x, pk.y) < 30) {
            const keys = Object.keys(SM_ITEMS);
            const key = keys[Math.floor(Math.random() * keys.length)];
            e.item = key;
            this.pickups.splice(i, 1);
            this.sfx.join();
            this.host.say(`🎁 ${e.name} '${SM_ITEMS[key].name}' 획득!`, { minGap: 0.35 });
            this.parts.burst(pk.x, pk.y, { n: 14, colors: ['#ffe08a', '#ffffff', e.color], speed: [50, 210], life: [0.25, 0.55], size: [2, 5], drag: 2 });
            if (e.isBot) this._useItem(e);
            break;
          }
        }
      }

      if (!this.ending && this.tPlay >= MAX_TIME) {
        this.ending = true;
        this.finishDelay = 1.7;
      }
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

  _botThink(e, dt) {
    const b = e.bot;
    if (this.ending) return;
    // 목표량 채웠거나 더미가 바닥나면 조립대로
    if (!b.goingPad) {
      if (e.carry >= b.goal) b.goingPad = true;
      else if (b.rollingPile !== null && this.piles[b.rollingPile].amt < 4) { b.rollingPile = null; b.think = 0; }
    }
    if (b.goingPad) {
      const dx = e.pad.x - e.x, dy = e.pad.y - e.y;
      const d = Math.hypot(dx, dy);
      if (d < 14) {
        e.mx = 0; e.my = 0;
        if (e.carry >= 18) this._doAction(e);
        return;
      }
      e.mx = dx / d; e.my = dy / d;
      if (d > 150 && e.dashCd <= 0 && e.dashFreeT <= 0 && Math.random() < dt * 1.1) this._doAction(e);
      if (d > 170 && e.skillCd <= 0 && Math.random() < dt * 0.9) {
        e.mx = dx / d; e.my = dy / d;
        this._useSkill(e);
      }
      return;
    }
    if (b.rollingPile === null) {
      b.think -= dt;
      if (b.think <= 0) {
        b.think = 0.25;
        let best = -1, bs = 1e9;
        for (let i = 0; i < this.piles.length; i++) {
          const pl = this.piles[i];
          if (pl.amt < 22) continue;
          const s = dist(e.x, e.y, pl.x, pl.y) - pl.amt * 1.0 + (i === b.lastPile ? 90 : 0);
          if (s < bs) { bs = s; best = i; }
        }
        if (best >= 0) {
          b.rollingPile = best; b.lastPile = best;
          b.orbitDir = pick([-1, 1]);
          b.orbitA = Math.atan2(e.y - this.piles[best].y, e.x - this.piles[best].x);
        }
      }
      if (b.rollingPile === null) { e.mx = 0; e.my = 0; }
      return;
    }
    const pl = this.piles[b.rollingPile];
    if (pl.amt < 4) { b.rollingPile = null; return; }
    const d = dist(e.x, e.y, pl.x, pl.y);
    if (d > 28) {
      const dx = pl.x - e.x, dy = pl.y - e.y;
      e.mx = dx / d; e.my = dy / d;
      if (d > 165 && e.dashCd <= 0 && Math.random() < dt * 0.9) this._doAction(e);
    } else {
      // 더미 위를 돌며 굴리기 (움직임 유지)
      b.orbitA += b.orbitDir * 3.6 * dt;
      const tx = pl.x + Math.cos(b.orbitA) * 17, ty = pl.y + Math.sin(b.orbitA) * 17;
      const [ux, uy] = norm(tx - e.x, ty - e.y);
      e.mx = ux; e.my = uy;
    }
  }

  ranking() {
    return this.ents.slice().sort((a, b) => {
      if (a.complete && b.complete) return a.finishRank - b.finishRank;
      if (a.complete) return -1;
      if (b.complete) return 1;
      return this.total(b) - this.total(a) || a.name.localeCompare(b.name);
    });
  }

  getStateFor(pid) {
    const e = this.byId.get(pid);
    if (!e) return null;
    const near = dist(e.x, e.y, e.pad.x, e.pad.y) < 66;
    const rk = this.ranking().findIndex((x) => x.id === pid) + 1;
    return {
      g: 'snowman',
      phase: this.phase,
      cd: this.phase === 'countdown' ? Math.max(0, this.cd) : 0,
      go: this.goFlash > 0 ? 1 : 0,
      timer: Math.max(0, MAX_TIME - this.tPlay),
      carry: Math.round(e.carry),
      tier: e.tier,
      tierProg: Math.round(e.tierProg),
      pct: Math.round(this.pct(e) * 10) / 10,
      near,
      action: near && e.carry >= 18 ? 'stack' : 'dash',
      dashReady: e.dashCd <= 0 ? 1 : 0,
      dashCd: clamp(e.dashCd / 2.4, 0, 1),
      rank: rk,
      total: this.ents.length,
      complete: e.complete,
      ending: this.ending,
      skillCd: Math.ceil(e.skillCd), skillMax: this.skillMax, skillReady: e.skillCd <= 0 && !e.complete && !this.ending,
      skillName: SM_SKILL.name, skillIco: SM_SKILL.ico,
      item: e.item || '', itemName: e.item ? SM_ITEMS[e.item].name : '', itemIco: e.item ? SM_ITEMS[e.item].ico : '',
      storm: e.stormT > 0, dashFree: e.dashFreeT > 0,
    };
  }

  // ---------------- spectator ----------------
  getSpectateInit() {
    return { g: 'snowman', W: PW, H: CH, field: { FX, FY, FW, FH } };
  }

  getSnapshot() {
    return {
      g: 'snowman', phase: this.phase, cd: Math.max(0, this.cd), timer: Math.max(0, MAX_TIME - this.tPlay),
      ending: this.ending, winner: this.completedBy ? this.completedBy.name : (this.ranking()[0] ? this.ranking()[0].name : ''),
      piles: this.piles.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y), a: Math.round(p.amt) })),
      ents: this.ents.map((e) => ({
        id: e.id, name: e.name, x: Math.round(e.x), y: Math.round(e.y), c: e.color,
        padX: e.pad.x, padY: e.pad.y, ti: e.tier, tp: Math.round(e.tierProg), ca: Math.round(e.carry), cp: e.complete ? 1 : 0,
      })),
      pickups: this.pickups.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })),
      rows: this.ranking().map((e, i) => ({
        r: i + 1, id: e.id, name: e.name, color: e.color,
        v: e.complete ? '⛄ 완성!' : `${Math.round(this.pct(e))}%`, b: this.pct(e) / 100,
      })),
    };
  }

  _buildResult() {
    const ranked = this.ranking();
    const rows = ranked.map((e, i) => ({
      rank: i + 1, playerId: e.id, name: e.name, color: e.color,
      value: e.complete ? `⛄ 3단 완성! (${i + 1}번째)` : `${Math.round(this.pct(e))}% · ${e.tier}단`,
    }));
    const w = ranked[0];
    let title = '완성도 1위!';
    if (w && w.complete) title = '3단 눈사람 완성!';
    return {
      kicker: '⛄ 눈사람 만들기 배틀',
      title,
      winner: w ? `🏆 ${w.name} 우승!` : '',
      winnerId: w ? w.id : null,
      rows,
    };
  }

  // ---------------- render ----------------
  render(ctx, time) {
    drawNightSky(ctx, PW, CH, '#081430', '#10275a', '#17386f');
    drawStars(ctx, PW, 380, time);
    drawMountains(ctx, PW, 240, '#152a54', '#dcebfd');

    // 반짝이는 전구 줄
    ctx.save();
    ctx.strokeStyle = 'rgba(160, 190, 230, 0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 34);
    ctx.quadraticCurveTo(PW / 2, 86, PW, 34);
    ctx.stroke();
    const bulbCols = ['#ffd24d', '#ff6b7d', '#5fd8ff', '#3ee6a8', '#b98cff', '#ffb347'];
    for (let i = 0; i <= 18; i++) {
      const tt = i / 18;
      const bx = PW * tt;
      const by = 34 + Math.sin(tt * Math.PI) * 52 * 1.0;
      const col = bulbCols[i % bulbCols.length];
      const glow = 0.6 + 0.4 * Math.sin(time * 3 + i * 1.3);
      ctx.save();
      ctx.globalAlpha = glow;
      ctx.shadowColor = col;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(bx, by + 7, 5, 0, TAU);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // 설원 필드
    rr(ctx, FX - 4, FY + 8, FW + 8, FH, 46);
    ctx.fillStyle = '#0b1b3c';
    ctx.fill();
    const g = ctx.createLinearGradient(0, FY, 0, FY + FH);
    g.addColorStop(0, '#f4faff');
    g.addColorStop(0.55, '#e0effe');
    g.addColorStop(1, '#c2dcf5');
    rr(ctx, FX, FY, FW, FH, 44);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    rr(ctx, FX, FY, FW, FH, 44);
    ctx.clip();
    // 은은한 눈언덕 결
    ctx.strokeStyle = 'rgba(150, 190, 235, 0.28)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const yy = FY + 120 + i * 95;
      ctx.beginPath();
      ctx.moveTo(FX, yy);
      ctx.bezierCurveTo(FX + 260, yy - 26, FX + 560, yy + 30, FX + FW, yy - 10);
      ctx.stroke();
    }
    ctx.restore();
    rr(ctx, FX, FY, FW, FH, 44);
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.stroke();
    rr(ctx, FX - 4, FY - 4, FW + 8, FH + 8, 46);
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(120, 170, 220, 0.5)';
    ctx.stroke();

    // 눈 더미 (포근한 눈더미 모양)
    for (const pl of this.piles) {
      const k = 0.45 + 0.55 * (pl.amt / 100);
      const R = pl.r * k;
      ctx.save();
      ctx.fillStyle = 'rgba(70, 110, 165, 0.16)';
      ctx.beginPath();
      ctx.ellipse(pl.x, pl.y + 12 * k, R * 1.16, R * 0.42, 0, 0, TAU);
      ctx.fill();
      if (pl.amt > 2) {
        const puff = (cx, cy, r, col) => {
          const g2 = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.4, r * 0.15, cx, cy, r * 1.05);
          g2.addColorStop(0, '#ffffff');
          g2.addColorStop(0.72, col || '#eef6ff');
          g2.addColorStop(1, '#c7def5');
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, TAU);
          ctx.fillStyle = g2;
          ctx.fill();
        };
        puff(pl.x - R * 0.46, pl.y + R * 0.22, R * 0.6, '#e6f1fd');
        puff(pl.x + R * 0.46, pl.y + R * 0.24, R * 0.56, '#e1eefc');
        puff(pl.x, pl.y + R * 0.06, R * 0.72, '#f3faff');
        puff(pl.x - R * 0.06, pl.y - R * 0.36, R * 0.5);
        // 반짝임
        for (let s2 = 0; s2 < 4; s2++) {
          const a = time * 0.8 + s2 * 1.7 + pl.ph;
          ctx.globalAlpha = 0.5 + 0.5 * Math.sin(time * 3 + s2 + pl.ph);
          txt(ctx, '✦', pl.x + Math.cos(a) * R * 0.55, pl.y - 2 + Math.sin(a * 1.3) * R * 0.32, { size: 9, color: '#8fd0ff', align: 'center' });
        }
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = 'rgba(150, 190, 230, 0.22)';
        ctx.beginPath();
        ctx.ellipse(pl.x, pl.y + 6, 26, 10, 0, 0, TAU);
        ctx.fill();
      }
      if (pl.pulse > 0) {
        ctx.globalAlpha = pl.pulse * 0.6;
        ctx.beginPath();
        ctx.arc(pl.x, pl.y, 46 + (1 - pl.pulse) * 22, 0, TAU);
        ctx.strokeStyle = '#5fd8ff';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }

    // 조립대 + 눈사람
    for (const e of this.ents) {
      const pad = e.pad;
      ctx.save();
      // 조립대 바닥 (2.5D 원판)
      ctx.fillStyle = 'rgba(50, 80, 130, 0.25)';
      ctx.beginPath();
      ctx.ellipse(pad.x, pad.y + 6, 52, 19, 0, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(pad.x, pad.y, 48, 17, 0, 0, TAU);
      ctx.fillStyle = '#8fb2d8';
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(pad.x, pad.y - 3, 46, 15, 0, 0, TAU);
      ctx.fillStyle = '#f3f9ff';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = e.color;
      ctx.stroke();
      // 완성 빛기둥
      if (e.complete) {
        const lg = ctx.createLinearGradient(0, pad.y - 130, 0, pad.y);
        lg.addColorStop(0, 'rgba(255, 224, 120, 0)');
        lg.addColorStop(1, 'rgba(255, 224, 120, 0.3)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(pad.x - 34, pad.y);
        ctx.lineTo(pad.x - 20, pad.y - 130);
        ctx.lineTo(pad.x + 20, pad.y - 130);
        ctx.lineTo(pad.x + 34, pad.y);
        ctx.closePath();
        ctx.fill();
      }
      drawSnowman(ctx, pad.x, pad.y - 4, 0.86, { tier: e.tier, tierProg: e.tierProg / 100, color: e.color });
      // 완성도 미니 바
      const bw = 82;
      rr(ctx, pad.x - bw / 2, pad.y + 20, bw, 5, 2.5);
      ctx.fillStyle = 'rgba(40, 70, 110, 0.35)';
      ctx.fill();
      rr(ctx, pad.x - bw / 2, pad.y + 20, Math.max(2, bw * this.pct(e) / 100), 5, 2.5);
      ctx.fillStyle = e.color;
      ctx.fill();
      // 이름 (캐릭터가 조립대 근처면 캐릭터 이름표와 겹치므로 생략)
      if (dist(e.x, e.y, pad.x, pad.y) > 74 || e.complete) {
        pill(ctx, `${e.name}`, pad.x, pad.y + (pad.top ? 40 : 38), {
          bg: e.complete ? 'rgba(255, 200, 80, 0.92)' : 'rgba(8,14,34,0.75)',
          color: e.complete ? '#3a2600' : '#eef5ff', size: 12.5, h: 22, padX: 10, border: rgba(e.color, 0.9),
        });
      }
      ctx.restore();
    }

    // 🎁 아이템 상자
    for (const pk of this.pickups) drawPickup(ctx, pk.x, pk.y, time);

    // 캐릭터 (y 정렬)
    const sorted = this.ents.slice().sort((a, b) => a.y - b.y);
    for (const e of sorted) {
      const bob = Math.sin(time * 6 + e.bob) * 1.2;
      const moving = Math.hypot(e.mx, e.my) > 0.2 || Math.hypot(e.dvx, e.dvy) > 50;
      // 대시 잔상
      const dv = Math.hypot(e.dvx, e.dvy);
      if (dv > 80) {
        ctx.save();
        ctx.globalAlpha = clamp(dv / 560, 0, 1) * 0.3;
        ctx.fillStyle = e.color;
        ctx.beginPath();
        ctx.ellipse(e.x - e.dvx * 0.035, e.y - e.dvy * 0.035 + 8, PLAYER_R * 0.9, PLAYER_R * 0.5, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      drawChar(ctx, e.x, e.y + bob, PLAYER_R, e.color, { flash: e.flash });

      // 굴리는 중 눈덩이 (손 앞쪽)
      if (e.carry > 1) {
        const side = e.angle + Math.PI * 0.62;
        const bx = e.x + Math.cos(side) * (PLAYER_R + 4);
        const by = e.y + bob + Math.sin(side) * (PLAYER_R + 4) + 4;
        const br = 5 + 13 * (e.carry / 100);
        const bg = ctx.createRadialGradient(bx - br * 0.3, by - br * 0.35, 1, bx, by, br * 1.1);
        bg.addColorStop(0, '#ffffff');
        bg.addColorStop(0.7, '#e9f4ff');
        bg.addColorStop(1, '#a9d3f5');
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, TAU);
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = e.carry >= 99 ? '#ffd24d' : 'rgba(90, 140, 200, 0.65)';
        ctx.stroke();
        // 탄력 밥그릇 표시 (원형 게이지)
        ctx.beginPath();
        ctx.arc(e.x, e.y + bob, PLAYER_R + 7, -Math.PI / 2, -Math.PI / 2 + TAU * (e.carry / 100));
        ctx.strokeStyle = e.carry >= 99 ? '#ffd24d' : 'rgba(95, 216, 255, 0.95)';
        ctx.lineWidth = 3.5;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
      this.parts.burst(e.x, e.y, {
        n: 12, colors: ['#ffffff', '#d6efff', '#9edcff'], speed: [40, 180], life: [0.2, 0.45], size: [1.8, 4.5],
        dir: e.angle + Math.PI, spread: 1.2, drag: 2.5,
      });
      if (e.stormT > 0) {
        ctx.save();
        ctx.globalAlpha = 0.7;
        for (let k = 0; k < 3; k++) {
          const a = time * 7 + k * 2.1;
          ctx.beginPath();
          ctx.arc(e.x + Math.cos(a) * 24, e.y + Math.sin(a) * 14, 3, 0, TAU);
          ctx.fillStyle = '#d6f4ff'; ctx.fill();
        }
        ctx.restore();
      }
      if (e.dashFreeT > 0) {
        ctx.save();
        ctx.globalAlpha = 0.6 + 0.3 * Math.sin(time * 8);
        ctx.beginPath();
        ctx.arc(e.x, e.y, PLAYER_R + 9, 0, TAU);
        ctx.fillStyle = 'rgba(140, 225, 255, 0.22)';
        ctx.fill();
        ctx.strokeStyle = '#a8ecff'; ctx.lineWidth = 3; ctx.stroke();
        ctx.restore();
      }
      // 이름표 (작게)
      pill(ctx, e.name, e.x, e.y - 30, { bg: 'rgba(8,14,34,0.62)', color: '#e8f2ff', size: 11, h: 19, padX: 8, border: rgba(e.color, 0.75) });

      // 조립대 근처 표시
      const near = dist(e.x, e.y, e.pad.x, e.pad.y) < 66;
      if (near && e.carry >= 18 && !e.complete && !this.ending) {
        ctx.save();
        ctx.globalAlpha = 0.65 + 0.35 * Math.sin(time * 9);
        ctx.setLineDash([7, 6]);
        ctx.lineDashOffset = -time * 26;
        ctx.beginPath();
        ctx.ellipse(e.pad.x, e.pad.y, 58, 24, 0, 0, TAU);
        ctx.strokeStyle = '#8dffcf';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();
        txt(ctx, '쌓기!', e.pad.x, e.pad.y - 104, { size: 16, weight: 900, color: '#8dffcf', align: 'center', stroke: 'rgba(8,20,30,0.8)', strokeW: 4 });
      }
    }

    this.parts.draw(ctx);
    for (const f of this.floats) {
      const a = clamp(f.life / f.max, 0, 1);
      txt(ctx, f.text, f.x, f.y, { size: f.size || 18, weight: 900, color: f.color, align: 'center', stroke: 'rgba(8,14,34,0.85)', strokeW: 5, alpha: a });
    }
    this.snow.draw(ctx);
    this.confetti.draw(ctx);

    // HUD
    drawTopHud(ctx, '눈사람 만들기 배틀', '⛄', {
      code: this.host.code, accent: '#a8e6ff',
      center: fmtTime(MAX_TIME - Math.min(MAX_TIME, this.tPlay)),
    });
    const leader = this.ranking()[0];
    if (leader) {
      pill(ctx, `👑 1위 ${leader.name} · ${Math.round(this.pct(leader))}%`, PW - 18, 34, {
        bg: 'rgba(7,14,34,0.68)', color: '#ffe08a', size: 14.5, h: 32, padX: 14, border: 'rgba(255, 210, 100, 0.45)', align: 'right',
      });
    }
    txt(ctx, '❄️ 눈밭을 굴려 눈을 모으고 → 내 조립대에서 [쌓기]! · 먼저 3단 완성하면 우승!', PW / 2, 704, {
      size: 13.5, weight: 700, color: 'rgba(205, 228, 255, 0.8)', align: 'center', alpha: 0,
    });

    // 순위표
    const ranked = this.ranking();
    const rows = ranked.map((e, i) => ({
      rank: i + 1, name: e.name, color: e.color,
      value: e.complete ? '⛄ 완성!' : `${Math.round(this.pct(e))}%`,
      bar: this.pct(e) / 100,
      highlight: i === 0,
    }));
    drawSidebar(ctx, '완성도 순위', rows, { accent: '#a8e6ff', icon: '⛄' });

    if (this.phase === 'countdown') {
      drawCountdown(ctx, this.cd, { cx: FX + FW / 2, cy: FY + FH / 2 - 20, label: '⛄ 눈사람 만들기 배틀' });
    } else if (this.goFlash > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(this.goFlash / 0.9, 0, 1);
      txt(ctx, 'GO!', FX + FW / 2, FY + FH / 2 - 20, { size: 170, weight: 900, family: HEAVY, color: '#8dffcf', align: 'center', stroke: 'rgba(8,16,40,0.85)', strokeW: 14, shadow: true });
      ctx.restore();
    }

    // 종료 배너
    if (this.ending) {
      const w = this.completedBy || ranked[0];
      const show = this.phase === 'done' || this.finishDelay > 0;
      if (show && w && !this.done) {
        ctx.save();
        ctx.fillStyle = 'rgba(6, 12, 30, 0.45)';
        rr(ctx, FX, FY, FW, FH, 44);
        ctx.fill();
        if (this.completedBy) {
          txt(ctx, '⛄', FX + FW / 2, FY + FH / 2 - 80, { size: 84, align: 'center' });
          txt(ctx, `${w.name} 3단 완성!`, FX + FW / 2, FY + FH / 2 + 20, { size: 54, weight: 900, family: HEAVY, color: '#ffe08a', align: 'center', stroke: 'rgba(8,14,34,0.9)', strokeW: 12, shadow: true });
          txt(ctx, '눈사람 장인 탄생!', FX + FW / 2, FY + FH / 2 + 76, { size: 22, weight: 800, color: '#d9ecff', align: 'center', stroke: 'rgba(8,14,34,0.8)', strokeW: 5 });
        } else {
          txt(ctx, '⏰ TIME UP!', FX + FW / 2, FY + FH / 2 - 70, { size: 40, weight: 900, family: HEAVY, color: '#ffd24d', align: 'center', stroke: 'rgba(8,16,40,0.85)', strokeW: 8 });
          txt(ctx, `${w.name} 우승!`, FX + FW / 2, FY + FH / 2 + 16, { size: 58, weight: 900, family: HEAVY, color: '#ffe08a', align: 'center', stroke: 'rgba(8,14,34,0.9)', strokeW: 12, shadow: true });
        }
        ctx.restore();
      }
    }
  }
}
