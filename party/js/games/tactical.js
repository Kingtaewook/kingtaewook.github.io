// ============================================================
// 7. 🚩 전술 거점 점령전 (Tactical Ops)
//    중앙 A · 좌측 B · 우측 C 3거점 · 레드 vs 블루
//    병과(⚔️돌격 / 🛡️방어 / 💨기동) + 팀 작전(총공격 / A사수 / 우회기동)
// ============================================================
import { clamp, rand, pick, dist, norm, TAU, rgba, fmtTime, shade, lerp } from '../util.js';
import {
  CW, CH, PW, FONT, DISPLAY, HEAVY, rr, txt, pill, drawHeart, drawPickup,
  SnowFall, Particles, Confetti, drawTopHud, drawCountdown,
} from './common.js';

const TC_ITEMS = {
  airstrike: { ico: '💥', name: '포격 공습' },
  heal: { ico: '💚', name: '팀 긴급 회복' },
  stealth: { ico: '🛰️', name: '레이더 은신' },
};
const TC_SKILLS = {
  assault: { ico: '⚔️', name: '전방 강타' },
  guard: { ico: '🛡️', name: '철벽 방패' },
  scout: { ico: '💨', name: '고속 침투' },
};
const TC_SKILL_CD = 11;

export const CLASSES = {
  assault: { key: 'assault', name: '돌격', ico: '⚔️', hp: 100, atk: 1.35, speed: 212, range: 132, rate: 0.6, cap: 1.0, color: '#ff9a5c' },
  guard: { key: 'guard', name: '방어', ico: '🛡️', hp: 145, atk: 1.0, speed: 182, range: 120, rate: 0.62, cap: 1.35, color: '#5fd8ff' },
  scout: { key: 'scout', name: '기동', ico: '💨', hp: 95, atk: 0.92, speed: 258, range: 152, rate: 0.45, cap: 1.05, color: '#3ee6a8' },
};
export const CMD_LABEL = {
  assault: { ico: '🚨', name: '총공격', desc: '팀 전체 공격력·이동속도 ↑' },
  holdA: { ico: '🛡️', name: 'A사수', desc: 'A거점 철벽 방어 · 점령속도 ↑' },
  flank: { ico: '🌀', name: '우회기동', desc: '팀 전체 이동속도 ↑ · 취약 거점 우회' },
};
const TEAM_COLOR = { red: '#ff5568', blue: '#4d8bff' };
const TEAM_NAME = { red: '레드팀', blue: '블루팀' };
const TEAM_SOFT = { red: '#ffb3bb', blue: '#b7d0ff' };

const FX = 24, FY = 64, FW = 932, FH = 636;
const TIME_LIMIT = 90;
const TARGET_SCORE = 1200;
const POINT_RATE = 10; // 점당 초당 점수
const KILL_SCORE = 20;
const RESPAWN_T = 3.6;
const SX = 996, SY = 20, SW = 268, SH = 680;

const PT_DEFS = [
  { id: 'A', x: 490, y: 282, r: 86 },
  { id: 'B', x: 208, y: 498, r: 86 },
  { id: 'C', x: 772, y: 498, r: 86 },
];
const BASE = { red: { x: 84, y: 372 }, blue: { x: 896, y: 372 } };

export default class TacticalGame {
  constructor(host) {
    this.host = host;
    this.id = 'tactical';
    this.sfx = host.sfx;
    this.phase = 'countdown';
    this.cd = 3.4;
    this.goFlash = 0;
    this.t = 0;
    this.tPlay = 0;
    this.done = false;
    this.ending = false;
    this.finishDelay = 0;
    this.result = null;
    this.shake = 0;
    this.snow = new SnowFall(34, PW, CH);
    this.parts = new Particles(450);
    this.confetti = new Confetti();
    this.tracers = [];
    this.pings = [];
    this.arrows = [];
    this.floats = [];
    this.banner = null;
    this.winnerTeam = null;
    this.lastSfxShot = 0;

    this.points = PT_DEFS.map((p) => ({ ...p, owner: null, gauge: 0, challenger: null, enemies: 0, allies: 0, pulse: 0, ph: rand(TAU) }));
    this.ptById = new Map(this.points.map((p) => [p.id, p]));

    this.teams = {
      red: { score: 0, cmdCd: 0, botCmdDelay: rand(4, 7), buff: null, base: BASE.red, kills: 0, cmdCount: 0, stealthUntil: 0 },
      blue: { score: 0, cmdCd: 0, botCmdDelay: rand(4, 7), buff: null, base: BASE.blue, kills: 0, cmdCount: 0, stealthUntil: 0 },
    };
    this.pickups = [];
    this.pickupT = 4.0;
    this.strikes = [];
    this.skillMax = TC_SKILL_CD;

    // 팀 배정 (호스트가 이미 auto를 풀어서 team을 정해 둠 — 아니면 여기서 균형 배정)
    const players = host.players;
    let rN = players.filter((p) => p.team === 'red').length;
    let bN = players.filter((p) => p.team === 'blue').length;
    const assigned = players.map((p) => {
      if (p.team === 'red' || p.team === 'blue') return p.team;
      const t = rN <= bN ? 'red' : 'blue';
      if (t === 'red') rN++; else bN++;
      return t;
    });

    const prefs = ['B', 'C', 'A'];
    let bi = 0;
    this.units = players.map((p, i) => {
      const team = assigned[i];
      const clsKey = CLASSES[p.cls] ? p.cls : 'assault';
      const cls = CLASSES[clsKey];
      const base = BASE[team];
      const ang = rand(TAU), rr0 = rand(6, 30);
      const isBot = !!p.isBot;
      const pref = prefs[bi % 3];
      if (isBot) bi++;
      return {
        id: p.id, name: p.name, color: p.color, isBot, team, clsKey, cls,
        x: base.x + Math.cos(ang) * rr0, y: base.y + Math.sin(ang) * rr0,
        angle: team === 'red' ? 0 : Math.PI,
        mx: 0, my: 0, hp: cls.hp, maxHp: cls.hp,
        alive: true, respawnT: 0, fireCd: rand(0, 0.5), lastHitT: -9, hitFlash: 0,
        kills: 0, deaths: 0, bob: rand(TAU), whiteFlash: 0,
        skillCd: 0, item: null, shieldT: 0, speedT: 0,
        bot: isBot ? {
          pref, think: rand(0, 1), target: pref, mode: 'fight',
          slotAngle: rand(TAU), slotRad: rand(8, 52), wob: rand(TAU),
        } : null,
      };
    });
    this.byId = new Map(this.units.map((u) => [u.id, u]));
    this._lastCd = 4;
  }

  // ---------------- input ----------------
  input(pid, msg) {
    const u = this.byId.get(pid);
    if (!u) return;
    if (msg.t === 'move') {
      const x = Number(msg.x) || 0, y = Number(msg.y) || 0;
      const l = Math.hypot(x, y);
      const k = l > 1 ? 1 / l : 1;
      u.mx = x * k; u.my = y * k;
    } else if (msg.t === 'cmd') {
      if (this.phase !== 'play' || this.ending) return;
      const cmd = msg.cmd;
      if (!CMD_LABEL[cmd]) return;
      this._useCommand(u.team, cmd, u.name);
    } else if (msg.t === 'cls') {
      // 게임 중 병과 변경은 금지 (대기 화면에서만 반영됨)
    } else if (msg.t === 'skill') {
      this._useSkill(u);
    } else if (msg.t === 'item') {
      this._useItem(u);
    }
  }

