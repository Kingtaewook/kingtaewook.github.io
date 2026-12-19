// ============================================================
// 4. 🏃 연타 스피드 달리기 (100m Tap Sprint)
//    직선 100m 트랙 · 양손 번갈아 폭풍 연타 + 게이지가 차면 ⚡ 부스터!
// ============================================================
import { clamp, rand, pick, TAU, rgba, fmtTime } from '../util.js';
import {
  CW, CH, FONT, DISPLAY, HEAVY, rr, txt, pill, drawChar,
  drawNightSky, Particles, drawTopHud, drawCountdown,
} from './common.js';

const START_X = 196, FINISH_X = 1206;
const IMPULSE = 1.18, DRAG = 0.82, MAX_SPEED = 14.2;
const MAX_TIME = 45;

const SP_ITEMS = {
  shake: { ico: '🤳', name: '화면 흔들기' },
  blizzard: { ico: '🌨️', name: '눈보라 시야 방해' },
  speed: { ico: '💨', name: '질주 부스트' },
};
const SP_SKILL = { ico: '⚡', name: '피버 스킬' };

const CROWD_COLORS = ['#ff6b7d', '#ffd24d', '#5fd8ff', '#3ee6a8', '#b98cff', '#ff9a5c', '#ffffff', '#6fa0ff'];

export default class SprintGame {
  constructor(host) {
    this.host = host;
    this.id = 'sprint';
    this.sfx = host.sfx;
    this.phase = 'countdown';
    this.cd = 3.4;
    this.goFlash = 0;
    this.t = 0;
    this.tPlay = 0;
    this.done = false;
    this.finishDelay = 0;
    this.finishCount = 0;
    this.firstFinishT = null;
    this.result = null;
    this.parts = new Particles(400);
    this.skillMax = 12;

    const players = host.players;
    this.runners = players.map((p, i) => ({
      id: p.id, name: p.name, color: p.color, isBot: !!p.isBot, lane: i,
      progress: 0, speed: 0, gauge: 0, boostT: 0, finished: false, finishTime: 0, finishRank: 0,
      runPhase: rand(TAU), lastTapT: -9, lastHand: null, combo: 0, comboT: 0, tapAnim: 0,
      skillCd: 0, item: null, itemDropT: rand(6.0, 9.0), feverT: 0, fxShake: 0, fxBlizz: 0,
      bot: p.isBot ? {
        rate: rand(4.7, 6.25), acc: 0, burstT: rand(1.5, 3.5), burstUntil: 0,
        boostReact: rand(0.08, 0.5),
      } : null,
    }));
    this.byId = new Map(this.runners.map((r) => [r.id, r]));
    this._lastCd = 4;

    // 관중 (결정적 배치)
    this.crowd = [];
    for (let i = 0; i < 120; i++) {
      this.crowd.push({
        x: 8 + (i % 60) * 21.2 + rand(-4, 4), row: Math.floor(i / 60),
        color: pick(CROWD_COLORS), ph: rand(TAU), sp: rand(2.5, 4.2), r: rand(4, 6.2),
      });
    }
    this._layout();
  }

  _layout() {
    const n = Math.max(1, this.runners.length);
    this.laneH = clamp(520 / n, 56, 108);
    this.trackH = this.laneH * n;
    this.trackTop = 146 + (510 - this.trackH) / 2;
    this.trackBot = this.trackTop + this.trackH;
  }

  laneMid(i) { return this.trackTop + this.laneH * (i + 0.5); }

  input(pid, msg) {
    const r = this.byId.get(pid);
    if (!r) return;
    if (msg.t === 'tap') this._tap(r, msg.hand === 'R' ? 'R' : 'L');
    else if (msg.t === 'boost') this._boost(r);
    else if (msg.t === 'skill') this._useSkill(r);
    else if (msg.t === 'item') this._useItem(r);
  }

  _useSkill(r) {
    if (this.phase !== 'play' || r.finished || this.ending || r.skillCd > 0) return;
    r.skillCd = this.skillMax;
    r.feverT = 5;
    this.sfx.boost();
    this.host.say(`⚡ ${r.name} '${SP_SKILL.name}' 발동! 5초간 탭 파워 2배!`, { minGap: 0.3 });
    const x = this._rx(r), y = this.laneMid(r.lane);
    this.parts.burst(x, y, { n: 18, colors: ['#ffe08a', '#ff9a3c', r.color, '#ffffff'], speed: [60, 260], life: [0.3, 0.6], size: [2, 5], drag: 1.6 });
  }

