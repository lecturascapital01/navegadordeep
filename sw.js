// sw.js - Service Worker para GIOT (versión offline)
const CACHE_VERSION = 'v1.2.0';
const APP_CACHE = `giot-${CACHE_VERSION}`;
const TILES_CACHE = `giot-tiles-${CACHE_VERSION}`;

// Archivos a cachear en la instalación (shell de la app)
const SHELL_FILES = [
  '.',
  'index.html',
  'manifest.json'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(APP_CACHE)
      .then(cache => {
        console.log('📦 Cacheando shell de la app');
        return cache.addAll(SHELL_FILES);
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => {
      return Promise.all(
        keys.filter(key => key.startsWith('giot-') && key !== APP_CACHE && key !== TILES_CACHE)
          .map(key => {
            console.log('🗑️ Eliminando caché antigua:', key);
            return caches.delete(key);
          })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);

  // Para tiles de mapa: estrategia stale-while-revalidate
  if (url.hostname === 'tile.openstreetmap.org' || 
      url.hostname === 'server.arcgisonline.com' ||
      url.hostname === 'a.tile.openstreetmap.org' ||
      url.hostname === 'b.tile.openstreetmap.org' ||
      url.hostname === 'c.tile.openstreetmap.org') {
    event.respondWith(
      caches.open(TILES_CACHE).then(cache => {
        return cache.match(event.request).then(cached => {
          const fetchPromise = fetch(event.request)
            .then(response => {
              if (response.ok) {
                cache.put(event.request, response.clone());
              }
              return response;
            })
            .catch(() => {
              // Si no hay red y no está en caché, devolver un tile genérico de "sin conexión"
              return cached || new Response('', { status: 404 });
            });
          return cached || fetchPromise;
        });
      })
    );
    return;
  }

  // Para el resto (app shell y otros recursos): cache-first (si está en caché, usarlo; si no, red)
  event.respondWith(
    caches.match(event.request)
      .then(cached => {
        if (cached) return cached;
        return fetch(event.request).catch(() => {
          // Si falla todo y es un HTML, devolver el index para evitar pantalla en blanco
          if (event.request.headers.get('accept')?.includes('text/html')) {
            return caches.match('index.html');
          }
          return new Response('Recurso no disponible offline', { status: 503 });
        });
      })
  );
});