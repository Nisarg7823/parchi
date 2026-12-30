// The trail: approved, edited, approved again shows both versions, the change and the reason. Over the real routes.
import "fake-indexeddb/auto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { changes, passedWarnings } from "../lib/changes";
import { Local } from "../lib/local";
import { closeDb } from "../lib/server/db";
import { makeApi, Sync } from "../lib/sync";
import { blankMed, blankVisit, type Visit } from "../lib/types";
import { localDb } from "./local-db.mjs";
import { mockAuth } from "./mock-auth.mjs";

const A = "a0000000-0000-4000-8000-000000000001", B = "b0000000-0000-4000-8000-000000000001";
const modules = import.meta.glob("../app/api/**/route.ts");
type H = Record<string, (r: Request) => Promise<Response>>;
let auth: Awaited<ReturnType<typeof mockAuth>>, db: { exec: (s: string) => Promise<unknown>; query: <T>(s: string) => Promise<{ rows: T[] }> }, stopDb: () => Promise<void>;
const ck: Record<string, string> = {};
const jar = (r: Response) => r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const call = async (name: string, method: string, cookie: string, o: { body?: unknown; q?: string } = {}) => ((await modules[`../app/api/${name}/route.ts`]()) as H)[method](new Request(`http://localhost/api/${name}${o.q || ""}`, { method, headers: { host: "localhost", cookie, "content-type": "application/json" }, body: o.body === undefined ? undefined : JSON.stringify(o.body) }));
const rows = async <T,>(sql: string) => (await db.query<T>(sql)).rows;

const aug = () => ({ ...blankMed(), source: "heard" as const, brand: "Augmentin", generic: "amoxicillin+clavulanic acid", heard: "augmentin", strength: "625 mg", freq: "BD", duration: "5" });
const m1 = aug(), id = `${m1.id}:allergy:penicillin`;
const v1: Visit = { ...blankVisit(), id: "aud-1", patient: { ...blankVisit().patient, name: "Asha", age: "30", sex: "F", phone: "9876543210" }, meds: [m1], lines: [{ id: "al", section: "allergy", text: "Penicillin allergy", quote: "", status: "present", source: "typed" }], acked: [id], reasons: { [id]: "Tolerated it last year" }, ai: "Dx: ?", approvedAt: "2027-01-04T06:00:00Z" };
const v2: Visit = { ...v1, meds: [{ ...m1, duration: "7" }], approvedAt: "2027-01-04T07:00:00Z" };

beforeAll(async () => {
  auth = await mockAuth(0, async (i) => { await db.exec(`insert into auth.users values ('${i}') on conflict do nothing`); });
  const s = await localDb(5494, `insert into public.clinics (id, name) values ('${A}', 'A'), ('${B}', 'B');`); db = s.db as never; stopDb = s.stop;
  Object.assign(process.env, { PARCHI_MODE: "clinic", SUPABASE_URL: auth.url, SUPABASE_PUBLISHABLE_KEY: "pub", SUPABASE_SECRET_KEY: "secret", DATABASE_URL: "postgres://postgres@127.0.0.1:5494/postgres" });
  for (const [k, role, clinic] of [["doc", "doctor", A], ["owner", "owner", A], ["desk", "assistant", A], ["far", "owner", B]]) {
    const i = auth.add(`${k}@c.test`, "pw pw pw pw pw"); await db.exec(`insert into auth.users values ('${i}') on conflict do nothing; insert into public.staff (user_id, clinic_id, role, name) values ('${i}', '${clinic}', '${role}', '${k}');`);
    const r = await call("auth/sign-in", "POST", "", { body: { email: `${k}@c.test`, password: "pw pw pw pw pw" } }); ck[k] = jar(r);
  }
});
afterAll(async () => { await closeDb(); await stopDb(); await auth.stop(); });

