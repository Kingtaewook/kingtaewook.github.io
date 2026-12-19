// ============================================================
// 1. ❄️ 눈싸움 배틀로얄 (Snowball Arena)
//    조이스틱 이동 + 꾹 눌러 충전 → 떼면 발사 · 좁아지는 자기장 · 하트 3개
// ============================================================
import { clamp, rand, pick, dist, norm, TAU, rgba, lerp, fmtTime } from '../util.js';
import {
  CW, CH, PW, FONT, DISPLAY, HEAVY, rr, txt, pill, drawHeart, drawChar, drawPickup,
  drawPine, drawNightSky, drawStars, drawMountains, SnowFall, Particles, drawTopHud, drawSidebar, drawCountdown,
} from './common.js';

const SB_ITEMS = {
  giant: { ico: '⛄', name: '대왕 눈덩이' },
  shield: { ico: '🧊', name: '얼음 무적 방패' },
  storm: { ico: '🌪️', name: '눈폭풍 가속' },
};
const SB_SKILL = { ico: '💨', name: '눈보라 대시' };

const AX = 46, AY = 76, AW = 888, AH = 600; // 아레나 사각형
const ZX = AX + AW / 2, ZY = AY + AH / 2;
const MAX_TIME = 100;
const CHARGE_TIME = 1.35;
const PLAYER_R = 19;
const SPEED = 222;

export default class SnowballGame {
  constructor(host) {
    this.host = host;
    this.id = 'snowball';
    this.W = PW; this.H = CH;
    this.sfx = host.sfx;
    this.phase = 'countdown';
    this.cd = 3.4;
    this.goFlash = 0;
    this.t = 0;
    this.done = false;
    this.result = null;
    this.finishDelay = 0;
    this.winner = null;
    this.shake = 0;
    this.snow = new SnowFall(46, PW, CH);
    this.parts = new Particles(500);
    this.floats = [];
    this.balls = [];
    this.zoneR = 480;
    this.pickups = [];
    this.pickupT = 3.2;
    this.skillMax = 11;

    const players = host.players;
    const n = players.length;
    this.ents = players.map((p, i) => {
      const ang = (i / n) * TAU - Math.PI / 2;
      const rr0 = n > 1 ? 205 : 0;
      const e = {
        id: p.id, name: p.name, color: p.color, isBot: !!p.isBot,
        x: clamp(ZX + Math.cos(ang) * rr0 + rand(-18, 18), AX + 40, AX + AW - 40),
        y: clamp(ZY + Math.sin(ang) * rr0 + rand(-18, 18), AY + 40, AY + AH - 40),
        angle: ang + Math.PI, mx: 0, my: 0, kvx: 0, kvy: 0, mvx: 0, mvy: 0,
        hearts: 3, alive: true, place: null, elimT: 0,
        charging: false, charge: 0, stun: 0, flash: 0, invuln: 0, fireFlash: 0,
        hits: 0, kos: 0, outT: 0, out: false, bob: rand(TAU),
        skillCd: 0, item: null, shieldT: 0, stormT: 0, giant: false, dashT: 0, dashVx: 0, dashVy: 0,
        bot: p.isBot ? this._mkBot() : null,
      };
      return e;
    });
    this.byId = new Map(this.ents.map((e) => [e.id, e]));
    this._lastCd = 4;
  }

  _mkBot() {
    return {
      think: rand(0.1, 0.5), strafe: pick([-1, 1]), targetId: null,
      chargeGoal: 0.5, cd: rand(0.6, 1.6), skill: rand(0.82, 1.04), aimJit: rand(0, 1),
    };
  }

  // ---------------- input ----------------
  input(pid, msg) {
    const e = this.byId.get(pid);
    if (!e || !e.alive) return;
    if (msg.t === 'move') {
      const x = Number(msg.x) || 0, y = Number(msg.y) || 0;
      const l = Math.hypot(x, y);
      const k = l > 1 ? 1 / l : 1;
      e.mx = x * k; e.my = y * k;
      if (Math.hypot(e.mx, e.my) > 0.55) e.angle = Math.atan2(e.my, e.mx);
    } else if (msg.t === 'hold') {
      if (this.phase !== 'play') return;
      if (msg.on) this.startCharge(e);
      else this.releaseCharge(e);
    } else if (msg.t === 'skill') this._useSkill(e);
    else if (msg.t === 'item') this._useItem(e);
  }

  _useSkill(e) {
    if (this.phase !== 'play' || !e.alive || e.skillCd > 0 || e.stun > 0) return;
    e.skillCd = this.skillMax;
    let [ax, ay] = norm(e.mx, e.my);
    if (Math.hypot(e.mx, e.my) < 0.2) { ax = Math.cos(e.angle); ay = Math.sin(e.angle); }
    e.dashT = 0.36; e.dashVx = ax * 880; e.dashVy = ay * 880;
    e.invuln = Math.max(e.invuln, 0.4);
    if (e.charging) { e.charging = false; e.charge = 0; }
    this.sfx.dash();
    this.host.say(`⚡ ${e.name} '${SB_SKILL.name}' 발동!`, { minGap: 0.35 });
    this.parts.burst(e.x, e.y, { n: 18, colors: ['#ffffff', '#9fe3ff', '#5fd8ff'], speed: [60, 280], life: [0.25, 0.55], size: [2, 5], dir: Math.atan2(-ay, -ax), spread: 1.2, drag: 2 });
  }

