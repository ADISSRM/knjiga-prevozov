/* Service worker za potisna obvestila (Web Push, FCM).
   Uporablja ga brskalnik in iPhone, ko je aplikacija dodana na domači zaslon (iOS 16.4+).
   V APK-ju (Android) tega ne uporabljamo – tam obvestila prikaže nativna plast. */
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyBngMXDNufv2cJ4_F07AFWxYxuVt5Lv9VI',
  authDomain: 'knjiga-prevozov-53d24.firebaseapp.com',
  projectId: 'knjiga-prevozov-53d24',
  appId: '1:324547580975:web:fb9c6c452d130925dd22da',
  messagingSenderId: '324547580975'
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage(payload => {
  const n = payload.notification || {};
  const d = payload.data || {};
  /* Če je v sporočilu polje notification, ga Firebase prikaže sam; ročni prikaz bi ga podvojil. */
  if (n.title || n.body) return;
  return self.registration.showNotification(d.title || 'Knjiga prevozov', {
    body: d.body || '',
    tag: d.tag || 'kp-crew',
    lang: 'sl',
    icon: '../icons/icon-192.png',
    badge: '../icons/icon-32.png',
    data: { url: '../#moji' }
  });
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || '../#moji';
  e.waitUntil((async () => {
    const all = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all){
      if ('focus' in c){ try { await c.focus(); c.navigate(target); return; } catch (err) {} }
    }
    if (clients.openWindow) await clients.openWindow(target);
  })());
});