  _useSkill(u) {
    if (this.phase !== 'play' || this.ending || !u.alive || u.skillCd > 0) return;
    u.skillCd = TC_SKILL_CD;
    const sk = TC_SKILLS[u.clsKey];
    if (u.clsKey === 'assault') {
      // 전방 부채꼴 강타
      let hitN = 0;
      for (const o of this.units) {
        if (!o.alive || o.team === u.team) continue;
        const dx = o.x - u.x, dy = o.y - u.y;
        const d = Math.hypot(dx, dy);
        if (d > 118) continue;
        const ang = Math.atan2(dy, dx);
        let ad = Math.abs(ang - u.angle) % TAU;
        if (ad > Math.PI) ad = TAU - ad;
        if (ad > 1.0) continue;
        hitN++;
        this._hitUnit(o, 48, u);
        if (o.alive) { const [nx, ny] = norm(dx, dy); o.x += nx * 36; o.y += ny * 36; }
        this.tracers.push({ x1: u.x, y1: u.y, x2: o.x, y2: o.y, color: '#ffd24d', life: 0.25, max: 0.25 });
      }
      // 부채꼴 이펙트
      this.pings.push({ x: u.x + Math.cos(u.angle) * 55, y: u.y + Math.sin(u.angle) * 55, color: '#ffd24d', t: 0, life: 0.5 });
      this.parts.burst(u.x + Math.cos(u.angle) * 40, u.y + Math.sin(u.angle) * 40, {
        n: 16, colors: ['#ffd24d', '#ff8a3c', '#ffffff'], speed: [80, 280], life: [0.2, 0.45], size: [2, 5], dir: u.angle, spread: 1.6, drag: 2,
      });
      this.sfx.hit();
    } else if (u.clsKey === 'guard') {
      u.shieldT = 5;
      this.pings.push({ x: u.x, y: u.y, color: '#5fd8ff', t: 0, life: 0.6 });
      this.sfx.deposit();
    } else {
      u.speedT = 3;
      this.parts.burst(u.x, u.y, { n: 14, colors: ['#3ee6a8', '#ffffff'], speed: [40, 180], life: [0.25, 0.5], size: [2, 4], drag: 2 });
      this.sfx.dash();
    }
    this.floats.push({ x: u.x, y: u.y - 34, text: `⚡ ${sk.name}!`, color: '#ffe08a', size: 18, life: 1.0, max: 1.0 });
    this.host.say(`⚡ ${u.name} '${sk.name}' 발동!`, { minGap: 0.5 });
  }

  _useItem(u) {
    if (this.phase !== 'play' || this.ending || !u.alive || !u.item) return;
    const key = u.item;
    u.item = null;
    const def = TC_ITEMS[key];
    if (key === 'airstrike') {
      // 적이 많은 거점을 포격 (없으면 가장 가까운 거점)
      let best = this.points[0], bs = -1;
      for (const P of this.points) {
        const enemyN = u.team === 'red' ? (P._bc || 0) : (P._rc || 0);
        const ownTeam = u.team === 'red' ? 'blue' : 'red';
        const s = enemyN * 10 + (P.owner === ownTeam ? 5 : 0);
        if (s > bs) { bs = s; best = P; }
      }
      this.strikes.push({ x: best.x + rand(-20, 20), y: best.y + rand(-20, 20), t: 1.15, max: 1.15, team: u.team, byName: u.name });
      this.host.say(`🎁 ${u.name} '${def.name}' 투하!`, { minGap: 0.4 });
    } else if (key === 'heal') {
      for (const o of this.units) {
        if (o.team === u.team && o.alive) {
          o.hp = Math.min(o.maxHp, o.hp + 65);
          this.parts.burst(o.x, o.y, { n: 10, colors: ['#3ee6a8', '#ffffff', '#9df3cf'], speed: [30, 140], life: [0.3, 0.6], size: [2, 4], drag: 2 });
        }
      }
      this.floats.push({ x: u.x, y: u.y - 34, text: '💚 팀 긴급 회복!', color: '#8dffcf', size: 18, life: 1.2, max: 1.2 });
      this.host.say(`🎁 ${u.name} '${def.name}' 사용!`, { minGap: 0.4 });
    } else if (key === 'stealth') {
      this.teams[u.team].stealthUntil = this.tPlay + 6;
      this.pings.push({ x: u.x, y: u.y, color: TEAM_COLOR[u.team], t: 0, life: 0.9 });
      this.host.say(`🎁 ${u.name} '${def.name}' 사용! (6초 피해 -30%)`, { minGap: 0.4 });
    }
    this.sfx.deposit();
    this.parts.burst(u.x, u.y, { n: 12, colors: ['#ffe08a', '#ffffff', u.color], speed: [50, 200], life: [0.25, 0.5], size: [2, 4.5], drag: 2 });
  }

  _activeBuff(team) {
    const b = this.teams[team].buff;
    if (b && this.tPlay < b.until) return b.type;
    return null;
  }

  _buffMul(team, unit, point) {
    const m = { atk: 1, speed: 1, dmgTaken: 1, cap: 1, type: null, left: 0 };
    const b = this.teams[team].buff;
    if (!b || this.tPlay >= b.until) return m;
    m.type = b.type;
    m.left = Math.max(0, b.until - this.tPlay);
    if (b.type === 'assault') { m.atk *= 1.35; m.speed *= 1.12; }
    else if (b.type === 'holdA') {
      m.speed *= 1.08;
      if (point && point.id === 'A') { m.cap *= 1.5; m.dmgTaken *= 0.55; }
    } else if (b.type === 'flank') { m.speed *= 1.35; m.dmgTaken *= 0.85; }
    return m;
  }

  _useCommand(team, cmd, byName) {
    const T = this.teams[team];
    if (T.cmdCd > 0 || this.ending || this.phase !== 'play') return false;
    const dur = cmd === 'holdA' ? 9 : 8;
    T.buff = { type: cmd, until: this.tPlay + dur };
    T.cmdCd = 15;
    T.botCmdDelay = rand(5, 9);
    T.cmdCount++;
    const tc = TEAM_COLOR[team];
    const tn = TEAM_NAME[team];
    let text;
    if (cmd === 'assault') text = `🚨 ${tn} 총공격 발령!`;
    else if (cmd === 'holdA') text = `🛡️ ${tn} A거점 철벽 방어!`;
    else text = `🌀 ${tn} 우회기동 발령!`;
    this.banner = { text, sub: `📡 ${byName}의 작전 지시`, team, t: 0, life: 2.6 };
    this.host.say(`${text} (${byName})`, { minGap: 0 });

    const base = BASE[team];
    let targets;
    if (cmd === 'holdA') targets = [this.points[0]];
    else if (cmd === 'assault') {
      targets = this.points.filter((p) => p.owner !== team);
      if (!targets.length) targets = [this.ptById.get('A')];
    } else {
      const enemyPts = this.points.filter((p) => p.owner !== team);
      targets = [enemyPts.length ? enemyPts.slice().sort((a, b) => a.enemies - b.enemies)[0] : this.ptById.get('C')];
    }
    for (const P of targets) {
      this.pings.push({ x: P.x, y: P.y, color: tc, t: 0, life: 1.25 });
      this.arrows.push({ x1: base.x, y1: base.y, x2: P.x, y2: P.y, color: tc, t: 0, life: 1.6 });
    }
    // 발령 사운드
    this.sfx.go();
    // 유닛들이 잠시 멈춰? no
    this.parts.burst(base.x, base.y, { n: 20, colors: [tc, '#ffffff'], speed: [60, 240], life: [0.4, 0.8], size: [2, 5], drag: 1.5 });
    return true;
  }

