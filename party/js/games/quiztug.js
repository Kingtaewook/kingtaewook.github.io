// ============================================================
// 6. 🧠 팀 퀴즈 줄다리기 (초등학교 수준)
//    레드 vs 블루 · 4지선다/OX 퀴즈 · 빠르게 맞히면 밧줄이 쭉!
// ============================================================
import { clamp, rand, pick, TAU, rgba, fmtTime, shade } from '../util.js';
import {
  CW, CH, FONT, DISPLAY, HEAVY, rr, txt, pill, drawChar,
  drawStars, drawMountains, SnowFall, Particles, Confetti, drawTopHud, drawCountdown,
} from './common.js';

const QUIZ_BANK = [
  // 수학
  { cat: '🔢 수학', type: 'mc4', q: '7 × 8 = ?', opts: ['54', '56', '48', '64'], ans: 1, hint: '7 × 8 = 56!' },
  { cat: '🔢 수학', type: 'mc4', q: '12 + 19 = ?', opts: ['31', '21', '30', '41'], ans: 0, hint: '12 + 19 = 31!' },
  { cat: '🔢 수학', type: 'mc4', q: '100 - 37 = ?', opts: ['63', '73', '67', '53'], ans: 0, hint: '100 - 37 = 63!' },
  { cat: '🔢 수학', type: 'mc4', q: '9 × 6 = ?', opts: ['45', '54', '63', '48'], ans: 1, hint: '9 × 6 = 54!' },
  { cat: '🔢 수학', type: 'mc4', q: '한 시간은 몇 분일까요?', opts: ['30분', '60분', '90분', '100분'], ans: 1, hint: '1시간 = 60분!' },
  { cat: '🔢 수학', type: 'mc4', q: '삼각형의 세 각의 합은?', opts: ['90도', '120도', '180도', '360도'], ans: 2, hint: '삼각형의 내각의 합은 180도!' },
  { cat: '🔢 수학', type: 'mc4', q: '36 ÷ 6 = ?', opts: ['5', '6', '7', '8'], ans: 1, hint: '36 ÷ 6 = 6!' },
  { cat: '🔢 수학', type: 'mc4', q: '1km는 몇 m일까요?', opts: ['100m', '500m', '1000m', '10000m'], ans: 2, hint: '1km = 1000m!' },
  { cat: '🔢 수학', type: 'mc4', q: '5 × 5 + 5 = ?', opts: ['25', '30', '35', '55'], ans: 1, hint: '곱셈 먼저! 25 + 5 = 30!' },
  { cat: '🔢 수학', type: 'mc4', q: '1년은 몇 개월일까요?', opts: ['10개월', '11개월', '12개월', '13개월'], ans: 2, hint: '1년은 12개월!' },
  // 우리나라
  { cat: '🇰🇷 우리나라', type: 'mc4', q: '대한민국의 수도는 어디일까요?', opts: ['부산', '서울', '인천', '대전'], ans: 1, hint: '대한민국의 수도는 서울!' },
  { cat: '🇰🇷 우리나라', type: 'mc4', q: '우리나라의 국화는 무엇일까요?', opts: ['무궁화', '장미', '진달래', '개나리'], ans: 0, hint: '우리나라의 국화는 무궁화!' },
  { cat: '🇰🇷 우리나라', type: 'mc4', q: '한글을 만든 임금님은?', opts: ['세종대왕', '태조 왕건', '이순신', '정약용'], ans: 0, hint: '세종대왕이 훈민정음(한글)을 만들었어요!' },
  { cat: '🇰🇷 우리나라', type: 'mc4', q: '태극기 가운데 동그라미의 색은?', opts: ['빨강과 파랑', '검정과 하양', '노랑과 초록', '빨강과 노랑'], ans: 0, hint: '태극은 빨강과 파랑!' },
  { cat: '🇰🇷 우리나라', type: 'mc4', q: '우리나라에서 가장 큰 섬은?', opts: ['울릉도', '제주도', '강화도', '거제도'], ans: 1, hint: '가장 큰 섬은 제주도!' },
  { cat: '🇰🇷 우리나라', type: 'mc4', q: '광복절은 몇 월 며칠일까요?', opts: ['3월 1일', '6월 25일', '8월 15일', '10월 3일'], ans: 2, hint: '광복절은 8월 15일!' },
  { cat: '🇰🇷 우리나라', type: 'mc4', q: '삼일절은 몇 월 며칠일까요?', opts: ['3월 1일', '8월 15일', '10월 3일', '5월 5일'], ans: 0, hint: '삼일절은 3월 1일!' },
  { cat: '🇰🇷 우리나라', type: 'mc4', q: '고구려를 세운 사람은?', opts: ['주몽', '박혁거세', '왕건', '이성계'], ans: 0, hint: '고구려는 주몽(동명성왕)이 세웠어요!' },
  { cat: '🇰🇷 우리나라', type: 'mc4', q: '우리나라 국보 1호는?', opts: ['숭례문(남대문)', '불국사', '첨성대', '종묘'], ans: 0, hint: '국보 1호는 숭례문(남대문)!' },
  // 동물·과학
  { cat: '🐾 동물·과학', type: 'mc4', q: '거미의 다리는 모두 몇 개일까요?', opts: ['6개', '8개', '10개', '4개'], ans: 1, hint: '거미는 다리가 8개!' },
  { cat: '🐾 동물·과학', type: 'mc4', q: '물이 어는 온도는?', opts: ['0℃', '10℃', '-10℃', '100℃'], ans: 0, hint: '물은 0℃에서 얼어요!' },
  { cat: '🐾 동물·과학', type: 'mc4', q: '지구의 위성은 무엇일까요?', opts: ['화성', '달', '태양', '별똥별'], ans: 1, hint: '지구의 위성은 달!' },
  { cat: '🐾 동물·과학', type: 'mc4', q: '개구리가 새끼일 때 무엇일까요?', opts: ['올챙이', '물고기', '도마뱀', '새끼뱀'], ans: 0, hint: '개구리 새끼는 올챙이!' },
  { cat: '🐾 동물·과학', type: 'mc4', q: '지구에서 가장 큰 바다는?', opts: ['대서양', '인도양', '태평양', '북극해'], ans: 2, hint: '가장 큰 바다는 태평양!' },
  { cat: '🐾 동물·과학', type: 'mc4', q: '꿀벌이 만드는 것은?', opts: ['우유', '꿀', '실크', '버터'], ans: 1, hint: '꿀벌은 꿀을 만들어요!' },
  { cat: '🐾 동물·과학', type: 'mc4', q: '물 1리터는 몇 mL일까요?', opts: ['100mL', '500mL', '1000mL', '10000mL'], ans: 2, hint: '1L = 1000mL!' },
  { cat: '🐾 동물·과학', type: 'mc4', q: '하마가 흘리는 땀의 색은?', opts: ['빨간색', '파란색', '초록색', '무색'], ans: 0, hint: '하마의 땀은 붉은 빨간색!' },
  { cat: '🐾 동물·과학', type: 'mc4', q: '낮에 하늘을 환하게 밝히는 것은?', opts: ['달', '태양', '북극성', '혜성'], ans: 1, hint: '낮을 밝히는 건 태양!' },
  { cat: '🐾 동물·과학', type: 'mc4', q: '식물이 자라는 데 필요 없는 것은?', opts: ['햇빛', '물', '공기', '플라스틱'], ans: 3, hint: '식물은 햇빛·물·공기가 필요해요!' },
  // 국어·속담
  { cat: '📖 속담·국어', type: 'mc4', q: '속담: "티끌 모아 ( ? )"', opts: ['태산', '바다', '구름', '동산'], ans: 0, hint: '티끌 모아 태산!' },
  { cat: '📖 속담·국어', type: 'mc4', q: '속담: "낮말은 새가 듣고, 밤말은 ( ? )가 듣는다"', opts: ['쥐', '고양이', '부엉이', '토끼'], ans: 0, hint: '밤말은 쥐가 듣는다!' },
  { cat: '📖 속담·국어', type: 'mc4', q: '다음 중 바르게 쓴 것은?', opts: ['웬일', '왠일', '웬닐', '웬밀'], ans: 0, hint: '바른 표기는 "웬일"!' },
  { cat: '📖 속담·국어', type: 'mc4', q: '다음 중 바르게 쓴 것은?', opts: ['오랜만에', '오랫만에', '오랜동안', '오랫동안에X'], ans: 0, hint: '바른 표기는 "오랜만에"!' },
  { cat: '📖 속담·국어', type: 'mc4', q: '속담: "가는 말이 고와야 오는 말이 ( ? )"', opts: ['곱다', '나쁘다', '크다', '빠르다'], ans: 0, hint: '가는 말이 고와야 오는 말이 곱다!' },
  { cat: '📖 속담·국어', type: 'mc4', q: '다음 중 바르게 쓴 것은?', opts: ['빨리', '빨히', '빠리', '빨니'], ans: 0, hint: '바른 표기는 "빨리"!' },
  { cat: '📖 속담·국어', type: 'mc4', q: '"안 (되/돼)요"에 맞는 것은?', opts: ['돼요', '되요', '되여', '돼여'], ans: 0, hint: '"안 돼요"가 맞아요!' },
  { cat: '📖 속담·국어', type: 'mc4', q: '속담: "꿩 대신 ( ? )"', opts: ['닭', '오리', '참새', '거위'], ans: 0, hint: '꿩 대신 닭!' },
  // OX
  { cat: '⭕ OX 퀴즈', type: 'ox', q: '펭귄은 하늘을 날 수 있다?', opts: ['O', 'X'], ans: 1, hint: '펭귄은 날지 못하고 헤엄을 잘 쳐요!' },
  { cat: '⭕ OX 퀴즈', type: 'ox', q: '고래는 물고기다?', opts: ['O', 'X'], ans: 1, hint: '고래는 아가미로 숨 쉬는 포유류!' },
  { cat: '⭕ OX 퀴즈', type: 'ox', q: '지구는 태양 주위를 돈다?', opts: ['O', 'X'], ans: 0, hint: '지구는 태양 주위를 돌아요!' },
  { cat: '⭕ OX 퀴즈', type: 'ox', q: '대한민국의 수도는 부산이다?', opts: ['O', 'X'], ans: 1, hint: '대한민국의 수도는 서울!' },
  { cat: '⭕ OX 퀴즈', type: 'ox', q: '얼음은 물에 뜬다?', opts: ['O', 'X'], ans: 0, hint: '얼음은 물보다 가벼워서 뜬다!' },
  { cat: '⭕ OX 퀴즈', type: 'ox', q: '박쥐는 새이다?', opts: ['O', 'X'], ans: 1, hint: '박쥐는 날개가 있지만 포유류!' },
  { cat: '⭕ OX 퀴즈', type: 'ox', q: '빛은 소리보다 빠르다?', opts: ['O', 'X'], ans: 0, hint: '빛이 소리보다 훨씬 빨라요!' },
  { cat: '⭕ OX 퀴즈', type: 'ox', q: '소금은 물에 녹는다?', opts: ['O', 'X'], ans: 0, hint: '소금은 물에 잘 녹아요!' },
  { cat: '⭕ OX 퀴즈', type: 'ox', q: '거북이는 파충류다?', opts: ['O', 'X'], ans: 0, hint: '거북이는 파충류!' },
  { cat: '⭕ OX 퀴즈', type: 'ox', q: '1주일은 7일이다?', opts: ['O', 'X'], ans: 0, hint: '일·월·화·수·목·금·토, 7일!' },
];

