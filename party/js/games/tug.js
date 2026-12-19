// ============================================================
// 5. 🪢 팀 줄다리기 · 난타전 (Tug of War)
//    레드 vs 블루 · 연타로 밧줄 당기기 · 파워 타임 · ⚡피버 스킬 · 🎁아이템
// ============================================================
import { clamp, rand, pick, dist, TAU, rgba, fmtTime, shade } from '../util.js';
import {
  CW, CH, FONT, DISPLAY, HEAVY, rr, txt, pill, drawChar,
  drawStars, drawMountains, SnowFall, Particles, Confetti, drawTopHud, drawCountdown,
} from './common.js';

const TIME_LIMIT = 45;
const ROPE_SHIFT = 230;
const CENTER_X = 640;
const ROPE_Y = 448;
const FEET_Y = 524;

const TUG_ITEMS = {
  shake: { ico: '🤳', name: '화면 흔들기' },
  blizzard: { ico: '🌨️', name: '눈보라 시야 방해' },
  teambuff: { ico: '💪', name: '팀 일제 당기기' },
};
const TUG_SKILL = { ico: '⚡', name: '피버 스킬' };
const TEAM_COLOR = { red: '#ff5568', blue: '#4d8bff' };
const TEAM_NAME = { red: '레드팀', blue: '블루팀' };
const TEAM_SOFT = { red: '#ffb3bb', blue: '#b7d0ff' };

export default class TugGame {
  constructor(host) {
    this.host = host;
    this.id = 'tug';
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
    this.winnerTeam = null;
    this.rope = 0;
    this.shake = 0;
    this.surge = false;
    this.surgeT = 0;
    this.nextSurge = rand(2.6, 4.0);
    this.skillMax = 12;
    this.snow = new SnowFall(46, CW, CH);
    this.parts = new Particles(420);
    this.confetti = new Confetti();
    this.floats = [];

    this.torque = { red: 0, blue: 0 };
    this.teamPulls = { red: 0, blue: 0 };
    this.teamN = { red: 0, blue: 0 };

    // 팀 배정 (auto 균형)
    const players = host.players;
    let rN = players.filter((p) => p.team === 'red').length;
    let bN = players.filter((p) => p.team === 'blue').length;
    this.players = players.map((p) => {
      let team = p.team;
      if (team !== 'red' && team !== 'blue') {
        team = rN <= bN ? 'red' : 'blue';
      }
      if (team === 'red') rN++; else bN++;
      return {
        id: p.id, name: p.name, color: p.color, isBot: !!p.isBot, team,
        pull: 0, taps: 0, contribution: 0, lastTapT: -9,
        skillCd: 0, feverT: 0, item: null, itemDropT: rand(5.5, 8.5), fxShake: 0, fxBlizz: 0,
        bot: p.isBot ? { rate: rand(4.6, 5.7), acc: rand(0, 1), burstT: rand(1.5, 3), burstUntil: 0 } : null,
        bob: rand(TAU), x: 0, y: FEET_Y,
      };
    });
    this.byId = new Map(this.players.map((p) => [p.id, p]));
    // x 좌표 배치
    for (const team of ['red', 'blue']) {
      const arr = this.players.filter((p) => p.team === team);
      this.teamN[team] = arr.length;
      const n = arr.length;
      const spacing = n > 1 ? Math.min(74, 430 / (n - 1)) : 0;
      arr.forEach((p, i) => {
        const offset = (n - 1) * spacing / 2 - i * spacing; // red: +가 중앙쪽
        p.x = team === 'red' ? 348 + offset : 932 - offset;
      });
    }
    this._lastCd = 4;
    this.itemAnnounceT = 0;
  }

  // ---------------- input ----------------
  input(pid, msg) {
    const p = this.byId.get(pid);
    if (!p) return;
    if (msg.t === 'pull') this._pull(p);
    else if (msg.t === 'skill') this._useSkill(p);
    else if (msg.t === 'item') this._useItem(p);
  }

  _pull(p) {
    if (this.phase !== 'play' || this.ending) return;
    if (this.t - p.lastTapT < 0.028) return;
    p.lastTapT = this.t;
    let val = 1;
    if (this.surge) val *= 1.7;
    if (p.feverT > 0) val *= 2;
    this.torque[p.team] += val * 0.95;
    this.teamPulls[p.team] += val;
    p.taps++;
    p.contribution += val;
    p.pull = Math.min(1, p.pull + 0.55);
  }

