// Service worker sencillo: siempre intenta la red primero (así ves la última versión)
// y usa la copia guardada solo si no hay conexión.
const CACHE = 'wa-coach-v16';
self.addEventListener('install', (e) => self.skipWaiting());
// Al activar una versión nueva se borran las copias de versiones anteriores
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    // cache: 'no-cache' = pregunta siempre al servidor si hay versión nueva (evita esperar 10 min)
    fetch(e.request.url, { cache: 'no-cache' })
      .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request))
  );
});