describe("a slip approved, edited and approved again", () => {
  it("shows both versions, what changed, and the reason a warning was passed", async () => {
    for (const v of [v1, v2]) expect((await call("visits", "POST", ck.doc, { body: { visit: v, seen: v === v1 ? 0 : 1 } })).status).toBe(200);
    await call("events", "POST", ck.doc, { body: { action: "printed", visit: "aud-1" } });
    const h = await (await call("history", "GET", ck.owner, { q: "?visit=aud-1" })).json();
    expect(h.versions.map((x: { version: number }) => x.version)).toEqual([1, 2]);
    expect(h.events.map((e: { action: string; actor: string }) => [e.action, e.actor])).toEqual([["approved", "doc"], ["approved_again", "doc"], ["printed", "doc"]]);
    expect(changes(h.versions[0].data, h.versions[1].data)).toEqual(["Augmentin 625 mg, 5 days → 7 days"]);
    const w = passedWarnings(h.versions[1].data); expect(w).toHaveLength(1); expect(w[0].reason).toBe("Tolerated it last year"); expect(w[0].text.toLowerCase()).toContain("penicillin");
    expect(h.versions[1].data.ai).toBe("Dx: ?"); // what the AI wrote first stays beside it
  });
  it("only doctors of this clinic can read it", async () => {
    expect((await call("history", "GET", ck.desk, { q: "?visit=aud-1" })).status).toBe(403);
    const far = await (await call("history", "GET", ck.far, { q: "?visit=aud-1" })).json(); expect(far.events).toEqual([]); expect(far.versions).toEqual([]);
    expect((await call("history", "GET", ck.doc, { q: "?visit=../x" })).status).toBe(400);
  });
});

describe("events", () => {
  it("opened, printed, shared and copied are recorded; made-up ones are refused", async () => {
    for (const a of ["opened", "shared", "copied"]) expect((await call("events", "POST", ck.doc, { body: { action: a, visit: "aud-1" } })).status).toBe(200);
    for (const a of ["approved", "erased", "signed_in", "x"]) expect((await call("events", "POST", ck.doc, { body: { action: a, visit: "aud-1" } })).status).toBe(400);
    expect((await call("events", "POST", ck.desk, { body: { action: "opened", visit: "aud-1" } })).status).toBe(403);
    const n = await rows<{ action: string }>("select action from public.audit where visit_id = 'aud-1'");
    for (const a of ["opened", "printed", "shared", "copied"]) expect(n.some((x) => x.action === a), a).toBe(true);
  });
  it("signing in is recorded", async () => { expect((await rows("select 1 from public.audit where action = 'signed_in'")).length).toBeGreaterThanOrEqual(4); });
  it("waits on the device when offline and is recorded when sent, once each", async () => {
    let up = false; const f = async (url: string, init: RequestInit = {}) => { if (!up) throw new TypeError("offline"); return ((await modules["../app/api/events/route.ts"]()) as H).POST(new Request("http://localhost" + url, { ...init, headers: { host: "localhost", cookie: ck.doc, "content-type": "application/json" } })); };
    const s = new Sync(new Local("ev-" + Math.random()), makeApi(f as never), 0);
    const before = (await rows("select 1 from public.audit where action = 'printed' and visit_id = 'aud-1'")).length;
    await s.event("printed", "aud-1"); await s.event("printed", "aud-1"); expect((await rows("select 1 from public.audit where action = 'printed' and visit_id = 'aud-1'")).length).toBe(before);
    up = true; await s.flushEvents(); await s.flushEvents();
    expect((await rows("select 1 from public.audit where action = 'printed' and visit_id = 'aud-1'")).length).toBe(before + 2);
  });
});

describe("the owner's list", () => {
  it("shows the clinic's day by person; doctors and assistants can't open it", async () => {
    const res = await call("activity", "GET", ck.owner), a = await res.json(); expect(res.status, JSON.stringify(a)).toBe(200);
    expect(a.day).toMatch(/^\d{4}-\d{2}-\d{2}$/); expect(a.people.some((p: { name: string; action: string }) => p.name === "doc" && p.action === "approved")).toBe(true);
    expect(a.events.length).toBeGreaterThan(5); expect(a.days.length).toBeGreaterThan(0);
    expect((await call("activity", "GET", ck.doc)).status).toBe(403); expect((await call("activity", "GET", ck.desk)).status).toBe(403);
    expect((await call("activity", "GET", ck.owner, { q: "?day=nonsense" })).status).toBe(400);
    const far = await (await call("activity", "GET", ck.far)).json(); expect(far.events.every((e: { name: string }) => e.name !== "doc")).toBe(true); // another clinic sees none of it
  });
});
