const CACHE_NAME = "lb-pwa-v11";
const CORE_ASSETS = [
 "./",
 "./index.html",
 "./manifest.json",
 "./icon.svg",
 "./icon-192.png"
];

self.addEventListener("install", event => {
 event.waitUntil(
 caches.open(CACHE_NAME)
 .then(cache => cache.addAll(CORE_ASSETS).catch(() => {}))
 .then(() => self.skipWaiting())
 );
});

self.addEventListener("activate", event => {
 event.waitUntil(
 caches.keys()
 .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
 .then(() => self.clients.claim())
 );
});

self.addEventListener("fetch", event => {
 const req = event.request;
 if (req.method !== "GET") return;
 const url = new URL(req.url);

 // 1. Кэшируем скрипты Firebase SDK (gstatic.com) по стратегии Cache-First — мгновенный старт на телефоне!
 if (url.origin === "https://www.gstatic.com" && url.pathname.startsWith("/firebasejs/")) {
 event.respondWith(
 caches.match(req).then(cached => {
 if (cached) return cached;
 return fetch(req).then(resp => {
 if (resp && (resp.ok || resp.type === "opaque")) {
 const copy = resp.clone();
 caches.open(CACHE_NAME).then(c => c.put(req, copy));
 }
 return resp;
 });
 })
 );
 return;
 }

 if (url.origin !== self.location.origin) return;

 // 2. Для index.html: Stale-While-Revalidate (мгновенное открытие из кэша + тихое обновление в фоне)
 const isHtml = req.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith(".html");
 if (isHtml) {
 event.respondWith(
 caches.match("./index.html").then(cached => {
 const netUpdate = fetch(new Request("./index.html", { cache: "no-cache" }))
 .then(resp => {
 if (resp && resp.ok) {
 const copy = resp.clone();
 caches.open(CACHE_NAME).then(c => c.put("./index.html", copy));
 }
 return resp;
 })
 .catch(() => null);

 if (cached) {
 event.waitUntil(netUpdate);
 return cached;
 }
 return netUpdate.then(resp => resp || caches.match("./"));
 })
 );
 return;
 }

 // 3. Остальные статические файлы (иконки, manifest) — Cache-First
 event.respondWith(
 caches.match(req).then(cached => cached || fetch(req).then(resp => {
 if (resp && resp.ok) {
 const copy = resp.clone();
 caches.open(CACHE_NAME).then(c => c.put(req, copy));
 }
 return resp;
 }))
 );
});
