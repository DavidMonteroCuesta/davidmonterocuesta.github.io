const CACHE = 'forge-static-__FORGE_REVISION__';
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(["/"] /* FORGE_ASSETS */))));
self.addEventListener('activate', event => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key.startsWith('forge-') && key !== CACHE).map(key => caches.delete(key)));
  await self.clients.claim();
})()));
self.addEventListener('message', event => {
  if (event.data === 'FORGE_UPDATE') self.skipWaiting();
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/descargas/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/')));
  } else if (url.pathname.startsWith('/assets/') || /\.(jpg|svg|woff2|png)$/.test(url.pathname)) {
    event.respondWith(caches.open(CACHE).then(async cache => {
      const match = await cache.match(request);
      if (match) return match;
      const response = await fetch(request);
      if (response.ok) await cache.put(request,response.clone());
      return response;
    }));
  }
});
