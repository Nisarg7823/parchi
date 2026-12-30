// The service worker, run for real in a sandbox with a fake cache and network. Above all: nothing from /api is ever looked at or saved.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import manifest from "../app/manifest";

const code = readFileSync("public/sw.js", "utf8"), ORIGIN = "https://clinic.example";
type Handler = (e: unknown) => void;
function world(version = "v1") {
  const handlers: Record<string, Handler> = {}, stores = new Map<string, Map<string, Response>>(), puts: string[] = [], net: Record<string, () => Response | Promise<Response>> = {}, asked: string[] = [];
  const key = (r: Request | string) => (typeof r === "string" ? new URL(r, ORIGIN) : new URL(r.url)).pathname;
  const open = async (n: string) => { if (!stores.has(n)) stores.set(n, new Map()); const m = stores.get(n)!; return { put: async (k: Request | string, r: Response) => { puts.push(key(k)); m.set(key(k), r); }, match: async (k: Request | string) => m.get(key(k))?.clone() }; };
  const flags = { skipped: false, claimed: false };
  const sandbox: Record<string, unknown> = {
    URL, Response, Request, Set, Promise, Error,
    self: { location: { href: `${ORIGIN}/sw.js?v=${version}`, origin: ORIGIN }, addEventListener: (t: string, h: Handler) => (handlers[t] = h), skipWaiting: () => (flags.skipped = true), clients: { claim: async () => (flags.claimed = true) } },
    caches: { open, keys: async () => [...stores.keys()], delete: async (k: string) => stores.delete(k) },
    fetch: async (r: Request | string) => { const p = key(r); asked.push(p); const f = net[p]; if (!f) return new Response("no", { status: 404 }); return f(); },
  };
  vm.runInNewContext(code, sandbox);
  const request = (path: string, o: { method?: string; mode?: string; origin?: string } = {}) => ({ url: `${o.origin || ORIGIN}${path}`, method: o.method || "GET", mode: o.mode || "no-cors" });
  const ask = async (req: ReturnType<typeof request>) => { const got: { p?: Promise<Response> } = {}; handlers.fetch({ request: req, respondWith: (p: Promise<Response>) => (got.p = p) }); return got.p ? await got.p : null; };
  const install = async () => { let p: Promise<unknown> = Promise.resolve(); handlers.install({ waitUntil: (x: Promise<unknown>) => (p = x) }); await p; };
  const activate = async () => { let p: Promise<unknown> = Promise.resolve(); handlers.activate({ waitUntil: (x: Promise<unknown>) => (p = x) }); await p; };
  return { handlers, stores, puts, net, asked, flags, request, ask, install, activate, route: sandbox.route as (...a: unknown[]) => string, assetsIn: sandbox.assetsIn as (t: string) => Set<string> };
}
const html = `<script src="/_next/static/chunks/main-abc.js"></script><link href="/_next/static/css/app.css" rel="stylesheet"><script>self.__next_f.push(["static/chunks/page-def.js"])</script>`;
const online = (w: ReturnType<typeof world>) => {
  w.net["/"] = () => new Response(html); w.net["/desk"] = () => new Response(html);
  w.net["/_next/static/chunks/main-abc.js"] = () => new Response("a"); w.net["/_next/static/chunks/page-def.js"] = () => new Response("b");
  w.net["/_next/static/css/app.css"] = () => new Response("@font-face{src:url(../media/noto-1.woff2) format('woff2')}"); w.net["/_next/static/media/noto-1.woff2"] = () => new Response("f");
};

describe("what it handles", () => {
  const w = world(), u = (p: string, o = ORIGIN) => new URL(p, o);
  it("never anything under /api, however it is asked", () => {
    for (const m of ["GET", "POST", "PUT", "PATCH", "DELETE"]) for (const mode of ["navigate", "cors", "no-cors", "same-origin"]) expect(w.route(m, u("/api/visits"), mode, ORIGIN), `${m} ${mode}`).toBe("network");
    for (const p of ["/api/me", "/api/desk?phone=9876543210", "/api/history", "/api/draft", "/api/auth/sign-in"]) expect(w.route("GET", u(p), "navigate", ORIGIN), p).toBe("network");
  });
  it("only the two pages, and static files", () => {
    expect(w.route("GET", u("/"), "navigate", ORIGIN)).toBe("page"); expect(w.route("GET", u("/desk"), "navigate", ORIGIN)).toBe("page");
    expect(w.route("GET", u("/_next/static/chunks/a.js"), "no-cors", ORIGIN)).toBe("static");
    for (const p of ["/something-else", "/_next/image?url=x", "/sw.js"]) expect(w.route("GET", u(p), "navigate", ORIGIN), p).toBe("network");
    expect(w.route("GET", u("/_next/static/a.js", "https://other.example"), "no-cors", ORIGIN)).toBe("network");
    expect(w.route("POST", u("/"), "navigate", ORIGIN)).toBe("network");
  });
  it("the medicine list is handled, and only that one file", () => { expect(w.route("GET", u("/medicines.json"), "no-cors", ORIGIN)).toBe("data"); expect(w.route("GET", u("/medicines.json.bak"), "no-cors", ORIGIN)).toBe("network"); });
  it("finds the scripts, styles and fonts a page names", () => { expect([...w.assetsIn(html)].sort()).toEqual(["/_next/static/chunks/main-abc.js", "/_next/static/chunks/page-def.js", "/_next/static/css/app.css"]); });
});

