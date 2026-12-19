// ============================================================
// 게임 7종 레지스트리
// ============================================================
import SnowballGame from './snowball.js';
import SnowmanGame from './snowman.js';
import RacingGame from './racing.js';
import SprintGame from './sprint.js';
import TugGame from './tug.js';
import QuizTugGame from './quiztug.js';
import TacticalGame from './tactical.js';

export const GAME_LIST = [
  {
    id: 'snowball', ico: '❄️', name: '눈싸움 배틀로얄', short: '눈싸움 배틀로얄', sub: '조이스틱 · 충전 발사',
    tag: '좁아지는 자기장 · 하트 3개', maxPlayers: 12, teamGame: false, color: '#5fd8ff',
    desc: '<b>조이스틱</b>으로 이동, <b>꾹 눌러 충전 → 떼면 발사!</b> 자기장이 좁아지는 설원에서 하트 3개를 지키는 마지막 1인이 승리! 🎁대왕 눈덩이·🧊무적 방패 · ⚡눈보라 대시',
    howto: ['🕹️ 왼쪽 조이스틱으로 이동', '❄️ 오른쪽 버튼을 꾹 눌러 충전 → 떼면 발사!', '⚡스킬 · 🎁아이템을 쓰며 최후의 1인 생존!'],
  },
  {
    id: 'snowman', ico: '⛄', name: '눈사람 만들기 배틀', short: '눈사람 만들기', sub: '눈 굴리기 · 3단 완성',
    tag: '60초 · 먼저 3단 완성!', maxPlayers: 12, teamGame: false, color: '#a8e6ff',
    desc: '<b>눈밭을 굴려</b> 눈을 모으고(0→100%) 내 조립대에서 <b>[쌓기]</b>! 60초 안에 3단 눈사람을 먼저 완성하거나 완성도 1위! 🎁대왕 눈덩이·🧊무적 방패 · ⚡눈보라 대시',
    howto: ['🕹️ 눈밭을 돌며 눈덩이를 키우세요 (0→100%)', '⛄ 내 조립대 근처에서 [쌓기]! 멀 땐 [대시]', '⚡눈보라 대시 · 🎁아이템으로 1위 경쟁!'],
  },
  {
    id: 'racing', ico: '🏎️', name: '서킷 카트 레이싱', short: '서킷 카트 레이싱', sub: '핸들 조향 · 2랩',
    tag: '코너 · 부스터 패드 · 최대 8명', maxPlayers: 8, teamGame: false, color: '#ffb347',
    desc: '<b>◀ ▶ 조향 + 🔥 부스터</b>로 코너·부스터 패드가 있는 서킷을 2랩! 자동으로 달리고, 드리프트로 게이지를 채워 발사하세요. 🎁니트로 터보·눈폭탄·쉴드 · ⚡드리프트 부스트',
    howto: ['◀ ▶ 버튼을 눌러 좌우로 핸들 조향', '자동으로 달려요 · 코너에서 게이지가 차요', '🔥 게이지가 차면 부스터 발사! 2랩 먼저!'],
  },
  {
    id: 'sprint', ico: '🏃', name: '연타 스피드 달리기', short: '연타 스피드 달리기', sub: '양손 연타 · 100m',
    tag: '100m 직선 트랙 · 최대 8명', maxPlayers: 8, teamGame: false, color: '#ff8f6b',
    desc: '<b>양손 번갈아 폭풍 연타</b>로 100m 직선 트랙을 달려라! 게이지가 차면 ⚡부스터, 🎁아이템과 ⚡피버 스킬(5초 파워 2배)로 역전!',
    howto: ['👈👉 화면 양쪽을 번갈아 미친 듯이 연타!', '⚡ 게이지가 차면 부스터 버튼을 누르세요', '⚡피버 스킬 · 🎁아이템으로 역전!'],
  },
  {
    id: 'tug', ico: '🪢', name: '팀 줄다리기 · 난타전', short: '팀 줄다리기', sub: '레드 vs 블루 · 연타',
    tag: '팀 대항 · 파워 타임', maxPlayers: 12, teamGame: true, color: '#3ee6a8',
    desc: '<b>팀을 골라 미친 듯이 연타!</b> 🔥파워 타임엔 2배로 당겨져요. ⚡피버 스킬·🎁아이템으로 밧줄을 우리 팀 결승선까지!',
    howto: ['💪 큰 버튼을 미친 듯이 연타!', '🔥 파워 타임엔 2배로 당겨져요', '⚡피버 스킬 · 🎁아이템으로 밧줄을 당기세요!'],
  },
  {
    id: 'quiztug', ico: '🧠', name: '팀 퀴즈 줄다리기', short: '팀 퀴즈 줄다리기', sub: '초등 퀴즈 · 줄다리기',
    tag: '초등학교 수준 · 4지선다·OX', maxPlayers: 12, teamGame: true, color: '#b47cff',
    desc: '<b>초등학교 수준 4지선다·OX 퀴즈!</b> 폰에서 정답을 탭하면, 맞힐수록 빠를수록 밧줄이 우리 팀 쪽으로 쭉! ⚡피버(5초 2배)·🎁아이템으로 팀을 승리로.',
    howto: ['❓ 문제를 보고 ① ② ③ ④ 중 정답을 탭!', '빠를수록 보너스 · ⚡피버 중이면 파워 2배!', '✅ 맞히면 밧줄이 우리 팀 쪽으로 쭉!'],
  },
  {
    id: 'tactical', ico: '🚩', name: '전술 거점 점령전', short: '전술 거점 점령전', sub: '병과 · 3거점 점령',
    tag: '작전 게임 · A·B·C 점령', maxPlayers: 12, teamGame: true, hasClass: true, color: '#ff8a3c',
    desc: '<b>⚔️돌격·🛡️방어·💨기동</b> 병과를 고르고 <b>A·B·C 3거점</b>을 점령! 📡[작전 발동]으로 팀 전체 버프, 🎁보급 상자와 ⚡병과 스킬로 먼저 1200점!',
    howto: ['🕹️ 조이스틱으로 이동 · 공격은 자동!', '🚩 거점 안에 아군이 많으면 점령!', '📡 [작전 발동] · ⚡병과 스킬 · 🎁보급 상자!'],
  },
];

export const GAME_BY_ID = Object.fromEntries(GAME_LIST.map((g) => [g.id, g]));

export function createGame(id, host) {
  switch (id) {
    case 'snowball': return new SnowballGame(host);
    case 'snowman': return new SnowmanGame(host);
    case 'racing': return new RacingGame(host);
    case 'sprint': return new SprintGame(host);
    case 'tug': return new TugGame(host);
    case 'quiztug': return new QuizTugGame(host);
    case 'tactical': return new TacticalGame(host);
    default: return new SnowballGame(host);
  }
}
