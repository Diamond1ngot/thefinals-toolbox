const CACHE = 'tf-toolbox-v11';
const ASSETS = [
  './',
  './index.html',
  './randomizer.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/media.js',
  './js/randomizer.js',
  './js/vision.js',
  './js/app.js',
  './assets/icon.svg',
  './fonts/GoogleSansFlex.woff2',
  './fonts/SairaCondensed-700.woff2',
  './fonts/SairaCondensed-800.woff2',
  './fonts/SairaCondensed-900.woff2'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).catch(() => caches.match('./index.html')))
  );
});


