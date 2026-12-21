/* Afiyet service worker (website only; the Capacitor app works without it).
   All paths are relative to this file, so it works from any host or subfolder.
   - App files and recipe data (html, js, css, data/*.json): network-first, so deploys and
     recipe drops show up at once; the cached copy is used offline.
   - Icons and fonts: cache-first. */
const CACHE = 'afiyet-v5';
const SHELL = ['./', 'index.html', 'manifest.json', 'css/app.css', 'css/cook.css',
  'js/app.js', 'js/art.js', 'js/catalogue.js', 'js/community.js', 'js/cook.js', 'js/data.js', 'js/i18n.js', 'js/need.js', 'js/photo.js', 'js/profile.js', 'js/rules.js', 'js/timers.js',
  'fonts/urbanist.ttf', 'fonts/urbanist-italic.ttf',
  'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL);
    // pre-cache the recipe data listed in the manifest, so the app works offline after one visit
    try {
      const m = await (await fetch('data/manifest.json', { cache: 'no-store' })).json();
      await cache.addAll(['data/manifest.json', ...[...m.ingredients, ...m.recipes].map(f => 'data/' + f)]);
    } catch { /* offline during install: data is cached on first use instead */ }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('afiyet-v') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const networkFirst = req => fetch(req)
  .then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  })
  .catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error())));

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === location.origin;

  if (req.mode === 'navigate' || (sameOrigin && /\.(html|js|css|json)$/.test(url.pathname))) {
    event.respondWith(networkFirst(req));
    return;
  }
  if (sameOrigin) {
    event.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    })));
  }
});