  _useSkill(p) {
    if (this.phase !== 'play' || this.ending || p.skillCd > 0) return;
    p.skillCd = this.skillMax;
    p.feverT = 5;
    this.sfx.boost();
    this.host.say(`⚡ ${p.name} '${TUG_SKILL.name}' 발동! 5초간 파워 2배!`, { minGap: 0.3 });
    this.parts.burst(p.x, FEET_Y - 46, { n: 18, colors: ['#ffe08a', '#ff9a3c', p.color, '#ffffff'], speed: [50, 230], life: [0.3, 0.6], size: [2, 5], drag: 1.8 });
    this.floats.push({ x: p.x, y: FEET_Y - 86, text: '⚡ 피버!', color: '#ffe08a', size: 20, life: 1.0, max: 1.0 });
  }

  _useItem(p) {
    if (this.phase !== 'play' || this.ending || !p.item) return;
    const key = p.item;
    p.item = null;
    const def = TUG_ITEMS[key];
    const enemy = p.team === 'red' ? 'blue' : 'red';
    if (key === 'shake') {
      for (const o of this.players) if (o.team === enemy) o.fxShake = 1.4;
      this.host.say(`🎁 ${p.name} '${def.name}' → ${TEAM_NAME[enemy]} 화면 흔들림!`, { minGap: 0.3 });
    } else if (key === 'blizzard') {
      for (const o of this.players) if (o.team === enemy) o.fxBlizz = 2.6;
      this.host.say(`🎁 ${p.name} '${def.name}' → ${TEAM_NAME[enemy]} 눈보라!`, { minGap: 0.3 });
    } else if (key === 'teambuff') {
      this.torque[p.team] += 5.2;
      this.teamPulls[p.team] += 5;
      const flagX = CENTER_X - this.rope * ROPE_SHIFT;
      this.parts.burst(flagX, ROPE_Y, { n: 26, colors: [TEAM_COLOR[p.team], '#ffffff', '#ffe08a'], speed: [60, 280], life: [0.3, 0.7], size: [2, 5.5], drag: 1.8 });
      this.floats.push({ x: flagX, y: ROPE_Y - 46, text: '💪 일제 당기기!', color: TEAM_SOFT[p.team], size: 22, life: 1.3, max: 1.3 });
      this.host.say(`🎁 ${p.name} '${def.name}' → ${TEAM_NAME[p.team]} 파워 폭발!`, { minGap: 0.3 });
    }
    this.sfx.deposit();
  }

