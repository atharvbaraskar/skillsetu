const cacheName = 'skillsetu-public-offline-v1';
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.add('/offline.html')));
});
self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.mode !== 'navigate' || event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (!/^\/(?:en|hi|mr)(?:\/(?:services(?:\/[a-z-]+)?|how-it-works|trust|professionals|coverage|about|contact|help|guides|privacy|terms|refunds|community|cookies))?\/?$/.test(url.pathname)) return;
  event.respondWith(fetch(event.request).catch(async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match('/offline.html')) || Response.error();
  }));
});