  _useItem(e) {
    if (this.phase !== 'play' || !e.alive || !e.item) return;
    const key = e.item;
    e.item = null;
    const def = SB_ITEMS[key];
    if (key === 'giant') { e.giant = true; this._float(e.x, e.y - 38, '⛄ 대왕 눈덩이!', '#ffe08a'); }
    else if (key === 'shield') { e.shieldT = 5; this._float(e.x, e.y - 38, '🧊 무적 방패!', '#9fe3ff'); }
    else if (key === 'storm') { e.stormT = 5; this._float(e.x, e.y - 38, '🌪️ 눈폭풍!', '#bff1ff'); }
    this.sfx.deposit();
    this.host.say(`🎁 ${e.name} '${def.name}' 사용!`, { minGap: 0.35 });
    this.parts.burst(e.x, e.y, { n: 14, colors: ['#ffe08a', '#ffffff', e.color], speed: [50, 210], life: [0.25, 0.5], size: [2, 5], drag: 2 });
  }

  startCharge(e) {
    if (!e.alive || e.stun > 0 || e.charging || this.phase !== 'play') return;
    e.charging = true;
    e.charge = 0;
  }

  releaseCharge(e, aim = null) {
    if (!e.charging) return;
    let power = e.charge;
    e.charging = false;
    e.charge = 0;
    if (power < 0.12 || !e.alive) return;
    if (aim !== null && aim !== undefined) e.angle = aim;
    const big = e.giant;
    if (big) e.giant = false;
    if (big) power = Math.max(power, 1);
    const speed = 340 + 340 * power;
    const r = big ? 27 : 7 + 12 * power;
    const ox = Math.cos(e.angle), oy = Math.sin(e.angle);
    this.balls.push({
      x: e.x + ox * (PLAYER_R + r * 0.5), y: e.y + oy * (PLAYER_R + r * 0.5),
      vx: ox * speed, vy: oy * speed, r, power, owner: e.id, dmg: big ? 2 : 1,
      life: big ? 0.82 : 0.42 + 0.5 * power, trail: [], spin: rand(TAU),
    });
    e.fireFlash = 0.22;
    this.sfx.fire(power);
    this.parts.burst(e.x + ox * 24, e.y + oy * 24, {
      n: 4 + Math.round(6 * power), colors: ['#ffffff', '#d6efff', '#9edcff'],
      speed: [50, 190], life: [0.14, 0.34], size: [1.5, 4], dir: e.angle, spread: 1.1,
    });
  }

