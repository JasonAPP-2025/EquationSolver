// 离线缓存 Service Worker
const CACHE = 'equation-solver-v10';
const ASSETS = [
  './',
  './index.html',
  './css/app.css',
  './js/expr.js',
  './js/solve.js',
  './js/triangle.js',
  './js/units.js',
  './js/shoe.js',
  './js/preview.js',
  './js/graph.js',
  './js/app.js',
  './js/keys.js',
  './js/input-ops.js',
  './manifest.webmanifest',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(ASSETS.map((url) =>
        fetch(new Request(url, { cache: 'no-store' })).then((res) => {
          if (res && res.ok) return cache.put(url, res);
        }).catch(() => {})
      ))
    )
  );
});

// 新版本先处于等待状态，由页面横幅提示后点击「立即更新」再激活
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // 页面导航：网络优先（绕过 HTTP 缓存），离线回退到缓存首页
    event.respondWith(
      fetch(req, { cache: 'no-store' }).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put('./index.html', copy)).catch(() => {});
        return res;
      }).catch(() => caches.match('./index.html'))
    );
    return;
  }

  // 静态资源：网络优先且绕过 HTTP 缓存（避免 Safari 复用旧 js/css），失败时回退缓存（离线可用）
  // 资源 URL 带 ?v= 版本参数，离线回退时忽略查询串匹配已缓存文件
  event.respondWith(
    fetch(req, { cache: 'no-store' }).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
