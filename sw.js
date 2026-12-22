// Личная бухгалтерия Service Worker v19.2
const CACHE_NAME = "lb-pwa-v19-2";
const CDN_CACHE_NAME = "lb-firebase-cdn-v1";
const HTML_KEY = new URL("./index.html", self.location.href).href;
const EXTRA_ASSETS = [
 "./manifest.json",
 "./icon.svg",
 "./icon-192.png",
 "./icon-512.png"
];

self.addEventListener("install", event => {
 event.waitUntil(
 caches.open(CACHE_NAME).then(async cache => {
 // 1. Главный файл index.html качаем ОДИН раз без короткого таймаута.
 // Если сеть недоступна — установка прервётся, а старый рабочий кэш останется цел!
 const resp = await fetch(new Request(HTML_KEY, { cache: "reload" }));
 if (!resp || !resp.ok) throw new Error("Failed to cache index.html");
 await cache.put(HTML_KEY, resp);

 // 2. Мелкие иконки и манифест докэшируем параллельно (ошибка иконки не срывает установку)
 await Promise.all(
 EXTRA_ASSETS.map(url =>
 fetch(new Request(url, { cache: "no-cache" }))
 .then(r => (r && r.ok ? cache.put(new URL(url, self.location.href).href, r) : null))
 .catch(() => {})
 )
 );
 }).then(() => self.skipWaiting())
 );
});

self.addEventListener("activate", event => {
 event.waitUntil(
 caches.open(CACHE_NAME).then(async cache => {
 const hasHtml = await cache.match(HTML_KEY);
 if (hasHtml) {
 const keys = await caches.keys();
 await Promise.all(
 keys
 .filter(k => k !== CACHE_NAME && k !== CDN_CACHE_NAME)
 .map(k => caches.delete(k))
 );
 }
 }).then(() => self.clients.claim())
 );
});

self.addEventListener("message", event => {
 if (event.data && event.data.type === "REFRESH_HTML") {
 event.waitUntil(
 caches.open(CACHE_NAME).then(cache =>
 fetch(new Request(HTML_KEY, { cache: "no-cache" }))
 .then(resp => (resp && resp.ok ? cache.put(HTML_KEY, resp) : null))
 .catch(() => {})
 )
 );
 }
});

self.addEventListener("fetch", event => {
 const req = event.request;
 if (req.method !== "GET") return;
 const url = new URL(req.url);

 // 0. Страховка: мгновенно глушим инжекты Касперского за 0 мс (чтобы телефон никогда не висел 30с!)
 if (url.hostname.includes("kaspersky-labs.com")) {
 const isCss = url.pathname.endsWith(".css");
 event.respondWith(
 new Response("", {
 status: 200,
 headers: { "Content-Type": isCss ? "text/css; charset=utf-8" : "application/javascript; charset=utf-8" }
 })
 );
 return;
 }

 // Никогда не перехватываем живые API Firebase / Auth / Мосбиржу / календарь
 if (
 url.hostname.includes("firestore.googleapis.com") ||
 url.hostname.includes("identitytoolkit.googleapis.com") ||
 url.hostname.includes("securetoken.googleapis.com") ||
 url.hostname.includes("firebaseinstallations.googleapis.com") ||
 url.hostname.includes("iss.moex.com") ||
 url.hostname.includes("xmlcalendar.ru") ||
 url.hostname.includes("script.google.com") ||
 url.hostname.includes("script.googleusercontent.com") ||
 url.hostname.includes("generativelanguage.googleapis.com")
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
 event.waitUntil(cache.put(req, resp.clone()));
 }
 return resp;
 });
 })
 )
 );
 return;
 }

 if (url.origin !== self.location.origin) return;

 // 2. HTML (./ и ./index.html): ЧИСТЫЙ CACHE-FIRST — 0 сетевых запросов при запуске!
 const isHtml = req.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith(".html");
 if (isHtml) {
 event.respondWith(
 caches.open(CACHE_NAME).then(cache =>
 cache.match(HTML_KEY).then(cached => {
 if (cached) return cached;
 return caches.match(HTML_KEY).then(anyCached => {
 if (anyCached) return anyCached;
 return fetch(new Request(HTML_KEY, { cache: "no-cache" })).then(resp => {
 if (resp && resp.ok) {
 event.waitUntil(cache.put(HTML_KEY, resp.clone()));
 }
 return resp;
 });
 });
 })
 )
 );
 return;
 }

 // 3. Остальные статические файлы (манифест, иконки) — строго Cache-First
 event.respondWith(
 caches.open(CACHE_NAME).then(cache =>
 cache.match(url.href).then(cached => {
 if (cached) return cached;
 return fetch(req).then(resp => {
 if (resp && resp.ok) {
 event.waitUntil(cache.put(url.href, resp.clone()));
 }
 return resp;
 });
 })
 )
 );
});
// Build: SW v19.2 (stash-fix)
