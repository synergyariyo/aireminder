// Simple service worker for AI Reminder. Lets the app install on phones and laptops.
const CACHE = 'ai-reminder-v10';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin)) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('/index.html')))
  );
});

self.addEventListener('notificationclick', (event) => {
 event.notification.close();
 event.waitUntil(self.clients.matchAll({ type: 'window' }).then((list) => (list[0] ? list[0].focus() : self.clients.openWindow('/'))));
});

// Push notifications sent by the server. They show even when the app is closed.
self.addEventListener('push', (event) => {
 let data = {};
 try {
 data = event.data ? event.data.json() : {};
 } catch {
 data = {};
 }
 const title = typeof data.title === 'string' && data.title ? data.title : 'AI Reminder';
 const body = typeof data.body === 'string' ? data.body : 'It is time for your goal.';
 const tag = typeof data.tag === 'string' ? data.tag : 'ai-reminder';
 event.waitUntil(
 self.registration.showNotification(title, {
 body: body.slice(0, 240),
 icon: '/icon.png',
 badge: '/icon.png',
 tag,
 renotify: true,
 vibrate: [160, 80, 160],
 })
 );
});
