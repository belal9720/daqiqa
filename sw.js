/* دقيقة — service worker: أوفلاين + إشعار يومي */
const CACHE = 'daqiqa-v1';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()).catch(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(r => { caches.open(CACHE).then(c => c.put(req, r.clone())); return r; }).catch(() => caches.match('./index.html')));
    return;
  }
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => { caches.open(CACHE).then(c => c.put(req, r.clone())); return r; }).catch(() => hit)));
});

/* --- read today's entry straight from IndexedDB (same store idb-keyval uses) --- */
function readSettings() {
  return new Promise((res) => {
    const rq = indexedDB.open('keyval-store');
    rq.onerror = () => res({});
    rq.onsuccess = () => {
      const db = rq.result;
      if (!db.objectStoreNames.contains('keyval')) return res({});
      const tx = db.transaction('keyval', 'readonly').objectStore('keyval');
      const g = tx.get('settings');
      g.onsuccess = () => res(g.result || {}); g.onerror = () => res({});
    };
  });
}
function hasEntryToday() {
  return new Promise((res) => {
    const d = new Date();
    const k = 'e:' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const rq = indexedDB.open('keyval-store');
    rq.onerror = () => res(true);
    rq.onsuccess = () => {
      const db = rq.result;
      if (!db.objectStoreNames.contains('keyval')) return res(true);
      const g = db.transaction('keyval', 'readonly').objectStore('keyval').get(k);
      g.onsuccess = () => res(!!g.result); g.onerror = () => res(true);
    };
  });
}

async function maybeNotify() {
  const s = await readSettings();
  if (s && s.notify === false) return;
  const [h, m] = String((s && s.reminder) || '21:00').split(':').map(Number);
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  if (mins < (h * 60 + m) - 30) return;
  if (await hasEntryToday()) return;
  await self.registration.showNotification('دقيقة', {
    body: 'سؤال النهاردة مستنيك — دقيقة واحدة وخلاص.',
    icon: 'icon.svg', badge: 'icon.svg',
    dir: 'rtl', lang: 'ar', tag: 'daqiqa-daily', renotify: true
  });
}

self.addEventListener('periodicsync', (e) => { if (e.tag === 'daqiqa-daily') e.waitUntil(maybeNotify()); });
self.addEventListener('sync', (e) => { if (e.tag === 'daqiqa-daily') e.waitUntil(maybeNotify()); });
self.addEventListener('message', (e) => { if (e.data && e.data.type === 'check-reminder') e.waitUntil(maybeNotify()); });

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { if (c.url.includes(self.registration.scope)) { try { await c.focus(); } catch (x) {} return; } }
    await self.clients.openWindow('./index.html');
  })());
});
