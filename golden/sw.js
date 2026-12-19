/* 황금봉 — K-Market 시그널 · 서비스 워커
 * - 앱 셸(HTML·CSS·JS·폰트·아이콘): 캐시 우선 + 뒤에서 최신으로 교체(stale-while-revalidate)
 * - K-Market 데이터 JSON(raw.githubusercontent.com): 항상 네트워크 우선, 실패할 때만 마지막으로 받은 자료 사용
 * - 셸을 바꿔 배포할 때는 VERSION 을 올려 옛 캐시를 정리한다.
 */
const VERSION = 'v1';
const SHELL = 'golden-shell-' + VERSION;
const DATA = 'golden-data-' + VERSION;
const SHELL_FILES = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './fonts/PretendardVariable.woff2',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== DATA).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // K-Market 데이터: 네트워크 우선, 오프라인이면 마지막으로 받은 자료
  if (url.hostname === 'raw.githubusercontent.com') {
    event.respondWith(
      fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(DATA).then((c) => c.put(req.url, copy)).catch(() => {});
        }
        return res;
      }).catch(() => caches.match(req.url, { ignoreSearch: true }).then((cached) => cached || Response.error()))
    );
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf('/golden/') === -1) return;

  // 앱 셸: 캐시 먼저, 없으면 네트워크 → 받은 김에 캐시에 저장
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      const net = fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(SHELL).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => cached || Response.error());
      return cached || net;
    })
  );
});
