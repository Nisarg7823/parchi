// No AI route works without a "yes" for that visit; a "no" or a withdrawal shuts them again. Over the real routes and database.
import "fake-indexeddb/auto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { closeDb } from "../lib/server/db";
import { Local } from "../lib/local";
import { makeApi, Sync } from "../lib/sync";
import { CONSENT_VERSION, wordingFor } from "../lib/consent-text";
import { blankVisit } from "../lib/types";
import { localDb } from "./local-db.mjs";
import { mockAuth } from "./mock-auth.mjs";

const A = "a0000000-0000-4000-8000-000000000001", B = "b0000000-0000-4000-8000-000000000001";
const modules = import.meta.glob("../app/api/**/route.ts");
type H = Record<string, (r: Request) => Promise<Response>>;
let auth: Awaited<ReturnType<typeof mockAuth>>, db: { exec: (s: string) => Promise<unknown>; query: <T>(s: string) => Promise<{ rows: T[] }> }, stopDb: () => Promise<void>;
const ck: Record<string, string> = {};
const jar = (r: Response) => r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
async function call(name: string, method: string, cookie: string, init: { body?: unknown; visit?: string; raw?: BodyInit } = {}) {
  const mod = (await modules[`../app/api/${name}/route.ts`]()) as H;
  return mod[method](new Request(`http://localhost/api/${name}`, { method, headers: { host: "localhost", cookie, "content-type": "application/json", ...(init.visit ? { "x-visit-id": init.visit } : {}) }, body: init.raw ?? (init.body === undefined ? undefined : JSON.stringify(init.body)) }));
}
const AI = [["draft", { transcript: "fever" }], ["check", { transcript: "x", note: "y" }], ["translate", { lines: ["a"], lang: "hi" }], ["papers", undefined], ["transcribe", undefined]] as const;
const consent = (cookie: string, visit: string, answer: string, extra: object = {}) => call("consent", "POST", cookie, { body: { visit, answer, ...extra } });
const asked = async (cookie: string, visit: string | undefined) => {
  const out: Record<string, number> = {};
  for (const [n, body] of AI) out[n] = (await call(n, "POST", cookie, { visit, ...(body ? { body } : { raw: new Uint8Array(2000) }) })).status;
  return out;
};
const rows = async <T,>(sql: string) => (await db.query<T>(sql)).rows;

beforeAll(async () => {
  auth = await mockAuth(0, async (id) => { await db.exec(`insert into auth.users values ('${id}') on conflict do nothing`); });
  const s = await localDb(5495, `insert into public.clinics (id, name) values ('${A}', 'A'), ('${B}', 'B');`); db = s.db as never; stopDb = s.stop;
  for (const k of ["GEMINI_API_KEY", "GROQ_API_KEY", "SARVAM_API_KEY"]) delete process.env[k];
  Object.assign(process.env, { PARCHI_MODE: "clinic", SUPABASE_URL: auth.url, SUPABASE_PUBLISHABLE_KEY: "pub", SUPABASE_SECRET_KEY: "secret", DATABASE_URL: "postgres://postgres@127.0.0.1:5495/postgres" });
  for (const [k, role, clinic] of [["doc", "doctor", A], ["owner", "owner", A], ["desk", "assistant", A], ["far", "doctor", B]]) {
    const id = auth.add(`${k}@c.test`, "pw pw pw pw pw"); await db.exec(`insert into auth.users values ('${id}') on conflict do nothing; insert into public.staff (user_id, clinic_id, role, name) values ('${id}', '${clinic}', '${role}', '${k}');`);
    const { POST } = (await modules["../app/api/auth/sign-in/route.ts"]()) as H;
    ck[k] = jar(await POST(new Request("http://localhost/api/auth/sign-in", { method: "POST", headers: { host: "localhost", "content-type": "application/json" }, body: JSON.stringify({ email: `${k}@c.test`, password: "pw pw pw pw pw" }) })));
  }
});
afterAll(async () => { await closeDb(); await stopDb(); await auth.stop(); });

describe("no AI without a yes", () => {
  it("every AI route refuses a visit with no answer, no visit id, or a made-up one", async () => {
    for (const visit of ["visit-none", undefined, "../x"]) for (const [n, s] of Object.entries(await asked(ck.doc, visit))) expect(s, `${n} ${visit}`).toBe(403);
  });
  it("a yes opens them; they get past the gate (and stop at the missing AI key, which is the next step)", async () => {
    expect((await consent(ck.doc, "v-yes", "yes")).status).toBe(200);
    for (const [n, s] of Object.entries(await asked(ck.doc, "v-yes"))) expect([403, 401], n).not.toContain(s);
  });
  it("a no keeps them shut", async () => {
    await consent(ck.doc, "v-no", "no");
    for (const [n, s] of Object.entries(await asked(ck.doc, "v-no"))) expect(s, n).toBe(403);
  });
  it("a withdrawal after a yes shuts them again; a later yes opens them", async () => {
    await consent(ck.doc, "v-w", "yes"); await consent(ck.doc, "v-w", "withdrawn");
    for (const [n, s] of Object.entries(await asked(ck.doc, "v-w"))) expect(s, n).toBe(403);
    await consent(ck.doc, "v-w", "yes");
    for (const [n, s] of Object.entries(await asked(ck.doc, "v-w"))) expect(s, n).not.toBe(403);
  });
  it("another clinic's yes means nothing to a doctor who isn't in that clinic", async () => {
    for (const [n, s] of Object.entries(await asked(ck.far, "v-yes"))) expect(s, n).toBe(403);
  });
  it("an assistant can record the answer but can never use the AI", async () => {
    expect((await consent(ck.desk, "v-desk", "yes")).status).toBe(200);
    for (const [n, s] of Object.entries(await asked(ck.desk, "v-desk"))) expect(s, n).toBe(403);
    expect((await asked(ck.doc, "v-desk")).draft).not.toBe(403); // the doctor then can
  });
});

