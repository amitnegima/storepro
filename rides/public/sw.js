const CACHE = 'storepro-rides-shell-9';
const SHELL = ['/rides/', '/rides/driver/', '/rides/driver/driver.css', '/rides/styles.css', '/rides/js/app.js', '/rides/js/common.js', '/rides/js/driver.js',
  '/rides/js/appearance.js', '/assets/brand/storepro-public-mark.svg', '/assets/brand/pull-to-refresh.js', '/rides/js/domain.js', '/rides/js/icons.js', '/rides/js/terms.js', '/rides/assets/icon.svg', '/rides/assets/icon-192.png', '/rides/manifest.webmanifest'];
const FRESH = new Set(SHELL);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => (key.startsWith('storepro-rides-shell-') || key.startsWith('bookmax-shell-')) && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin || !FRESH.has(url.pathname)) return;
  event.respondWith((async () => {
    try {
      const response = await fetch(event.request);
      if (response.ok && !response.redirected) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE).then(cache => cache.put(url.pathname, copy)));
      }
      return response;
    } catch {
      return await caches.match(url.pathname) || Response.error();
    }
  })());
});
