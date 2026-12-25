// Cache-first offline shell. Bump V when files change.
const V = 'hf-v3';
const FILES = ['./', 'index.html', 'styles.css', 'manifest.webmanifest', 'src/ui.js', 'src/engine.js', 'src/bot.js', 'src/cards.js',
  'img/back.webp', 'img/jack.webp', 'img/jack2.webp', 'img/queen.webp', 'img/king.webp', 'img/joker.webp', 'img/icon192.png', 'img/icon512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
