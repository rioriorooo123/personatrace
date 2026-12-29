/* PersonaTrace service worker. Bump CACHE_VERSION whenever static assets change. */
'use strict';

const CACHE_VERSION = 'personatrace-static-v0.4.0';
const ASSET_VERSION = '0.4.0';
const PRECACHE = [
  './',
  './index.html',
  './styles.css?v=' + ASSET_VERSION,
  './engine.js?v=' + ASSET_VERSION,
  './importers.js?v=' + ASSET_VERSION,
  './crypto.js?v=' + ASSET_VERSION,
  './backup.js?v=' + ASSET_VERSION,
  './storage.js?v=' + ASSET_VERSION,
  './sync.js?v=' + ASSET_VERSION,
  './semantic.js?v=' + ASSET_VERSION,
  './semantic-worker.js?v=' + ASSET_VERSION,
  './api.js?v=' + ASSET_VERSION,
  './app.js?v=' + ASSET_VERSION,
  './favicon.svg',
  './manifest.webmanifest'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then(cache => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_VERSION).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

function isNavigation(request) {
  return request.mode === 'navigate' || (request.method === 'GET' && request.headers.get('accept') || '').includes('text/html');
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (isNavigation(request) || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/')) {
    event.respondWith(
      fetch(request).then(response => {
        const copy = response.clone();
        caches.open(CACHE_VERSION).then(cache => cache.put('./index.html', copy)).catch(() => {});
        return response;
      }).catch(() => caches.match('./index.html').then(cached => cached || caches.match('./')))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => {
      if (cached) return cached;
      return fetch(request).then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then(cache => cache.put(request, copy)).catch(() => {});
        }
        return response;
      });
    })
  );
});
