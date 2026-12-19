/* 온달 통합 허브 — 서비스 워커 (PWA)
 * - 앱 셸(index.html, manifest.webmanifest, 아이콘)만 가볍게 캐시한다.
 * - data/*.json 및 외부 API(supabase.co 등)는 캐시하지 않고 항상 네트워크에서
 *   최신값을 받는다 (네트워크 우선 — 낡은 캐시에 묶이지 않게).
 * - 셸을 바꿔 배포할 때는 아래 VERSION을 올려 옛 캐시를 정리한다.
 */
const VERSION = 'v3';
const SHELL_CACHE = 'ondal-hub-shell-' + VERSION;
const SHELL_FILES = [
  './',
  './index.html',
  './benefits/',
  './benefits/index.html',
  './fonts/PretendardVariable.woff2',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(function (cache) { return cache.addAll(SHELL_FILES); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(
          keys.filter(function (k) {
            return k.indexOf('ondal-hub-') === 0 && k !== SHELL_CACHE;
          }).map(function (k) { return caches.delete(k); })
        );
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  const req = event.request;

  // GET이 아닌 요청(오피스 보고 POST 등)은 그대로 네트워크로 보낸다.
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // 외부 API(supabase.co 등 다른 출처)는 캐시하지 않고 항상 네트워크.
  if (url.origin !== self.location.origin) return;

  // data/*.json (hub/data/videos.json, benefit-radar·morning-radar 데이터 등)은
  // 항상 네트워크(no-store). 캐시에서 꺼내 쓰지 않는다.
  if (url.pathname.indexOf('/data/') !== -1 || /\.json$/i.test(url.pathname)) {
    event.respondWith(fetch(req, { cache: 'no-store' }));
    return;
  }

  // 페이지 이동(내비게이션): 네트워크 우선, 오프라인일 때만 캐시된 셸로 폴백.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(function (res) {
        if (res && res.ok) {
          const copy = res.clone();
          const key = req.url;
          caches.open(SHELL_CACHE).then(function (cache) {
            cache.put(key, copy);
            if (url.pathname.indexOf('/benefits') === -1) cache.put('./index.html', res.clone());
          });
        }
        return res;
      }).catch(function () {
        return caches.match(req, { ignoreSearch: true }).then(function (hit) {
          return hit || caches.match('./index.html').then(function (h2) {
            return h2 || caches.match('./');
          });
        });
      })
    );
    return;
  }

  // 앱 셸 정적 파일(manifest, 아이콘 등): 캐시 우선 + 뒤에서 조용히 갱신.
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (cached) {
      const network = fetch(req).then(function (res) {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then(function (cache) {
            cache.put(req, copy);
          });
        }
        return res;
      }).catch(function () { return cached; });
      return cached || network;
    })
  );
});
