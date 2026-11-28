/* أسفار service worker 0.9.9.
   Online: the page always comes from the network (revalidated, never from the browser's own HTTP cache) and replaces the saved copy.
   Offline (or network slower than 8 s): the last saved copy, which is the newest version that was ever opened online.
   Every copy of the page is saved under one key (the app root), whatever address it was opened from, so an old copy can never be served by another address.
   Only same-origin GET requests are handled; API / font / video requests go straight to the network. */
const CACHE = "asfar-v0.9.9";
const ROOT = new URL("./", self.registration.scope).href;
const CORE = [ROOT, "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png"];
const keyOf = (r) => (r.mode === "navigate" ? ROOT : r.url);
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(CORE.map((u) => fetch(u, { cache: "reload" }).then((res) => (res.ok ? c.put(u, res) : null)).catch(() => {})))));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
async function latest(r) {
  const c = await caches.open(CACHE), key = keyOf(r), nav = r.mode === "navigate";
  const ctl = new AbortController(), timer = nav ? setTimeout(() => ctl.abort(), 8000) : null;
  try {
    const res = await fetch(r.url, { cache: "no-cache", credentials: "same-origin", signal: ctl.signal });
    if (res && res.ok) await c.put(key, res.clone());
    return res;
  } catch (err) {
    const hit = await c.match(key);
    if (hit) return hit;
    throw err;
  } finally { if (timer) clearTimeout(timer); }
}
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  e.respondWith(latest(r));
});