  _useItem(r) {
    if (this.phase !== 'play' || r.finished || this.ending || !r.item) return;
    const key = r.item;
    r.item = null;
    const def = SP_ITEMS[key];
    if (key === 'speed') {
      r.gauge = Math.min(100, r.gauge + 50);
      r.speed = Math.min(MAX_SPEED, r.speed + 2.2);
      this.host.say(`🎁 ${r.name} '${def.name}' 사용!`, { minGap: 0.3 });
    } else if (key === 'shake') {
      for (const o of this.runners) if (o !== r && !o.finished) o.fxShake = 1.4;
      this.host.say(`🎁 ${r.name} '${def.name}' → 상대 화면 흔들림!`, { minGap: 0.3 });
    } else if (key === 'blizzard') {
      for (const o of this.runners) if (o !== r && !o.finished) o.fxBlizz = 2.6;
      this.host.say(`🎁 ${r.name} '${def.name}' → 상대 눈보라!`, { minGap: 0.3 });
    }
    this.sfx.deposit();
    const x = this._rx(r), y = this.laneMid(r.lane);
    this.parts.burst(x, y, { n: 14, colors: ['#ffe08a', '#ffffff', r.color], speed: [50, 210], life: [0.25, 0.5], size: [2, 5], drag: 2 });
  }

  _tap(r, hand) {
    if (this.phase !== 'play' || r.finished || this.ending) return;
    const now = this.tPlay;
    let imp = IMPULSE;
    if (now - r.lastTapT < 0.9 && r.lastHand && r.lastHand !== hand) {
      imp *= 1.14;
      r.combo = Math.min(99, (now - r.lastTapT < 1.2 ? r.combo : 0) + 1);
      r.comboT = 0.9;
    } else if (now - r.lastTapT > 1.2) {
      r.combo = 0;
    }
    r.lastHand = hand;
    r.lastTapT = now;
    if (r.feverT > 0) imp *= 2;
    r.speed = Math.min(MAX_SPEED * (r.feverT > 0 ? 1.15 : 1), r.speed + imp);
    r.gauge = Math.min(100, r.gauge + 2.6);
    r.tapAnim = 1;
  }

  _boost(r) {
    if (this.phase !== 'play' || r.finished) return;
    if (r.gauge < 100 || r.boostT > 0) return;
    r.gauge = 0;
    r.boostT = 2.6;
    r.speed = Math.max(r.speed, 12.0);
    this.sfx.boost();
    const y = this.laneMid(r.lane);
    const x = this._rx(r);
    this.parts.burst(x - 14, y + 10, {
      n: 16, colors: ['#ffd24d', '#ff8a3c', '#ff5540', '#ffffff'], speed: [80, 280],
      life: [0.25, 0.55], size: [2.5, 6], dir: Math.PI, spread: 0.9, drag: 1.5,
    });
  }

  _rx(r) { return START_X + (FINISH_X - START_X) * (r.progress / 100); }