  // ---------------- update ----------------
  update(dt) {
    dt = Math.min(dt, 0.05);
    this.t += dt;
    this.snow.update(dt);
    this.parts.update(dt);
    this.shake = Math.max(0, this.shake - dt * 40);

    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.life -= dt; f.y -= dt * 34;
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
      }
      return;
    }

    if (this.goFlash > 0) this.goFlash -= dt;

    if (this.phase === 'play') {
      this.tPlay = (this.tPlay || 0) + dt;
      // 자기장 반지름
      const tp = this.tPlay;
      this.zoneR = tp < 70 ? lerp(480, 78, clamp(tp / 70, 0, 1)) : Math.max(38, 78 - (tp - 70) * 1.05);

      for (const e of this.ents) {
        if (!e.alive) { e.elimT += dt; continue; }
        e.flash = Math.max(0, e.flash - dt * 3.5);
        e.fireFlash = Math.max(0, e.fireFlash - dt);
        if (e.invuln > 0) e.invuln -= dt;
        if (e.skillCd > 0) e.skillCd = Math.max(0, e.skillCd - dt);
        if (e.shieldT > 0) e.shieldT = Math.max(0, e.shieldT - dt);
        if (e.stormT > 0) e.stormT = Math.max(0, e.stormT - dt);

        if (e.isBot) this._botThink(e, dt);
        if (e.stun > 0) { e.stun -= dt; e.mx = 0; e.my = 0; }

        // 이동
        const sp = SPEED * (e.charging ? 0.76 : 1) * (e.stun > 0 ? 0 : 1) * (e.stormT > 0 ? 1.45 : 1);
        const [nx, ny] = norm(e.mx, e.my);
        e.mvx = nx * sp * Math.min(1, Math.hypot(e.mx, e.my));
        e.mvy = ny * sp * Math.min(1, Math.hypot(e.mx, e.my));
        let ddx = 0, ddy = 0;
        if (e.dashT > 0) {
          e.dashT -= dt;
          ddx = e.dashVx; ddy = e.dashVy;
          const df = Math.exp(-3.2 * dt);
          e.dashVx *= df; e.dashVy *= df;
          if (Math.random() < dt * 60) {
            this.parts.burst(e.x, e.y, { n: 1, colors: ['#ffffff', '#9fe3ff'], speed: [10, 40], life: [0.15, 0.3], size: [2, 4] });
          }
        }
        e.x = clamp(e.x + (e.mvx + e.kvx + ddx) * dt, AX + PLAYER_R + 6, AX + AW - PLAYER_R - 6);
        e.y = clamp(e.y + (e.mvy + e.kvy + ddy) * dt, AY + PLAYER_R + 6, AY + AH - PLAYER_R - 6);
        const kf = Math.exp(-6 * dt);
        e.kvx *= kf; e.kvy *= kf;
        if (e.isBot === false && Math.hypot(e.mx, e.my) > 0.3) e.angle = Math.atan2(e.my, e.mx);

        // 차지
        if (e.charging) {
          e.charge = Math.min(1, e.charge + dt / CHARGE_TIME);
          if (e.charge >= 1 && !e._fullSfx) { e._fullSfx = true; this.sfx.tick(); }
          if (e.charge < 1) e._fullSfx = false;
        } else e._fullSfx = false;

        // 자기장 피해
        const dc = dist(e.x, e.y, ZX, ZY);
        if (dc > this.zoneR) {
          e.out = true;
          e.outT += dt;
          if (e.outT >= 1.1) {
            e.outT = 0;
            this._damage(e, 1, null, 'zone');
            if (e.alive) this._float(e.x, e.y - 30, '🥶 -1', '#9fe3ff');
          }
        } else {
          e.out = false;
          e.outT = Math.max(0, e.outT - dt * 1.5);
        }
      }

      // 🎁 아이템 상자 스폰 / 획득
      this.pickupT -= dt;
      if (this.pickups.length < 3 && this.pickupT <= 0) {
        this.pickupT = rand(6.5, 9.5);
        for (let tries = 0; tries < 12; tries++) {
          const a = rand(TAU), rad = rand(40, Math.max(60, this.zoneR - 60));
          const px = ZX + Math.cos(a) * rad, py = ZY + Math.sin(a) * rad;
          if (px < AX + 40 || px > AX + AW - 40 || py < AY + 40 || py > AY + AH - 40) continue;
          this.pickups.push({ x: px, y: py, life: 20 });
          break;
        }
      }
      for (let i = this.pickups.length - 1; i >= 0; i--) {
        const pk = this.pickups[i];
        pk.life -= dt;
        if (pk.life <= 0) { this.pickups.splice(i, 1); continue; }
        for (const e of this.ents) {
          if (!e.alive || e.item) continue;
          if (dist(e.x, e.y, pk.x, pk.y) < PLAYER_R + 16) {
            const keys = Object.keys(SB_ITEMS);
            const key = keys[Math.floor(Math.random() * keys.length)];
            e.item = key;
            this.pickups.splice(i, 1);
            this.sfx.join();
            this.host.say(`🎁 ${e.name} '${SB_ITEMS[key].name}' 획득!`, { minGap: 0.35 });
            this._float(e.x, e.y - 34, `🎁 ${SB_ITEMS[key].name}`, '#ffe08a');
            this.parts.burst(pk.x, pk.y, { n: 14, colors: ['#ffe08a', '#ffffff', e.color], speed: [50, 210], life: [0.25, 0.55], size: [2, 5], drag: 2 });
            if (e.isBot) this._useItem(e);
            break;
          }
        }
      }

      // 눈덩이
      for (let i = this.balls.length - 1; i >= 0; i--) {
        const b = this.balls[i];
        b.life -= dt;
        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > 7) b.trail.shift();
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.spin += dt * 6;
        let dead = b.life <= 0 || b.x < AX + 4 || b.x > AX + AW - 4 || b.y < AY + 4 || b.y > AY + AH - 4;
        if (!dead) {
          for (const e of this.ents) {
            if (!e.alive || e.id === b.owner || e.invuln > 0) continue;
            if (dist(b.x, b.y, e.x, e.y) < b.r + PLAYER_R) {
              const owner = this.byId.get(b.owner);
              const [kx, ky] = norm(b.vx, b.vy);
              this._damage(e, b.dmg || 1, owner, 'ball', b.power, kx, ky);
              this.parts.burst(b.x, b.y, {
                n: 12 + Math.round(10 * b.power), colors: ['#ffffff', '#d9f1ff', '#b7e2ff', owner ? owner.color : '#fff'],
                speed: [70, 280 + 120 * b.power], life: [0.25, 0.6], size: [1.8, 5], drag: 2.2,
              });
              if (b.dmg > 1) this.shake = Math.max(this.shake, 16);
              dead = true;
              break;
            }
          }
        } else if (b.life <= 0 && !dead) { /* noop */ }
        if (dead) {
          if (b.life <= 0) {
            this.parts.burst(b.x, b.y, { n: 5, colors: ['#ffffff', '#d6efff'], speed: [20, 90], life: [0.2, 0.4], size: [1.5, 3.5] });
          }
          this.balls.splice(i, 1);
        }
      }

      // 승리 판정
      const alive = this.ents.filter((e) => e.alive);
      if (alive.length <= 1 || this.tPlay >= MAX_TIME) {
        this._finishNow(alive);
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

  _finishNow(alive) {
    if (this.finishDelay > 0 || this.done) return;
    if (alive.length === 1 && alive[0].place === null) alive[0].place = 1;
    // 타임아웃이면 살아있는 사람들 순위 정리
    if (alive.length > 1) {
      const sorted = alive.slice().sort((a, b) => b.hearts - a.hearts || b.hits - a.hits || b.kos - a.kos);
      sorted.forEach((e, i) => { e.place = i + 1; });
    }
    const w = this.ents.find((e) => e.place === 1);
    this.winner = w || null;
    this.phase = 'done';
    this.finishDelay = 1.7;
    if (w) this._float(w.x, w.y - 58, '🏆 우승!', '#ffe08a');
  }

  _damage(e, amount, by, cause, power = 0, kx = 0, ky = 0) {
    if (!e.alive || (e.invuln > 0 && cause === 'ball')) return;
    if (e.shieldT > 0) {
      if (cause === 'ball') {
        this._float(e.x, e.y - 34, '🛡️ 얼음 방패!', '#9fe3ff');
        this.parts.burst(e.x, e.y, { n: 10, colors: ['#9fe3ff', '#ffffff'], speed: [50, 180], life: [0.2, 0.45], size: [2, 4] });
        e.kvx += kx * 120; e.kvy += ky * 120;
      }
      return;
    }
    e.hearts -= amount;
    e.flash = 1;
    e.invuln = cause === 'ball' ? 0.3 : 0.1;
    if (e.hearts > 0) {
      if (cause === 'ball') {
        e.kvx += kx * (210 + 190 * power);
        e.kvy += ky * (210 + 190 * power);
        e.stun = 0.55 + 0.4 * power;
        if (e.charging) { e.charging = false; e.charge = 0; }
      }
      if (by) by.hits++;
      this.shake = Math.max(this.shake, cause === 'ball' ? 5 + 7 * power : 3);
      this.sfx.hit();
      this._float(e.x, e.y - 34, cause === 'ball' ? '💥 -1' : '🥶 -1', '#ffd0d6');
    } else {
      e.hearts = 0;
      if (by) by.hits++;
      this._eliminate(e, by);
    }
  }

  _eliminate(e, by) {
    if (!e.alive) return;
    const aliveCount = this.ents.filter((x) => x.alive).length;
    e.alive = false;
    e.elimT = 0;
    e.place = aliveCount;
    e.charging = false; e.charge = 0;
    if (by && by !== e) by.kos++;
    this.parts.burst(e.x, e.y, {
      n: 26, colors: ['#ffffff', '#d6efff', e.color, '#9edcff'],
      speed: [60, 330], life: [0.4, 0.9], size: [2, 6], drag: 2,
    });
    this.shake = Math.max(this.shake, 12);
    this.sfx.ko();
    this._float(e.x, e.y - 40, `💀 ${aliveCount}위`, '#ff9aa6');
  }

  _float(x, y, text, color) {
    this.floats.push({ x, y, text, color, life: 1.1, max: 1.1 });
  }

  // ---------------- bot ----------------
  _botThink(e, dt) {
    const b = e.bot;
    b.think -= dt;
    b.cd -= dt;
    const dc = dist(e.x, e.y, ZX, ZY);

    // 자기장 밖/경계 → 안으로 대피
    if (dc > this.zoneR - 42) {
      if (e.charging) this.releaseCharge(e);
      const [nx, ny] = norm(ZX - e.x, ZY - e.y);
      e.mx = nx; e.my = ny;
      return;
    }

    if (e.stun > 0) return;

    if (e.charging) {
      const tgt = this.byId.get(b.targetId);
      if (!tgt || !tgt.alive) { this.releaseCharge(e, e.angle); return; }
      // 조준 (살짝 예측 + 실수)
      const lead = 0.22;
      const tx = tgt.x + tgt.mvx * lead + (1.05 - b.skill) * rand(-70, 70) * (1 - e.charge * 0.6);
      const ty = tgt.y + tgt.mvy * lead + (1.05 - b.skill) * rand(-70, 70) * (1 - e.charge * 0.6);
      e.angle = Math.atan2(ty - e.y, tx - e.x);
      // 발사 순간 판정
      if (e.charge >= b.chargeGoal) {
        const d = dist(e.x, e.y, tgt.x, tgt.y);
        const flight = Math.max(0.1, (d - 30) / (340 + 340 * e.charge));
        const ax = tgt.x + tgt.mvx * flight * 0.55;
        const ay = tgt.y + tgt.mvy * flight * 0.55;
        // 자기장 밖으로 나가는 각도면 조금 좁혀서
        const jit = (1.05 - b.skill) * 0.12;
        this.releaseCharge(e, Math.atan2(ay - e.y, ax - e.x) + rand(-jit, jit));
        b.cd = rand(1.1, 2.0) / b.skill;
      }
      // 충전 중에는 거의 서서 조준
      e.mx *= 0.2; e.my *= 0.2;
      return;
    }

    // 봇 스킬: 거리가 좀 있을 때 눈보라 대시로 접근
    if (e.skillCd <= 0 && b.cd > 0.5 && Math.random() < dt * 0.5 && !b._skipped) {
      const tg0 = this.byId.get(b.targetId);
      if (tg0 && tg0.alive) {
        const d0 = dist(e.x, e.y, tg0.x, tg0.y);
        if (d0 > 240 && d0 < 560) {
          const [ax, ay] = norm(tg0.x - e.x, tg0.y - e.y);
          e.mx = ax; e.my = ay; e.angle = Math.atan2(ay, ax);
          this._useSkill(e);
          b.think = 0;
          return;
        }
      }
    }

    if (b.think <= 0) {
      b.think = rand(0.4, 0.9);
      let best = null, bd = 1e9;
      for (const o of this.ents) {
        if (!o.alive || o === e) continue;
        // 자기장 밖의 적은 매력 낮음
        if (dist(o.x, o.y, ZX, ZY) > this.zoneR - 20) continue;
        const d = dist(e.x, e.y, o.x, o.y) - (o.id === b.targetId ? 60 : 0);
        if (d < bd) { bd = d; best = o; }
      }
      if (best) b.targetId = best.id;
    }

    const tgt = this.byId.get(b.targetId) || this.ents.find((o) => o.alive && o !== e);
    if (!tgt) { e.mx = 0; e.my = 0; return; }
    b.targetId = tgt.id;
    const dx = tgt.x - e.x, dy = tgt.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    const nx = dx / d, ny = dy / d;

    if (b.cd <= 0 && d < 460 && d > 70) {
      b.chargeGoal = clamp((d - 110) / 430, 0.3, 1) * rand(0.92, 1.0);
      this.startCharge(e);
      e.angle = Math.atan2(dy, dx);
      e.mx = 0; e.my = 0;
      return;
    }

    // 거리 유지 + 스트레이프
    let mx, my;
    if (d > 330) { mx = nx; my = ny; }
    else if (d < 210) { mx = -nx * 0.7 - ny * b.strafe * 0.5; my = -ny * 0.7 + nx * b.strafe * 0.5; }
    else { mx = -ny * b.strafe + nx * 0.15; my = nx * b.strafe + ny * 0.15; }
    // 다음 위치가 자기장 밖이면 방향을 안쪽으로 꺾기
    const lx = e.x + mx * 80, ly = e.y + my * 80;
    if (dist(lx, ly, ZX, ZY) > this.zoneR - 46) {
      b.strafe *= -1;
      const [cx, cy] = norm(ZX - e.x, ZY - e.y);
      mx = mx * 0.25 + cx * 0.75; my = my * 0.25 + cy * 0.75;
    }
    // 아레나 벽 피하기
    if (lx < AX + 34 || lx > AX + AW - 34 || ly < AY + 34 || ly > AY + AH - 34) {
      const [cx, cy] = norm(ZX - e.x, ZY - e.y);
      mx = mx * 0.3 + cx * 0.7; my = my * 0.3 + cy * 0.7;
    }
    const [ux, uy] = norm(mx, my);
    e.mx = ux; e.my = uy;
    if (d < 420) e.angle = Math.atan2(dy, dx);
  }

  // ---------------- ranking / state / result ----------------
  ranking() {
    const alive = this.ents.filter((e) => e.alive).sort(
      (a, b) => b.hearts - a.hearts || b.hits - a.hits || b.kos - a.kos || a.name.localeCompare(b.name)
    );
    const dead = this.ents.filter((e) => !e.alive).sort((a, b) => (a.place || 99) - (b.place || 99));
    return [...alive, ...dead];
  }

  getStateFor(pid) {
    const e = this.byId.get(pid);
    if (!e) return null;
    const rk = this.ranking().findIndex((x) => x.id === pid) + 1;
    return {
      g: 'snowball',
      phase: this.phase === 'done' ? 'done' : this.phase,
      cd: this.phase === 'countdown' ? Math.max(0, this.cd) : 0,
      go: this.goFlash > 0 ? 1 : 0,
      hearts: e.hearts,
      alive: e.alive,
      charging: e.charging,
      charge: e.charging ? e.charge : 0,
      rank: rk,
      aliveCount: this.ents.filter((x) => x.alive).length,
      total: this.ents.length,
      timer: Math.max(0, MAX_TIME - (this.tPlay || 0)),
      out: e.out,
      stunned: e.stun > 0,
      place: e.place,
      skillCd: Math.ceil(e.skillCd), skillMax: this.skillMax, skillReady: e.skillCd <= 0 && e.alive,
      skillName: SB_SKILL.name, skillIco: SB_SKILL.ico,
      item: e.item || '', itemName: e.item ? SB_ITEMS[e.item].name : '', itemIco: e.item ? SB_ITEMS[e.item].ico : '',
      giant: e.giant, shield: e.shieldT > 0, storm: e.stormT > 0,
    };
  }

  getSpectateInit() {
    return { g: 'snowball', W: PW, H: CH, field: { AX, AY, AW, AH } };
  }

  getSnapshot() {
    return {
      g: 'snowball', phase: this.phase, cd: Math.max(0, this.cd), timer: Math.max(0, MAX_TIME - (this.tPlay || 0)),
      ending: this.phase === 'done', winner: this.winner ? this.winner.name : '',
      zone: { x: ZX, y: ZY, r: Math.round(this.zoneR) },
      ents: this.ents.map((e) => ({
        id: e.id, x: Math.round(e.x), y: Math.round(e.y), c: e.color, h: e.hearts, al: e.alive ? 1 : 0, ch: e.charging ? 1 : 0,
      })),
      balls: this.balls.map((b) => ({ x: Math.round(b.x), y: Math.round(b.y), r: Math.round(b.r) })),
      pickups: this.pickups.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })),
      rows: this.ranking().map((e, i) => ({
        r: e.alive ? i + 1 : (e.place || i + 1), id: e.id, name: e.name, color: e.color,
        v: e.alive ? `❤️ ${e.hearts} · 💥${e.hits}` : `탈락 · 💥${e.hits}`, b: e.alive ? e.hearts / 3 : 0,
      })),
    };
  }

  _buildResult() {
    const ranked = this.ranking();
    const rows = ranked.map((e, i) => ({
      rank: e.place || i + 1, playerId: e.id, name: e.name, color: e.color,
      value: e.alive ? `❤️ ${e.hearts} · 명중 ${e.hits}` : `탈락 · 명중 ${e.hits}`,
    })).sort((a, b) => a.rank - b.rank);
    const w = this.ents.find((e) => e.place === 1) || ranked[0];
    return {
      kicker: '❄️ 눈싸움 배틀로얄',
      title: '최후의 생존자!',
      winner: w ? `🏆 ${w.name} 우승!` : '',
      winnerId: w ? w.id : null,
      rows,
    };
  }

  // ---------------- render ----------------
  render(ctx, time) {
    ctx.save();
    if (this.shake > 0.2) ctx.translate(rand(-1, 1) * this.shake, rand(-1, 1) * this.shake);

    // 배경 (설원 밤하늘)
    drawNightSky(ctx, PW, CH, '#081430', '#102a5c', '#1a3f7c');
    drawStars(ctx, PW, 420, time);
    drawMountains(ctx, PW, 300, '#152a54', '#dcebfd');
    for (const [px, py, s] of [[36, 640, 1.15], [900, 660, 1.3], [70, 340, 0.9], [935, 330, 0.85], [250, 300, 0.7], [740, 300, 0.72]]) {
      drawPine(ctx, px, py, s);
    }

    // 2.5D 설원 아레나 (아래쪽 두께 + 윗면)
    ctx.save();
    rr(ctx, AX - 10, AY + 12, AW + 20, AH, 48);
    ctx.fillStyle = '#0b1b3c';
    ctx.fill();
    rr(ctx, AX, AY + 18, AW, AH, 44);
    ctx.fillStyle = '#7fa8d4';
    ctx.fill();
    const g = ctx.createLinearGradient(0, AY, 0, AY + AH);
    g.addColorStop(0, '#f2f9ff');
    g.addColorStop(0.5, '#dcecfd');
    g.addColorStop(1, '#bcd8f3');
    rr(ctx, AX, AY, AW, AH, 44);
    ctx.fillStyle = g;
    ctx.fill();
    // 눈결 반짝임
    ctx.save();
    rr(ctx, AX, AY, AW, AH, 44);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 80; i++) {
      const sx = AX + ((i * 137.5) % AW);
      const sy = AY + ((i * 89.3 + 31) % AH);
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * 1.6 + i));
      ctx.globalAlpha = 0.35 * tw;
      ctx.beginPath();
      ctx.arc(sx, sy, 1.6 + (i % 3) * 0.6, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    // 눈둑 테두리
    rr(ctx, AX, AY, AW, AH, 44);
    ctx.lineWidth = 12;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.stroke();
    rr(ctx, AX - 4, AY - 4, AW + 8, AH + 8, 46);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(120, 170, 220, 0.55)';
    ctx.stroke();

    // 자기장: 바깥 폭풍 + 경계 고리
    ctx.save();
    rr(ctx, AX, AY, AW, AH, 44);
    ctx.clip();
    ctx.beginPath();
    ctx.rect(AX, AY, AW, AH);
    ctx.arc(ZX, ZY, this.zoneR, 0, TAU, true);
    ctx.fillStyle = 'rgba(52, 108, 205, 0.34)';
    ctx.fill('evenodd');
    // 폭풍 줄무늬
    ctx.beginPath();
    ctx.rect(AX, AY, AW, AH);
    ctx.arc(ZX, ZY, this.zoneR, 0, TAU, true);
    ctx.clip('evenodd');
    ctx.strokeStyle = 'rgba(150, 205, 255, 0.16)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 16; i++) {
      const yy = AY + ((i * 47 + time * 60) % AH);
      ctx.beginPath();
      ctx.moveTo(AX, yy);
      ctx.lineTo(AX + AW, yy + 40);
      ctx.stroke();
    }
    ctx.restore();

    // 자기장 경계 고리 (아레나 안으로 클립)
    ctx.save();
    rr(ctx, AX, AY, AW, AH, 44);
    ctx.clip();
    ctx.beginPath();
    ctx.arc(ZX, ZY, this.zoneR, 0, TAU);
    ctx.strokeStyle = 'rgba(110, 228, 255, 0.95)';
    ctx.lineWidth = 5;
    ctx.shadowColor = '#5fdcff';
    ctx.shadowBlur = 20;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.setLineDash([12, 10]);
    ctx.lineDashOffset = -time * 36;
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.stroke();
    ctx.restore();

    // 🎁 아이템 상자
    for (const pk of this.pickups) drawPickup(ctx, pk.x, pk.y, time);

    // 눈덩이 그리기 (궤적 포함)
    for (const b of this.balls) {
      for (let i = 0; i < b.trail.length; i++) {
        const p = b.trail[i];
        const a = (i / b.trail.length) * 0.35;
        ctx.beginPath();
        ctx.arc(p.x, p.y, b.r * (0.4 + 0.5 * (i / b.trail.length)), 0, TAU);
        ctx.fillStyle = `rgba(255,255,255,${a})`;
        ctx.fill();
      }
      const bg = ctx.createRadialGradient(b.x - b.r * 0.3, b.y - b.r * 0.35, 1, b.x, b.y, b.r * 1.1);
      bg.addColorStop(0, '#ffffff');
      bg.addColorStop(0.65, '#e7f4ff');
      bg.addColorStop(1, '#a9d3f5');
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(90, 140, 200, 0.6)';
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(b.x - b.r * 0.3, b.y - b.r * 0.3, b.r * 0.25, 0, TAU);
      ctx.fill();
    }

    // 캐릭터 (y 정렬 → 2.5D 겹침)
    const sorted = this.ents.slice().sort((a, b) => (a.alive === b.alive ? a.y - b.y : (a.alive ? 1 : -1)));
    for (const e of sorted) {
      if (!e.alive) {
        // 탈락: 눈밭에 스르륵 묻히는 연출
        const fade = clamp(1 - e.elimT / 0.7, 0, 1);
        if (fade > 0) {
          ctx.save();
          ctx.globalAlpha = fade * 0.75;
          drawChar(ctx, e.x, e.y + (1 - fade) * 14, PLAYER_R, e.color, { shadow: false });
          ctx.restore();
        }
        continue;
      }
      const bob = Math.sin(time * 5 + e.bob) * 1.5;
      drawChar(ctx, e.x, e.y + bob, PLAYER_R, e.color, { flash: e.flash });

      // 🛡️ 얼음 무적 방패
      if (e.shieldT > 0) {
        ctx.save();
        ctx.globalAlpha = 0.65 + 0.3 * Math.sin(time * 8);
        ctx.beginPath();
        ctx.arc(e.x, e.y + bob, PLAYER_R + 10, 0, TAU);
        ctx.fillStyle = 'rgba(140, 225, 255, 0.28)';
        ctx.fill();
        ctx.strokeStyle = '#a8ecff';
        ctx.lineWidth = 3.5;
        ctx.shadowColor = '#5fdcff'; ctx.shadowBlur = 12;
        ctx.stroke();
        ctx.restore();
      }
      // 🌪️ 눈폭풍 가속
      if (e.stormT > 0) {
        ctx.save();
        ctx.globalAlpha = 0.7;
        for (let k = 0; k < 3; k++) {
          const a = time * 7 + k * 2.1;
          ctx.beginPath();
          ctx.arc(e.x + Math.cos(a) * 26, e.y + bob + Math.sin(a) * 12, 3, 0, TAU);
          ctx.fillStyle = '#d6f4ff'; ctx.fill();
        }
        ctx.restore();
      }
      // ⛄ 대왕 눈덩이 장전
      if (e.giant) {
        txt(ctx, '⛄', e.x + 22, e.y - 28 + bob, { size: 17, align: 'center' });
      }

      // 조준 방향 화살표
      const ax = Math.cos(e.angle), ay = Math.sin(e.angle);
      ctx.save();
      ctx.translate(e.x + ax * (PLAYER_R + 7), e.y + bob + ay * (PLAYER_R + 7));
      ctx.rotate(e.angle);
      ctx.beginPath();
      ctx.moveTo(8, 0); ctx.lineTo(-3, -5); ctx.lineTo(-3, 5);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fill();
      ctx.restore();

      // 충전 중: 머리 위 충전 고리 + 커지는 눈덩이
      if (e.charging) {
        const cr = 28;
        ctx.save();
        ctx.beginPath();
        ctx.arc(e.x, e.y + bob, cr, -Math.PI / 2, -Math.PI / 2 + TAU * e.charge);
        ctx.strokeStyle = e.charge >= 1 ? '#ffd24d' : '#5fdcff';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.shadowColor = e.charge >= 1 ? '#ffd24d' : '#5fdcff';
        ctx.shadowBlur = 12;
        ctx.stroke();
        ctx.restore();
        const bx = e.x + ax * (PLAYER_R + 12), by = e.y + bob + ay * (PLAYER_R + 12);
        const br = 5 + 14 * e.charge;
        const bgr = ctx.createRadialGradient(bx - br * 0.3, by - br * 0.3, 1, bx, by, br * 1.1);
        bgr.addColorStop(0, '#ffffff');
        bgr.addColorStop(1, '#a9d3f5');
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, TAU);
        ctx.fillStyle = bgr;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = e.charge >= 1 ? '#ffd24d' : 'rgba(90,140,200,0.7)';
        ctx.stroke();
      }
      // 기절 별
      if (e.stun > 0) {
        for (let k = 0; k < 3; k++) {
          const a = time * 6 + (k * TAU) / 3;
          txt(ctx, '✦', e.x + Math.cos(a) * 20, e.y - 34 + Math.sin(a) * 6, { size: 13, color: '#ffe08a', align: 'center' });
        }
      }
      // 자기장 바깥 경고
      if (e.out) {
        ctx.save();
        ctx.globalAlpha = 0.45 + 0.35 * Math.sin(time * 12);
        ctx.beginPath();
        ctx.arc(e.x, e.y + bob, PLAYER_R + 8, 0, TAU);
        ctx.strokeStyle = '#7fe3ff';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();
      }
    }

    // 이름표 + 하트 (캐릭터 위에 일괄)
    for (const e of sorted) {
      if (!e.alive && e.elimT > 0.7) continue;
      const alpha = e.alive ? 1 : clamp(1 - e.elimT / 0.7, 0, 1);
      const ty = e.y - PLAYER_R - 14;
      // 하트 3개
      for (let k = 0; k < 3; k++) {
        drawHeart(ctx, e.x - 14 + k * 14, ty - 15, 12, k < e.hearts, e.color === '#ff6b7d' ? '#ff5c6c' : '#ff5c6c');
      }
      pill(ctx, e.name, e.x, ty, {
        bg: e.alive ? 'rgba(8, 14, 34, 0.78)' : 'rgba(8, 14, 34, 0.45)',
        color: e.alive ? '#f2f8ff' : '#9fb0cc',
        size: 12.5, h: 22, padX: 9, border: rgba(e.color, 0.85),
      });
      ctx.save();
      ctx.globalAlpha = 1 - alpha;
      ctx.restore();
    }

    // 파티클 + 떠다니는 텍스트
    this.parts.draw(ctx);
    for (const f of this.floats) {
      const a = clamp(f.life / f.max, 0, 1);
      txt(ctx, f.text, f.x, f.y, { size: 17, weight: 900, color: f.color, align: 'center', stroke: 'rgba(8,14,34,0.85)', strokeW: 5, alpha: a });
    }

    // 눈 내림
    this.snow.draw(ctx);

    // HUD
    drawTopHud(ctx, '눈싸움 배틀로얄', '❄️', {
      code: this.host.code, accent: '#5fd8ff',
      center: fmtTime(MAX_TIME - Math.min(MAX_TIME, this.tPlay || 0)),
    });
    const aliveN = this.ents.filter((e) => e.alive).length;
    pill(ctx, `생존 ${aliveN} / ${this.ents.length}`, PW - 18, 34, {
      bg: 'rgba(7,14,34,0.68)', color: '#d9ecff', size: 15, h: 32, padX: 14, border: 'rgba(95,216,255,0.4)', align: 'right',
    });
    if (this.tPlay > 6 && this.phase === 'play') {
      const z = Math.max(0, (this.zoneR - 60) / 420);
      txt(ctx, '🌪️ 자기장이 좁아지고 있어요!', PW / 2, 70, {
        size: 15, weight: 800, color: z < 0.4 ? '#ffcf7a' : 'rgba(200,235,255,0.85)', align: 'center', stroke: 'rgba(8,14,34,0.7)', strokeW: 4, alpha: 0.95,
      });
    }

    // 우승 배너 (게임 종료 직전)
    if (this.phase === 'done' && this.winner) {
      ctx.save();
      ctx.fillStyle = 'rgba(6, 12, 30, 0.5)';
      ctx.fillRect(0, 0, PW, CH);
      txt(ctx, '🏆', PW / 2, CH / 2 - 78, { size: 80, align: 'center' });
      txt(ctx, `${this.winner.name} 우승!`, PW / 2, CH / 2 + 12, {
        size: 58, weight: 900, family: HEAVY, color: '#ffe08a', align: 'center', stroke: 'rgba(8,14,34,0.9)', strokeW: 12, shadow: true,
      });
      txt(ctx, '최후의 생존자!', PW / 2, CH / 2 + 72, { size: 22, weight: 800, color: '#d9ecff', align: 'center', stroke: 'rgba(8,14,34,0.8)', strokeW: 5 });
      ctx.restore();
    }

    // 순위표
    const ranked = this.ranking();
    const rows = ranked.map((e, i) => ({
      rank: e.alive ? i + 1 : (e.place || i + 1),
      name: e.name, color: e.color,
      hearts: e.alive ? e.hearts : 0,
      dead: !e.alive,
      value: `💥${e.hits}`,
      highlight: e.alive && i === 0,
      bar: null,
    }));
    drawSidebar(ctx, '실시간 순위', rows, { accent: '#5fd8ff', icon: '🏆' });

    // 카운트다운 / GO
    if (this.phase === 'countdown') {
      drawCountdown(ctx, this.cd, { cx: AX + AW / 2, cy: AY + AH / 2, label: '❄️ 눈싸움 배틀로얄' });
    } else if (this.goFlash > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(this.goFlash / 0.9, 0, 1);
      txt(ctx, 'GO!', AX + AW / 2, AY + AH / 2, {
        size: 170, weight: 900, family: HEAVY, color: '#8dffcf', align: 'center', stroke: 'rgba(8,16,40,0.85)', strokeW: 14, shadow: true,
      });
      ctx.restore();
    }

    ctx.restore();
  }
}
