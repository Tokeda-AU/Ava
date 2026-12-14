const CACHE_NAME = "lb-pwa-v12";
const CDN_CACHE_NAME = "lb-firebase-cdn-v1";
const CORE_ASSETS = [
 "./",
 "./index.html",
 "./manifest.json",
 "./icon.svg",
 "./icon-192.png"
];
const FIREBASE_CDN_ASSETS = [
 "https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js",
 "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js",
 "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore-compat.js"
];

self.addEventListener("install", event => {
 event.waitUntil(
 Promise.all([
 // Кэшируем каждый файл отдельно: ошибка одной иконки НЕ сорвёт кэширование index.html!
 caches.open(CACHE_NAME).then(cache =>
 Promise.all(CORE_ASSETS.map(url => cache.add(url).catch(() => {})))
 ),
 // Предкэшируем Firebase SDK в отдельный долгоживущий кэш (не стирается при обновлениях!)
 caches.open(CDN_CACHE_NAME).then(cache =>
 Promise.all(FIREBASE_CDN_ASSETS.map(url =>
 cache.match(url).then(hit => hit || cache.add(url).catch(() => {}))
 ))
 )
 ]).then(() => self.skipWaiting())
 );
});

self.addEventListener("activate", event => {
 event.waitUntil(
 caches.keys()
 .then(keys => Promise.all(
 keys
 .filter(k => k !== CACHE_NAME && k !== CDN_CACHE_NAME)
 .map(k => caches.delete(k))
 ))
 .then(() => self.clients.claim())
 );
});

self.addEventListener("fetch", event => {
 const req = event.request;
 if (req.method !== "GET") return;
 const url = new URL(req.url);

 // 1. Firebase SDK (gstatic.com) — строго Cache-First из постоянного кэша CDN_CACHE_NAME
 if (url.origin === "https://www.gstatic.com" && url.pathname.startsWith("/firebasejs/")) {
 event.respondWith(
 caches.open(CDN_CACHE_NAME).then(cache =>
 cache.match(req).then(cached => {
 if (cached) return cached;
 return fetch(req).then(resp => {
 if (resp && (resp.ok || resp.type === "opaque")) {
 cache.put(req, resp.clone());
 }
 return resp;
 });
 })
 )
 );
 return;
 }

 if (url.origin !== self.location.origin) return;

 // 2. Для HTML (./ и ./index.html): мгновенная выдача из кэша + тихое фоновое обновление
 const isHtml = req.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith(".html");
 if (isHtml) {
 event.respondWith(
 caches.open(CACHE_NAME).then(cache =>
 cache.match("./index.html").then(cached => cached || cache.match("./")).then(cached => {
 const netUpdate = fetch(new Request("./index.html", { cache: "no-cache" }))
 .then(resp => {
 if (resp && resp.ok) {
 cache.put("./index.html", resp.clone());
 cache.put("./", resp.clone());
 }
 return resp;
 })
 .catch(() => null);

 if (cached) {
 event.waitUntil(netUpdate);
 return cached;
 }
 return netUpdate.then(resp => resp || new Response("Офлайн — обновите страницу при появлении сети", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }));
 })
 )
 );
 return;
 }

 // 3. Остальные статические файлы — Cache-First
 event.respondWith(
 caches.open(CACHE_NAME).then(cache =>
 cache.match(req).then(cached => cached || fetch(req).then(resp => {
 if (resp && resp.ok) cache.put(req, resp.clone());
 return resp;
 }))
 )
 );
});