  update(dt) {
    dt = Math.min(dt, 0.05);
    this.t += dt;
    this.parts.update(dt);

    if (this.phase === 'countdown') {
      this.cd -= dt;
      const n = Math.ceil(this.cd);
      if (n !== this._lastCd && n > 0 && n <= 3) { this._lastCd = n; this.sfx.count(); }
      if (this.cd <= 0) { this.phase = 'play'; this.goFlash = 0.9; this.sfx.go(); }
      return;
    }
    if (this.goFlash > 0) this.goFlash -= dt;

    if (this.phase === 'play') {
      this.tPlay += dt;
      for (const r of this.runners) {
        // 봇 연타
        if (r.isBot && !r.finished && !this.ending) {
          const b = r.bot;
          b.burstT -= dt;
          if (b.burstT <= 0) { b.burstUntil = this.tPlay + rand(0.9, 1.5); b.burstT = rand(2.6, 4.6); }
          const burst = this.tPlay < b.burstUntil ? 1.24 : 1;
          b.acc += b.rate * burst * dt;
          while (b.acc >= 1) {
            b.acc -= 1;
            this._tap(r, r.lastHand === 'L' ? 'R' : 'L');
          }
          if (r.gauge >= 100 && r.boostT <= 0) {
            b.boostReact -= dt;
            if (b.boostReact <= 0) { this._boost(r); b.boostReact = rand(0.1, 0.6); }
          }
        }
        // 연타 잔상 감소
        r.tapAnim = Math.max(0, r.tapAnim - dt * 5);
        r.comboT = Math.max(0, r.comboT - dt);
        if (r.comboT <= 0) r.combo = 0;
        if (r.skillCd > 0) r.skillCd = Math.max(0, r.skillCd - dt);
        if (r.feverT > 0) r.feverT = Math.max(0, r.feverT - dt);
        if (r.fxShake > 0) r.fxShake = Math.max(0, r.fxShake - dt);
        if (r.fxBlizz > 0) r.fxBlizz = Math.max(0, r.fxBlizz - dt);
        if (r.finished) {
          r.speed *= Math.exp(-2.4 * dt);
          r.progress = Math.min(104, r.progress + r.speed * dt * 0.35);
          continue;
        }
        // 🎁 아이템 자동 지급
        if (!r.item && !this.ending) {
          r.itemDropT -= dt;
          if (r.itemDropT <= 0) {
            r.itemDropT = rand(6.5, 9.5);
            const keys = Object.keys(SP_ITEMS);
            const key = keys[Math.floor(Math.random() * keys.length)];
            r.item = key;
            this.host.say(`🎁 ${r.name} '${SP_ITEMS[key].name}' 획득!`, { minGap: 0.3 });
          }
        }
        // 봇의 스킬/아이템 사용
        if (r.isBot && !this.ending) {
          if (r.item) this._useItem(r);
          if (r.skillCd <= 0 && r.feverT <= 0 && Math.random() < dt * 1.4) this._useSkill(r);
        }
        // 방해 효과: 화면 흔들기 / 눈보라
        if (r.fxShake > 0) r.speed *= Math.exp(-0.35 * dt);
        if (r.fxBlizz > 0) r.speed *= Math.exp(-0.22 * dt);
        // 속도/부스터/이동
        r.speed *= Math.exp(-DRAG * dt);
        if (r.boostT > 0) {
          r.boostT -= dt;
          r.speed = Math.max(r.speed, 13.2);
        }
        r.speed = Math.min(r.speed, 15.5);
        r.progress += r.speed * dt;
        r.runPhase += dt * (3 + r.speed * 1.5);

        // 달리기 먼지
        if (r.speed > 3 && Math.random() < dt * (6 + r.speed)) {
          const y = this.laneMid(r.lane);
          this.parts.burst(this._rx(r) - 14, y + 14, {
            n: 1, colors: ['rgba(255,255,255,0.85)', '#ffe9d6'], speed: [10, 50], life: [0.2, 0.45], size: [1.5, 3.5],
            dir: Math.PI, spread: 0.8, gravity: 40,
          });
        }
        if (r.boostT > 0 && Math.random() < dt * 30) {
          const y = this.laneMid(r.lane);
          this.parts.burst(this._rx(r) - 22, y + 6, {
            n: 1, colors: ['#ffd24d', '#ff8a3c', '#ff5540', '#fff3c4'], speed: [60, 170], life: [0.2, 0.4], size: [2, 4.5],
            dir: Math.PI, spread: 0.7, drag: 2,
          });
        }

        if (r.progress >= 100) {
          r.progress = 100;
          r.finished = true;
          r.finishTime = this.tPlay;
          r.finishRank = ++this.finishCount;
          if (this.firstFinishT === null) this.firstFinishT = this.tPlay;
          this.sfx.lap();
          const y = this.laneMid(r.lane);
          this.parts.burst(FINISH_X, y, {
            n: 26, colors: ['#ffe08a', '#ffffff', r.color, '#ffd24d'], speed: [80, 300],
            life: [0.4, 0.9], size: [2, 5.5], gravity: 150, drag: 1.2,
          });
        }
      }

      // 종료 조건
      const allDone = this.runners.every((r) => r.finished);
      const timeout = this.tPlay >= MAX_TIME;
      const afterFirst = this.firstFinishT !== null && this.tPlay >= this.firstFinishT + 5.0;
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

  _endRace() {
    if (this.ending) return;
    this.ending = true;
    // 미완주자는 진행률 순으로 순위 확정
    const rest = this.runners.filter((r) => !r.finished).sort((a, b) => b.progress - a.progress);
    for (const r of rest) { r.finishRank = ++this.finishCount; r.finishTime = 0; }
    this.finishDelay = 2.2;
    this.sfx.go();
  }

  ranking() {
    return this.runners.slice().sort((a, b) => {
      if (a.finished && b.finished) return a.finishRank - b.finishRank;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
  }

  getStateFor(pid) {
    const r = this.byId.get(pid);
    if (!r) return null;
    const rk = this.ranking().findIndex((x) => x.id === pid) + 1;
    return {
      g: 'sprint',
      phase: this.phase,
      cd: this.phase === 'countdown' ? Math.max(0, this.cd) : 0,
      go: this.goFlash > 0 ? 1 : 0,
      timer: Math.max(0, MAX_TIME - this.tPlay),
      speed: Math.round(r.speed * 10) / 10,
      speedPct: clamp(r.speed / 13.5, 0, 1),
      progress: Math.round(r.progress * 10) / 10,
      rank: rk,
      total: this.runners.length,
      gauge: Math.round(r.gauge),
      boostReady: r.gauge >= 100 && r.boostT <= 0,
      boosting: r.boostT > 0,
      finished: r.finished,
      place: r.finishRank || 0,
      combo: r.combo,
      ending: !!this.ending,
      skillCd: Math.ceil(r.skillCd), skillMax: this.skillMax, skillReady: r.skillCd <= 0 && !r.finished && !this.ending,
      skillName: SP_SKILL.name, skillIco: SP_SKILL.ico,
      item: r.item || '', itemName: r.item ? SP_ITEMS[r.item].name : '', itemIco: r.item ? SP_ITEMS[r.item].ico : '',
      fever: r.feverT > 0, feverLeft: Math.ceil(r.feverT),
      fxShake: r.fxShake > 0, fxBlizz: r.fxBlizz > 0,
    };
  }

  // ---------------- spectator ----------------
  getSpectateInit() {
    return { g: 'sprint', W: 1280, H: 720 };
  }

  getSnapshot() {
    return {
      g: 'sprint', phase: this.phase, cd: Math.max(0, this.cd), timer: Math.max(0, MAX_TIME - this.tPlay),
      ending: !!this.ending, winner: this.ranking()[0] ? this.ranking()[0].name : '',
      runners: this.runners.map((r) => ({
        id: r.id, lane: r.lane, name: r.name, c: r.color, pr: Math.round(r.progress * 10) / 10,
        sp: Math.round(r.speed * 10) / 10, g: Math.round(r.gauge), fin: r.finished ? 1 : 0, fr: r.finishRank,
        ft: r.finishTime ? Math.round(r.finishTime * 100) / 100 : 0, bo: r.boostT > 0 ? 1 : 0, fv: r.feverT > 0 ? 1 : 0,
      })),
      rows: this.ranking().map((r, i) => ({
        r: i + 1, id: r.id, name: r.name, color: r.color,
        v: r.finished && r.finishTime > 0 ? `${r.finishTime.toFixed(2)}초` : `${Math.round(r.progress)}m`,
        b: clamp(r.progress / 100, 0, 1),
      })),
    };
  }

  _buildResult() {
    const ranked = this.ranking();
    const rows = ranked.map((r, i) => ({
      rank: i + 1, playerId: r.id, name: r.name, color: r.color,
      value: r.finished && r.finishTime > 0 ? `${r.finishTime.toFixed(2)}초` : `DNF · ${Math.round(r.progress)}m`,
    }));
    const w = ranked[0];
    return {
      kicker: '🏃 연타 스피드 달리기 · 100m',
      title: '결승선 통과!',
      winner: w ? `🏆 ${w.name} 우승!` : '',
      winnerId: w ? w.id : null,
      rows,
    };
  }

  // ---------------- render ----------------
  render(ctx, time) {
    drawNightSky(ctx, CW, 150, '#07122c', '#0f2554', '#153468');

    // 플러드라이트 (관중석 위)
    for (const lx of [110, 640, 1170]) {
      ctx.save();
      const lg = ctx.createLinearGradient(lx, 0, lx, 150);
      lg.addColorStop(0, 'rgba(190, 225, 255, 0.24)');
      lg.addColorStop(1, 'rgba(190, 225, 255, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(lx - 16, 18);
      ctx.lineTo(lx + 16, 18);
      ctx.lineTo(lx + 150, 150);
      ctx.lineTo(lx - 150, 150);
      ctx.closePath();
      ctx.fill();
      rr(ctx, lx - 30, 8, 60, 12, 5);
      ctx.fillStyle = '#e8f4ff';
      ctx.fill();
      ctx.restore();
    }

    // 관중석 (위·아래)
    const drawCrowd = (baseY) => {
      for (const c of this.crowd) {
        const jump = Math.abs(Math.sin(time * c.sp + c.ph)) * 5;
        ctx.fillStyle = c.color;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(c.x, baseY - c.row * 15 - jump, c.r, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    ctx.fillStyle = '#0c1c40';
    ctx.fillRect(0, 74, CW, 72);
    drawCrowd(96);
    ctx.fillStyle = '#0c1c40';
    ctx.fillRect(0, this.trackBot + 6, CW, CH - this.trackBot);

    // 트랙 본판
    const tg = ctx.createLinearGradient(0, this.trackTop, 0, this.trackBot);
    tg.addColorStop(0, '#d0654a');
    tg.addColorStop(0.5, '#c2533a');
    tg.addColorStop(1, '#a9432e');
    ctx.fillStyle = tg;
    ctx.fillRect(0, this.trackTop, CW, this.trackH);
    // 레인 구분선
    for (let i = 0; i <= this.runners.length; i++) {
      const y = this.trackTop + i * this.laneH;
      ctx.fillStyle = i === 0 || i === this.runners.length ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.55)';
      ctx.fillRect(0, y - (i === 0 || i === this.runners.length ? 2 : 1), CW, i === 0 || i === this.runners.length ? 4 : 2);
    }
    // 트랙 위·아래 잔디
    ctx.fillStyle = '#16406a';
    ctx.fillRect(0, this.trackTop - 16, CW, 16);
    ctx.fillStyle = '#123458';
    ctx.fillRect(0, this.trackBot + 4, CW, 12);
    // 아래쪽 관중
    ctx.fillStyle = '#0c1c40';
    ctx.fillRect(0, this.trackBot + 16, CW, CH - this.trackBot - 16);
    ctx.save();
    ctx.translate(0, 0);
    for (const c of this.crowd) {
      const jump = Math.abs(Math.sin(time * c.sp + c.ph + 1)) * 4;
      ctx.fillStyle = c.color;
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.arc(c.x, this.trackBot + 36 + c.row * 14 + jump, c.r * 0.9, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // 거리 눈금
    for (let m = 10; m <= 90; m += 10) {
      const x = START_X + (FINISH_X - START_X) * (m / 100);
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.fillRect(x - 1, this.trackTop, 2, 8);
      txt(ctx, `${m}m`, x, this.trackTop - 6, { size: 10.5, weight: 700, color: 'rgba(210,232,255,0.6)', align: 'center' });
    }
    // 시작선
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillRect(START_X - 2, this.trackTop, 4, this.trackH);
    // 결승선 (체커)
    const sq = 8;
    for (let r = 0; r < this.trackH / sq; r++) {
      for (let c = 0; c < 2; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#141a2a';
        ctx.fillRect(FINISH_X - sq + c * sq, this.trackTop + r * sq, sq, Math.min(sq, this.trackH - r * sq));
      }
    }
    pill(ctx, '🏁 FINISH · 100m', FINISH_X, this.trackTop - 22, {
      bg: 'rgba(7,14,34,0.75)', color: '#ffe08a', size: 12.5, h: 24, padX: 10, border: 'rgba(255,210,100,0.5)',
    });

    // 진행 순위
    const ranked = this.ranking();
    const rankOf = new Map(ranked.map((r, i) => [r.id, i + 1]));

    // 레인 캐릭터들
    const sortedLanes = this.runners.slice().sort((a, b) => a.lane - b.lane);
    for (const r of sortedLanes) {
      const midY = this.laneMid(r.lane);
      const x = this._rx(r);
      const rk = rankOf.get(r.id);

      // 진행 잔광
      const gl = ctx.createLinearGradient(START_X, 0, Math.max(START_X + 1, x), 0);
      gl.addColorStop(0, rgba(r.color, 0));
      gl.addColorStop(1, rgba(r.color, 0.34));
      ctx.fillStyle = gl;
      ctx.fillRect(START_X, midY - this.laneH * 0.28, Math.max(0, x - START_X), this.laneH * 0.56);

      // 부스터 속도선
      if (r.boostT > 0 && !r.finished) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 220, 120, 0.8)';
        ctx.lineWidth = 2.5;
        for (let k = 0; k < 4; k++) {
          const ly = midY - 12 + k * 8;
          const len = 26 + ((time * 300 + k * 37) % 30);
          ctx.beginPath();
          ctx.moveTo(x - 20 - len, ly);
          ctx.lineTo(x - 20 - len + 22, ly);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 발밑 그림자
      ctx.fillStyle = 'rgba(20, 20, 40, 0.25)';
      ctx.beginPath();
      ctx.ellipse(x, midY + 24, 20, 7, 0, 0, TAU);
      ctx.fill();

      // 다리 (달리기 애니메이션)
      const swing = Math.sin(r.runPhase * 2.6) * 7;
      const swing2 = Math.sin(r.runPhase * 2.6 + Math.PI) * 7;
      ctx.save();
      ctx.strokeStyle = '#1a2440';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x - 5, midY + 14); ctx.lineTo(x - 5 + swing, midY + 27); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + 5, midY + 14); ctx.lineTo(x + 5 + swing2, midY + 27); ctx.stroke();
      ctx.restore();

      // 몸통
      const hop = Math.abs(Math.sin(r.runPhase * 2.6)) * (r.speed > 2 ? 4 : 0);
      drawChar(ctx, x, midY - 2 - hop + r.tapAnim * -1.5, 16.5, r.color, { shadow: false });

      // 부스터 불꽃
      if (r.boostT > 0 && !r.finished) {
        for (let k = 0; k < 3; k++) {
          const fx = x - 22 - k * 9 - rand(0, 4);
          const fy = midY - 2 + rand(-4, 4);
          txt(ctx, '🔥', fx, fy, { size: 16 - k * 3, align: 'center', alpha: 0.9 - k * 0.25 });
        }
      }

      // 이름표 (레인 위)
      pill(ctx, r.name, clamp(x, 60, CW - 60), midY - this.laneH * 0.5 + 13, {
        bg: 'rgba(8,14,34,0.72)', color: '#f2f8ff', size: 11, h: 18, padX: 8, border: rgba(r.color, 0.9),
      });
      if (r.finished) {
        txt(ctx, r.finishTime > 0 ? `${r.finishTime.toFixed(2)}초` : '완주', x, midY + 34, { size: 12, weight: 800, color: '#ffe08a', align: 'center', stroke: 'rgba(8,14,34,0.8)', strokeW: 3 });
      }

      // 피버 / 눈보라 / 화면 흔들림 상태 아이콘
      if (r.feverT > 0 && !r.finished) {
        txt(ctx, '⚡', x - 24, midY - 4, { size: 18, align: 'center' });
        txt(ctx, '🔥', x + 24, midY - 4, { size: 18, align: 'center' });
      }
      if (r.fxBlizz > 0) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, r.fxBlizz);
        for (let k = 0; k < 7; k++) {
          ctx.fillStyle = 'rgba(235, 247, 255, 0.85)';
          ctx.beginPath();
          ctx.arc(x + rand(-28, 28), midY + rand(-22, 22), rand(3, 7), 0, TAU);
          ctx.fill();
        }
        txt(ctx, '🌨️', x, midY - 24, { size: 18, align: 'center' });
        ctx.restore();
      }
      if (r.fxShake > 0) txt(ctx, '📳', x + 26, midY - 24, { size: 15, align: 'center' });

      // 왼쪽 레인 라벨
      const lx = 14, ly = midY - 17;
      rr(ctx, lx, ly, 166, 34, 12);
      ctx.fillStyle = 'rgba(7, 14, 34, 0.78)';
      ctx.fill();
      ctx.strokeStyle = rgba(r.color, 0.65);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // 순위 원
      const medal = ['#ffd24d', '#cfd8e8', '#e3a06a'];
      ctx.beginPath();
      ctx.arc(lx + 19, midY, 12, 0, TAU);
      ctx.fillStyle = rk <= 3 ? medal[rk - 1] : 'rgba(255,255,255,0.14)';
      ctx.fill();
      txt(ctx, String(rk), lx + 19, midY + 1, { size: 13, weight: 900, family: HEAVY, color: rk <= 3 ? '#1a2440' : '#cfe0f8', align: 'center' });
      ctx.font = `800 13.5px ${FONT}`;
      ctx.save();
      ctx.fillStyle = '#f0f6ff';
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      const nm = r.name.length > 6 ? r.name.slice(0, 6) + '…' : r.name;
      ctx.fillText(nm, lx + 38, midY - 5);
      ctx.fillStyle = '#9fb4d6';
      ctx.font = `700 10.5px ${FONT}`;
      ctx.fillText(r.finished ? (r.finishTime > 0 ? `완주 ${r.finishTime.toFixed(1)}초` : '완주') : `${r.progress.toFixed(0)}m · ${r.speed.toFixed(1)}m/s`, lx + 38, midY + 9);
      ctx.restore();
    }

    this.parts.draw(ctx);

    // HUD
    drawTopHud(ctx, '연타 스피드 달리기', '🏃', {
      code: this.host.code, accent: '#ff8f6b',
      center: fmtTime(MAX_TIME - Math.min(MAX_TIME, this.tPlay)),
    });
    pill(ctx, `🏁 완주 ${this.finishCount} / ${this.runners.length}`, CW - 18, 34, {
      bg: 'rgba(7,14,34,0.68)', color: '#ffe08a', size: 14.5, h: 32, padX: 14, border: 'rgba(255,210,100,0.45)', align: 'right',
    });
    txt(ctx, '👈👈 양손 번갈아 연타! · 게이지가 차면 ⚡ 부스터!', CW / 2, 704, {
      size: 13.5, weight: 700, color: 'rgba(205, 228, 255, 0.8)', align: 'center', alpha: 0,
    });

    // 포토 피니시 (종료 직전)
    if (this.ending) {
      const top3 = ranked.slice(0, 3);
      const pw = 520, ph = 250, px = CW / 2 - pw / 2, py = 120;
      ctx.save();
      rr(ctx, px, py, pw, ph, 24);
      ctx.fillStyle = 'rgba(8, 16, 38, 0.9)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 210, 100, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
      txt(ctx, '📸 포토 피니시!', CW / 2, py + 42, { size: 32, weight: 900, family: HEAVY, color: '#ffe08a', align: 'center' });
      const medals = ['🥇', '🥈', '🥉'];
      top3.forEach((r, i) => {
        const ry = py + 96 + i * 46;
        rr(ctx, px + 34, ry - 19, pw - 68, 38, 12);
        ctx.fillStyle = i === 0 ? 'rgba(255, 210, 100, 0.18)' : 'rgba(255,255,255,0.06)';
        ctx.fill();
        txt(ctx, medals[i], px + 62, ry + 1, { size: 22, align: 'center' });
        txt(ctx, r.name, px + 86, ry + 1, { size: 19, weight: 800, color: '#f2f8ff' });
        txt(ctx, r.finishTime > 0 ? `${r.finishTime.toFixed(2)}초` : `${Math.round(r.progress)}m`, px + pw - 52, ry + 1, { size: 18, weight: 900, color: '#ffe08a', align: 'right', family: HEAVY });
      });
      ctx.restore();
    }

    if (this.phase === 'countdown') {
      drawCountdown(ctx, this.cd, { cx: CW / 2, cy: 380, label: '🏃 연타 스피드 달리기 · 100m' });
    } else if (this.goFlash > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(this.goFlash / 0.9, 0, 1);
      txt(ctx, 'GO!', CW / 2, 380, { size: 190, weight: 900, family: HEAVY, color: '#8dffcf', align: 'center', stroke: 'rgba(8,16,40,0.85)', strokeW: 14, shadow: true });
      ctx.restore();
    }
  }
}
