// Saving visits: the sync engine and the device's outbox, over the real routes and a real database connection.
import "fake-indexeddb/auto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { closeDb } from "../lib/server/db";
import { Local, wipeDevice } from "../lib/local";
import { makeApi, Sync, canKeepMine, label, type Api } from "../lib/sync";
import { blankVisit, type Visit } from "../lib/types";
import { localDb } from "./local-db.mjs";
import { mockAuth } from "./mock-auth.mjs";

const C = "a0000000-0000-4000-8000-000000000001";
const modules = import.meta.glob("../app/api/**/route.ts");
type H = Record<string, (r: Request) => Promise<Response>>;
let auth: Awaited<ReturnType<typeof mockAuth>>, db: { exec: (s: string) => Promise<unknown>; query: <T>(s: string) => Promise<{ rows: T[] }> }, stopDb: () => Promise<void>;
let cookieA = "", cookieB = "", idA = "";
const jar = (r: Response) => r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
async function login(email: string) {
  const { POST } = (await modules["../app/api/auth/sign-in/route.ts"]()) as H;
  const r = await POST(new Request("http://localhost/api/auth/sign-in", { method: "POST", headers: { host: "localhost", "content-type": "application/json" }, body: JSON.stringify({ email, password: "pw pw pw pw pw" }) }));
  expect(r.status).toBe(200); return jar(r);
}
/** The browser's fetch, answered by the real route handlers. `net.up = false` is a dead connection; `net.loseReply` runs the call, then loses the answer. */
const net = { up: true, loseReply: 0, calls: 0, failAfter: Infinity };
const fetcher = (cookie: string) => async (url: string, init: RequestInit = {}) => {
  net.calls++;
  if (!net.up || net.calls > net.failAfter) throw new TypeError("Failed to fetch");
  const u = new URL(url, "http://localhost"), name = u.pathname.replace(/^\/api\//, ""), mod = (await modules[`../app/api/${name}/route.ts`]()) as H;
  const res = await mod[init.method || "GET"](new Request(u, { ...init, headers: { host: "localhost", cookie, ...(init.headers as object) } }));
  if (net.loseReply > 0) { net.loseReply--; throw new TypeError("Failed to fetch"); }
  return res;
};
const device = (name: string, cookie = cookieA, wait = 0) => { const local = new Local(`t-${name}-${Math.random()}`); return { local, sync: new Sync(local, makeApi(fetcher(cookie) as never), wait) }; };
const visit = (n: number | string, x: Partial<Visit> = {}): Visit => ({ ...blankVisit(), id: `v-${n}`, at: new Date(Date.UTC(2027, 0, 4, 5, 0, 0) + Number(String(n).replace(/\D/g, "") || 0) * 60_000).toISOString(), patient: { name: `Patient ${n}`, age: "30", sex: "F", weight: "", phone: `9${String(Number(String(n).replace(/\D/g, "") || 0)).padStart(9, "0")}`, pregnant: false }, ...x });
const serverRows = async <T,>(sql: string) => (await db.query<T>(sql)).rows;

beforeAll(async () => {
  auth = await mockAuth(0, async (id) => { await db.exec(`insert into auth.users values ('${id}') on conflict do nothing`); });
  const s = await localDb(5496, `insert into public.clinics (id, name) values ('${C}', 'A');`); db = s.db as never; stopDb = s.stop;
  Object.assign(process.env, { PARCHI_MODE: "clinic", SUPABASE_URL: auth.url, SUPABASE_PUBLISHABLE_KEY: "pub", SUPABASE_SECRET_KEY: "secret", DATABASE_URL: "postgres://postgres@127.0.0.1:5496/postgres" });
  for (const [k, who] of [["a", "Dr A"], ["b", "Dr B"]]) { const id = auth.add(`${k}@c.test`, "pw pw pw pw pw"); if (k === "a") idA = id; await db.exec(`insert into auth.users values ('${id}') on conflict do nothing; insert into public.staff (user_id, clinic_id, role, name) values ('${id}', '${C}', 'doctor', '${who}');`); }
  cookieA = await login("a@c.test"); cookieB = await login("b@c.test");
});
afterAll(async () => { await closeDb(); await stopDb(); await auth.stop(); });
beforeEach(() => { net.up = true; net.loseReply = 0; net.calls = 0; net.failAfter = Infinity; });

describe("approving offline, then reconnecting", () => {
  it("the slip waits in the outbox, the header says so, and it goes when the internet returns", async () => {
    const d = device("off"), v = visit(1, { approvedAt: "2027-01-04T06:00:00Z" });
    net.up = false; await d.sync.save(v);
    expect(d.sync.snapshot()).toMatchObject({ pending: 1, offline: true }); expect(label(d.sync.snapshot())).toBe("1 slip waiting to send");
    expect(await serverRows("select 1 from public.visits where id = 'v-1'")).toHaveLength(0);
    net.up = true; await d.sync.flush();
    expect(d.sync.snapshot()).toMatchObject({ pending: 0, offline: false, saved: true }); expect(label(d.sync.snapshot())).toBe("Saved");
    expect(await serverRows("select rev, version from public.visits where id = 'v-1'")).toEqual([{ rev: 1, version: 1 }]);
    expect(await d.local.outbox()).toHaveLength(0); expect((await d.local.getVisit("v-1"))?.rev).toBe(1);
  });
  it("it never says Saved before the server has said so", async () => {
    const d = device("never"); net.up = false; await d.sync.save(visit(2));
    expect(label(d.sync.snapshot())).not.toBe("Saved"); expect(d.sync.snapshot().saved).toBe(false);
  });
});

describe("a reply lost after the save", () => {
  it("sending it again changes nothing and the outbox empties", async () => {
    const d = device("lost"), v = visit(3, { approvedAt: "2027-01-04T06:00:00Z" });
    net.loseReply = 1; await d.sync.save(v);
    expect(await serverRows("select rev from public.visits where id = 'v-3'")).toEqual([{ rev: 1 }]); // it did arrive
    expect(d.sync.snapshot().pending).toBe(1); // but this device doesn't know
    await d.sync.flush();
    expect(d.sync.snapshot().pending).toBe(0); expect(await serverRows("select rev from public.visits where id = 'v-3'")).toEqual([{ rev: 1 }]);
    expect(await serverRows("select 1 from public.visit_versions where visit_id = 'v-3'")).toHaveLength(1);
  });
  it("an edit made after the lost reply is recognised as ours, not a conflict", async () => {
    const d = device("lost2"), v = visit(4);
    await d.local.queue(v); net.loseReply = 1; await d.sync.flush();
    await d.local.queue({ ...v, transcript: "more words" }); // a newer edit before the old reply was ever known
    await d.sync.flush();
    expect(d.sync.snapshot()).toMatchObject({ pending: 0 }); expect(d.sync.snapshot().conflicts).toHaveLength(0);
    expect((await serverRows<{ data: Visit }>("select data from public.visits where id = 'v-4'"))[0].data.transcript).toBe("more words");
  });
});

describe("a closed tab with a full outbox", () => {
  it("a new session on the same device finds the waiting slips and sends them", async () => {
    const d = device("tab"); net.up = false;
    for (let i = 10; i < 15; i++) await d.sync.save(visit(i, { approvedAt: "2027-01-04T06:00:00Z" }));
    expect(d.sync.snapshot().pending).toBe(5); d.sync.stop();
    const again = new Sync(d.local, makeApi(fetcher(cookieA) as never), 0); // the tab is gone; a new page opens
    net.up = true; await again.flush();
    expect(again.snapshot().pending).toBe(0); expect(await serverRows("select 1 from public.visits where id like 'v-1_'")).toHaveLength(5);
  });
  it("a draft is saved a moment after the last change, and each change restarts the wait", async () => {
    const d = device("draft", cookieA, 400), v = visit(20), has = async () => (await serverRows("select 1 from public.visits where id = 'v-20'")).length;
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    d.sync.touch(v); expect(label(d.sync.snapshot())).toBe("Saving…");
    await sleep(250); d.sync.touch({ ...v, transcript: "x" }); await sleep(250);
    expect(await has()).toBe(0); // the second change restarted the wait
    await vi.waitFor(async () => expect(await has()).toBe(1), { timeout: 2000 });
    await vi.waitFor(() => expect(label(d.sync.snapshot())).toBe("Saved"));
  });
  it("an empty visit is not saved", async () => { const d = device("empty"); d.sync.touch(blankVisit()); await d.sync.commit(); expect(await d.local.outbox()).toHaveLength(0); });
});

describe("editing an approved slip", () => {
  it("is local until approved again; both versions are kept; leaving without approving keeps the approved one", async () => {
    const d = device("edit"), one = visit(30, { approvedAt: "2027-01-04T06:00:00Z", acked: ["m:allergy:penicillin"], reasons: { "m:allergy:penicillin": "tolerated before" } });
    await d.sync.save(one);
    const edited: Visit = { ...one, approvedAt: undefined, editing: true, transcript: "changed" };
    d.sync.touch(edited); await d.sync.commit();
    expect(await d.local.outbox()).toHaveLength(0); // no draft of an approved slip is sent
    expect((await serverRows<{ approved_at: string | null }>("select approved_at from public.visits where id = 'v-30'"))[0].approved_at).not.toBeNull();
    const again: Visit = { ...edited, editing: undefined, approvedAt: "2027-01-04T07:00:00Z" };
    await d.sync.save(again);
    expect(await serverRows("select version from public.visit_versions where visit_id = 'v-30' order by version")).toEqual([{ version: 1 }, { version: 2 }]);
    expect((await serverRows<{ data: Visit }>("select data from public.visits where id = 'v-30'"))[0].data).not.toHaveProperty("editing");
  });
});

describe("changed elsewhere", () => {
  async function twoDevices(n: number) {
    const a = device("A"), b = device("B"), v = visit(n);
    await a.sync.save(v); const t = await b.sync.open(v.id); expect(t).not.toBeNull(); return { a, b, v };
  }
  it("shows both versions; keep mine sends mine on top; nothing is merged", async () => {
    const { a, b, v } = await twoDevices(40);
    await a.sync.save({ ...v, transcript: "from A" }); await b.sync.save({ ...v, transcript: "from B" });
    const c = b.sync.snapshot().conflicts; expect(c).toHaveLength(1);
    expect(c[0].conflict!.visit.transcript).toBe("from A"); expect(c[0].visit.transcript).toBe("from B"); expect(c[0].conflict!.updatedAt).toBeTruthy();
    expect(label(b.sync.snapshot())).toBe("A slip needs your decision");
    await b.sync.resolve(v.id, "mine");
    expect(b.sync.snapshot().conflicts).toHaveLength(0); expect((await serverRows<{ data: Visit }>("select data from public.visits where id = 'v-40'"))[0].data.transcript).toBe("from B");
  });
  it("use the other one replaces this device's copy and tells the page", async () => {
    const { a, b, v } = await twoDevices(41);
    await a.sync.save({ ...v, transcript: "from A" }); await b.sync.save({ ...v, transcript: "from B" });
    const got: Visit[] = []; b.sync.onReplaced((x) => got.push(x));
    await b.sync.resolve(v.id, "theirs");
    expect(got[0].transcript).toBe("from A"); expect(await b.local.outbox()).toHaveLength(0); expect((await b.local.getVisit(v.id))?.visit.transcript).toBe("from A");
    expect((await serverRows<{ data: Visit }>("select data from public.visits where id = 'v-41'"))[0].data.transcript).toBe("from A");
  });
  it("a slip approved on another device can't be overwritten by an older draft", async () => {
    const { a, b, v } = await twoDevices(42);
    await a.sync.save({ ...v, approvedAt: "2027-01-04T06:00:00Z" }); await b.sync.save({ ...v, transcript: "late draft" });
    const e = b.sync.snapshot().conflicts[0]; expect(e).toBeDefined(); expect(canKeepMine(e)).toBe(false);
    await b.sync.resolve(v.id, "mine"); expect(b.sync.snapshot().conflicts).toHaveLength(1); // refused quietly
    expect(canKeepMine({ ...e, visit: { ...e.visit, approvedAt: "2027-01-04T09:00:00Z" } })).toBe(true); // a newer approval may replace it
  });
  it("one doctor can't change another doctor's visit", async () => {
    const a = device("A2"), other = device("other", cookieB), v = visit(43);
    await a.sync.save(v); await other.sync.save({ ...v, transcript: "not mine" });
    expect(other.sync.snapshot().refused + other.sync.snapshot().conflicts.length).toBeGreaterThan(0);
    expect((await serverRows<{ data: Visit }>("select data from public.visits where id = 'v-43'"))[0].data.transcript).toBe("");
  });
});

describe("visits already on this device", () => {
  const old = Array.from({ length: 87 }, (_, i) => visit(`old${i + 100}`, { id: `old${i}`, approvedAt: "2027-01-02T06:00:00Z" }));
  it("moves all 87; stopped halfway and run again, there are no duplicates; the old copy is cleared only after the server has every id", async () => {
    const d = device("mig"); let cleared = false;
    net.failAfter = 40; const first = await d.sync.migrate(old);
    expect(first.moved).toBe(40); expect(first.missing).toBe(47); cleared = first.missing === 0; expect(cleared).toBe(false);
    net.calls = 0; net.failAfter = Infinity;
    const second = await d.sync.migrate(old);
    expect(second).toEqual({ moved: 87, missing: 0 });
    expect(await serverRows("select 1 from public.visits where id like 'old%'")).toHaveLength(87);
    expect(await serverRows("select 1 from public.visit_versions where visit_id like 'old%'")).toHaveLength(87);
    const third = await d.sync.migrate(old); expect(third.missing).toBe(0); // and again: still 87
    expect(await serverRows("select 1 from public.visits where id like 'old%'")).toHaveLength(87);
  });
});

describe("301 visits", () => {
  it("the server keeps all; the device keeps the newest 300; search pages by 50", { timeout: 30_000 }, async () => {
    const d = device("many");
    for (let i = 0; i < 301; i++) await d.local.queue(visit(`b${i + 1000}`, { id: `b${i}`, approvedAt: "2027-01-04T06:00:00Z" }));
    await d.sync.flush(); expect(d.sync.snapshot().pending).toBe(0);
    expect(await serverRows("select 1 from public.visits where id like 'b%'")).toHaveLength(301);
    await d.local.trim(); const recent = await d.local.recent(); expect(recent).toHaveLength(300);
    expect(recent.some((x) => x.id === "b0")).toBe(false); expect(recent.some((x) => x.id === "b300")).toBe(true);
    const seen = new Set<string>(); let page = 0, more = true;
    while (more) { const r = (await d.sync.search("Patient b", page++))!; r.visits.forEach((x) => seen.add(x.visit.id)); more = r.more; expect(r.visits.length).toBeLessThanOrEqual(50); }
    expect(seen.size).toBe(301); expect(page).toBe(7);
    const byPhone = await d.sync.search("9000001300"); expect(byPhone!.visits.map((x) => x.visit.id)).toEqual(["b300"]);
    expect((await d.sync.search("%"))!.visits).toHaveLength(0); // a wildcard is just a character
  });
  it("a waiting slip is never trimmed away", async () => {
    const d = device("trim"); net.up = false;
    await d.local.queue(visit("zz0", { id: "oldest-waiting", at: "2020-01-01T00:00:00Z" }));
    for (let i = 0; i < 305; i++) await d.local.putVisit(visit(`t${i + 2000}`, { id: `t${i}` }), 1);
    await d.local.trim(); expect((await d.local.getVisit("oldest-waiting"))?.visit.id).toBe("oldest-waiting");
  });
});

describe("two people on one computer, and signing out", () => {
  it("each person's device storage is separate, and signing out clears everything", async () => {
    const a = Local.forPerson("11111111-1111-4111-8111-111111111111"), b = Local.forPerson("22222222-2222-4222-8222-222222222222");
    await a.putVisit(visit(50), 1); expect(await b.recent()).toHaveLength(0);
    await wipeDevice(); const after = Local.forPerson("11111111-1111-4111-8111-111111111111"); expect(await after.recent()).toHaveLength(0);
  });
});

describe("the routes themselves", () => {
  it("refuse a bad id, a bad date, an oversize body, and a made-up rev", async () => {
    const f = fetcher(cookieA), post = (body: unknown) => f("/api/visits", { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
    expect((await post({ visit: { id: "../x", at: "2027-01-01" }, seen: 0 })).status).toBe(400);
    expect((await post({ visit: { id: "ok", at: "nonsense" }, seen: 0 })).status).toBe(400);
    expect((await post({ visit: { id: "ok", at: "2027-01-01" }, seen: -1 })).status).toBe(400);
    expect((await post("not json")).status).toBe(400);
    expect((await post("x".repeat(1_000_001))).status).toBe(413);
  });
  it("settings are kept per doctor", async () => {
    const f = fetcher(cookieA), put = await f("/api/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ data: { head: { name: "Dr A" } } }) });
    expect(put.status).toBe(200);
    expect((await (await f("/api/settings")).json()).data).toEqual({ head: { name: "Dr A" } });
    expect((await (await fetcher(cookieB)("/api/settings")).json()).data).toBeNull();
    expect((await f("/api/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ data: [1] }) })).status).toBe(400);
  });
});
void idA; void ({} as Api);
