var CACHE_NAME = 'storepro-v148';
var SHELL_FILES = [
  '/',
  '/index.html',
  '/about.html',
  '/signup.html',
  '/privacy.html',
  '/terms.html',
  '/fastfood.html',
  '/meatshop.html',
  '/restaurant.html',
  '/dhaba.html',
  '/store.html',
  '/home.html',
  '/tenant-home.html',
  '/dashboard.html',
  '/dashboard-library.html',
  '/assets/brand/interface.css',
  '/assets/brand/workspace.css',
  '/assets/brand/tokens.css',
  '/assets/brand/storepro-public-mark.svg',
  '/assets/site/public-theme.css',
  '/assets/site/public-refinements.css',
  '/assets/site/homepage-modern.config.js',
  '/assets/site/homepage-theme.js',
  '/assets/site/business-icons.svg',
  '/assets/site/directory/index.css',
  '/assets/site/directory/directory-refresh.css?v=4',
  '/assets/site/directory/entity-config.js?v=5',
  '/assets/site/directory/public-registry.js?v=5',
  '/assets/site/directory/entity.css?v=5',
  '/assets/site/directory/entity.js?v=8',
  '/assets/site/directory/entity-details.css',
  '/assets/site/directory/entity-details.js',
  '/assets/site/directory/entity-motion.css?v=4',
  '/assets/site/directory/entity-motion.js?v=3',
  '/assets/site/directory/scenes/library-desk.webp',
  '/assets/site/directory/scenes/library-evening.webp',
  '/assets/site/directory/scenes/food-momos.webp',
  '/assets/site/directory/scenes/food-noodles.webp',
  '/assets/site/directory/scenes/food-crispy-plate.webp',
  '/assets/site/directory/scenes/food-steamed-plate.webp',
  '/assets/site/directory/scenes/food-noodles-bowl.webp',
  '/assets/site/directory/scenes/meat-counter.webp',
  '/assets/site/directory/scenes/meat-order.webp',
  '/assets/site/onboarding/study-library-cover.jpg',
  '/assets/retail/storefront/balaji-street-food.webp',
  '/logo-study-point-mark.svg',
  '/assets/site/directory/neighbourhood-market.webp',
  '/assets/retail/storefront/storefront-refresh.css',
  '/assets/retail/storefront/meatshop.css?v=6',
  '/assets/retail/storefront/meatshop-motion.js?v=3',
  '/assets/retail/storefront/meat-cut-layer.webp',
  '/assets/retail/storefront/storefront-state.js',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png'
];

// Install — cache app shell
self.addEventListener('install', function(e) {
  e.waitUntil(
    caches.open(CACHE_NAME).then(function(cache) {
      return cache.addAll(SHELL_FILES).catch(function() {});
    })
  );
  self.skipWaiting();
});

// Activate — clean old caches AND notify clients to reload (self-heal stale tabs)
self.addEventListener('activate', function(e) {
  e.waitUntil(
    caches.keys().then(function(names) {
      return Promise.all(
        names.filter(function(n) { return n.indexOf('storepro-') === 0 && n !== CACHE_NAME; })
             .map(function(n) { return caches.delete(n); })
      );
    }).then(function(){
      return self.clients.claim();
    }).then(function(){
      return self.clients.matchAll({ type: 'window' });
    }).then(function(list){
      list.forEach(function(c){ try { c.postMessage({ type: 'sw-updated', cache: CACHE_NAME }); } catch(e) {} });
    })
  );
});

