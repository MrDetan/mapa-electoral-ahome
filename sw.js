/* Service Worker — Atlas Electoral Ahome 2024 (Modo Offline PWA) */
const CACHE_NAME = "ahome-atlas-v1";

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./assets/styles.css",
  "./assets/app.js",
  "./assets/icon-180.png",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./data/ahome_bundle.js",
  "./data/ahome_sabana_casillas_2024_oficial.csv",
];

const CDN_ASSETS = [
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css",
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js",
  "https://unpkg.com/@phosphor-icons/web@2.1.1/src/regular/style.css",
  "https://unpkg.com/@phosphor-icons/web@2.1.1/src/bold/style.css",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(CORE_ASSETS);
      await Promise.allSettled(
        CDN_ASSETS.map((url) =>
          fetch(url, { mode: "cors" })
            .then((resp) => (resp.ok ? cache.put(url, resp) : null))
            .catch(() => null)
        )
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Tiles de mapa externos: intentar red y fallar sin bloquear cuando esté offline
  if (url.hostname.includes("openstreetmap.org") || url.hostname.includes("arcgisonline.com")) {
    event.respondWith(
      fetch(req).catch(() => new Response("", { status: 204, statusText: "Offline" }))
    );
    return;
  }

  // Navegación principal: devolver index.html cacheado si está offline
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((resp) => {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((c) => c.put("./index.html", clone));
          return resp;
        })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }

  // Recursos locales y CDNs (Leaflet/Phosphor/Fonts): cache-first con actualización en segundo plano
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((resp) => {
          if (resp && resp.status === 200) {
            const clone = resp.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, clone));
          }
          return resp;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
