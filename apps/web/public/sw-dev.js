// Development-only service worker (npm run dev). It makes the site installable, so the install pop-up can be
// tried while developing, but it caches nothing: dev builds change on every save. It also clears caches a
// production build left behind on this address. The real worker is public/sw.js (production builds).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('mm-')).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', () => {}); // straight to the network
