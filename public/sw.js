// Parchi's service worker, written by hand. It does three things and nothing else:
//   the page ("/" and "/desk"): network first, then the saved copy, so the app opens with no internet;
//   /_next/static (scripts, styles, fonts): the saved copy first, because every file's name changes when its content does;
//   /api/*: NEVER touched. The worker doesn't even look at those requests, so nothing about a patient can be saved here.
// A new version waits until the page says so ("skip"), so a slip being written is never reloaded under the doctor.
const VERSION = new URL(self.location.href).searchParams.get("v") || "dev";
const CACHE = "parchi-" + VERSION;
const PAGES = ["/", "/desk"];

/** Does the worker handle this request at all? Everything not listed here goes straight to the network. */
function route(method, url, mode, origin) {
  if (method !== "GET" || url.origin !== origin) return "network";
  if (url.pathname.startsWith("/api/")) return "network"; // never saved, under any condition
  if (url.pathname.startsWith("/_next/static/")) return "static";
  if (url.pathname === "/medicines.json") return "data"; // the bigger medicine list: kept so the checks work with no internet
  if (mode === "navigate" && PAGES.includes(url.pathname)) return "page";
  return "network";
}
/** The scripts, styles and fonts a page names. Both the tags and the data Next puts at the end of the page. */
function assetsIn(text) {
  const found = new Set();
  for (const m of text.matchAll(/(?:\/_next\/)?static\/[\w\/.%~@-]+\.(?:js|css|woff2?)/g)) found.add(m[0].startsWith("/") ? m[0] : "/_next/" + m[0]);
  return found;
}

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE), assets = new Set();
    for (const p of PAGES) {
      const r = await fetch(p, { cache: "reload" });
      if (!r.ok) throw new Error("page"); // the install fails, and the old version stays
      await cache.put(p, r.clone());
      for (const a of assetsIn(await r.text())) assets.add(a);
    }
    for (const a of [...assets].filter((x) => x.endsWith(".css"))) { // a stylesheet names the fonts
      const r = await fetch(a); if (!r.ok) continue; const css = await r.text();
      for (const m of css.matchAll(/url\(["']?([^"')]+)["']?\)/g)) assets.add(new URL(m[1], self.location.origin + a).pathname);
    }
    try { const m = await fetch("/medicines.json"); if (m.ok) await cache.put("/medicines.json", m); } catch { /* the list is optional */ }
    await Promise.all([...assets].map(async (a) => { const r = await fetch(a); if (r.ok) await cache.put(a, r); }));
  })());
});
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("parchi-") && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener("message", (e) => { if (e.data === "skip") self.skipWaiting(); });
self.addEventListener("fetch", (e) => {
  const req = e.request, how = route(req.method, new URL(req.url), req.mode, self.location.origin);
  if (how === "static") e.respondWith((async () => {
    const cache = await caches.open(CACHE), hit = await cache.match(req);
    if (hit) return hit;
    const r = await fetch(req); if (r.ok) await cache.put(req, r.clone()); return r;
  })());
  else if (how === "data") e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try { const r = await fetch(req); if (r.ok) await cache.put("/medicines.json", r.clone()); return r; } catch { return (await cache.match("/medicines.json")) || new Response("", { status: 503 }); }
  })());
  else if (how === "page") e.respondWith((async () => {
    const cache = await caches.open(CACHE), path = new URL(req.url).pathname;
    try { const r = await fetch(req); if (r.ok && !r.redirected) await cache.put(path, r.clone()); return r; }
    catch { return (await cache.match(path)) || new Response("No internet, and this page was not saved yet. Connect once to use Parchi without internet.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } }); }
  })());
});
