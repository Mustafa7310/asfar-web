/* أسفار — Service Worker 0.10.8
   الصفحة نفسها (index.html) تُجلب من الشبكة أولًا دائمًا مع تجاوز ذاكرة المتصفح، فتظهر أحدث نسخة من أول فتح.
   النسخة المخزّنة تُستخدم فقط عند انقطاع الإنترنت أو بطء الشبكة الشديد. */
const VERSION = "0.10.8";
const CACHE = "asfar-shell-" + VERSION;
const KEEP = new Set([CACHE, "asfar-ocr-assets-v1"]); /* مخزن أدوات OCR تديره الصفحة نفسها */
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png"];
const NAV_TIMEOUT = 6000;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.all(SHELL.map(async (u) => {
      try { const r = await fetch(new Request(u, { cache: "reload" })); if (r.ok) await c.put(u, r); } catch (e) {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => !KEEP.has(n) && /^asfar|^workbox|^sw-/i.test(n)).map((n) => caches.delete(n)));
    if (self.registration.navigationPreload) { try { await self.registration.navigationPreload.disable(); } catch (e) {} }
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  const d = event.data || {};
  if (d.type === "SKIP_WAITING") self.skipWaiting();
  else if (d.type === "GET_VERSION" && event.source) event.source.postMessage({ type: "asfar-version", version: VERSION });
});

function isShell(url) {
  if (url.origin !== self.location.origin) return false;
  const scope = new URL(self.registration.scope);
  const p = url.pathname;
  return p === scope.pathname || p === scope.pathname + "index.html" || p.endsWith("/index.html");
}

async function networkFirst(request, url) {
  const c = await caches.open(CACHE);
  const key = url.pathname.endsWith("/") ? "./" : "./index.html";
  const net = (async () => {
    const r = await fetch(url.href, { cache: "no-cache", credentials: "same-origin", redirect: "follow" });
    if (r && r.ok && !r.redirected) { c.put(key, r.clone()).catch(() => {}); c.put(key === "./" ? "./index.html" : "./", r.clone()).catch(() => {}); }
    return r;
  })();
  try {
    return await Promise.race([net, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), NAV_TIMEOUT))]);
  } catch (e) {
    const hit = (await c.match(key)) || (await c.match("./")) || (await c.match("./index.html"));
    if (hit) return hit;
    return net; /* لا نسخة مخزنة: انتظر الشبكة حتى النهاية */
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (req.mode === "navigate" || isShell(url)) { event.respondWith(networkFirst(req, url)); return; }
  if (url.origin !== self.location.origin) return; /* الطلبات الخارجية تمر كما هي */
  if (/\/sw\.js$/.test(url.pathname)) return;
  /* ملفات الموقع الصغيرة (الأيقونات والـ manifest): الشبكة أولًا ثم المخزن */
  event.respondWith((async () => {
    const c = await caches.open(CACHE);
    try { const r = await fetch(req, { cache: "no-cache" }); if (r && r.ok && r.type === "basic") c.put(req, r.clone()).catch(() => {}); return r; }
    catch (e) { const hit = await c.match(req, { ignoreSearch: true }); if (hit) return hit; throw e; }
  })());
});
