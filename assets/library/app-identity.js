(function () {
  'use strict';
  var params = new URLSearchParams(location.search);
  var tenant = params.get('store');
  if (!tenant) {
    var match = location.hostname.toLowerCase().match(/^([a-z0-9-]+)\.(?:storepro\.in|localhost)$/);
    if (match && !/^(www|admin|app|api)$/.test(match[1])) tenant = match[1];
  }
  var role = /dash/.test(location.pathname) ? 'Dashboard' : 'Enroll';
  var name = tenant ? tenant.replace(/-library$/i, '').replace(/[-_]+/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); }) : 'Library';
  var appName = name + ' ' + role;
  var icon = role.toLowerCase();
  var start = new URL(location.pathname, location.origin);
  if (params.get('store')) start.searchParams.set('store', params.get('store'));
  var manifest = {
    id: start.href, name: appName, short_name: appName,
    description: appName + ' · Powered by StorePro',
    start_url: start.href, scope: new URL('/', location.origin).href,
    display: 'standalone', background_color: '#ffffff', theme_color: '#0f766e',
    icons: [192, 512].map(function (size) { return { src: new URL('/library-' + icon + '-' + size + '.png', location.origin).href, sizes: size + 'x' + size, type: 'image/png', purpose: 'any' }; })
  };
  var link = document.createElement('link'); link.rel = 'manifest';
  link.href = URL.createObjectURL(new Blob([JSON.stringify(manifest)], { type: 'application/manifest+json' }));
  document.head.appendChild(link);
  ['icon', 'apple-touch-icon'].forEach(function (rel) {
    document.querySelectorAll('link[rel="' + rel + '"]').forEach(function (old) { old.remove(); });
    var item = document.createElement('link'); item.rel = rel; item.href = '/library-' + icon + '-192.png'; document.head.appendChild(item);
  });
  document.title = appName;
  document.addEventListener('DOMContentLoaded', function () {
    var heading = document.getElementById('appSplashName'); if (heading) heading.textContent = appName;
  });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('/sw.js').catch(function () {});
}());
