const scope = self.registration.scope;
const prefix = `nrl500:${scope}:`;
const version = 27;
const current = `${prefix}${version}`;
const entry = new URL('index.html', scope).href;
const assets = [
  'index.html', 'styles.css', 'app.mjs', 'game.mjs', 'stats-pools.mjs', 'manifest.webmanifest',
  'club-carousel.mjs', 'club-carousel.css', 'club-theme.mjs',
  'data/players.json', 'data/advanced-stats.json', 'data/era-stats.json', 'data/player-careers.json', 'data/club-logos.mjs',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'icons/jersey-silhouette.png',
].map(path => new URL(path, scope).href);

self.addEventListener('install', event => {
  const requests = assets.map(url => {
    const asset = new URL(url);
    asset.searchParams.set('v', version);
    return new Request(asset, { cache: 'reload' });
  });
  event.waitUntil(caches.open(current).then(cache => cache.addAll(requests)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== current).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  url.search = '';
  const mainPage = request.mode === 'navigate' && (url.href === scope || url.href === entry);
  if (request.method !== 'GET' || (!mainPage && !assets.includes(url.href))) return;
  event.respondWith((async () => {
    const cache = await caches.open(current);
    const cached = await cache.match(mainPage ? entry : url.href, { ignoreSearch: true });
    return cached || fetch(request);
  })());
});