describe("what is recorded", () => {
  it("who tapped, when, and the wording version; a guardian needs a name", async () => {
    expect((await consent(ck.doc, "v-kid", "yes", { by: "guardian" })).status).toBe(400);
    expect((await consent(ck.doc, "v-kid", "yes", { by: "guardian", guardian: "Ramesh Shah" })).status).toBe(200);
    const [r] = await rows<{ answer: string; given_by: string; guardian_name: string; wording: string; recorded_by: string }>("select answer, given_by, guardian_name, wording, recorded_by::text from public.consents where visit_id = 'v-kid'");
    expect(r).toMatchObject({ answer: "yes", given_by: "guardian", guardian_name: "Ramesh Shah", wording: CONSENT_VERSION });
    expect(r.recorded_by).toMatch(/^[0-9a-f-]{36}$/);
    expect((await rows("select 1 from public.audit where visit_id = 'v-kid' and action = 'consent_yes'")).length).toBe(1);
  });
  it("bad answers are refused", async () => {
    for (const body of [{ visit: "v", answer: "maybe" }, { visit: "", answer: "yes" }, { visit: "../x", answer: "yes" }]) expect((await call("consent", "POST", ck.doc, { body })).status).toBe(400);
  });
  it("only English wording exists; other languages show it until a native reader has checked", () => { for (const l of ["hi", "gu", "ta"]) expect(wordingFor(l)).toBe(wordingFor("en")); expect(wordingFor("en")).toContain("You can say no"); });
});

describe("a consent waiting on the device goes before the first AI call", () => {
  it("queued while offline, sent in order when the internet returns", async () => {
    let up = false; const sent: string[] = [];
    const f = async (url: string, init: RequestInit = {}) => { if (!up) throw new TypeError("offline"); const b = JSON.parse(String(init.body)); sent.push(b.answer); return (await modules["../app/api/consent/route.ts"]() as H).POST(new Request("http://localhost" + url, { ...init, headers: { host: "localhost", cookie: ck.doc, "content-type": "application/json" } })); };
    const s = new Sync(new Local("c-" + Math.random()), makeApi(f as never), 0), v = blankVisit().id;
    await s.consent({ visit: v, answer: "yes", by: "patient" }); await s.consent({ visit: v, answer: "withdrawn", by: "patient" });
    expect(await s.flushConsents()).toBe(false); expect(sent).toEqual([]);
    up = true; expect(await s.flushConsents()).toBe(true); expect(sent).toEqual(["yes", "withdrawn"]);
    expect((await rows<{ answer: string }>(`select answer from public.consents where visit_id = '${v}' order by at, id`)).map((x) => x.answer).sort()).toEqual(["withdrawn", "yes"]);
    expect(await s.flushConsents()).toBe(true); expect(sent).toHaveLength(2); // nothing is sent twice
  });
});

describe("removing a patient's data", () => {
  it("only the owner; the visits and versions go, the fact that it happened stays", async () => {
    const { POST } = (await modules["../app/api/visits/route.ts"]()) as H;
    for (const id of ["er-1", "er-2"]) await POST(new Request("http://localhost/api/visits", { method: "POST", headers: { host: "localhost", cookie: ck.doc, "content-type": "application/json" }, body: JSON.stringify({ visit: { id, at: "2027-01-04T05:00:00Z", patient: { name: "Asha Patel", phone: "9876543210" }, approvedAt: "2027-01-04T06:00:00Z" }, seen: 0 }) }));
    expect((await call("erase", "POST", ck.doc, { body: { ids: ["er-1"] } })).status).toBe(403);
    expect((await call("erase", "POST", ck.desk, { body: { ids: ["er-1"] } })).status).toBe(403);
    expect((await call("erase", "POST", ck.far, { body: { ids: ["er-1"] } })).status).toBe(403);
    expect(await rows("select 1 from public.visits where id like 'er-%'")).toHaveLength(2);
    const r = await call("erase", "POST", ck.owner, { body: { ids: ["er-1", "er-2"] } });
    expect(r.status).toBe(200); expect(await r.json()).toEqual({ erased: 2 });
    expect(await rows("select 1 from public.visits where id like 'er-%' union all select 1 from public.visit_versions where visit_id like 'er-%'")).toHaveLength(0);
    expect(await rows("select 1 from public.audit where action = 'erased'")).toHaveLength(1);
    expect((await call("erase", "POST", ck.owner, { body: { ids: [] } })).status).toBe(400);
  });
});