// Fetch — smart caching strategy
self.addEventListener('fetch', function(e) {
  // Cache API only supports GET. For everything else (POST to Apps Script, push relay), pass through.
  if (e.request.method !== 'GET') return;

  var url = e.request.url;
  // Ride API responses include live availability and private account data.
  if (new URL(url).origin === self.location.origin && new URL(url).pathname.startsWith('/rides/api/')) return;

  // Cache API only supports http(s) requests. Browser-extension URLs
  // (chrome-extension://, moz-extension://) and data:/blob: throw on cache.put.
  // Pass these through untouched — they're injected by extensions, not our code.
  if (!url.startsWith('http://') && !url.startsWith('https://')) return;

  // NEVER cache: Google Sheets API, Apps Script, WhatsApp, Nominatim, push relay
  if (url.indexOf('docs.google.com') >= 0 ||
      url.indexOf('script.google.com') >= 0 ||
      url.indexOf('wa.me') >= 0 ||
      url.indexOf('gviz/tq') >= 0 ||
      url.indexOf('nominatim.openstreetmap.org') >= 0 ||
      url.indexOf('workers.dev') >= 0) {
    return; // let browser handle normally
  }
  
  // Google Fonts — cache first (they rarely change)
  if (url.indexOf('fonts.googleapis.com') >= 0 || url.indexOf('fonts.gstatic.com') >= 0) {
    e.respondWith(
      caches.match(e.request).then(function(r) {
        return r || fetch(e.request).then(function(res) {
          var clone = res.clone();
          caches.open(CACHE_NAME).then(function(c) { c.put(e.request, clone); });
          return res;
        });
      })
    );
    return;
  }
  
  // CDN scripts (QRCode.js etc) — cache first
  if (url.indexOf('cdnjs.cloudflare.com') >= 0) {
    e.respondWith(
      caches.match(e.request).then(function(r) {
        return r || fetch(e.request).then(function(res) {
          var clone = res.clone();
          caches.open(CACHE_NAME).then(function(c) { c.put(e.request, clone); });
          return res;
        });
      })
    );
    return;
  }
  
  // HTML pages — network first, fallback to cache (always get latest)
  if (e.request.mode === 'navigate' || url.indexOf('.html') >= 0) {
    e.respondWith(
      fetch(e.request).then(function(res) {
        if (res.status === 200) {
          var clone = res.clone();
          caches.open(CACHE_NAME).then(function(c) { c.put(e.request, clone); });
        }
        return res;
      }).catch(function() {
        return caches.match(e.request).then(function(r) {
          var pathname = new URL(url).pathname;
          var fallback = pathname === '/home.html' || pathname === '/tenant-home.html' ? pathname : '/index.html';
          return r || caches.match(fallback);
        });
      })
    );
    return;
  }
  
  // Revalidate same-origin assets and keep the last successful response for offline use.
  if (new URL(url).origin === self.location.origin) {
    e.respondWith(
      fetch(e.request, { cache: 'no-cache' }).then(function(res) {
        if (res.status === 200) {
          var clone = res.clone();
          return caches.open(CACHE_NAME).then(function(c) { return c.put(e.request, clone); })
            .catch(function() {}).then(function() { return res; });
        }
        return res;
      }).catch(function() { return caches.match(e.request); })
    );
    return;
  }

  // Other resources — cache first, fallback to network
  e.respondWith(
    caches.match(e.request).then(function(r) {
      return r || fetch(e.request).then(function(res) {
        if (res.status === 200) {
          var clone = res.clone();
          caches.open(CACHE_NAME).then(function(c) { c.put(e.request, clone); });
        }
        return res;
      });
    }).catch(function() {
      if (e.request.mode === 'navigate') {
        return caches.match('/index.html');
      }
    })
  );
});

// ═══════════════════════════════════════════════════════════
// WEB PUSH — for new-order alerts when phone is locked / app closed
// ═══════════════════════════════════════════════════════════
self.addEventListener('push', function(event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) {
    try { data = { title: 'New order', body: event.data ? event.data.text() : '' }; } catch (e2) {}
  }
  var title = data.title || '🔔 New order';
  var body  = data.body  || 'Tap to view your dashboard';
  var url   = (data.data && data.data.url) || '/dashboard-v2.html' + (data.data && data.data.store ? '?store=' + encodeURIComponent(data.data.store) : '');
  event.waitUntil(
    self.registration.showNotification(title, {
      body: body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: (data.data && data.data.tag) || 'new-order',
      renotify: true,
      requireInteraction: true,
      vibrate: [400, 100, 400, 100, 400, 100, 800, 200, 400, 100, 400],
      data: { url: url, store: data.data && data.data.store }
    })
  );
});

self.addEventListener('notificationclick', function(event) {
  event.notification.close();
  var url = (event.notification.data && event.notification.data.url) || '/dashboard-v2.html';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(list) {
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (c.url.indexOf(url.split('?')[0]) >= 0 && 'focus' in c) {
          c.focus();
          if ('navigate' in c) c.navigate(url).catch(function(){});
          return;
        }
      }
      if (clients.openWindow) return clients.openWindow(url);
    })
  );
});

self.addEventListener('pushsubscriptionchange', function(event) {
  // Subscription expired/rotated. Tell any open dashboards to re-subscribe.
  event.waitUntil(
    clients.matchAll({ type: 'window' }).then(function(list) {
      list.forEach(function(c){ try { c.postMessage({ type: 'pushsubscriptionchange' }) } catch(e) {} });
    })
  );
});
