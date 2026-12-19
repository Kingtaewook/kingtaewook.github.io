# 온달 파티 아레나 (party/)

폰은 컨트롤러, 큰 화면(TV·PC·프로젝터)은 게임장이 되는 설치 없는 실시간 QR 파티게임 플랫폼입니다.
`https://kingtaewook.github.io/party/` 에서 바로 플레이할 수 있습니다.

## 구성
- `index.html` — 랜딩(방 만들기 / 코드로 참가) · Host 대기실 · 브리핑 · 게임 캔버스 · 폰 컨트롤러 화면
- `css/party.css` — 전체 스타일 (호스트/컨트롤러/관전 모드)
- `js/main.js` — 진입점 (`?room=XXXX` → 컨트롤러, `?room=XXXX&spectate=1` → 관전, 그 외 → Host)
- `js/host.js` — Host 앱 (방 생성·QR·대기실·봇·브리핑·게임 루프·결과·생중계 티커·관전 스냅샷)
- `js/controller.js` — 폰 컨트롤러 (참가/대기/게임별 패드 + ⚡스킬 · 🎁아이템 버튼)
- `js/spectate.js` — 폰·태블릿용 👀 관전·중계 모드 렌더러
- `js/transport.js` — 통신 계층: BroadcastChannel(같은 기기 탭) + Trystero 공개 Nostr 릴레이 시그널링·WebRTC P2P(폰↔화면)
- `js/sfx.js` — WebAudio 합성 효과음
- `js/games/` — 7종 게임 엔진 + 움직이는 규칙 브리핑
  - `snowball.js` ❄️ 눈싸움 배틀로얄
  - `snowman.js` ⛄ 눈사람 만들기 배틀
  - `racing.js` 🏎️ 서킷 카트 레이싱
  - `sprint.js` 🏃 연타 스피드 달리기
  - `tug.js` 🪢 팀 줄다리기 · 난타전
  - `quiztug.js` 🧠 팀 퀴즈 줄다리기 (초등학교 수준 문제 47개)
  - `tactical.js` 🚩 전술 거점 점령전
  - `briefing.js` 🎬 게임 시작 전 움직이는 시범 + 3단계 규칙 브리핑
  - `common.js` 캔버스 공통 유틸 (HUD·순위표·티커·눈사람·심장 등)
- `fonts/` — Jua, Black Han Sans (SIL Open Font License 1.1)
- `vendor/qrcode.min.js` — qrcode-generator 1.4.4 © Kazuhiko Arase (MIT)
- `vendor/trystero/nostr.js` — Trystero 0.21.8 nostr 빌드 © Dan Motzenbecker (MIT). 공개 Nostr 릴레이로 시그널링하고 데이터는 WebRTC P2P 로 주고받습니다. LICENSE 동봉

## 사용법
1. 큰 화면에서 `📺 큰 화면으로 방 만들기` → 게임 선택 → QR을 폰 카메라로 찍어 참가
2. 인원이 적으면 `🤖 AI 봇`으로 최대 12명까지 채워 바로 시작
3. `▶ 게임 시작` → 움직이는 규칙 브리핑(5초 자동 시작 / 버튼으로 바로 시작) → 경기
4. 큰 화면 없이 지켜보고 싶으면 `?room=방코드&spectate=1` 또는 `👀 중계 화면만 보기`

## 비고
- 폰↔화면 원격 연결은 공개 Nostr 릴레이(계정·키·서버 불필요)로 서로를 찾은 뒤 WebRTC P2P 데이터 채널로 통신합니다.
  같은 브라우저(같은 기기)의 탭끼리는 BroadcastChannel로 즉시 연결됩니다.
  릴레이 목록·시간 초과 상수는 `js/transport.js` 상단에 있습니다.
- 사운드·효과음은 브라우저 정책상 방 만들기 버튼을 누른 뒤부터 재생됩니다.
