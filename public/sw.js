const CACHE_NAME = 'nexochek-pwa-v3';
const APP_SHELL = [
  '/',
  '/index.html',
  '/app',
  '/manifest.webmanifest',
  '/assets/nexochek-mark-192.png',
  '/assets/nexochek-mark-512.png',
  '/assets/nexochek-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith('nexochek-') && key !== CACHE_NAME).map((key) => caches.delete(key)),
  )));
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        void caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy));
      }
      return response;
    }).catch(async () => {
      const cachedRoute = await caches.match(request, { ignoreSearch: true });
      return cachedRoute || await caches.match('/index.html') || await caches.match('/');
    }));
    return;
  }

  if (url.pathname === '/media/nexocheck-promo.mp4') return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) return;
  event.respondWith(caches.match(request).then((cached) => {
    const fresh = fetch(request).then((response) => {
      if (response.ok && response.type === 'basic') {
        const copy = response.clone();
        void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
      }
      return response;
    });
    return cached || fresh;
  }));
});