const QUESTION_TIME = 10;
const REVEAL_TIME = 2.6;
const MAX_QUESTIONS = 12;
const ROPE_SHIFT = 230;
const CENTER_X = 640;

const TEAM_COLOR = { red: '#ff5568', blue: '#4d8bff' };
const TEAM_NAME = { red: '레드팀', blue: '블루팀' };
const TEAM_SOFT = { red: '#ffb3bb', blue: '#b7d0ff' };

const QT_ITEMS = {
  shake: { ico: '🤳', name: '화면 흔들기' },
  blizzard: { ico: '🌨️', name: '눈보라 시야 방해' },
  teambuff: { ico: '📚', name: '팀 학습 부스트' },
};
const QT_SKILL = { ico: '⚡', name: '피버 스킬' };

export default class QuizTugGame {
  constructor(host) {
    this.host = host;
    this.id = 'quiztug';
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
    this.targetRope = 0;
    this.lastDelta = null;
    this.floats = [];
    this.snow = new SnowFall(40, CW, CH);
    this.parts = new Particles(360);
    this.confetti = new Confetti();
    this.skillMax = 12;

    // 문제 섞기
    this.bank = QUIZ_BANK.slice().sort(() => Math.random() - 0.5).slice(0, MAX_QUESTIONS);
    this.qIdx = -1;
    this.round = 'idle'; // 'question' | 'reveal'
    this.roundT = 0;
    this.roundLimit = QUESTION_TIME;
    this.q = null;

    const players = host.players;
    let rN = players.filter((p) => p.team === 'red').length;
    let bN = players.filter((p) => p.team === 'blue').length;
    this.players = players.map((p) => {
      let team = p.team;
      if (team !== 'red' && team !== 'blue') team = rN <= bN ? 'red' : 'blue';
      if (team === 'red') rN++; else bN++;
      return {
        id: p.id, name: p.name, color: p.color, isBot: !!p.isBot, team,
        answer: null, answeredAt: 0, answerFever: false, correct: false,
        skillCd: 0, feverT: 0, item: null, fxShake: 0, fxBlizz: 0,
        bot: p.isBot ? { know: rand(0.58, 0.86), answerAt: 3, choice: 0 } : null,
        bob: rand(TAU), pull: 0,
      };
    });
    this.byId = new Map(this.players.map((p) => [p.id, p]));
    this.teamN = { red: this.players.filter((p) => p.team === 'red').length, blue: this.players.filter((p) => p.team === 'blue').length };
    // 팀별 x 좌표
    for (const team of ['red', 'blue']) {
      const arr = this.players.filter((p) => p.team === team);
      const n = arr.length;
      const spacing = n > 1 ? Math.min(66, 380 / (n - 1)) : 0;
      arr.forEach((p, i) => {
        const offset = (n - 1) * spacing / 2 - i * spacing;
        p.x = team === 'red' ? 350 + offset : 930 - offset;
      });
    }
    this.teamStats = {
      red: { correct: 0, totalPts: 0, nextMul: 1, buffArmed: false },
      blue: { correct: 0, totalPts: 0, nextMul: 1, buffArmed: false },
    };
    this._lastCd = 4;
  }

