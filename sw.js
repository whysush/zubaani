// Works offline after the first visit. Pages come from the network first (so updates
// arrive), and hashed files in assets/ from the cache first (they never change).
const CACHE = 'zubaani-v2';
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './icon.svg', './manifest.webmanifest'])).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  // this site shares its domain with others: only ever delete our own old caches
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('zubaani-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  const keep = (res) => { if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); } return res; };
  if (url.pathname.includes('/assets/')) e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then(keep)));
  else e.respondWith(fetch(e.request).then(keep).catch(() => caches.match(e.request).then((hit) => hit || caches.match('./'))));
});
// Tapping a due alert brings the open page to the front.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((all) => {
    const mine = all.find((c) => c.url.startsWith(self.registration.scope));
    return mine ? mine.focus() : self.clients.openWindow(self.registration.scope);
  }));
});
