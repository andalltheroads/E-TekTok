/* E-TekTok Service Worker: macht die App installierbar und startet sie schnell.
 * App-Dateien: erst Netz (damit Updates sofort da sind), offline aus dem Cache.
 * Vorschaubilder: aus dem Cache, im Hintergrund aktualisiert. Videos und Server-Daten: immer direkt aus dem Netz. */
const VERSION = 'etektok-v3';
const SHELL = ['./', 'index.html', 'lab.js', 'elab.js', 'tracking.js', 'social.js', 'pwa.js', 'config.js', 'vendor/supabase.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => { })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || /\.mp4$/i.test(u.pathname)) return;
  if (/\.(jpg|png)$/i.test(u.pathname)) {
    e.respondWith(caches.open(VERSION).then(async c => {
      const hit = await c.match(r);
      const net = fetch(r).then(res => { if (res.ok) c.put(r, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  e.respondWith(fetch(r).then(res => {
    if (res.ok) { const cp = res.clone(); caches.open(VERSION).then(c => c.put(r, cp)); }
    return res;
  }).catch(() => caches.match(r).then(h => h || caches.match('index.html'))));
});