describe("running", () => {
  it("installs by saving both pages and everything they need, fonts included, and doesn't take over by itself", async () => {
    const w = world(); online(w); await w.install();
    expect([...w.stores.get("parchi-v1")!.keys()].sort()).toEqual(["/", "/_next/static/chunks/main-abc.js", "/_next/static/chunks/page-def.js", "/_next/static/css/app.css", "/_next/static/media/noto-1.woff2", "/desk"]);
    expect(w.flags.skipped).toBe(false); // a new version waits
    w.handlers.message({ data: "other" }); expect(w.flags.skipped).toBe(false);
    w.handlers.message({ data: "skip" }); expect(w.flags.skipped).toBe(true);
  });
  it("if the page can't be fetched, the install fails and the old version stays", async () => { const w = world(); w.net["/"] = () => new Response("x", { status: 500 }); await expect(w.install()).rejects.toThrow(); });
  it("opens the page with no internet, from the saved copy; before it was ever saved, says so", async () => {
    const w = world(); online(w); await w.install();
    w.net["/"] = () => { throw new TypeError("offline"); };
    expect(await (await w.ask(w.request("/", { mode: "navigate" })))!.text()).toBe(html);
    const w2 = world(); w2.net["/"] = () => { throw new TypeError("offline"); };
    const r = (await w2.ask(w2.request("/", { mode: "navigate" })))!; expect(r.status).toBe(503); expect(await r.text()).toMatch(/Connect once/);
  });
  it("a page online is fetched fresh and the saved copy is updated", async () => {
    const w = world(); online(w); await w.install(); w.net["/"] = () => new Response("newer");
    expect(await (await w.ask(w.request("/", { mode: "navigate" })))!.text()).toBe("newer"); w.net["/"] = () => { throw new TypeError("x"); };
    expect(await (await w.ask(w.request("/", { mode: "navigate" })))!.text()).toBe("newer");
  });
  it("static files come from the saved copy, with no network at all", async () => {
    const w = world(); online(w); await w.install(); const before = w.asked.length;
    expect(await (await w.ask(w.request("/_next/static/chunks/main-abc.js")))!.text()).toBe("a"); expect(w.asked.length).toBe(before);
  });
  it("a request to /api is not answered by the worker at all, and nothing about it is saved", async () => {
    const w = world(); online(w); await w.install();
    for (const [p, m] of [["/api/visits?q=ramesh", "GET"], ["/api/history?id=x", "GET"], ["/api/me", "GET"], ["/api/consent", "POST"], ["/api/desk?phone=9876543210", "GET"]])
      for (const mode of ["navigate", "cors"]) expect(await w.ask(w.request(p, { method: m, mode })), `${m} ${p}`).toBeNull();
    w.net["/api/visits"] = () => new Response("PATIENT DATA"); await w.ask(w.request("/api/visits"));
    expect(w.puts.filter((k) => k.startsWith("/api")), "nothing under /api was put in a cache").toEqual([]);
    expect(JSON.stringify([...w.stores.values()].map((m) => [...m.keys()]))).not.toContain("/api");
    expect(w.asked.filter((p) => p.startsWith("/api")), "the worker never even fetched it").toEqual([]);
  });
  it("an old version's saved files are deleted when a new one takes over", async () => {
    const w = world("v1"); online(w); await w.install();
    const n = world("v2"); n.stores.set("parchi-v1", new Map([["/", new Response("old")]])); n.stores.set("other-site", new Map()); await n.activate();
    expect([...n.stores.keys()].sort()).toEqual(["other-site"]); expect(n.flags.claimed).toBe(true);
  });
});

describe("installing on a phone", () => {
  it("has a name, a start page and icons that exist", () => {
    const m = manifest(); expect(m).toMatchObject({ name: expect.any(String), start_url: "/", display: "standalone" });
    for (const s of ["192x192", "512x512"]) expect(m.icons!.some((i) => i.sizes === s && i.type === "image/png")).toBe(true);
    for (const i of m.icons!) expect(() => readFileSync(i.src === "/icon.svg" ? "app/icon.svg" : `public${i.src}`)).not.toThrow(); // /icon.svg is served from app/icon.svg
  });
});
