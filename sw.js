// Service Worker: hält die App offline verfügbar.
// Bei jeder Änderung an den Dateien die Versionsnummer erhöhen.
const VERSION = 'dp-v40';
const DATEIEN = [
  './', 'index.html', 'css/style.css', 'js/app.js', 'js/app-1.js', 'js/app-2.js', 'js/app-3.js', 'js/plan.js', 'js/store.js', 'js/firebase-config.js',
  'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
];
const FIREBASE = 'https://www.gstatic.com/firebasejs/';
const FIREBASE_DATEIEN = ['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js']
  .map((d) => FIREBASE + '10.12.2/' + d);

self.addEventListener('install', (ev) => {
  ev.waitUntil(caches.open(VERSION).then(async (c) => {
    // am Browser-Zwischenspeicher vorbei laden, sonst landet beim Update eine alte Datei im Cache
    await c.addAll(DATEIEN.map((d) => new Request(d, { cache: 'reload' })));
    // Firebase-Bibliotheken gleich mit vorhalten; scheitert das, werden sie beim ersten Laden geholt
    await Promise.all(FIREBASE_DATEIEN.map((u) => c.add(u).catch(() => {})));
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const eigen = url.origin === self.location.origin;
  const firebaseSdk = req.url.startsWith(FIREBASE);
  if (!eigen && !firebaseSdk) return; // Datenbank-Verkehr nicht anfassen

  if (firebaseSdk) {
    // feste Version: einmal laden, dann aus dem Cache
    ev.respondWith(caches.match(req).then((treffer) => treffer || fetch(req).then((res) => {
      const kopie = res.clone();
      caches.open(VERSION).then((c) => c.put(req, kopie));
      return res;
    })));
    return;
  }

  // eigene Dateien: erst Netz (damit Updates ankommen), sonst Cache
  ev.respondWith(
    fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res.ok) { const kopie = res.clone(); caches.open(VERSION).then((c) => c.put(req, kopie)); }
      return res;
    }).catch(() => caches.match(req).then((t) => t || caches.match('index.html'))),
  );
});
