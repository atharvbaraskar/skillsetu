// SkillSetu service worker (PWA). It stores only the offline page: no personal data, no API
// responses and no signed-in pages are cached. When a SkillSetu page cannot be reached, the
// offline page is shown instead of the browser's error.
const cacheName = 'skillsetu-offline-v2';
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.add('/offline.html')).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== cacheName).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.mode !== 'navigate' || event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (!/^\/(?:en|hi|mr)(?:\/|$)/.test(url.pathname)) return;
  event.respondWith(fetch(event.request).catch(async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match('/offline.html')) || Response.error();
  }));
});
