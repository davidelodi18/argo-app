/* Service worker di Argo: permette di aprire l'app anche offline.
   - pagina (index.html): prima la rete, così gli aggiornamenti arrivano subito; senza rete la copia salvata;
   - librerie (Firebase…): prima la copia salvata, aggiornata in background;
   - database, login Firebase e Claude non passano di qui. */
const CACHE = 'argo-v2';
const ESCLUSI = /firebaseio\.com|firebasedatabase\.app|identitytoolkit\.googleapis\.com|securetoken\.googleapis\.com|www\.googleapis\.com|claude\.ai/;

self.addEventListener('install', e => { self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('argo-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (ESCLUSI.test(url.hostname)) return;
  if (url.searchParams.has('build')) return;
  const salva = (r) => { if (r && (r.ok || r.type === 'opaque')) { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(req, c)); } return r; };
  if (req.mode === 'navigate' || url.origin === self.location.origin) {
    e.respondWith(fetch(req).then(salva).catch(() =>
      caches.match(req, { ignoreSearch: true })
        .then(r => r || caches.match('./', { ignoreSearch: true }))
        .then(r => r || caches.match('index.html', { ignoreSearch: true }))));
    return;
  }
  e.respondWith(caches.match(req).then(hit => {
    const net = fetch(req).then(salva).catch(() => hit);
    return hit || net;
  }));
});

// Notifiche push di Argo (mandate da strumenti/notifica.py nella repo argo)
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Argo', {
    body: d.body || 'Nuova risposta', tag: d.tag || 'argo', renotify: true,
    icon: 'icon-180.png', badge: 'icon-180.png', data: { url: d.url || './' }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) { if (c.url.startsWith(self.registration.scope)) { c.focus(); return c.navigate ? c.navigate(url) : null; } }
    return self.clients.openWindow(url);
  }));
});
