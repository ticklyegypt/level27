// Preview service worker. Its scope is /next/ only, so it never touches the live app at the root,
// its push reminders or its data. It keeps the preview's own files (fonts included) for offline use.
// It makes no requests of its own to any other site and stores nothing but copies of these files.
const CACHE = 'l27v2-preview-5';
const FONTS = ['inter-latin-400-normal', 'inter-latin-500-normal', 'inter-latin-600-normal', 'inter-latin-700-normal',
  'plus-jakarta-sans-latin-600-normal', 'plus-jakarta-sans-latin-700-normal', 'plus-jakarta-sans-latin-800-normal'].map(f => `./fonts/${f}.woff2`);

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', ...FONTS])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // Only this preview's own old caches are removed.
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('l27v2-preview-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  const scope = new URL(self.registration.scope);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(scope.pathname)) return;
  if (u.pathname.includes('/fonts/')) {
    // Fonts never change at the same address: cache first.
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; })));
    return;
  }
  // Everything else: the network first, checked with the server each time (no stale copy from the browser's cache,
  // so a new version never mixes with old files), and the saved copy when offline.
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request).then(hit => hit || caches.match('./'))));
});
