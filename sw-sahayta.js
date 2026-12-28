/* Sahayta - offline map tiles.
   Caches ONLY map tiles and the map libraries, so the map keeps working with a weak or no connection.
   Your pages, scripts and every /api/ request are never cached here. */
const CACHE = "sahayta-map-v1";
const MAX_ENTRIES = 800;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE && k.startsWith("sahayta-map-")) await caches.delete(k);
  await self.clients.claim();
})()));

const cacheable = (u) => /(^|\.)tile\.openstreetmap\.org$/.test(u.hostname) || /basemaps\.cartocdn\.com$/.test(u.hostname) || u.hostname === "unpkg.com";

async function trim(cache) {
  const keys = await cache.keys();
  if (keys.length > MAX_ENTRIES) await Promise.all(keys.slice(0, keys.length - MAX_ENTRIES).map((k) => cache.delete(k)));
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  let url; try { url = new URL(req.url); } catch (_) { return; }
  if (!cacheable(url)) return;                       // everything else goes straight to the network
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req);
    const network = fetch(req).then((res) => {       // refresh the saved copy in the background
      if (res && (res.ok || res.type === "opaque")) cache.put(req, res.clone()).then(() => trim(cache)).catch(() => {});
      return res;
    }).catch(() => hit || Response.error());
    return hit || network;
  })());
});