  // ---------------- input ----------------
  input(pid, msg) {
    const p = this.byId.get(pid);
    if (!p) return;
    if (msg.t === 'answer') this._answer(p, Number(msg.opt));
    else if (msg.t === 'skill') this._useSkill(p);
    else if (msg.t === 'item') this._useItem(p);
  }

  _answer(p, opt) {
    if (this.phase !== 'play' || this.round !== 'question' || !this.q || this.ending) return;
    if (p.answer !== null || opt < 0 || opt >= this.q.opts.length) return;
    p.answer = opt;
    p.answeredAt = QUESTION_TIME - this.roundT;
    p.answerFever = p.feverT > 0;
    p.correct = opt === this.q.ans;
    p.pull = 1;
    if (p.correct) this.sfx.tick();
  }

  _useSkill(p) {
    if (this.phase !== 'play' || this.round !== 'question' || this.ending || p.skillCd > 0) return;
    p.skillCd = this.skillMax;
    p.feverT = 5;
    this.sfx.boost();
    this.host.say(`⚡ ${p.name} '${QT_SKILL.name}' 발동! 5초간 정답 파워 2배!`, { minGap: 0.3 });
    this.parts.burst(p.x, 470, { n: 14, colors: ['#ffe08a', '#ff9a3c', p.color, '#ffffff'], speed: [50, 220], life: [0.3, 0.6], size: [2, 5], drag: 1.8 });
  }

  _useItem(p) {
    if (this.phase !== 'play' || this.ending || !p.item) return;
    const key = p.item;
    p.item = null;
    const def = QT_ITEMS[key];
    const enemy = p.team === 'red' ? 'blue' : 'red';
    if (key === 'shake') {
      for (const o of this.players) if (o.team === enemy) o.fxShake = 1.5;
      this.host.say(`🎁 ${p.name} '${def.name}' → ${TEAM_NAME[enemy]} 화면 흔들림!`, { minGap: 0.3 });
    } else if (key === 'blizzard') {
      for (const o of this.players) if (o.team === enemy) o.fxBlizz = 3.0;
      this.host.say(`🎁 ${p.name} '${def.name}' → ${TEAM_NAME[enemy]} 눈보라!`, { minGap: 0.3 });
    } else if (key === 'teambuff') {
      this.teamStats[p.team].buffArmed = true;
      this.host.say(`🎁 ${p.name} '${def.name}' 사용! ${TEAM_NAME[p.team]} 다음 문제 파워 ×1.5!`, { minGap: 0.3 });
      this.floats.push({ x: p.x, y: 420, text: '📚 다음 문제 ×1.5!', color: TEAM_SOFT[p.team], size: 20, life: 1.5, max: 1.5 });
    }
    this.sfx.deposit();
  }

