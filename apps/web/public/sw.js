// MediMirror service worker: makes the website installable as an app and usable with weak or no internet.
//
// - /api/* is NEVER cached: appointments, prescriptions, orders and health records are private and live.
// - Pages: network first; offline → the last copy of that page, else the offline page.
// - Hashed build files (/_next/static), icons, the on-device model and its runtime: cache first.
// - A new version waits until the person presses "Update" (the page sends SKIP_WAITING), so nothing changes
//   under them in the middle of a booking or a scan. Old caches are deleted when the new version takes over.
const VERSION = 'mm-v6';
const SHELL = `${VERSION}-shell`;
const PAGES = `${VERSION}-pages`;
const PRECACHE = ['/offline', '/brand/mark-64.webp', '/icons/icon-192.png', '/icons/icon-512.png', '/manifest.webmanifest', '/workers/inference.js', '/ort/ort.wasm.min.js'];

// The offline page needs its own scripts and styles to start, so they are stored with it.
async function precache() {
  const c = await caches.open(SHELL);
  await c.addAll(PRECACHE);
  const html = await (await c.match('/offline')).text();
  const assets = [...new Set([...html.matchAll(/\/_next\/static\/[^"'\\\s<>]+/g)].map((m) => m[0]))];
  await c.addAll(assets);
}

self.addEventListener('install', (e) => {
  e.waitUntil(precache().catch(() => {}));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => !k.startsWith(VERSION + '-')).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
  if (e.data === 'VERSION') e.source?.postMessage({ version: VERSION });
});

const isStatic = (p) => p.startsWith('/_next/static/') || p.startsWith('/ort/') || p.startsWith('/icons/') || p.startsWith('/brand/') || p.startsWith('/workers/') || (p.startsWith('/model/') && !p.endsWith('meta.json'));

function put(cache, req, res) {
  if (res.ok && res.type === 'basic') {
    const copy = res.clone();
    caches.open(cache).then((c) => c.put(req, copy));
  }
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // private and live: straight to the network, never stored
  // In-app navigation data (React Server Components): live, and never confused with a whole page offline.
  if (url.searchParams.has('_rsc') || req.headers.get('RSC') === '1') return;

  if (isStatic(url.pathname)) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => put(SHELL, req, res))));
    return;
  }
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => put(PAGES, req, res))
        .catch(() => caches.match(req).then((hit) => hit || caches.match(url.pathname)).then((hit) => hit || caches.match('/offline'))),
    );
    return;
  }
  // Everything else (RSC payloads, meta.json, sitemap…): network, with the cached copy as a fallback.
  e.respondWith(fetch(req).then((res) => put(PAGES, req, res)).catch(() => caches.match(req).then((hit) => hit || Response.error())));
});
