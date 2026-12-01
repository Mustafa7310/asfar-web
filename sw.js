/* أسفار service worker 0.10.8.
   Opens offline, always: the install step saves the app page itself (the root address) and fails loudly if it cannot,
   so a half-installed copy never takes over. Every release has its own cache name; older caches are removed on activation.
   Pages: cache first (opens at once, also with no connection). In the background the server copy is compared with the saved one;
   if it differs it is saved and the open page is told, so it can offer an update. The page never waits for the network.
   A new release (a changed sw.js) installs next to the running one and waits; the page shows an update bar and the user applies it.
   Only same-origin GET requests are handled. API, font and video requests go straight to the network. */
const VERSION = "0.10.8";
const CACHE = "asfar-v" + VERSION;
const ROOT = new URL("./", self.registration.scope).href;
const CORE = ["./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png"];
const keyOf = (r) => (r.mode === "navigate" ? ROOT : r.url);

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    const page = await fetch(ROOT, { cache: "reload", credentials: "same-origin" });
    if (!page || !page.ok) throw new Error("page not saved: " + (page && page.status));
    await c.put(ROOT, page);
    await Promise.all(CORE.map((u) => fetch(u, { cache: "reload" }).then((res) => (res.ok ? c.put(u, res) : null)).catch(() => {})));
    /* First install on this device: take over at once. Later releases wait for the user's tap. */
    if (!self.registration.active) self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k.startsWith("asfar-v")).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("message", (e) => {
  const d = e.data || {};
  if (d.type === "SKIP_WAITING") self.skipWaiting();
  else if (d.type === "GET_VERSION" && e.source) e.source.postMessage({ type: "asfar-version", version: VERSION });
});

const tell = () => self.clients.matchAll({ type: "window" }).then((cs) => cs.forEach((c) => c.postMessage({ type: "asfar-update" })));

/* Background check of the page: a headers-only HEAD request decides first; the 18 MB body is fetched
   only when the server headers actually differ from the saved copy's headers. */
async function refreshPage(c) {
  try {
    const old = await c.match(ROOT);
    const sig = (r) => [r.headers.get("etag") || "", r.headers.get("last-modified") || "", r.headers.get("content-length") || ""].join("|");
    const head = await fetch(ROOT, { method: "HEAD", cache: "no-cache", credentials: "same-origin" });
    if (!head || !head.ok) return;
    if (old && sig(old) !== "||" && sig(old) === sig(head)) return;
    const res = await fetch(ROOT, { cache: "no-cache", credentials: "same-origin" });
    if (!res || !res.ok) return;
    await c.put(ROOT, res.clone());
    if (old) await tell();
  } catch (err) { /* offline: nothing to do */ }
}

async function pageFirst(e) {
  const c = await caches.open(CACHE);
  const hit = (await c.match(ROOT)) || (await caches.match(ROOT));
  if (hit) { e.waitUntil(refreshPage(c)); return hit; }
  const res = await fetch(e.request);
  if (res && res.ok) c.put(ROOT, res.clone()).catch(() => {});
  return res;
}

async function assetFirst(e) {
  const c = await caches.open(CACHE);
  const hit = await c.match(e.request);
  if (hit) return hit;
  return fetch(e.request);
}

self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  if (u.pathname.includes("/ocr/")) return;
  if (r.mode === "navigate") return e.respondWith(pageFirst(e));
  if (CORE.some((x) => new URL(x, ROOT).href === r.url) || u.href === new URL("./index.html", ROOT).href) return e.respondWith(assetFirst(e));
});