  // ---------------- question flow ----------------
  _startQuestion(i) {
    if (i >= this.bank.length) { this._winByRope(); return; }
    this.qIdx = i;
    this.q = this.bank[i];
    this.round = 'question';
    this.roundT = QUESTION_TIME;
    this.roundLimit = QUESTION_TIME;
    this.lastDelta = null;
    for (const p of this.players) {
      p.answer = null; p.answeredAt = 0; p.answerFever = false; p.correct = false; p.pull = 0;
      if (p.isBot) {
        const b = p.bot;
        b.answerAt = rand(1.1, 4.6);
        if (Math.random() < b.know) b.choice = this.q.ans;
        else {
          const wrongs = this.q.opts.map((_, k) => k).filter((k) => k !== this.q.ans);
          b.choice = pick(wrongs);
        }
        // 봇 스킬
        if (p.skillCd <= 0 && Math.random() < 0.55) this._useSkill(p);
      }
    }
    this.sfx.count();
    this.host.say(`❓ Q${i + 1}. ${this.q.q}`, { minGap: 0.2 });
  }

  _reveal() {
    if (this.round !== 'question') return;
    this.round = 'reveal';
    this.roundT = REVEAL_TIME;
    const q = this.q;
    let redPts = 0, bluePts = 0;
    for (const p of this.players) {
      if (p.answer === null) { p.correct = false; continue; }
      p.correct = p.answer === q.ans;
      if (p.correct) {
        const speed = clamp(1 - p.answeredAt / QUESTION_TIME, 0, 1);
        let pts = 1 + 0.5 * speed;
        if (p.answerFever) pts *= 2;
        p.pts = pts;
        if (p.team === 'red') redPts += pts; else bluePts += pts;
        this.teamStats[p.team].correct++;
      } else p.pts = 0;
    }
    const rs = this.teamStats.red, bs = this.teamStats.blue;
    if (rs.buffArmed) { redPts *= 1.5; rs.buffArmed = false; }
    if (bs.buffArmed) { bluePts *= 1.5; bs.buffArmed = false; }
    rs.totalPts += redPts; bs.totalPts += bluePts;
    this.lastDelta = { red: redPts, blue: bluePts };
    this.targetRope = clamp(this.targetRope + (redPts - bluePts) * 0.085, -1.25, 1.25);

    // 아이템 드롭 (문제당 각자 30% 확률)
    for (const p of this.players) {
      if (!p.item && Math.random() < 0.3) {
        const keys = Object.keys(QT_ITEMS);
        const key = keys[Math.floor(Math.random() * keys.length)];
        p.item = key;
        this.host.say(`🎁 ${p.name} '${QT_ITEMS[key].name}' 획득!`, { minGap: 0.3 });
        if (p.isBot) this._useItem(p);
      }
    }
    this.sfx.correct();
    const ansLabel = q.type === 'ox' ? q.opts[q.ans] : `${q.ans + 1}번 ${q.opts[q.ans]}`;
    this.host.say(`✅ 정답은 ${ansLabel}! ${q.hint}`, { minGap: 0 });
    this.floats.push({ x: 640, y: 470, text: `정답: ${ansLabel} — ${q.hint}`, color: '#ffe08a', size: 21, life: 2.2, max: 2.2 });
    this.parts.burst(640, 470, { n: 16, colors: ['#ffe08a', '#ffffff', '#5fd8ff'], speed: [50, 200], life: [0.3, 0.6], size: [2, 4.5], drag: 1.8 });
  }

  _winByRope() {
    let w;
    if (this.targetRope > 0.02) w = 'red';
    else if (this.targetRope < -0.02) w = 'blue';
    else w = this.teamStats.red.totalPts >= this.teamStats.blue.totalPts ? 'red' : 'blue';
    this._win(w);
  }

  _win(team) {
    if (this.ending) return;
    this.ending = true;
    this.winnerTeam = team;
    this.finishDelay = 2.2;
    this.confetti.burst(120);
    this.host.say(`🏆 ${TEAM_NAME[team]} 승리! 최종 정답 파워 ${Math.round(this.teamStats.red.totalPts)} : ${Math.round(this.teamStats.blue.totalPts)}`, { minGap: 0 });
  }

