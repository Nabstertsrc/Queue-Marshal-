/* Queue Marshal service worker — makes the app installable and usable offline
   for the shell. It never caches API, Firebase or Yoco traffic. */
const CACHE = 'qm-shell-v2';
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/logo.jpg', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Only handle our own static files. API, Firebase, Maps and Yoco stay online-only.
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api')) return;

  // SPA navigations: try the network, fall back to the cached shell.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('/index.html'))
    );
    return;
  }

  const isStatic = url.pathname.startsWith('/assets/') ||
    /\.(js|css|png|jpe?g|svg|webp|woff2?|ttf|ico)$/i.test(url.pathname);

  if (!isStatic) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
