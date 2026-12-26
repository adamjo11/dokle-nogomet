// Minimalni service worker: omogućuje instalaciju i prikazuje poruku kad nema mreže.
// Ništa se ne sprema u predmemoriju osim ove jedne stranice, pa rezultati uvijek dolaze svježi.
const OFFLINE = "/offline.html";
const CACHE = "dn-offline-v1";
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.add(OFFLINE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => caches.match(OFFLINE)));
});
