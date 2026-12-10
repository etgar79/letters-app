// Offline: the app and the ready voice files are kept on the device after the first visit.
const CACHE = 'letters-v29';
const CORE = ['./', 'index.html', 'style.css', 'app.js', 'games.js', 'db.js', 'letters.js', 'words-lib.js', 'wordboard.js', 'report.js', 'features.js', 'account.js', 'staff.js', 'qrcode.js', 'slp.js', 'aac.js', 'routine.js', 'pair.js', 'family.js', 'recordall.js', 'img/yael.svg', 'fluent.js', 'fonts/fonts.css', 'fonts/fredoka-hebrew.woff2', 'fonts/assistant-hebrew.woff2', 'manifest.webmanifest', 'icon.svg', 'LICENSES.md'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // Network first for code (updates arrive), cache first for audio.
  const isAudio = e.request.url.includes('/audio/');
  e.respondWith(isAudio
    ? caches.match(e.request).then(r => r || fetch(e.request).then(res => { const cp = res.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); return res; }))
    : fetch(e.request, { cache: 'no-cache' }).then(res => { const cp = res.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); return res; }).catch(() => caches.match(e.request)));
});
