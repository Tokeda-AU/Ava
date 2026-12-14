const CACHE_NAME = "lb-pwa-v13";
const CDN_CACHE_NAME = "lb-firebase-cdn-v1";
const CORE_ASSETS = [
 "./",
 "./index.html",
 "./manifest.json",
 "./icon.svg",
 "./icon-192.png"
];

function fetchWithTimeout(req, ms) {
 return new Promise((resolve, reject) => {
 const timer = setTimeout(() => reject(new Error("timeout")), ms);
 fetch(req).then(res => {
 clearTimeout(timer);
 resolve(res);
 }, err => {
 clearTimeout(timer);
 reject(err);
 });
 });
}

self.addEventListener("install", event => {
 // Мгновенная активация без ожидания внешних CDN (никакого gstatic.com в install!)
 self.skipWaiting();
 event.waitUntil(
 caches.open(CACHE_NAME).then(cache =>
 Promise.all(
 CORE_ASSETS.map(url =>
 fetchWithTimeout(new Request(url, { cache: "no-cache" }), 3500)
 .then(resp => {
 if (resp && resp.ok) return cache.put(url, resp);
 })
 .catch(() => {})
 )
 )
 )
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

 // Никогда не перехватываем живые API Firebase / Auth / Мосбиржу / календарь
 if (
 url.hostname.includes("firestore.googleapis.com") ||
 url.hostname.includes("identitytoolkit.googleapis.com") ||
 url.hostname.includes("securetoken.googleapis.com") ||
 url.hostname.includes("firebaseinstallations.googleapis.com") ||
 url.hostname.includes("iss.moex.com") ||
 url.hostname.includes("xmlcalendar.ru")
 ) {
 return;
 }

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

 // 2. HTML (./ и ./index.html): МГНОВЕННАЯ выдача из кэша (< 10 мс) + тихое фоновое обновление
 const isHtml = req.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith(".html");
 if (isHtml) {
 event.respondWith(
 caches.open(CACHE_NAME).then(cache =>
 cache.match("./index.html")
 .then(c => c || cache.match("./"))
 .then(c => c || caches.match("./index.html"))
 .then(cached => {
 const bgUpdate = fetchWithTimeout(new Request("./index.html", { cache: "no-cache" }), 8000)
 .then(resp => {
 if (resp && resp.ok) {
 cache.put("./index.html", resp.clone());
 cache.put("./", resp.clone());
 }
 return resp;
 })
 .catch(() => null);

 if (cached) {
 event.waitUntil(bgUpdate);
 return cached;
 }
 return bgUpdate.then(resp => resp || new Response("Офлайн — обновите страницу при появлении сети", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }));
 })
 )
 );
 return;
 }

 // 3. Остальные статические файлы (манифест, иконки) — строго Cache-First
 event.respondWith(
 caches.open(CACHE_NAME).then(cache =>
 cache.match(req).then(cached => cached || fetch(req).then(resp => {
 if (resp && resp.ok) cache.put(req, resp.clone());
 return resp;
 }))
 )
 );
});
