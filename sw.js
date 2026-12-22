/* App shell + datos en caché: abre sin red tras la primera visita. */
const VERSION = 'rapidctrl-v63';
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
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') self.skipWaiting();
  /* La página pide guardar el JSON recién cargado para que la primera visita
     ya quede disponible sin conexión (el SW se instala después del fetch). */
  if (data.type === 'CACHE_DATA' && Array.isArray(data.urls)) {
    event.waitUntil(
      caches.open(VERSION).then((cache) => Promise.all(data.urls.map((u) => {
        try {
          const url = new URL(u, self.location.href);
          const clave = new Request(url.origin + url.pathname);
          return fetch(url.href, { cache: 'no-store' })
            .then((res) => { if (res && res.ok) return cache.put(clave, res); })
            .catch(() => {});
        } catch (_) { return Promise.resolve(); }
      }))).catch(() => {})
    );
  }
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // version.json debe ser siempre reciente; es el único acceso a red por visita.
  if (url.pathname.endsWith('/version.json')) {
    event.respondWith(
      fetch(event.request).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(event.request, copy));
        }
        return res;
      }).catch(() => caches.match(event.request, { ignoreSearch: true }))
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
            const clave = event.request.mode === 'navigate' ? './index.html' : event.request;
            caches.open(VERSION).then((c) => c.put(clave, copy));
          }
          return res;
        })
        .catch(() => caches.match(event.request)
          .then((r) => r || caches.match(event.request, { ignoreSearch: true }))
          .then((r) => r || (event.request.mode === 'navigate' ? caches.match('./index.html') : undefined)))
    );
    return;
  }

  // Datos publicados (informes-<usuario>.json): cache-first por ruta canónica
  // (sin importar ?v=) con actualización en segundo plano; offline usa la copia.
  if (url.pathname.includes('/data/informes-') && url.pathname.endsWith('.json')) {
    const clave = new Request(url.origin + url.pathname);
    event.respondWith(
      caches.open(VERSION).then((cache) => cache.match(clave).then((cached) => {
        const red = fetch(event.request, { cache: 'no-store' }).then((res) => {
          if (res && res.ok) cache.put(clave, res.clone());
          return res;
        });
        if (cached) {
          red.catch(() => {});
          return cached;
        }
        return red;
      }))
    );
    return;
  }

  // Otros recursos: cache-first con actualización en segundo plano.
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) {
        fetch(event.request)
          .then((res) => { if (res && res.ok) caches.open(VERSION).then((c) => c.put(event.request, res.clone())); })
          .catch(() => {});
        return cached;
      }
      return fetch(event.request).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(event.request, copy));
        }
        return res;
      });
    })
  );
});
