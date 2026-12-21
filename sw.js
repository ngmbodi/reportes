/* App shell + datos en cach?: abre sin red tras la primera visita. */
const VERSION = 'rapidctrl-v58';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './data/version.json',
  './manifest.webmanifest',
  './icon.svg',
];
const SHELL_PATHS = new Set(SHELL.map((p) => new URL(p, self.location).pathname));

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // version.json debe ser siempre reciente; es el ?nico acceso a red por visita.
  if (url.pathname.endsWith('/version.json')) {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(event.request, copy));
          return res;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  // App shell: network-first (sin caché HTTP) para que los cambios de UI se vean rápido.
  if (event.request.mode === 'navigate' || SHELL_PATHS.has(url.pathname)) {
    event.respondWith(
      fetch(event.request, { cache: 'reload' })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(event.request.mode === 'navigate' ? './index.html' : event.request, copy));
          }
          return res;
        })
        .catch(() => caches.match(event.request).then((r) => r || (event.request.mode === 'navigate' ? caches.match('./index.html') : undefined)))
    );
    return;
  }

  // Datos/otros: cache-first con actualizaci?n en segundo plano.
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) {
        fetch(event.request)
          .then((res) => { if (res.ok) caches.open(VERSION).then((c) => c.put(event.request, res.clone())); })
          .catch(() => {});
        return cached;
      }
      return fetch(event.request).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(event.request, copy));
        }
        return res;
      });
    })
  );
});
