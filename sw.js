const CACHE_NAME = "lb-pwa-v5";
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icon.svg",
  "./icon-192.png",
  "./icon-512.png"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  // Не перехватываем запросы к облачным API Firebase, Мосбирже и календарю
  const bypassHosts = [
    "firestore.googleapis.com",
    "identitytoolkit.googleapis.com",
    "securetoken.googleapis.com",
    "firebaseinstallations.googleapis.com",
    "iss.moex.com",
    "xmlcalendar.ru"
  ];
  if (bypassHosts.some(h => url.hostname.includes(h))) return;

  // Для HTML и скриптов используем Network-First (всегда свежее при наличии сети, офлайн из кэша)
  if (req.mode === "navigate" || url.pathname.endsWith(".html") || url.hostname.includes("gstatic.com")) {
    event.respondWith(
      fetch(req)
        .then(resp => {
          if (resp && (resp.status === 200 || resp.type === "opaque")) {
            const copy = resp.clone();
            caches.open(CACHE_NAME).then(c => c.put(req, copy)).catch(() => {});
          }
          return resp;
        })
        .catch(() => caches.match(req).then(cached => cached || caches.match("./index.html")))
    );
    return;
  }

  // Для иконок и манифеста — Cache-First с фоновым обновлением
  event.respondWith(
    caches.match(req).then(cached => {
      const fetchPromise = fetch(req).then(resp => {
        if (resp && resp.status === 200) {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then(c => c.put(req, copy)).catch(() => {});
        }
        return resp;
      }).catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
