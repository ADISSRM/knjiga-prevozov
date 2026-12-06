/* Service worker: samo lupina aplikacije (HTML/JS/CSS/ikone). Podatkov o pacientih NE shranjuje –
   za to skrbi Firestore (šifriran prenos, lokalna kopija v brskalniku, ki se ob odjavi izbriše).
   Strategija: najprej omrežje (vedno sveža različica), ob izpadu signala predpomnilnik. */
const CACHE = 'kp-shell-4a7b8c9d04';
const SHELL = ['./', 'index.html', 'app.js', 'style.css', 'config.js', 'boot.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'fonts/Figtree.woff2', 'logos/zd-ui.png', 'logos/zd-ui-temno.png', 'logos/nmp-ui.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('kp-shell-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('message', e => { if (e.data && e.data.type === 'skipWaiting') self.skipWaiting(); });

/* Potisna obvestila (iPhone, brskalnik, namizje).
   iOS/Safari obvestila NE prikaže sam in vsak dogodek push MORA takoj prikazati vidno obvestilo –
   če ostane brez prikaza, Safari naročnino po nekaj sporočilih prekliče in obvestila nehajo prihajati.
   Zato tu vedno prikažemo obvestilo, ne glede na obliko sporočila. */
self.addEventListener('push', e => {
  let j = {};
  try { j = e.data ? e.data.json() : {}; } catch(err){ j = {}; }
  const d = j.data || {}, n = j.notification || (j.webpush && j.webpush.notification) || {};
  const title = d.title || n.title || j.title || 'Knjiga prevozov';
  const body = d.body || n.body || j.body || '';
  /* Vsako sporočilo dobi svojo oznako: iOS ob zamenjavi obvestila z ISTO oznako
     včasih ne opozori znova (obvestilo se tiho zamenja, brez zvoka in pasice). */
  const tag = String(d.tag || n.tag || 'kp-crew') + '-' + Date.now();
  const url = d.url || (n.data && n.data.url) || './#moji';
  e.waitUntil(self.registration.showNotification(String(title), {
    body: String(body), tag: String(tag), lang: 'sl',
    icon: 'icons/icon-192.png', badge: 'icons/icon-32.png',
    data: { url }
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || './#moji';
  e.waitUntil(self.clients.matchAll({ type:'window', includeUncontrolled:true }).then(cs => {
    const target = new URL(url, self.registration.scope).href;
    for (const c of cs){
      if (!('focus' in c)) continue;
      try { return c.navigate ? c.navigate(target).then(() => c.focus()) : c.focus(); } catch(err) { try { return c.focus(); } catch(e2) {} }
    }
    return self.clients.openWindow(target);
  }));
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;     // Firebase in vse tuje gre mimo predpomnilnika
  e.respondWith(fetch(r).then(res => { if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(r, copy)); } return res; }).catch(() => caches.match(r).then(m => m || caches.match('index.html'))));
});
