// Retire service workers installed by the original storefront. This worker has
// no fetch handler, so once activated it stops intercepting future requests.
self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.registration.unregister();
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('ngsw:')).map(name => caches.delete(name)));
  })());
});