  // ---------------- update ----------------
  update(dt) {
    dt = Math.min(dt, 0.05);
    this.t += dt;
    this.snow.update(dt);
    this.parts.update(dt);
    this.confetti.update(dt);
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i]; f.life -= dt; f.y -= dt * 16;
      if (f.life <= 0) this.floats.splice(i, 1);
    }
    // 밧줄 부드럽게 이동
    this.rope += (this.targetRope - this.rope) * Math.min(1, dt * 4.5);

    if (this.phase === 'countdown') {
      this.cd -= dt;
      const n = Math.ceil(this.cd);
      if (n !== this._lastCd && n > 0 && n <= 3) { this._lastCd = n; this.sfx.count(); }
      if (this.cd <= 0) {
        this.phase = 'play'; this.goFlash = 0.9; this.sfx.go();
        this.host.say('🧠 팀 퀴즈 줄다리기 시작! 정답을 맞혀 밧줄을 당겨라!', { minGap: 0 });
        this._startQuestion(0);
      }
      return;
    }
    if (this.goFlash > 0) this.goFlash -= dt;

    if (this.phase === 'play' && !this.ending) {
      this.tPlay += dt;
      for (const p of this.players) {
        p.pull = Math.max(0, p.pull - dt * 2.5);
        if (p.skillCd > 0) p.skillCd = Math.max(0, p.skillCd - dt);
        if (p.feverT > 0) p.feverT = Math.max(0, p.feverT - dt);
        if (p.fxShake > 0) p.fxShake = Math.max(0, p.fxShake - dt);
        if (p.fxBlizz > 0) p.fxBlizz = Math.max(0, p.fxBlizz - dt);
        // 봇 답안 제출
        if (this.round === 'question' && p.isBot && p.answer === null && this.q) {
          const elapsed = QUESTION_TIME - this.roundT;
          if (elapsed >= p.bot.answerAt) this._answer(p, p.bot.choice);
        }
      }
      if (this.round === 'question') {
        this.roundT -= dt;
        const allAnswered = this.players.length > 0 && this.players.every((p) => p.answer !== null);
        if (this.roundT <= 0 || allAnswered) this._reveal();
      } else if (this.round === 'reveal') {
        this.roundT -= dt;
        if (this.roundT <= 0) {
          if (Math.abs(this.targetRope) >= 1) {
            this._win(this.targetRope > 0 ? 'red' : 'blue');
          } else if (this.qIdx + 1 >= this.bank.length) {
            this._winByRope();
          } else {
            this._startQuestion(this.qIdx + 1);
          }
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

  getStateFor(pid) {
    const p = this.byId.get(pid);
    if (!p) return null;
    const q = this.q;
    const rk = this.ranking().findIndex((x) => x.id === pid) + 1;
    return {
      g: 'quiztug', phase: this.phase,
      cd: this.phase === 'countdown' ? Math.max(0, this.cd) : 0,
      go: this.goFlash > 0 ? 1 : 0,
      timer: this.phase === 'countdown' ? 0 : Math.max(0, this.roundT),
      round: this.round, roundT: Math.max(0, this.roundT), roundLimit: this.round === 'question' ? this.roundLimit : REVEAL_TIME,
      qIdx: this.qIdx, qNum: this.qIdx + 1, qTotal: this.bank.length,
      qCat: q ? q.cat : '', qType: q ? q.type : 'mc4', qText: q ? q.q : '', qOpts: q ? q.opts : [],
      myAnswer: p.answer === null ? -1 : p.answer,
      answered: p.answer !== null,
      correctIdx: this.round === 'reveal' && q ? q.ans : -1,
      myCorrect: this.round === 'reveal' ? !!p.correct : null,
      deltaRed: this.round === 'reveal' && this.lastDelta ? Math.round(this.lastDelta.red * 10) / 10 : 0,
      deltaBlue: this.round === 'reveal' && this.lastDelta ? Math.round(this.lastDelta.blue * 10) / 10 : 0,
      myTeam: p.team, rope: Math.round(this.rope * 100) / 100,
      redPts: Math.round(this.teamStats.red.totalPts * 10) / 10, bluePts: Math.round(this.teamStats.blue.totalPts * 10) / 10,
      fever: p.feverT > 0, feverLeft: Math.ceil(p.feverT),
      skillCd: Math.ceil(p.skillCd), skillMax: this.skillMax, skillReady: p.skillCd <= 0 && this.round === 'question' && !this.ending,
      skillName: QT_SKILL.name, skillIco: QT_SKILL.ico,
      item: p.item || '', itemName: p.item ? QT_ITEMS[p.item].name : '', itemIco: p.item ? QT_ITEMS[p.item].ico : '',
      fxShake: p.fxShake > 0, fxBlizz: p.fxBlizz > 0,
      rank: rk, total: this.players.length,
      ending: !!this.ending, winnerTeam: this.winnerTeam || '',
    };
  }

  ranking() {
    const wt = this.winnerTeam;
    return this.players.slice().sort((a, b) => {
      if (wt) {
        if (a.team === wt && b.team !== wt) return -1;
        if (b.team === wt && a.team !== wt) return 1;
      }
      return (b.pts || 0) - (a.pts || 0) || a.name.localeCompare(b.name);
    });
  }

  _buildResult() {
    const wt = this.winnerTeam || 'red';
    const rows = this.ranking().map((p, i) => ({
      rank: i + 1, playerId: p.id, name: p.name, color: TEAM_COLOR[p.team],
      value: `${TEAM_NAME[p.team]} · ${p.correct ? '이번 문제 정답' : '이번 문제 오답'}`,
    }));
    return {
      kicker: '🧠 팀 퀴즈 줄다리기',
      title: `${TEAM_NAME[wt]} 승리!`,
      winner: `🏆 정답 파워 🔴 ${Math.round(this.teamStats.red.totalPts)} : 🔵 ${Math.round(this.teamStats.blue.totalPts)}`,
      winnerId: rows.length ? rows[0].playerId : null,
      winnerTeam: wt,
      rows,
    };
  }

  // ---------------- spectator ----------------
  getSpectateInit() {
    return {
      g: 'quiztug', PW: CW, CH,
      players: this.players.map((p) => ({ id: p.id, name: p.name, color: p.color, team: p.team })),
    };
  }

  getSnapshot() {
    const q = this.q;
    return {
      g: 'quiztug', phase: this.phase, cd: Math.max(0, this.cd),
      ending: this.ending, winnerTeam: this.winnerTeam || '',
      rope: Math.round(this.rope * 100) / 100, round: this.round,
      roundT: Math.max(0, this.roundT), roundLimit: this.round === 'question' ? this.roundLimit : REVEAL_TIME,
      qIdx: this.qIdx, qNum: this.qIdx + 1, qTotal: this.bank.length,
      qCat: q ? q.cat : '', qType: q ? q.type : 'mc4', qText: q ? q.q : '', qOpts: q ? q.opts : [],
      correctIdx: this.round === 'reveal' && q ? q.ans : -1,
      redPts: Math.round(this.teamStats.red.totalPts * 10) / 10, bluePts: Math.round(this.teamStats.blue.totalPts * 10) / 10,
      players: this.players.map((p) => ({ id: p.id, pull: Math.round(p.pull * 10) / 10, fever: p.feverT > 0 ? 1 : 0 })),
      rows: this.ranking().map((p, i) => ({ r: i + 1, id: p.id, name: p.name, color: TEAM_COLOR[p.team], v: TEAM_NAME[p.team], b: null })),
    };
  }

  // ---------------- render ----------------
  render(ctx, time) {
    // 배경 (겨울 축제 밤하늘 + 눈밭)
    const sky = ctx.createLinearGradient(0, 0, 0, 360);
    sky.addColorStop(0, '#06102a');
    sky.addColorStop(0.6, '#102a5e');
    sky.addColorStop(1, '#1e4483');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, CW, 360);
    drawStars(ctx, CW, 330, time);
    drawMountains(ctx, CW, 400, '#152c58', '#dcebfd');
    const gg = ctx.createLinearGradient(0, 380, 0, CH);
    gg.addColorStop(0, '#eaf4ff');
    gg.addColorStop(0.5, '#d4e7fc');
    gg.addColorStop(1, '#b4d2ef');
    ctx.fillStyle = gg;
    ctx.fillRect(0, 400, CW, CH - 400);

    // HUD
    drawTopHud(ctx, '팀 퀴즈 줄다리기', '🧠', {
      code: this.host.code, accent: '#b47cff',
      center: `Q${Math.max(0, this.qIdx + 1)} / ${this.bank.length}`,
    });

    // ---- 퀴즈 카드 ----
    const cx = 110, cy = 62, cw = CW - 220, ch = 252;
    rr(ctx, cx, cy + 6, cw, ch, 26);
    ctx.fillStyle = 'rgba(4, 10, 26, 0.35)';
    ctx.fill();
    rr(ctx, cx, cy, cw, ch, 26);
    ctx.fillStyle = 'rgba(12, 22, 52, 0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(160, 190, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    if (this.q) {
      const q = this.q;
      const reveal = this.round === 'reveal';
      // 상단 메타
      let mx = cx + 26;
      const catW = pill(ctx, q.cat, mx, cy + 28, { bg: 'rgba(180, 124, 255, 0.22)', color: '#e0d0ff', size: 14, h: 28, padX: 12, border: 'rgba(180, 124, 255, 0.5)', align: 'left' });
      txt(ctx, `${this.qIdx + 1}번 문제`, mx + catW + 12, cy + 29, { size: 14, weight: 800, color: '#9fb4d6' });
      // 라운드 타이머 바
      const tbW = 250, tbX = cx + cw - 26 - tbW, tbY = cy + 22;
      rr(ctx, tbX, tbY, tbW, 12, 6);
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill();
      const frac = clamp(this.roundT / this.roundLimit, 0, 1);
      rr(ctx, tbX, tbY, Math.max(3, tbW * frac), 12, 6);
      ctx.fillStyle = reveal ? '#3ee6a8' : (frac < 0.3 ? '#ff6b7d' : '#5fd8ff'); ctx.fill();
      txt(ctx, reveal ? '정답 공개!' : `⏱ ${Math.ceil(this.roundT)}초`, tbX - 12, tbY + 6, { size: 14, weight: 800, color: reveal ? '#8dffcf' : '#cfe0f8', align: 'right' });

      // 문제
      txt(ctx, q.q, cx + cw / 2, cy + 90, {
        size: q.q.length > 24 ? 34 : 40, weight: 900, family: DISPLAY, color: '#ffffff', align: 'center', stroke: 'rgba(6, 12, 30, 0.8)', strokeW: 6,
      });
      // 선택지
      if (q.type === 'ox') {
        q.opts.forEach((opt, i) => {
          const ow = 300, oh = 86;
          const ox = cx + cw / 2 - ow - 20 + i * (ow + 40), oy = cy + 132;
          const isCorrect = reveal && i === q.ans;
          const isWrongPick = reveal && i !== q.ans && this.players.some((p) => p.answer === i);
          rr(ctx, ox, oy, ow, oh, 20);
          ctx.fillStyle = isCorrect ? 'rgba(62, 230, 168, 0.32)' : isWrongPick ? 'rgba(255, 85, 104, 0.22)' : (i === 0 ? 'rgba(77, 139, 255, 0.22)' : 'rgba(255, 85, 104, 0.22)');
          ctx.fill();
          ctx.strokeStyle = isCorrect ? '#58f0bd' : isWrongPick ? '#ff7c8c' : (i === 0 ? 'rgba(110,160,255,0.7)' : 'rgba(255,130,150,0.7)');
          ctx.lineWidth = isCorrect ? 4 : 2;
          ctx.stroke();
          txt(ctx, opt, ox + ow / 2, oy + oh / 2 + 1, { size: 48, weight: 900, family: HEAVY, color: i === 0 ? '#b7d0ff' : '#ffb3bb', align: 'center' });
          if (isCorrect) txt(ctx, '✓ 정답', ox + ow - 16, oy + 20, { size: 15, weight: 900, color: '#8dffcf', align: 'right' });
        });
      } else {
        const bw = (cw - 52 - 20) / 2, bh = 52;
        q.opts.forEach((opt, i) => {
          const ox = cx + 26 + (i % 2) * (bw + 20);
          const oy = cy + 126 + Math.floor(i / 2) * (bh + 10);
          const isCorrect = reveal && i === q.ans;
          const picked = this.players.some((p) => p.answer === i);
          const isWrongPick = reveal && i !== q.ans && picked;
          rr(ctx, ox, oy, bw, bh, 14);
          ctx.fillStyle = isCorrect ? 'rgba(62, 230, 168, 0.32)' : isWrongPick ? 'rgba(255, 85, 104, 0.2)' : 'rgba(255,255,255,0.07)';
          ctx.fill();
          ctx.strokeStyle = isCorrect ? '#58f0bd' : isWrongPick ? '#ff7c8c' : 'rgba(160, 190, 255, 0.25)';
          ctx.lineWidth = isCorrect ? 3.5 : 1.5;
          ctx.stroke();
          const numX = ox + 30, textX = ox + 54;
          ctx.beginPath(); ctx.arc(numX, oy + bh / 2, 15, 0, TAU);
          ctx.fillStyle = isCorrect ? '#58f0bd' : 'rgba(255,255,255,0.15)';
          ctx.fill();
          txt(ctx, String(i + 1), numX, oy + bh / 2 + 1, { size: 17, weight: 900, family: HEAVY, color: isCorrect ? '#06251c' : '#eef5ff', align: 'center' });
          txt(ctx, opt, textX, oy + bh / 2 + 1, { size: 22, weight: 800, color: isCorrect ? '#d9fff2' : '#eef5ff' });
          if (isCorrect) txt(ctx, '✓ 정답', ox + bw - 14, oy + 16, { size: 13, weight: 900, color: '#8dffcf', align: 'right' });
          else if (isWrongPick) txt(ctx, '✗', ox + bw - 16, oy + 16, { size: 15, weight: 900, color: '#ff9aa6', align: 'right' });
        });
      }
    }

    // ---- 결과 스트립 (정답 공개 시) ----
    if (this.round === 'reveal' && this.lastDelta) {
      const d = this.lastDelta;
      pill(ctx, `🔴 +${d.red.toFixed(1)}`, CENTER_X - 96, 334, { bg: 'rgba(255, 85, 104, 0.3)', color: '#ffd0d6', size: 20, h: 34, padX: 16, border: '#ff6b7d', family: HEAVY });
      pill(ctx, `🔵 +${d.blue.toFixed(1)}`, CENTER_X + 96, 334, { bg: 'rgba(77, 139, 255, 0.3)', color: '#cfe0ff', size: 20, h: 34, padX: 16, border: '#6fa0ff', family: HEAVY });
    }

    // ---- 줄다리기 무대 (컴팩트) ----
    const ropeY = 448, feetY = 520;
    // 결승선
    ctx.save();
    ctx.setLineDash([9, 7]);
    ctx.lineDashOffset = -time * 24;
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(255, 85, 104, 0.8)';
    ctx.beginPath(); ctx.moveTo(CENTER_X - ROPE_SHIFT, ropeY - 6); ctx.lineTo(CENTER_X - ROPE_SHIFT, feetY + 26); ctx.stroke();
    ctx.strokeStyle = 'rgba(77, 139, 255, 0.8)';
    ctx.beginPath(); ctx.moveTo(CENTER_X + ROPE_SHIFT, ropeY - 6); ctx.lineTo(CENTER_X + ROPE_SHIFT, feetY + 26); ctx.stroke();
    ctx.restore();
    txt(ctx, '🔴 레드 결승선', CENTER_X - ROPE_SHIFT, feetY + 46, { size: 12.5, weight: 800, color: '#d64558', align: 'center' });
    txt(ctx, '🔵 블루 결승선', CENTER_X + ROPE_SHIFT, feetY + 46, { size: 12.5, weight: 800, color: '#3366d6', align: 'center' });

    // 밧줄
    const sag = 8 + Math.abs(this.rope) * 5;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#7a4e25'; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(30, ropeY); ctx.quadraticCurveTo(CENTER_X, ropeY + sag, CW - 30, ropeY); ctx.stroke();
    ctx.strokeStyle = '#c9955a'; ctx.lineWidth = 4; ctx.setLineDash([8, 12]); ctx.lineDashOffset = -time * 14;
    ctx.beginPath(); ctx.moveTo(30, ropeY - 2); ctx.quadraticCurveTo(CENTER_X, ropeY + sag - 2, CW - 30, ropeY - 2); ctx.stroke();
    ctx.restore();

    // 캐릭터
    for (const p of this.players) {
      const tc = TEAM_COLOR[p.team];
      const dir = p.team === 'red' ? 1 : -1;
      const sx = p.fxShake > 0 ? rand(-4, 4) : 0;
      const cx2 = p.x + sx;
      const cy2 = feetY - 34 + Math.sin(time * 6 + p.bob) * 1.4;
      const lean = dir * (0.06 + p.pull * 0.3 + (p.correct && this.round === 'reveal' ? 0.15 : 0));
      ctx.save();
      ctx.translate(cx2, feetY + 4);
      ctx.rotate(lean);
      ctx.translate(-cx2, -(feetY + 4));
      drawChar(ctx, cx2, cy2, 17, p.color, { shadow: false });
      // 팀 스카프
      ctx.strokeStyle = tc; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx2 - 12, cy2 + 11); ctx.quadraticCurveTo(cx2, cy2 + 15, cx2 + 12, cy2 + 11); ctx.stroke();
      ctx.restore();
      if (p.feverT > 0) {
        ctx.save();
        ctx.globalAlpha = 0.55 + 0.35 * Math.sin(time * 12);
        ctx.beginPath(); ctx.arc(cx2, cy2, 25, 0, TAU);
        ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 3.5; ctx.shadowColor = '#ff8a3c'; ctx.shadowBlur = 12; ctx.stroke();
        ctx.restore();
      }
      if (p.fxBlizz > 0) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, p.fxBlizz);
        for (let k = 0; k < 6; k++) {
          ctx.fillStyle = 'rgba(240, 249, 255, 0.9)';
          ctx.beginPath(); ctx.arc(cx2 + rand(-28, 28), cy2 + rand(-28, 20), rand(3, 7), 0, TAU); ctx.fill();
        }
        ctx.restore();
      }
      // 정답/오답 표시 (공개 중)
      if (this.round === 'reveal' && p.answer !== null) {
        txt(ctx, p.correct ? '⭕' : '❌', cx2, cy2 - 32, { size: 16, align: 'center' });
      }
      pill(ctx, p.name, cx2, cy2 - 44, { bg: 'rgba(6, 12, 28, 0.72)', color: '#eef5ff', size: 11, h: 19, padX: 7, border: rgba(tc, 0.9) });
    }

    // 깃발
    const flagX = CENTER_X - this.rope * ROPE_SHIFT;
    ctx.save();
    ctx.beginPath(); ctx.arc(flagX, ropeY + 2, 13, 0, TAU);
    ctx.fillStyle = '#ffd24d'; ctx.shadowColor = '#ffd24d'; ctx.shadowBlur = 14; ctx.fill();
    ctx.shadowBlur = 0; ctx.lineWidth = 3; ctx.strokeStyle = '#8a5a1f'; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(flagX, ropeY - 10); ctx.lineTo(flagX - 14, ropeY - 20); ctx.lineTo(flagX - 10, ropeY - 38); ctx.lineTo(flagX + 10, ropeY - 38); ctx.lineTo(flagX + 14, ropeY - 20);
    ctx.closePath(); ctx.fillStyle = '#ff5568'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(flagX, ropeY - 10); ctx.lineTo(flagX + 14, ropeY - 20); ctx.lineTo(flagX + 10, ropeY - 38); ctx.lineTo(flagX, ropeY - 24); ctx.closePath(); ctx.fillStyle = '#4d8bff'; ctx.fill();
    ctx.restore();

    // 하단 팀 게이지 + 파워
    const gbW = 460, gbX = CENTER_X - gbW / 2, gbY = 592;
    rr(ctx, gbX, gbY, gbW, 20, 10); ctx.fillStyle = '#ff5568'; ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.rect(CENTER_X, gbY, gbW / 2, 26); ctx.clip();
    rr(ctx, gbX, gbY, gbW, 20, 10); ctx.fillStyle = '#4d8bff'; ctx.fill(); ctx.restore();
    rr(ctx, gbX, gbY, gbW, 20, 10); ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2; ctx.stroke();
    const knobX = CENTER_X - clamp(this.rope, -1, 1) * (gbW / 2);
    ctx.beginPath(); ctx.arc(knobX, gbY + 10, 14, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = this.rope > 0 ? '#ff5568' : this.rope < 0 ? '#4d8bff' : '#2b3a5e'; ctx.stroke();
    pill(ctx, `🔴 레드 ${this.teamN.red}명 · 정답 파워 ${Math.round(this.teamStats.red.totalPts)}`, gbX - 14, gbY + 10, { bg: 'rgba(7,14,34,0.75)', color: '#ffb3bb', size: 13, h: 30, padX: 12, border: 'rgba(255,85,104,0.5)', align: 'right' });
    pill(ctx, `🔵 블루 ${this.teamN.blue}명 · 정답 파워 ${Math.round(this.teamStats.blue.totalPts)}`, gbX + gbW + 14, gbY + 10, { bg: 'rgba(7,14,34,0.75)', color: '#b7d0ff', size: 13, h: 30, padX: 12, border: 'rgba(77,139,255,0.5)', align: 'left' });
    txt(ctx, '📱 폰에서 ① ② ③ ④ 버튼으로 정답을 고르세요! 빠를수록 · ⚡피버 중이면 파워 2배!', CENTER_X, 650, { size: 13.5, weight: 700, color: 'rgba(30, 60, 100, 0.82)', align: 'center' });

    this.parts.draw(ctx);
    for (const f of this.floats) {
      const a = clamp(f.life / f.max, 0, 1);
      txt(ctx, f.text, f.x, f.y, { size: f.size || 18, weight: 900, color: f.color, align: 'center', stroke: 'rgba(6,12,28,0.9)', strokeW: 5, alpha: a });
    }
    this.snow.draw(ctx);
    this.confetti.draw(ctx);

    if (this.phase === 'countdown') {
      drawCountdown(ctx, this.cd, { cx: CENTER_X, cy: 400, label: '🧠 팀 퀴즈 줄다리기' });
    } else if (this.goFlash > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(this.goFlash / 0.9, 0, 1);
      txt(ctx, 'GO!', CENTER_X, 400, { size: 180, weight: 900, family: HEAVY, color: '#8dffcf', align: 'center', stroke: 'rgba(8,16,40,0.85)', strokeW: 14, shadow: true });
      ctx.restore();
    }

    if (this.ending && this.winnerTeam && !this.done) {
      const tc = TEAM_COLOR[this.winnerTeam];
      ctx.save();
      ctx.fillStyle = 'rgba(5, 10, 24, 0.5)';
      rr(ctx, 110, 62, CW - 220, 252, 26); ctx.fill();
      rr(ctx, 0, 400, CW, CH - 400, 0); ctx.fill();
      txt(ctx, `${this.winnerTeam === 'red' ? '🔴' : '🔵'} ${TEAM_NAME[this.winnerTeam]} 승리!`, CENTER_X, 366, {
        size: 76, weight: 900, family: HEAVY, color: tc, align: 'center', stroke: 'rgba(5,10,24,0.92)', strokeW: 14, shadow: true,
      });
      ctx.restore();
    }
  }
}
