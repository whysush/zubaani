// The app moved from /zubaani/saathi/ to /zubaani/. This removes the old worker here and
// sends any open window to the new address. Saved data is kept: it belongs to the site.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(
  self.registration.unregister()
    .then(() => self.clients.matchAll({ type: 'window' }))
    .then((all) => all.forEach((c) => c.navigate('/zubaani/')))));