  // ---------------- update ----------------
  update(dt) {
    dt = Math.min(dt, 0.05);
    this.t += dt;
    this.snow.update(dt);
    this.parts.update(dt);
    this.confetti.update(dt);
    for (let i = this.tracers.length - 1; i >= 0; i--) { this.tracers[i].life -= dt; if (this.tracers[i].life <= 0) this.tracers.splice(i, 1); }
    for (let i = this.pings.length - 1; i >= 0; i--) { this.pings[i].t += dt; if (this.pings[i].t >= this.pings[i].life) this.pings.splice(i, 1); }
    for (let i = this.arrows.length - 1; i >= 0; i--) { this.arrows[i].t += dt; if (this.arrows[i].t >= this.arrows[i].life) this.arrows.splice(i, 1); }
    for (let i = this.floats.length - 1; i >= 0; i--) { const f = this.floats[i]; f.life -= dt; f.y -= dt * 30; if (f.life <= 0) this.floats.splice(i, 1); }
    for (const P of this.points) P.pulse = Math.max(0, P.pulse - dt * 2);
    if (this.banner) { this.banner.t += dt; if (this.banner.t >= this.banner.life) this.banner = null; }

    if (this.phase === 'countdown') {
      this.cd -= dt;
      const n = Math.ceil(this.cd);
      if (n !== this._lastCd && n > 0 && n <= 3) { this._lastCd = n; this.sfx.count(); }
      if (this.cd <= 0) {
        this.phase = 'play'; this.goFlash = 0.9; this.sfx.go();
        this.host.say('🚩 전술 거점 점령전 시작! A·B·C 거점을 점령하라!', { minGap: 0 });
      }
      return;
    }
    if (this.goFlash > 0) this.goFlash -= dt;

    if (this.phase === 'play') {
      this.tPlay += dt;
      const timeLeft = TIME_LIMIT - this.tPlay;

      // 작전 쿨다운
      for (const team of ['red', 'blue']) {
        const T = this.teams[team];
        if (T.cmdCd > 0) T.cmdCd = Math.max(0, T.cmdCd - dt);
        if (T.buff && this.tPlay >= T.buff.until) T.buff = null;
      }

      // 거점 안 인원 집계
      for (const P of this.points) {
        this._countPoint(P);
      }

      // 유닛 업데이트
      for (const u of this.units) {
        u.bob += dt * 5;
        u.hitFlash = Math.max(0, u.hitFlash - dt * 4);
        u.whiteFlash = Math.max(0, u.whiteFlash - dt * 4);
        if (u.skillCd > 0) u.skillCd = Math.max(0, u.skillCd - dt);
        if (u.shieldT > 0) u.shieldT = Math.max(0, u.shieldT - dt);
        if (u.speedT > 0) u.speedT = Math.max(0, u.speedT - dt);
        if (!u.alive) {
          u.respawnT -= dt;
          if (u.respawnT <= 0 && !this.ending) {
            const b = BASE[u.team];
            const a = rand(TAU), rad = rand(8, 34);
            u.x = b.x + Math.cos(a) * rad; u.y = b.y + Math.sin(a) * rad;
            u.hp = u.maxHp; u.alive = true; u.lastHitT = -9; u.fireCd = rand(0.2, 0.6);
            this.parts.burst(u.x, u.y, { n: 12, colors: [TEAM_COLOR[u.team], '#ffffff'], speed: [40, 170], life: [0.3, 0.6], size: [2, 4], drag: 2 });
          }
          continue;
        }
        // 체력 자연 회복
        if (this.tPlay - u.lastHitT > 3.5 && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + 11 * dt);

        if (u.isBot) this._botThink(u, dt);
        if (this.ending) { u.mx = 0; u.my = 0; }

        const curPt = this.ptById.get(this._pointIn(u));
        const bm = this._buffMul(u.team, u, curPt);
        // 이동
        const [nx, ny] = norm(u.mx, u.my);
        const mag = Math.min(1, Math.hypot(u.mx, u.my));
        const sp = u.cls.speed * bm.speed * (u.speedT > 0 ? 1.9 : 1);
        u.x = clamp(u.x + nx * sp * mag * dt, FX + 18, FX + FW - 18);
        u.y = clamp(u.y + ny * sp * mag * dt, FY + 18, FY + FH - 18);
        if (mag > 0.2) u.angle = Math.atan2(ny, nx);

        // 자동 교전 (사거리 내 가장 가까운 적)
        u.fireCd -= dt;
        if (u.fireCd <= 0) {
          let best = null, bd = u.cls.range;
          for (const o of this.units) {
            if (!o.alive || o.team === u.team) continue;
            const d = dist(u.x, u.y, o.x, o.y);
            if (d < bd) { bd = d; best = o; }
          }
          if (best) {
            u.fireCd = u.cls.rate;
            const dmgBase = 17 * u.cls.atk * bm.atk;
            this._hitUnit(best, dmgBase, u);
            this.tracers.push({
              x1: u.x + Math.cos(u.angle) * 12, y1: u.y + Math.sin(u.angle) * 12 - 6,
              x2: best.x + rand(-6, 6), y2: best.y + rand(-6, 6) - 4,
              color: TEAM_COLOR[u.team], life: 0.16, max: 0.16,
            });
            this.parts.burst(best.x, best.y - 4, { n: 3, colors: [TEAM_COLOR[u.team], '#ffffff', '#ffe08a'], speed: [40, 150], life: [0.12, 0.3], size: [1.5, 3.5] });
            if (!u.isBot || !best.isBot) {
              if (this.t - this.lastSfxShot > 0.09) { this.lastSfxShot = this.t; this.sfx.tick(); }
            }
          } else {
            u.fireCd = 0.08;
          }
        }
      }

      // 유닛끼리 겹침 분리
      for (let i = 0; i < this.units.length; i++) {
        const a = this.units[i];
        if (!a.alive) continue;
        for (let j = i + 1; j < this.units.length; j++) {
          const b = this.units[j];
          if (!b.alive) continue;
          const dx = b.x - a.x, dy = b.y - a.y;
          const d = Math.hypot(dx, dy);
          if (d > 0.01 && d < 26) {
            const push = (26 - d) / 2;
            const nx = dx / d, ny = dy / d;
            a.x -= nx * push; a.y -= ny * push;
            b.x += nx * push; b.y += ny * push;
          }
        }
      }

      // 거점 점령 처리
      for (const P of this.points) this._updatePoint(P, dt);

      // 점수 (점령 거점당 초당)
      for (const P of this.points) {
        if (P.owner) this.teams[P.owner].score += POINT_RATE * dt;
      }

      // 🎁 보급 상자 스폰 / 획득
      this.pickupT -= dt;
      if (this.pickups.length < 2 && this.pickupT <= 0) {
        this.pickupT = rand(9, 12);
        for (let tries = 0; tries < 10; tries++) {
          const px = rand(FX + 70, FX + FW - 70), py = rand(FY + 70, FY + FH - 120);
          let ok = true;
          if (dist(px, py, BASE.red.x, BASE.red.y) < 90 || dist(px, py, BASE.blue.x, BASE.blue.y) < 90) ok = false;
          for (const P of this.points) if (dist(px, py, P.x, P.y) < P.r + 20) { ok = false; break; }
          if (!ok) continue;
          this.pickups.push({ x: px, y: py, life: 22 });
          break;
        }
      }
      for (let i = this.pickups.length - 1; i >= 0; i--) {
        const pk = this.pickups[i];
        pk.life -= dt;
        if (pk.life <= 0) { this.pickups.splice(i, 1); continue; }
        for (const u of this.units) {
          if (!u.alive || u.item || this.ending) continue;
          if (dist(u.x, u.y, pk.x, pk.y) < 30) {
            const keys = Object.keys(TC_ITEMS);
            const key = keys[Math.floor(Math.random() * keys.length)];
            u.item = key;
            this.pickups.splice(i, 1);
            this.sfx.join();
            this.host.say(`🎁 ${u.name} '${TC_ITEMS[key].name}' 획득!`, { minGap: 0.4 });
            this.floats.push({ x: u.x, y: u.y - 34, text: `🎁 ${TC_ITEMS[key].name}`, color: '#ffe08a', size: 16, life: 1.1, max: 1.1 });
            this.parts.burst(pk.x, pk.y, { n: 14, colors: ['#ffe08a', '#ffffff', u.color], speed: [50, 200], life: [0.25, 0.55], size: [2, 5], drag: 2 });
            if (u.isBot) this._useItem(u);
            break;
          }
        }
      }
      // 💥 포격 공습
      for (let i = this.strikes.length - 1; i >= 0; i--) {
        const s = this.strikes[i];
        s.t -= dt;
        if (s.t <= 0) {
          const enemy = s.team === 'red' ? 'blue' : 'red';
          for (const o of this.units) {
            if (!o.alive || o.team !== enemy) continue;
            if (dist(o.x, o.y, s.x, s.y) < 118) {
              const by = this.units.find((x) => x.team === s.team && x.name === s.byName) || null;
              this._hitUnit(o, 55, by);
            }
          }
          this.parts.burst(s.x, s.y, { n: 46, colors: ['#ffd24d', '#ff8a3c', '#ff5540', '#ffffff'], speed: [90, 420], life: [0.35, 0.9], size: [3, 7], drag: 1.8 });
          this.pings.push({ x: s.x, y: s.y, color: '#ff8a3c', t: 0, life: 0.9 });
          this.shake = 18;
          this.sfx.hit();
          this.host.say(`💥 포격 공습 발사! 범위 내 적들에게 큰 피해!`, { minGap: 0.5 });
          this.strikes.splice(i, 1);
        }
      }

      // 봇 작전 발동
      for (const team of ['red', 'blue']) {
        const T = this.teams[team];
        if (T.cmdCd <= 0 && this.tPlay > 3 && !this.ending) {
          T.botCmdDelay -= dt;
          if (T.botCmdDelay <= 0) {
            const mine = this.points.filter((p) => p.owner === team).length;
            const enemy = this.points.filter((p) => p.owner && p.owner !== team).length;
            const botTeam = this.units.filter((u) => u.team === team && u.isBot && u.alive);
            if (botTeam.length) {
              let cmd;
              if (this.ptById.get('A').owner !== team && (this.ptById.get('A').enemies > 0 || Math.random() < 0.5)) cmd = 'holdA';
              else if (enemy > 0 && mine <= enemy) cmd = Math.random() < 0.55 ? 'assault' : 'flank';
              else cmd = pick(['assault', 'flank', 'holdA']);
              const by = pick(botTeam).name;
              this._useCommand(team, cmd, by);
            } else T.botCmdDelay = 3;
          }
        }
      }

      // 승리 조건
      const rS = this.teams.red.score, bS = this.teams.blue.score;
      if (!this.ending) {
        if (rS >= TARGET_SCORE || bS >= TARGET_SCORE || timeLeft <= 0) {
          this._endMatch(rS >= TARGET_SCORE ? 'red' : bS >= TARGET_SCORE ? 'blue' : (rS >= bS ? 'red' : 'blue'));
        }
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

  _pointIn(u) {
    for (const P of this.points) {
      if (Math.hypot(u.x - P.x, u.y - P.y) <= P.r + 4) return P.id;
    }
    return null;
  }

  _countPoint(P) {
    let rc = 0, bc = 0, rCap = 0, bCap = 0;
    for (const u of this.units) {
      if (!u.alive) continue;
      if (Math.hypot(u.x - P.x, u.y - P.y) > P.r) continue;
      const capMul = u.cls.cap * (this._buffMul(u.team, u, P).cap);
      if (u.team === 'red') { rc++; rCap += capMul; } else { bc++; bCap += capMul; }
    }
    P._rc = rc; P._bc = bc; P._rCap = rCap; P._bCap = bCap;
    P.redN = rc; P.blueN = bc;
  }

  _updatePoint(P, dt) {
    const rCap = P._rCap || 0, bCap = P._bCap || 0;
    let atkTeam = null;
    if (rCap > bCap) atkTeam = 'red';
    else if (bCap > rCap) atkTeam = 'blue';

    if (atkTeam) {
      if (P.owner === atkTeam) {
        // 이미 우리 거점 → 남은 게이지 정리
        if (P.gauge > 0) P.gauge = Math.max(0, P.gauge - 30 * dt);
        P.challenger = null;
        return;
      }
      if (P.challenger !== atkTeam) { P.challenger = atkTeam; P.gauge = 0; }
      const cap = atkTeam === 'red' ? rCap : bCap;
      P.gauge += (8 + 4.5 * cap) * dt;
      if (P.gauge >= 100) {
        const wasOwner = P.owner;
        P.owner = atkTeam;
        P.gauge = 0;
        P.challenger = null;
        P.pulse = 1;
        const tn = TEAM_NAME[atkTeam];
        if (wasOwner && wasOwner !== atkTeam) this.host.say(`🔄 ${tn} ${P.id}거점 탈환!!`, { minGap: 0.4 });
        else this.host.say(`🚩 ${tn} ${P.id}거점 점령!`, { minGap: 0.4 });
        this.sfx.correct();
        this.parts.burst(P.x, P.y, { n: 30, colors: [TEAM_COLOR[atkTeam], '#ffffff', '#ffe08a'], speed: [70, 300], life: [0.4, 0.9], size: [2, 5.5], drag: 1.6 });
        this.floats.push({ x: P.x, y: P.y - 70, text: `${P.id} 점령!`, color: TEAM_COLOR[atkTeam], size: 28, life: 1.3, max: 1.3 });
      }
    } else {
      // 우세 팀 없음 → 게이지 감소
      if (P.owner === null) {
        P.gauge = Math.max(0, P.gauge - 7 * dt);
        if (P.gauge <= 0) P.challenger = null;
      } else {
        // 방어 중: 침입자가 없으면 게이지 서서히 리셋
        P.gauge = Math.max(0, P.gauge - 16 * dt);
        if (P.gauge <= 0) P.challenger = null;
      }
    }
  }

  _hitUnit(target, dmgBase, attacker) {
    if (!target.alive) return;
    const pt = this.ptById.get(this._pointIn(target));
    const tm = this._buffMul(target.team, target, pt);
    let mul = tm.dmgTaken;
    if (target.shieldT > 0) mul *= 0.3;
    if (this.tPlay < this.teams[target.team].stealthUntil) mul *= 0.7;
    const dmg = dmgBase * mul;
    target.hp -= dmg;
    target.lastHitT = this.tPlay;
    target.hitFlash = 1;
    if (target.hp <= 0) this._kill(target, attacker);
  }

  _kill(target, killer) {
    if (!target.alive) return;
    target.alive = false;
    target.hp = 0;
    target.respawnT = RESPAWN_T;
    target.deaths++;
    if (killer && killer !== target) {
      killer.kills++;
      this.teams[killer.team].kills++;
      this.teams[killer.team].score += KILL_SCORE;
      this.host.say(`⚔️ ${killer.name} → ${target.name} 제압! (+${KILL_SCORE}점)`, { minGap: 1.0 });
    }
    this.parts.burst(target.x, target.y, {
      n: 18, colors: [TEAM_COLOR[target.team], '#ffffff', target.color], speed: [50, 240], life: [0.3, 0.7], size: [2, 5], drag: 2,
    });
    this.floats.push({ x: target.x, y: target.y - 26, text: '💥 제압!', color: TEAM_SOFT[killer ? killer.team : target.team], size: 18, life: 1.0, max: 1.0 });
    if (!target.isBot || !killer || !killer.isBot) this.sfx.hit();
  }

  _alliesHeading(P, team, except) {
    let n = 0;
    for (const u of this.units) {
      if (u === except || !u.alive || u.isBot !== true || u.team !== team) continue;
      if (u.bot && u.bot.mode !== 'retreat' && u.bot.target === P.id) n++;
    }
    return n;
  }

  _botThink(u, dt) {
    const b = u.bot;
    const T = this.teams[u.team];
    const buff = this._activeBuff(u.team);
    const home = BASE[u.team];

    if (u.hp < u.maxHp * 0.3 && buff !== 'holdA') b.mode = 'retreat';
    if (b.mode === 'retreat' && (u.hp > u.maxHp * 0.78 || buff === 'holdA')) { b.mode = 'fight'; b.think = 0; }

    // 봇 스킬 사용
    if (u.skillCd <= 0 && !this.ending) {
      if (u.clsKey === 'assault') {
        const nearE = this.units.find((o) => o.alive && o.team !== u.team && dist(o.x, o.y, u.x, u.y) < 96);
        if (nearE && Math.random() < dt * 4) {
          u.angle = Math.atan2(nearE.y - u.y, nearE.x - u.x);
          this._useSkill(u);
        }
      } else if (u.clsKey === 'guard') {
        if (u.hp < u.maxHp * 0.72 && Math.random() < dt * 2.2) this._useSkill(u);
      } else if (Math.random() < dt * 0.8) {
        this._useSkill(u);
      }
    }

    if (b.mode === 'retreat') {
      const d = dist(u.x, u.y, home.x, home.y);
      if (d > 26) { const [nx, ny] = norm(home.x - u.x, home.y - u.y); u.mx = nx; u.my = ny; }
      else { u.mx = 0; u.my = 0; }
      return;
    }

    b.think -= dt;
    if (b.think <= 0 || !b.target) {
      b.think = rand(1.3, 2.4);
      let target = null;
      if (buff === 'holdA') target = this.ptById.get('A');
      else if (buff === 'flank') {
        const ep = this.points.filter((p) => p.owner !== u.team);
        target = ep.length ? ep.slice().sort((a, b2) => (a._rc + a._bc) - (b2._rc + b2._bc))[0] : this.ptById.get('C');
      } else {
        let best = null, bs = -1e9;
        for (const P of this.points) {
          let s = rand(0, 7);
          if (P.owner !== u.team) s += 30;
          if (P.owner === u.team && (P._rc + P._bc) > 0) s += 12;
          if (P.id === b.pref) s += 15;
          if (P.owner === u.team && P._rc + P._bc === 0) s -= 32;
          s -= this._alliesHeading(P, u.team, u) * 11;
          s -= dist(u.x, u.y, P.x, P.y) * 0.022;
          if (s > bs) { bs = s; best = P; }
        }
        target = best || this.ptById.get('A');
      }
      b.target = target.id;
    }
    const P = this.ptById.get(b.target) || this.points[0];
    const wob = Math.sin(this.tPlay * 1.7 + b.wob) * 0.35;
    const ang = b.slotAngle + wob;
    const tx = P.x + Math.cos(ang) * b.slotRad, ty = P.y + Math.sin(ang) * b.slotRad;
    const d = dist(u.x, u.y, tx, ty);
    if (d > 10) { const [nx, ny] = norm(tx - u.x, ty - u.y); u.mx = nx; u.my = ny; } else { u.mx = 0; u.my = 0; }
  }

  _endMatch(winner) {
    if (this.ending) return;
    this.ending = true;
    this.winnerTeam = winner;
    this.finishDelay = 2.3;
    const tn = TEAM_NAME[winner];
    this.banner = { text: `🏆 ${tn} 승리!!`, sub: `최종 점수 🔴 ${Math.round(this.teams.red.score)} : 🔵 ${Math.round(this.teams.blue.score)}`, team: winner, t: 0, life: 2.4 };
    this.host.say(`🏆 ${tn} 승리! 최종 점수 ${Math.round(this.teams.red.score)} : ${Math.round(this.teams.blue.score)}`, { minGap: 0 });
    this.confetti.burst(110);
  }

  getStateFor(pid) {
    const u = this.byId.get(pid);
    if (!u) return null;
    const T = this.teams[u.team];
    const buff = this._activeBuff(u.team);
    return {
      g: 'tactical', phase: this.phase,
      cd: this.phase === 'countdown' ? Math.max(0, this.cd) : 0,
      go: this.goFlash > 0 ? 1 : 0,
      timer: Math.max(0, TIME_LIMIT - this.tPlay),
      team: u.team, cls: u.clsKey,
      hp: Math.round(u.hp), maxHp: u.maxHp, alive: u.alive, respawn: Math.max(0, Math.ceil(u.respawnT)),
      redScore: Math.round(this.teams.red.score), blueScore: Math.round(this.teams.blue.score),
      target: TARGET_SCORE,
      ownerA: this.points[0].owner || '', ownerB: this.points[1].owner || '', ownerC: this.points[2].owner || '',
      gaugeA: Math.round(this.points[0].gauge), gATeam: this.points[0].challenger || '',
      gaugeB: Math.round(this.points[1].gauge), gBTeam: this.points[1].challenger || '',
      gaugeC: Math.round(this.points[2].gauge), gCTeam: this.points[2].challenger || '',
      cmdCd: Math.ceil(T.cmdCd), cmdReady: T.cmdCd <= 0 && this.phase === 'play' && !this.ending,
      buff, buffLeft: T.buff ? Math.max(0, Math.ceil(T.buff.until - this.tPlay)) : 0,
      kills: u.kills, deaths: u.deaths,
      ending: !!this.ending, winnerTeam: this.winnerTeam || '',
      skillCd: Math.ceil(u.skillCd), skillMax: TC_SKILL_CD, skillReady: u.skillCd <= 0 && u.alive && this.phase === 'play' && !this.ending,
      skillName: TC_SKILLS[u.clsKey].name, skillIco: TC_SKILLS[u.clsKey].ico,
      item: u.item || '', itemName: u.item ? TC_ITEMS[u.item].name : '', itemIco: u.item ? TC_ITEMS[u.item].ico : '',
      shield: u.shieldT > 0, speedUp: u.speedT > 0, stealth: this.tPlay < T.stealthUntil,
    };
  }

  _buildResult() {
    const wt = this.winnerTeam || (this.teams.red.score >= this.teams.blue.score ? 'red' : 'blue');
    const win = this.units.filter((u) => u.team === wt).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    const lose = this.units.filter((u) => u.team !== wt).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    const rows = [...win, ...lose].map((u, i) => ({
      rank: i + 1, playerId: u.id, name: u.name, color: TEAM_COLOR[u.team],
      value: `${TEAM_NAME[u.team]} · ${u.cls.ico}${u.cls.name} · 제압 ${u.kills}`,
    }));
    return {
      kicker: '🚩 전술 거점 점령전',
      title: this.teams[wt].score >= TARGET_SCORE ? `${TEAM_NAME[wt]} 목표 점수 달성!` : `${TEAM_NAME[wt]} 승리!`,
      winner: `🔴 ${Math.round(this.teams.red.score)} : 🔵 ${Math.round(this.teams.blue.score)}`,
      winnerId: win.length ? win[0].id : null,
      winnerTeam: wt,
      rows,
    };
  }

  // ---------------- spectator ----------------
  getSpectateInit() {
    return {
      g: 'tactical', PW, CH, target: TARGET_SCORE, timeLimit: TIME_LIMIT,
      points: PT_DEFS, bases: BASE,
      units: this.units.map((u) => ({ id: u.id, name: u.name, color: u.color, team: u.team, cls: u.clsKey })),
    };
  }

  getSnapshot() {
    return {
      g: 'tactical', phase: this.phase, cd: Math.max(0, this.cd), timer: Math.max(0, TIME_LIMIT - this.tPlay),
      ending: this.ending, winnerTeam: this.winnerTeam || '',
      redScore: Math.round(this.teams.red.score), blueScore: Math.round(this.teams.blue.score), target: TARGET_SCORE,
      points: this.points.map((p) => ({ id: p.id, o: p.owner || '', g: Math.round(p.gauge), c: p.challenger || '', rn: p._rc || 0, bn: p._bc || 0 })),
      units: this.units.map((u) => ({
        id: u.id, x: Math.round(u.x), y: Math.round(u.y), hp: Math.round(u.hp), m: u.maxHp, al: u.alive ? 1 : 0,
        k: u.kills, te: u.team, cl: u.clsKey,
      })),
      buffs: { red: this._activeBuff('red') || '', blue: this._activeBuff('blue') || '' },
      banner: this.banner ? { text: this.banner.text, team: this.banner.team } : null,
      rows: [...this.units].sort((a, b) => b.kills - a.kills).map((u, i) => ({
        r: i + 1, id: u.id, name: u.name, color: TEAM_COLOR[u.team],
        v: `${u.cls.ico} 제압 ${u.kills}`, b: clamp(u.hp / u.maxHp, 0, 1),
      })),
    };
  }

  // ---------------- render ----------------
  render(ctx, time) {
    ctx.save();
    if (this.shake > 0.2) ctx.translate(rand(-1, 1) * this.shake, rand(-1, 1) * this.shake);

    // 배경
    const bg = ctx.createLinearGradient(0, 0, 0, CH);
    bg.addColorStop(0, '#081422');
    bg.addColorStop(1, '#0b1d2e');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, PW, CH);

    // 전술 지도 판
    rr(ctx, FX, FY, FW, FH, 26);
    const mg = ctx.createRadialGradient(490, 380, 60, 490, 380, 560);
    mg.addColorStop(0, '#173a4c');
    mg.addColorStop(0.6, '#102a3a');
    mg.addColorStop(1, '#0b1c2a');
    ctx.fillStyle = mg;
    ctx.fill();
    ctx.save();
    rr(ctx, FX, FY, FW, FH, 26);
    ctx.clip();
    // 지도 격자
    ctx.strokeStyle = 'rgba(120, 200, 230, 0.08)';
    ctx.lineWidth = 1;
    for (let x = FX; x <= FX + FW; x += 46.5) { ctx.beginPath(); ctx.moveTo(x, FY); ctx.lineTo(x, FY + FH); ctx.stroke(); }
    for (let y = FY; y <= FY + FH; y += 46.5) { ctx.beginPath(); ctx.moveTo(FX, y); ctx.lineTo(FX + FW, y); ctx.stroke(); }
    // 지형 등고선
    ctx.strokeStyle = 'rgba(110, 190, 170, 0.14)';
    ctx.lineWidth = 2;
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      const rx = 120 + k * 90, ry = 60 + k * 46;
      ctx.ellipse(300, 160, rx, ry, 0.3, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(720, 590, rx, ry, -0.25, 0, TAU);
      ctx.stroke();
    }
    // 강줄기
    ctx.strokeStyle = 'rgba(70, 150, 200, 0.22)';
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(FX - 10, 140);
    ctx.bezierCurveTo(250, 200, 330, 330, 470, 420);
    ctx.bezierCurveTo(600, 500, 760, 420, FX + FW + 10, 370);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(120, 200, 240, 0.14)';
    ctx.lineWidth = 6;
    ctx.stroke();
    // 도로 (점성 연결)
    ctx.setLineDash([10, 10]);
    ctx.strokeStyle = 'rgba(220, 230, 200, 0.16)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(BASE.red.x, BASE.red.y);
    ctx.lineTo(PT_DEFS[1].x, PT_DEFS[1].y);
    ctx.lineTo(PT_DEFS[0].x, PT_DEFS[0].y);
    ctx.lineTo(PT_DEFS[2].x, PT_DEFS[2].y);
    ctx.lineTo(BASE.blue.x, BASE.blue.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // 베이스
    for (const team of ['red', 'blue']) {
      const b = BASE[team];
      const tc = TEAM_COLOR[team];
      ctx.save();
      ctx.shadowColor = tc; ctx.shadowBlur = 22;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU + Math.PI / 6;
        const px = b.x + Math.cos(a) * 34, py = b.y + Math.sin(a) * 34;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = rgba(tc, 0.2);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = tc;
      ctx.stroke();
      ctx.restore();
      txt(ctx, team === 'red' ? '🔴' : '🔵', b.x, b.y - 4, { size: 22, align: 'center' });
      txt(ctx, team === 'red' ? '레드 기지' : '블루 기지', b.x, b.y + 52, { size: 12.5, weight: 800, color: TEAM_SOFT[team], align: 'center', stroke: 'rgba(5,12,22,0.8)', strokeW: 3 });
    }
    ctx.restore();
    rr(ctx, FX, FY, FW, FH, 26);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(120, 200, 230, 0.25)';
    ctx.stroke();

    // 거점
    for (const P of this.points) {
      const owned = P.owner ? TEAM_COLOR[P.owner] : null;
      const chColor = P.challenger ? TEAM_COLOR[P.challenger] : '#cfe6ff';
      ctx.save();
      // 외곽 점선 원
      ctx.setLineDash([10, 8]);
      ctx.lineDashOffset = time * 14;
      ctx.beginPath();
      ctx.arc(P.x, P.y, P.r, 0, TAU);
      ctx.strokeStyle = owned ? rgba(owned, 0.75) : 'rgba(180, 220, 255, 0.35)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.setLineDash([]);
      // 내부 채움
      const g = ctx.createRadialGradient(P.x, P.y, 8, P.x, P.y, P.r);
      g.addColorStop(0, owned ? rgba(owned, 0.34) : 'rgba(140, 190, 230, 0.14)');
      g.addColorStop(1, owned ? rgba(owned, 0.1) : 'rgba(140, 190, 230, 0.04)');
      ctx.beginPath();
      ctx.arc(P.x, P.y, P.r, 0, TAU);
      ctx.fillStyle = g;
      ctx.fill();
      // 점령 게이지 호
      if (P.gauge > 0.5 && P.challenger) {
        ctx.beginPath();
        ctx.arc(P.x, P.y, P.r - 7, -Math.PI / 2, -Math.PI / 2 + TAU * (P.gauge / 100));
        ctx.strokeStyle = TEAM_COLOR[P.challenger];
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.shadowColor = TEAM_COLOR[P.challenger]; ctx.shadowBlur = 14;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
      // 펄스
      if (P.pulse > 0) {
        ctx.globalAlpha = P.pulse * 0.7;
        ctx.beginPath();
        ctx.arc(P.x, P.y, P.r + (1 - P.pulse) * 32, 0, TAU);
        ctx.strokeStyle = owned || '#fff'; ctx.lineWidth = 4; ctx.stroke();
        ctx.globalAlpha = 1;
      }
      // 이름
      txt(ctx, P.id, P.x, P.y - 4, {
        size: 46, weight: 900, family: HEAVY, align: 'center',
        color: owned ? '#ffffff' : 'rgba(210, 232, 255, 0.75)',
        stroke: 'rgba(5, 12, 24, 0.7)', strokeW: 7, shadow: true,
      });
      const statusTxt = P.owner
        ? (P.challenger && P.challenger !== P.owner && P.gauge > 1 ? `⚠️ 점령당하는 중 ${Math.round(P.gauge)}%` : `${TEAM_NAME[P.owner]} 점령`)
        : (P.challenger && P.gauge > 1 ? `${TEAM_NAME[P.challenger]} 점령 중 ${Math.round(P.gauge)}%` : '중립');
      const stColor = P.challenger && P.challenger !== P.owner && P.gauge > 1 ? TEAM_COLOR[P.challenger] : (owned ? TEAM_SOFT[P.owner] : '#a9c4e0');
      pill(ctx, statusTxt, P.x, P.y + P.r - 12, { bg: 'rgba(5, 12, 24, 0.8)', color: stColor, size: 12, h: 22, padX: 10, border: owned ? rgba(owned, 0.6) : null });
      // 인원 표시
      if ((P._rc || 0) + (P._bc || 0) > 0) {
        pill(ctx, `🔴 ${P._rc || 0}  🔵 ${P._bc || 0}`, P.x, P.y - P.r - 12, { bg: 'rgba(5, 12, 24, 0.78)', color: '#eaf3ff', size: 12, h: 22, padX: 10 });
      }
      ctx.restore();
    }

    // 🎁 보급 상자
    for (const pk of this.pickups) drawPickup(ctx, pk.x, pk.y, time);
    // 💥 포격 공습 예고 표적
    for (const s of this.strikes) {
      const k = 1 - s.t / s.max;
      ctx.save();
      ctx.globalAlpha = 0.55 + 0.4 * Math.sin(time * 18);
      ctx.beginPath();
      ctx.arc(s.x, s.y, 118, 0, TAU);
      ctx.strokeStyle = '#ff6a4d'; ctx.lineWidth = 4; ctx.setLineDash([12, 8]); ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(s.x, s.y, 118 * k, 0, TAU);
      ctx.fillStyle = 'rgba(255, 90, 60, 0.16)'; ctx.fill();
      ctx.beginPath();
      ctx.moveTo(s.x - 20, s.y); ctx.lineTo(s.x + 20, s.y); ctx.moveTo(s.x, s.y - 20); ctx.lineTo(s.x, s.y + 20);
      ctx.strokeStyle = '#ff8a5c'; ctx.lineWidth = 3; ctx.stroke();
      ctx.restore();
      txt(ctx, '💥 포격!', s.x, s.y - 128, { size: 15, weight: 900, color: '#ffb08a', align: 'center', stroke: 'rgba(5,10,24,0.85)', strokeW: 4 });
    }

    // 핑 + 작전 화살표
    for (const p of this.pings) {
      const k = p.t / p.life;
      for (let r = 0; r < 3; r++) {
        const kk = clamp(k - r * 0.14, 0, 1);
        if (kk <= 0) continue;
        ctx.save();
        ctx.globalAlpha = (1 - kk) * 0.9;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 20 + kk * 110, 0, TAU);
        ctx.strokeStyle = p.color; ctx.lineWidth = 4; ctx.stroke();
        ctx.restore();
      }
    }
    for (const a of this.arrows) {
      const k = clamp(a.t / a.life, 0, 1);
      const fade = k < 0.2 ? k / 0.2 : 1 - Math.max(0, (k - 0.65) / 0.35);
      const dx = a.x2 - a.x1, dy = a.y2 - a.y1;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      const pad = 44;
      const sx = a.x1 + ux * pad, sy = a.y1 + uy * pad;
      const ex = a.x2 - ux * pad, ey = a.y2 - uy * pad;
      // 흐르는 점선 화살표
      const prog = Math.min(1, a.t / 0.5);
      const cx = sx + (ex - sx) * prog, cy = sy + (ey - sy) * prog;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.strokeStyle = a.color;
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.setLineDash([16, 12]);
      ctx.lineDashOffset = -time * 80;
      ctx.shadowColor = a.color; ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(cx, cy);
      ctx.stroke();
      ctx.setLineDash([]);
      // 화살촉
      ctx.translate(cx, cy);
      ctx.rotate(Math.atan2(uy, ux));
      ctx.beginPath();
      ctx.moveTo(16, 0); ctx.lineTo(-8, -12); ctx.lineTo(-8, 12);
      ctx.closePath();
      ctx.fillStyle = a.color;
      ctx.fill();
      ctx.restore();
    }

    // 트레이서 (사격)
    for (const tr of this.tracers) {
      const a = clamp(tr.life / tr.max, 0, 1);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.strokeStyle = tr.color;
      ctx.lineWidth = 3;
      ctx.shadowColor = tr.color; ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(tr.x1, tr.y1); ctx.lineTo(tr.x2, tr.y2);
      ctx.stroke();
      ctx.restore();
    }

    // 유닛
    const sorted = this.units.slice().sort((a, b) => a.y - b.y);
    for (const u of sorted) {
      if (!u.alive) continue;
      const tc = TEAM_COLOR[u.team];
      const bob = Math.sin(time * 6 + u.bob) * 1.3;
      const stealth = this.tPlay < this.teams[u.team].stealthUntil;
      ctx.save();
      if (stealth) ctx.globalAlpha = 0.62;
      // 그림자
      ctx.fillStyle = 'rgba(0, 6, 16, 0.4)';
      ctx.beginPath();
      ctx.ellipse(u.x, u.y + 15, 15, 6, 0, 0, TAU);
      ctx.fill();
      // 팀 링
      ctx.beginPath();
      ctx.arc(u.x, u.y + bob, 16.5, 0, TAU);
      ctx.fillStyle = shade(tc, -0.18);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = tc;
      ctx.shadowColor = tc; ctx.shadowBlur = 10;
      ctx.stroke();
      ctx.shadowBlur = 0;
      // 안쪽: 플레이어 색
      ctx.beginPath();
      ctx.arc(u.x, u.y + bob, 11.5, 0, TAU);
      ctx.fillStyle = u.color;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.stroke();
      // 병과 아이콘
      txt(ctx, u.cls.ico, u.x, u.y + bob + 1, { size: 14, align: 'center' });
      // 피격 플래시
      if (u.hitFlash > 0) {
        ctx.globalAlpha = u.hitFlash * 0.6;
        ctx.beginPath(); ctx.arc(u.x, u.y + bob, 18, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill();
        ctx.globalAlpha = 1;
      }
      // 체력바
      const hw = 34;
      rr(ctx, u.x - hw / 2, u.y + bob - 27, hw, 5.5, 2.5);
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fill();
      const hpk = clamp(u.hp / u.maxHp, 0, 1);
      rr(ctx, u.x - hw / 2, u.y + bob - 27, Math.max(2, hw * hpk), 5.5, 2.5);
      ctx.fillStyle = hpk > 0.5 ? '#3ee6a8' : hpk > 0.25 ? '#ffd24d' : '#ff5568';
      ctx.fill();
      // 버프 오라
      const bm = this._buffMul(u.team, u, null);
      if (bm.type === 'assault') {
        ctx.beginPath(); ctx.arc(u.x, u.y + bob, 20, 0, TAU);
        ctx.strokeStyle = 'rgba(255, 150, 80, 0.8)'; ctx.lineWidth = 2; ctx.stroke();
      } else if (bm.type === 'flank') {
        ctx.beginPath(); ctx.arc(u.x, u.y + bob, 20, 0, TAU);
        ctx.setLineDash([4, 4]); ctx.strokeStyle = 'rgba(62, 230, 168, 0.85)'; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
      } else if (bm.type === 'holdA') {
        ctx.beginPath(); ctx.arc(u.x, u.y + bob, 20, 0, TAU);
        ctx.strokeStyle = 'rgba(95, 216, 255, 0.85)'; ctx.lineWidth = 2.5; ctx.stroke();
      }
      // 🛡️ 철벽 방패 / 💨 고속 침투
      if (u.shieldT > 0) {
        ctx.beginPath(); ctx.arc(u.x, u.y + bob, 22, 0, TAU);
        ctx.strokeStyle = '#9fe3ff'; ctx.lineWidth = 4; ctx.shadowColor = '#5fdcff'; ctx.shadowBlur = 12; ctx.stroke();
        ctx.shadowBlur = 0;
      }
      if (u.speedT > 0) {
        ctx.beginPath(); ctx.arc(u.x, u.y + bob, 20, 0, TAU);
        ctx.setLineDash([5, 5]); ctx.strokeStyle = '#8dffcf'; ctx.lineWidth = 3; ctx.stroke(); ctx.setLineDash([]);
      }
      // 이름
      pill(ctx, u.name, u.x, u.y + 30, { bg: 'rgba(5, 12, 24, 0.74)', color: '#eef5ff', size: 11, h: 18, padX: 7, border: rgba(tc, 0.8) });
      ctx.restore();
    }
    // 부활 대기 표시
    for (const u of this.units) {
      if (u.alive) continue;
      const b = BASE[u.team];
      txt(ctx, `⏳ ${u.name} ${Math.ceil(u.respawnT)}초`, b.x, b.y + 82 + (this.units.filter((x) => !x.alive && x.team === u.team).indexOf(u) || 0) * 16, {
        size: 11.5, weight: 800, color: TEAM_SOFT[u.team], align: 'center', stroke: 'rgba(5,12,24,0.8)', strokeW: 3,
      });
    }

    this.parts.draw(ctx);
    for (const f of this.floats) {
      const a = clamp(f.life / f.max, 0, 1);
      txt(ctx, f.text, f.x, f.y, { size: f.size || 18, weight: 900, color: f.color, align: 'center', stroke: 'rgba(5,12,24,0.9)', strokeW: 5, alpha: a });
    }
    this.snow.draw(ctx);
    this.confetti.draw(ctx);

    // ---- 상단 HUD: 점수판 ----
    drawTopHud(ctx, '전술 거점 점령전', '🚩', {
      code: this.host.code, accent: '#ffb347',
      center: fmtTime(Math.max(0, TIME_LIMIT - Math.min(TIME_LIMIT, this.tPlay))),
    });
    const rS = Math.round(this.teams.red.score), bS = Math.round(this.teams.blue.score);
    const barW = 300, barY = 62;
    // 좌: 레드 점수, 우: 블루 점수, 중앙: 목표 진행 바
    pill(ctx, `🔴 ${rS}`, PW / 2 - 190, 79, { bg: 'rgba(255, 85, 104, 0.22)', color: '#ffb3bb', size: 19, h: 34, padX: 16, border: 'rgba(255, 85, 104, 0.6)', family: HEAVY });
    pill(ctx, `${bS} 🔵`, PW / 2 + 190, 79, { bg: 'rgba(77, 139, 255, 0.24)', color: '#b7d0ff', size: 19, h: 34, padX: 16, border: 'rgba(77, 139, 255, 0.6)', family: HEAVY });
    const bx = PW / 2 - barW / 2;
    rr(ctx, bx, barY + 2, barW, 14, 7);
    ctx.fillStyle = 'rgba(8, 14, 34, 0.75)'; ctx.fill();
    rr(ctx, bx, barY + 2, barW * clamp(rS / TARGET_SCORE, 0, 1), 14, 7);
    ctx.fillStyle = '#ff5568'; ctx.fill();
    rr(ctx, bx, barY + 2, barW, 14, 7);
    ctx.fillStyle = 'rgba(8, 14, 34, 0.55)'; ctx.fill();
    rr(ctx, bx, barY + 2, barW, 14, 7);
    ctx.save();
    ctx.beginPath(); ctx.rect(bx + barW / 2, barY, barW / 2, 20); ctx.clip();
    ctx.fillStyle = 'rgba(8, 14, 34, 0.7)'; ctx.fillRect(bx, barY + 2, barW, 14);
    rr(ctx, bx, barY + 2, barW, 14, 7);
    ctx.fillStyle = '#4d8bff'; ctx.fill();
    ctx.restore();
    rr(ctx, bx, barY + 2, barW, 14, 7);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1.5; ctx.stroke();
    txt(ctx, `목표 ${TARGET_SCORE}점`, PW / 2, barY + 28, { size: 11, weight: 800, color: '#9fb6d8', align: 'center' });

    // ---- 우측 전황 패널 ----
    ctx.save();
    rr(ctx, SX, SY, SW, SH, 22);
    ctx.fillStyle = 'rgba(8, 16, 38, 0.84)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(140, 190, 255, 0.2)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    txt(ctx, '📡 실시간 전황', SX + 18, SY + 30, { size: 17, weight: 800, color: '#eaf3ff' });
    // 점수 카드 2개
    const scW = (SW - 44) / 2;
    [['red', rS], ['blue', bS]].forEach(([tm, sc], i) => {
      const x = SX + 16 + i * (scW + 12);
      rr(ctx, x, SY + 48, scW, 62, 14);
      ctx.fillStyle = rgba(TEAM_COLOR[tm], 0.16);
      ctx.fill();
      ctx.strokeStyle = rgba(TEAM_COLOR[tm], 0.55);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      txt(ctx, tm === 'red' ? '🔴 레드' : '🔵 블루', x + scW / 2, SY + 66, { size: 13, weight: 800, color: TEAM_SOFT[tm], align: 'center' });
      txt(ctx, String(sc), x + scW / 2, SY + 92, { size: 26, weight: 900, family: HEAVY, color: '#fff', align: 'center' });
    });
    // 거점 카드
    const ptY = SY + 122;
    this.points.forEach((P, i) => {
      const x = SX + 16;
      const y = ptY + i * 58;
      rr(ctx, x, y, SW - 32, 50, 12);
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fill();
      if (P.owner) {
        rr(ctx, x, y, SW - 32, 50, 12);
        ctx.fillStyle = rgba(TEAM_COLOR[P.owner], 0.16);
        ctx.fill();
        ctx.strokeStyle = rgba(TEAM_COLOR[P.owner], 0.5); ctx.lineWidth = 1.3; ctx.stroke();
      }
      txt(ctx, P.id, x + 22, y + 25, { size: 22, weight: 900, family: HEAVY, align: 'center', color: '#fff' });
      const ownTxt = P.owner ? `${TEAM_NAME[P.owner]} 점령` : '중립';
      txt(ctx, ownTxt, x + 44, y + 17, { size: 13, weight: 800, color: P.owner ? TEAM_SOFT[P.owner] : '#9fb6d8' });
      const gTeam = P.challenger && P.challenger !== P.owner ? P.challenger : null;
      txt(ctx, gTeam && P.gauge > 1 ? `${TEAM_NAME[gTeam]} 점령 중 ${Math.round(P.gauge)}%` : `🔴 ${P._rc || 0}  🔵 ${P._bc || 0}`, x + 44, y + 35, { size: 11.5, weight: 700, color: gTeam ? TEAM_SOFT[gTeam] : '#a9c4e0' });
      // 미니 게이지
      const gbw = 70, gbx = x + SW - 32 - gbw - 10, gby = y + 21;
      rr(ctx, gbx, gby, gbw, 8, 4);
      ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fill();
      if (gTeam && P.gauge > 1) {
        rr(ctx, gbx, gby, gbw * clamp(P.gauge / 100, 0, 1), 8, 4);
        ctx.fillStyle = TEAM_COLOR[gTeam]; ctx.fill();
      }
    });
    // 팀 작전 쿨다운
    const cdY = ptY + 3 * 58 + 6;
    ['red', 'blue'].forEach((tm, i) => {
      const T = this.teams[tm];
      const x = SX + 16 + i * (scW + 12);
      rr(ctx, x, cdY, scW, 46, 12);
      ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fill();
      txt(ctx, tm === 'red' ? '🔴 작전' : '🔵 작전', x + scW / 2, cdY + 13, { size: 11.5, weight: 800, color: TEAM_SOFT[tm], align: 'center' });
      const buff = this._activeBuff(tm);
      const label = buff ? `${CMD_LABEL[buff].ico} ${CMD_LABEL[buff].name}!` : (T.cmdCd > 0 ? `⏳ ${Math.ceil(T.cmdCd)}초` : '✅ 발동 가능');
      txt(ctx, label, x + scW / 2, cdY + 31, { size: 13, weight: 900, color: buff ? '#ffe08a' : '#cfe0f8', align: 'center' });
    });
    // 유닛 목록
    const listY = cdY + 58;
    const rankedU = this.units.slice().sort((a, b) => (b.kills - a.kills) || a.name.localeCompare(b.name));
    const listN = rankedU.length;
    const availH = SY + SH - 14 - listY;
    const rowH = clamp(Math.floor(availH / Math.max(1, listN)) - 3, 22, 36);
    rankedU.forEach((u, i) => {
      const y = listY + i * (rowH + 3);
      rr(ctx, SX + 14, y, SW - 28, rowH, 9);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.02)';
      ctx.fill();
      ctx.beginPath(); ctx.arc(SX + 28, y + rowH / 2, 5, 0, TAU);
      ctx.fillStyle = TEAM_COLOR[u.team]; ctx.fill();
      txt(ctx, `${u.cls.ico} ${u.name}`, SX + 40, y + rowH / 2 + 1, { size: Math.min(13.5, rowH * 0.45), weight: 800, color: u.alive ? '#eef5ff' : '#6f82a3' });
      txt(ctx, `⚔️${u.kills}`, SX + SW - 22, y + rowH / 2 + 1, { size: 12, weight: 800, color: '#ffe08a', align: 'right' });
    });
    ctx.restore();

    // ---- 작전 배너 ----
    if (this.banner) {
      const B = this.banner;
      const k = B.t / B.life;
      const appear = clamp(B.t / 0.25, 0, 1);
      const fade = clamp((B.life - B.t) / 0.35, 0, 1);
      const tc = TEAM_COLOR[B.team];
      ctx.save();
      ctx.globalAlpha = Math.min(appear, fade);
      const bw = 640, bh = 86;
      const bx2 = PW / 2 - bw / 2;
      const by = 112 - (1 - appear) * 24;
      rr(ctx, bx2, by, bw, bh, 22);
      ctx.fillStyle = 'rgba(6, 12, 28, 0.92)';
      ctx.fill();
      ctx.strokeStyle = tc;
      ctx.lineWidth = 3;
      ctx.shadowColor = tc; ctx.shadowBlur = 22;
      ctx.stroke();
      ctx.shadowBlur = 0;
      // 좌우 색 띠
      rr(ctx, bx2, by, 12, bh, 6);
      ctx.fillStyle = tc; ctx.fill();
      txt(ctx, B.text, PW / 2 + 6, by + 34, { size: 34, weight: 900, family: HEAVY, color: '#ffffff', align: 'center', shadow: true });
      if (B.sub) txt(ctx, B.sub, PW / 2 + 6, by + 64, { size: 15, weight: 800, color: TEAM_SOFT[B.team], align: 'center' });
      ctx.restore();
    }

    // 카운트다운
    if (this.phase === 'countdown') {
      drawCountdown(ctx, this.cd, { cx: PW / 2, cy: 370, label: '🚩 전술 거점 점령전' });
    } else if (this.goFlash > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(this.goFlash / 0.9, 0, 1);
      txt(ctx, 'GO!', PW / 2, 370, { size: 180, weight: 900, family: HEAVY, color: '#8dffcf', align: 'center', stroke: 'rgba(8,16,40,0.85)', strokeW: 14, shadow: true });
      ctx.restore();
    }
    // 종료 배너
    if (this.ending && this.winnerTeam && !this.done) {
      const tn = TEAM_NAME[this.winnerTeam];
      ctx.save();
      ctx.fillStyle = 'rgba(5, 10, 24, 0.45)';
      rr(ctx, FX, FY, FW, FH, 26);
      ctx.fill();
      txt(ctx, `🏆 ${tn} 승리!`, PW / 2, 360, { size: 64, weight: 900, family: HEAVY, color: TEAM_COLOR[this.winnerTeam], align: 'center', stroke: 'rgba(5,10,24,0.9)', strokeW: 12, shadow: true });
      txt(ctx, `🔴 ${Math.round(this.teams.red.score)} : 🔵 ${Math.round(this.teams.blue.score)}`, PW / 2, 424, { size: 26, weight: 800, color: '#eaf3ff', align: 'center', stroke: 'rgba(5,10,24,0.8)', strokeW: 6 });
      ctx.restore();
    }

    ctx.restore();
  }
}