  // ---------------- update ----------------
  update(dt) {
    dt = Math.min(dt, 0.05);
    this.t += dt;
    this.snow.update(dt);
    this.parts.update(dt);
    this.confetti.update(dt);
    this.shake = Math.max(0, this.shake - dt * 30);
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i]; f.life -= dt; f.y -= dt * 26;
      if (f.life <= 0) this.floats.splice(i, 1);
    }
    if (this.phase === 'countdown') {
      this.cd -= dt;
      const n = Math.ceil(this.cd);
      if (n !== this._lastCd && n > 0 && n <= 3) { this._lastCd = n; this.sfx.count(); }
      if (this.cd <= 0) {
        this.phase = 'play'; this.goFlash = 0.9; this.sfx.go();
        this.host.say('🪢 팀 줄다리기 시작! 밧줄을 우리 쪽으로!', { minGap: 0 });
      }
      return;
    }
    if (this.goFlash > 0) this.goFlash -= dt;

    if (this.phase === 'play') {
      this.tPlay += dt;
      const timeLeft = TIME_LIMIT - this.tPlay;

      // 파워 타임
      if (this.surge) {
        this.surgeT -= dt;
        if (this.surgeT <= 0) this.surge = false;
      } else {
        this.nextSurge -= dt;
        if (this.nextSurge <= 0 && timeLeft > 4) {
          this.surge = true;
          this.surgeT = 1.8;
          this.nextSurge = rand(3.4, 5.0);
          this.sfx.go();
          this.host.say('🔥 파워 타임! 지금 2배로 당겨라!!', { minGap: 0.3 });
        }
      }

      // 플레이어 업데이트
      for (const p of this.players) {
        p.pull = Math.max(0, p.pull - dt * 4.2);
        if (p.skillCd > 0) p.skillCd = Math.max(0, p.skillCd - dt);
        if (p.feverT > 0) p.feverT = Math.max(0, p.feverT - dt);
        if (p.fxShake > 0) p.fxShake = Math.max(0, p.fxShake - dt);
        if (p.fxBlizz > 0) p.fxBlizz = Math.max(0, p.fxBlizz - dt);
        // 🎁 아이템 지급
        if (!p.item && this.tPlay > 2.5 && !this.ending) {
          p.itemDropT -= dt;
          if (p.itemDropT <= 0) {
            p.itemDropT = rand(8.5, 12);
            const keys = Object.keys(TUG_ITEMS);
            const key = keys[Math.floor(Math.random() * keys.length)];
            p.item = key;
            this.host.say(`🎁 ${p.name} '${TUG_ITEMS[key].name}' 획득!`, { minGap: 0.25 });
          }
        }
        if (p.isBot && !this.ending) {
          const b = p.bot;
          b.burstT -= dt;
          if (b.burstT <= 0) { b.burstUntil = this.tPlay + rand(0.8, 1.4); b.burstT = rand(2.5, 4.2); }
          const rate = b.rate * (this.tPlay < b.burstUntil ? 1.2 : 1);
          b.acc += rate * dt;
          while (b.acc >= 1) { b.acc -= 1; this._pull(p); }
          if (p.item) this._useItem(p);
          if (p.skillCd <= 0 && Math.random() < dt * 1.6 && timeLeft < TIME_LIMIT - 3) this._useSkill(p);
        }
      }

      // 토크 감쇠 + 밧줄 이동
      const dec = Math.exp(-dt / 0.42);
      this.torque.red *= dec;
      this.torque.blue *= dec;
      const diff = this.torque.red - this.torque.blue;
      this.rope = clamp(this.rope + diff * 0.085 * dt, -1.15, 1.15);

      if (Math.abs(diff) > 2.2 && Math.random() < dt * 10) {
        const flagX = CENTER_X - this.rope * ROPE_SHIFT;
        this.parts.burst(flagX + rand(-10, 10), ROPE_Y + rand(-8, 8), { n: 1, colors: ['#ffffff', '#ffe08a'], speed: [20, 80], life: [0.2, 0.4], size: [1.5, 3] });
      }

      // 승리 판정
      if (!this.ending) {
        if (this.rope >= 1) this._win('red');
        else if (this.rope <= -1) this._win('blue');
        else if (timeLeft <= 0) {
          let w;
          if (this.rope > 0.02) w = 'red';
          else if (this.rope < -0.02) w = 'blue';
          else w = this.teamPulls.red >= this.teamPulls.blue ? 'red' : 'blue';
          this._win(w);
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

  _win(team) {
    if (this.ending) return;
    this.ending = true;
    this.winnerTeam = team;
    this.finishDelay = 2.2;
    this.confetti.burst(120);
    this.shake = 10;
    this.host.say(`🏆 ${TEAM_NAME[team]} 승리! 밧줄을 끝까지 당겼다!`, { minGap: 0 });
  }

  getStateFor(pid) {
    const p = this.byId.get(pid);
    if (!p) return null;
    const rk = this.ranking().findIndex((x) => x.id === pid) + 1;
    return {
      g: 'tug', phase: this.phase,
      cd: this.phase === 'countdown' ? Math.max(0, this.cd) : 0,
      go: this.goFlash > 0 ? 1 : 0,
      timer: Math.max(0, TIME_LIMIT - this.tPlay),
      myTeam: p.team, rope: Math.round(this.rope * 100) / 100,
      redN: this.teamN.red, blueN: this.teamN.blue,
      redP: clamp(this.torque.red / 8, 0, 1), blueP: clamp(this.torque.blue / 8, 0, 1),
      contribution: Math.round(p.contribution), myPulls: p.taps,
      surge: this.surge && this.phase === 'play',
      fever: p.feverT > 0, feverLeft: Math.ceil(p.feverT),
      skillCd: Math.ceil(p.skillCd), skillMax: this.skillMax, skillReady: p.skillCd <= 0 && this.phase === 'play' && !this.ending,
      skillName: TUG_SKILL.name, skillIco: TUG_SKILL.ico,
      item: p.item || '', itemName: p.item ? TUG_ITEMS[p.item].name : '', itemIco: p.item ? TUG_ITEMS[p.item].ico : '',
      fxShake: p.fxShake > 0, fxBlizz: p.fxBlizz > 0,
      rank: rk, ending: !!this.ending, winnerTeam: this.winnerTeam || '',
    };
  }

  ranking() {
    const wt = this.winnerTeam;
    const arr = this.players.slice().sort((a, b) => {
      if (wt) {
        if (a.team === wt && b.team !== wt) return -1;
        if (b.team === wt && a.team !== wt) return 1;
      }
      return b.contribution - a.contribution;
    });
    return arr;
  }

  _buildResult() {
    const wt = this.winnerTeam || 'red';
    const ranked = this.ranking();
    const rows = ranked.map((p, i) => ({
      rank: i + 1, playerId: p.id, name: p.name, color: TEAM_COLOR[p.team],
      value: `${TEAM_NAME[p.team]} · 파워 ${Math.round(p.contribution)} · ${p.taps}회`,
    }));
    const lead = ranked[0];
    return {
      kicker: '🪢 팀 줄다리기 · 난타전',
      title: `${TEAM_NAME[wt]} 승리!`,
      winner: `🏆 ${TEAM_NAME[wt]} · 최고 파워 ${lead ? lead.name : ''}`,
      winnerId: lead ? lead.id : null,
      winnerTeam: wt,
      rows,
    };
  }

  // ---------------- spectator ----------------
  getSpectateInit() {
    return {
      g: 'tug', PW: CW, CH,
      players: this.players.map((p) => ({ id: p.id, name: p.name, color: p.color, team: p.team })),
    };
  }

  getSnapshot() {
    return {
      g: 'tug', phase: this.phase, cd: Math.max(0, this.cd), timer: Math.max(0, TIME_LIMIT - this.tPlay),
      rope: Math.round(this.rope * 100) / 100, surge: this.surge ? 1 : 0,
      redP: clamp(this.torque.red / 8, 0, 1), blueP: clamp(this.torque.blue / 8, 0, 1),
      ending: this.ending, winnerTeam: this.winnerTeam || '',
      players: this.players.map((p) => ({ id: p.id, pull: Math.round(Math.min(1, p.pull + (p.feverT > 0 ? 0.5 : 0)) * 10) / 10, fever: p.feverT > 0 ? 1 : 0 })),
      rows: this.ranking().map((p, i) => ({
        r: i + 1, id: p.id, name: p.name, color: TEAM_COLOR[p.team],
        v: `${TEAM_NAME[p.team]} · ${Math.round(p.contribution)}`, b: clamp(p.contribution / Math.max(1, rankedMax(this.players)), 0, 1),
      })),
    };
  }

  // ---------------- render ----------------
  render(ctx, time) {
    ctx.save();
    if (this.shake > 0.2) ctx.translate(rand(-1, 1) * this.shake, rand(-1, 1) * this.shake);

    // 배경 (겨울 축제 밤하늘)
    const sky = ctx.createLinearGradient(0, 0, 0, 360);
    sky.addColorStop(0, '#06102a');
    sky.addColorStop(0.6, '#102a5e');
    sky.addColorStop(1, '#1e4483');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, CW, 360);
    drawStars(ctx, CW, 320, time);
    // 달
    ctx.save();
    ctx.shadowColor = 'rgba(220, 240, 255, 0.8)'; ctx.shadowBlur = 40;
    ctx.beginPath(); ctx.arc(1080, 120, 42, 0, TAU); ctx.fillStyle = '#eef6ff'; ctx.fill();
    ctx.restore();
    drawMountains(ctx, CW, 320, '#152c58', '#dcebfd');
    // 소나무 실루엣
    for (let i = 0; i < 14; i++) {
      const px = 40 + i * 95 + (i % 3) * 12;
      const s = 0.7 + (i % 3) * 0.16;
      ctx.save(); ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#1e3558';
      ctx.beginPath();
      ctx.moveTo(px, 320 - 60 * s);
      ctx.lineTo(px + 22 * s, 320); ctx.lineTo(px - 22 * s, 320);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(230,242,255,0.55)';
      ctx.beginPath();
      ctx.moveTo(px, 320 - 60 * s);
      ctx.lineTo(px + 11 * s, 320 - 28 * s); ctx.lineTo(px - 11 * s, 320 - 28 * s);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    // 눈밭
    const gg = ctx.createLinearGradient(0, 300, 0, CH);
    gg.addColorStop(0, '#eaf4ff');
    gg.addColorStop(0.5, '#d4e7fc');
    gg.addColorStop(1, '#b4d2ef');
    ctx.fillStyle = gg;
    ctx.fillRect(0, 320, CW, CH - 320);
    // 관중 실루엣 (뒤쪽)
    for (let i = 0; i < 36; i++) {
      const cx = 20 + i * 36 + (i % 2) * 8;
      const cy = 322 + (i % 2) * 8;
      ctx.fillStyle = i % 4 === 0 ? 'rgba(255, 170, 100, 0.35)' : i % 4 === 1 ? 'rgba(120, 190, 255, 0.35)' : 'rgba(200, 220, 250, 0.35)';
      ctx.beginPath(); ctx.arc(cx, cy - Math.abs(Math.sin(time * 3 + i)) * 4, 9, 0, TAU); ctx.fill();
    }

    // 결승선
    const redLineX = CENTER_X - ROPE_SHIFT, blueLineX = CENTER_X + ROPE_SHIFT;
    ctx.save();
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -time * 24;
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255, 85, 104, 0.85)';
    ctx.beginPath(); ctx.moveTo(redLineX, ROPE_Y - 10); ctx.lineTo(redLineX, FEET_Y + 30); ctx.stroke();
    ctx.strokeStyle = 'rgba(77, 139, 255, 0.85)';
    ctx.beginPath(); ctx.moveTo(blueLineX, ROPE_Y - 10); ctx.lineTo(blueLineX, FEET_Y + 30); ctx.stroke();
    ctx.restore();
    txt(ctx, '🔴 레드 결승선', redLineX, FEET_Y + 50, { size: 13, weight: 800, color: '#d64558', align: 'center' });
    txt(ctx, '🔵 블루 결승선', blueLineX, FEET_Y + 50, { size: 13, weight: 800, color: '#3366d6', align: 'center' });
    // 중앙 점선
    ctx.save();
    ctx.setLineDash([6, 10]);
    ctx.strokeStyle = 'rgba(90, 120, 170, 0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(CENTER_X, ROPE_Y + 4); ctx.lineTo(CENTER_X, FEET_Y + 34); ctx.stroke();
    ctx.restore();

    // 밧줄 (살짝 처지는 곡선)
    const sag = 12 + Math.sin(time * 2.4) * 3 + Math.abs(this.rope) * 6;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#7a4e25';
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(24, ROPE_Y + 2);
    ctx.quadraticCurveTo(CENTER_X, ROPE_Y + sag, CW - 24, ROPE_Y + 2);
    ctx.stroke();
    ctx.strokeStyle = '#c9955a';
    ctx.lineWidth = 4.5;
    ctx.setLineDash([9, 13]);
    ctx.lineDashOffset = -time * 16;
    ctx.beginPath();
    ctx.moveTo(24, ROPE_Y - 1);
    ctx.quadraticCurveTo(CENTER_X, ROPE_Y + sag - 2, CW - 24, ROPE_Y - 1);
    ctx.stroke();
    ctx.restore();

    // 캐릭터들 (밧줄 뒤에 서 있는 느낌으로 먼저 그림)
    const sorted = this.players.slice().sort((a, b) => a.x - b.x);
    for (const p of sorted) {
      const tc = TEAM_COLOR[p.team];
      const dir = p.team === 'red' ? -1 : 1;
      const pull = p.pull;
      const sx = p.fxShake > 0 ? rand(-4, 4) : 0;
      const sy = p.fxShake > 0 ? rand(-3, 3) : 0;
      const cx = p.x + sx;
      const cy = FEET_Y - 44 + sy + Math.sin(time * 6 + p.bob) * 1.5;
      // 팀 컬러 지면 링
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(p.x, FEET_Y + 10, 30, 10, 0, 0, TAU);
      ctx.fillStyle = rgba(tc, 0.22); ctx.fill();
      ctx.lineWidth = 2.5; ctx.strokeStyle = rgba(tc, 0.8); ctx.stroke();
      ctx.restore();
      // 몸
      const lean = dir * (0.10 + pull * 0.34 + Math.sin(time * 9 + p.bob) * 0.02) * (p.team === 'blue' ? 1 : 1);
      ctx.save();
      ctx.translate(cx, FEET_Y + 10);
      ctx.rotate(lean * (p.team === 'red' ? -1 : 1) * -1);
      ctx.translate(-cx, -(FEET_Y + 10));
      // 다리 (두 발을 벌리고 버티는 자세)
      ctx.strokeStyle = '#243250'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx - 7, FEET_Y + 2); ctx.lineTo(cx - 13, FEET_Y + 15); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + 7, FEET_Y + 2); ctx.lineTo(cx + 13, FEET_Y + 15); ctx.stroke();
      drawChar(ctx, cx, cy, 21, p.color, { shadow: false });
      // 팀 스카프
      ctx.strokeStyle = tc; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 15, cy + 13); ctx.quadraticCurveTo(cx, cy + 18, cx + 15, cy + 13);
      ctx.stroke();
      // 팔 (밧줄 잡기)
      ctx.strokeStyle = shade(p.color, -0.25); ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx + (-dir) * 12, cy + 6);
      ctx.lineTo(p.x + (-dir) * 4, ROPE_Y + 1);
      ctx.stroke();
      ctx.restore();

      // 피버 불꽃 오라
      if (p.feverT > 0) {
        ctx.save();
        ctx.globalAlpha = 0.55 + 0.35 * Math.sin(time * 12);
        ctx.beginPath(); ctx.arc(cx, cy, 30, 0, TAU);
        ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 4; ctx.shadowColor = '#ff8a3c'; ctx.shadowBlur = 14; ctx.stroke();
        ctx.restore();
        txt(ctx, '⚡', cx + 22, cy - 24, { size: 17, align: 'center' });
      }
      // 아이템 방해: 눈보라
      if (p.fxBlizz > 0) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, p.fxBlizz);
        for (let k = 0; k < 7; k++) {
          ctx.fillStyle = 'rgba(240, 249, 255, 0.9)';
          ctx.beginPath();
          ctx.arc(cx + rand(-34, 34), cy + rand(-34, 26), rand(3, 8), 0, TAU);
          ctx.fill();
        }
        txt(ctx, '🌨️', cx, cy - 44, { size: 18, align: 'center' });
        ctx.restore();
      }
      // 당기기 먼지
      if (pull > 0.45) {
        txt(ctx, '💥', cx + dir * 26, cy + 26, { size: 13, align: 'center', alpha: 0.85 });
      }
      // 이름표
      pill(ctx, p.name, cx, cy - 36, { bg: 'rgba(6, 12, 28, 0.76)', color: '#eef5ff', size: 11.5, h: 20, padX: 8, border: rgba(tc, 0.9) });
    }

    // 밧줄 위 깃발 매듭
    const flagX = CENTER_X - this.rope * ROPE_SHIFT;
    const flagY = ROPE_Y + sag * (1 - Math.pow((flagX - CENTER_X) / CENTER_X, 2)) - 2;
    ctx.save();
    ctx.beginPath(); ctx.arc(flagX, flagY, 14, 0, TAU);
    ctx.fillStyle = '#ffd24d'; ctx.shadowColor = '#ffd24d'; ctx.shadowBlur = 16; ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 3; ctx.strokeStyle = '#8a5a1f'; ctx.stroke();
    // 깃발 (빨강/파랑 반반)
    const wave = Math.sin(time * 8) * 3;
    ctx.beginPath();
    ctx.moveTo(flagX, flagY - 14);
    ctx.lineTo(flagX - 16, flagY - 26 + wave);
    ctx.lineTo(flagX - 12, flagY - 44 + wave);
    ctx.lineTo(flagX + 12, flagY - 44 - wave);
    ctx.lineTo(flagX + 16, flagY - 26 - wave);
    ctx.closePath();
    ctx.fillStyle = '#ff5568'; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(flagX, flagY - 14);
    ctx.lineTo(flagX + 16, flagY - 26 - wave);
    ctx.lineTo(flagX + 12, flagY - 44 - wave);
    ctx.lineTo(flagX, flagY - 30);
    ctx.closePath();
    ctx.fillStyle = '#4d8bff'; ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `900 13px ${HEAVY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('VS', flagX, flagY - 29);
    ctx.restore();

    // 파티클/플로팅
    this.parts.draw(ctx);
    for (const f of this.floats) {
      const a = clamp(f.life / f.max, 0, 1);
      txt(ctx, f.text, f.x, f.y, { size: f.size || 18, weight: 900, color: f.color, align: 'center', stroke: 'rgba(6,12,28,0.85)', strokeW: 5, alpha: a });
    }
    this.snow.draw(ctx);
    this.confetti.draw(ctx);

    // ===== 상단 HUD =====
    drawTopHud(ctx, '팀 줄다리기 · 난타전', '🪢', {
      code: this.host.code, accent: '#3ee6a8',
      center: fmtTime(Math.max(0, TIME_LIMIT - Math.min(TIME_LIMIT, this.tPlay))),
    });

    // 팀 점수 카드 (좌/우)
    const drawTeamCard = (team, x) => {
      const tc = TEAM_COLOR[team];
      const w = 270, h = 118;
      rr(ctx, x, 68, w, h, 18);
      ctx.fillStyle = 'rgba(7, 14, 34, 0.72)';
      ctx.fill();
      ctx.strokeStyle = rgba(tc, 0.6); ctx.lineWidth = 2; ctx.stroke();
      txt(ctx, team === 'red' ? '🔴 레드팀' : '🔵 블루팀', x + 18, 92, { size: 20, weight: 900, color: TEAM_SOFT[team] });
      txt(ctx, `${this.teamN[team]}명`, x + w - 18, 92, { size: 14, weight: 800, color: '#cfe0f8', align: 'right' });
      // 파워 바
      const pk = clamp(this.torque[team] / 8, 0, 1);
      rr(ctx, x + 18, 108, w - 36, 14, 7);
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill();
      rr(ctx, x + 18, 108, Math.max(4, (w - 36) * pk), 14, 7);
      ctx.fillStyle = tc; ctx.fill();
      txt(ctx, `파워 ${Math.round(pk * 100)}%`, x + 18, 140, { size: 12.5, weight: 800, color: '#b9cbe6' });
      txt(ctx, `누적 ${Math.round(this.teamPulls[team])}`, x + w - 18, 140, { size: 12.5, weight: 800, color: '#b9cbe6', align: 'right' });
      // 멤버 칩
      const members = this.players.filter((p) => p.team === team);
      const perRow = 3;
      const chipW = (w - 36 - 12) / perRow;
      members.slice(0, 6).forEach((p, i) => {
        const cxp = x + 18 + (i % perRow) * (chipW + 6);
        const cyp = 154 + Math.floor(i / perRow) * 22;
        ctx.save();
        ctx.font = `700 11px ${FONT}`;
        ctx.fillStyle = 'rgba(255,255,255,0.07)';
        rr(ctx, cxp, cyp, chipW, 19, 8); ctx.fill();
        const nm = p.name.length > 5 ? p.name.slice(0, 5) + '…' : p.name;
        ctx.fillStyle = '#dbe8fb'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(nm, cxp + chipW / 2, cyp + 10);
        ctx.restore();
      });
      if (members.length > 6) txt(ctx, `+${members.length - 6}`, x + w - 18, 176, { size: 11, color: '#9fb4d6', align: 'right' });
    };
    drawTeamCard('red', 28);
    drawTeamCard('blue', CW - 28 - 270);

    // 중앙 밧줄 게이지
    const gbW = 520, gbX = CENTER_X - gbW / 2, gbY = 96;
    rr(ctx, gbX, gbY, gbW, 22, 11);
    ctx.fillStyle = '#ff5568'; ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.rect(gbX + gbW / 2, gbY, gbW / 2, 30); ctx.clip();
    rr(ctx, gbX, gbY, gbW, 22, 11);
    ctx.fillStyle = '#4d8bff'; ctx.fill();
    ctx.restore();
    rr(ctx, gbX, gbY, gbW, 22, 11);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2; ctx.stroke();
    // 중앙선 + 결승 눈금
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(CENTER_X - 1.5, gbY - 6, 3, 34);
    const knobX = CENTER_X - clamp(this.rope, -1, 1) * (gbW / 2);
    ctx.beginPath(); ctx.arc(knobX, gbY + 11, 15, 0, TAU);
    ctx.fillStyle = '#ffffff'; ctx.shadowColor = '#000'; ctx.shadowBlur = 8; ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 4; ctx.strokeStyle = this.rope > 0 ? '#ff5568' : this.rope < 0 ? '#4d8bff' : '#2b3a5e'; ctx.stroke();
    txt(ctx, '◀ 레드 우세', gbX - 12, gbY + 11, { size: 13, weight: 800, color: '#ffb3bb', align: 'right' });
    txt(ctx, '블루 우세 ▶', gbX + gbW + 12, gbY + 11, { size: 13, weight: 800, color: '#b7d0ff', align: 'left' });
    txt(ctx, '밧줄 위치', CENTER_X, gbY - 16, { size: 12.5, weight: 800, color: '#9fb4d6', align: 'center' });

    // 파워 타임 배너
    if (this.surge && this.phase === 'play') {
      ctx.save();
      ctx.globalAlpha = 0.75 + 0.25 * Math.sin(time * 14);
      txt(ctx, '🔥 파워 타임! 지금 당겨라!!', CENTER_X, 188, {
        size: 34, weight: 900, family: HEAVY, color: '#ffd24d', align: 'center', stroke: 'rgba(60, 20, 0, 0.9)', strokeW: 9, shadow: true,
      });
      ctx.restore();
    } else if (this.phase === 'play') {
      // 다음 파워 타임 카운트다운 미니 바
      const k = clamp(1 - this.nextSurge / 4, 0, 1);
      rr(ctx, CENTER_X - 90, 180, 180, 8, 4);
      ctx.fillStyle = 'rgba(8,14,34,0.55)'; ctx.fill();
      rr(ctx, CENTER_X - 90, 180, 180 * k, 8, 4);
      ctx.fillStyle = 'rgba(255, 190, 70, 0.8)'; ctx.fill();
      txt(ctx, '다음 파워 타임', CENTER_X, 198, { size: 11, weight: 700, color: 'rgba(215,232,255,0.75)', align: 'center' });
    }
    txt(ctx, '💪 폰을 연타해서 밧줄을 당기세요! ⚡피버 · 🎁아이템으로 한 방 역전!', CENTER_X, 662, {
      size: 13.5, weight: 700, color: 'rgba(30, 60, 100, 0.8)', align: 'center',
    });

    if (this.phase === 'countdown') {
      drawCountdown(ctx, this.cd, { cx: CENTER_X, cy: 420, label: '🪢 팀 줄다리기 · 난타전' });
    } else if (this.goFlash > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(this.goFlash / 0.9, 0, 1);
      txt(ctx, 'GO!', CENTER_X, 420, { size: 190, weight: 900, family: HEAVY, color: '#8dffcf', align: 'center', stroke: 'rgba(8,16,40,0.85)', strokeW: 14, shadow: true });
      ctx.restore();
    }

    // 승리 배너
    if (this.ending && this.winnerTeam && !this.done) {
      const tc = TEAM_COLOR[this.winnerTeam];
      ctx.save();
      ctx.fillStyle = 'rgba(5, 10, 24, 0.42)';
      ctx.fillRect(0, 220, CW, CH - 220);
      txt(ctx, `${this.winnerTeam === 'red' ? '🔴' : '🔵'} ${TEAM_NAME[this.winnerTeam]} 승리!`, CENTER_X, 420, {
        size: 78, weight: 900, family: HEAVY, color: tc, align: 'center', stroke: 'rgba(5,10,24,0.92)', strokeW: 14, shadow: true,
      });
      ctx.restore();
    }
    ctx.restore();
  }
}

function rankedMax(players) {
  let m = 1;
  for (const p of players) if (p.contribution > m) m = p.contribution;
  return m;
}
