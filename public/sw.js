/*
 * Trabajador de servicio: la app abre sin conexión con lo que ya se ha visto.
 * La página se pide primero a la red (para no quedarse en una versión vieja);
 * lo que lleva la huella en el nombre no cambia y sale de la caché.
 */

/* global self, caches, fetch, URL, Response */

const APP = "earth-sim-app-v1";
const TILES = "earth-sim-tiles-v1";
const MAX_TILES = 300;
const TILE_HOST = "s3.amazonaws.com";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("earth-sim-") && k !== APP && k !== TILES).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** El contenido no depende de las cabeceras de la petición: `Vary` solo haría fallar la caché. */
const stored = (request) => caches.match(request, { ignoreVary: true });

async function fetchAndStore(cacheName, request, key = request) {
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(cacheName);
    await cache.put(key, response.clone());
  }
  return response;
}

async function cacheFirst(cacheName, request) {
  return (await stored(request)) ?? fetchAndStore(cacheName, request);
}

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(keys.length - max, 0)).map((k) => cache.delete(k)));
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (url.hostname === TILE_HOST) {
    event.respondWith(cacheFirst(TILES, request));
    event.waitUntil(trim(TILES, MAX_TILES));
    return;
  }
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    // La consulta de la URL es el estado, no otra página: se guarda una sola.
    const page = url.origin + url.pathname;
    event.respondWith(fetchAndStore(APP, request, page).catch(async () => (await stored(page)) ?? Response.error()));
    return;
  }
  if (url.pathname.includes("/assets/")) {
    event.respondWith(cacheFirst(APP, request));
    return;
  }
  // El resto (terreno, efemérides, iconos): lo guardado al momento y se renueva detrás.
  const fresh = fetchAndStore(APP, request);
  event.waitUntil(fresh.catch(() => undefined));
  event.respondWith(stored(request).then((hit) => hit ?? fresh));
});

// En la primera visita la página se cargó antes de haber trabajador: manda la
// lista de lo que ya pidió para guardarlo.
self.addEventListener("message", (event) => {
  const urls = event.data?.precache;
  if (!Array.isArray(urls)) return;
  event.waitUntil(
    caches.open(APP).then((cache) =>
      Promise.all(
        urls
          .filter((u) => new URL(u).origin === self.location.origin)
          .map(async (u) => (await cache.match(u, { ignoreVary: true })) ?? cache.add(u).catch(() => undefined)),
      ),
    ),
  );
});
