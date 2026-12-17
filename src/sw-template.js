// Template for the build's service worker; vite.config.ts fills in the
// version and the list of files. This is the only code in the app that
// fetches, and it fetches only the app's own files from its own address.
const CACHE = 'ot-reports-__VERSION__';
const URLS = __URLS__;

self.addEventListener('install', (event) => {
  // No skipWaiting here: a new version waits until the OT presses Update,
  // so the code that sees client records never changes under them.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(URLS)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ot-reports-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'update') self.skipWaiting();
  if (event.data === 'version') event.source?.postMessage({ version: CACHE.slice('ot-reports-'.length) });
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  // Pages always open from the stored app, so it starts with no network.
  const lookup = request.mode === 'navigate' ? caches.match('/', { cacheName: CACHE }) : caches.match(request, { cacheName: CACHE });
  event.respondWith(lookup.then((hit) => hit ?? fetch(request)));
});
