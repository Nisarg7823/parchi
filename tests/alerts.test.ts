// An alert says what broke and where, never what a patient said. Errors full of patient details go through every path; none of it may come out.
import { createServer } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { __reset, clean, report } from "../lib/report";
import { closeDb } from "../lib/server/db";
import { failFrom, AiError } from "../lib/llm";
import { localDb } from "./local-db.mjs";
import { mockAuth } from "./mock-auth.mjs";

const SECRET = "Asha Patel 9876543210", A = "a0000000-0000-4000-8000-000000000001";
const modules = import.meta.glob("../app/api/**/route.ts");
type H = Record<string, (r: Request) => Promise<Response>>;
const sent: string[] = [];
let hook: ReturnType<typeof createServer>, fake: ReturnType<typeof createServer>, auth: Awaited<ReturnType<typeof mockAuth>>, db: { exec: (s: string) => Promise<unknown> }, stopDb: () => Promise<void>;
let doc = "", fakeBase = "", dbUrl = "";
const jar = (r: Response) => r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const call = async (name: string, method: string, cookie = "", o: { body?: unknown; raw?: BodyInit; headers?: Record<string, string> } = {}) =>
  ((await modules[`../app/api/${name}/route.ts`]()) as H)[method](new Request(`http://localhost/api/${name}`, { method, headers: { host: "localhost", cookie, "content-type": "application/json", ...o.headers }, body: o.raw ?? (o.body === undefined ? undefined : JSON.stringify(o.body)) }));
const settle = () => new Promise((r) => setTimeout(r, 80));
const mode = (clinic: boolean) => { if (clinic) Object.assign(process.env, { PARCHI_MODE: "clinic", SUPABASE_URL: auth.url, SUPABASE_PUBLISHABLE_KEY: "pub", SUPABASE_SECRET_KEY: "secret", DATABASE_URL: dbUrl }); else for (const k of ["PARCHI_MODE", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "DATABASE_URL"]) delete process.env[k]; };

beforeAll(async () => {
  hook = createServer((req, res) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => { sent.push(b); res.writeHead(204); res.end(); }); });
  await new Promise<void>((ok) => hook.listen(0, "127.0.0.1", ok));
  fake = createServer((req, res) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => { res.writeHead(500, { "content-type": "application/json" }); res.end(JSON.stringify({ error: `Unexpected token in JSON: ${SECRET}` })); }); });
  await new Promise<void>((ok) => fake.listen(0, "127.0.0.1", ok)); fakeBase = `http://127.0.0.1:${(fake.address() as { port: number }).port}`;
  auth = await mockAuth(0, async (i) => { await db.exec(`insert into auth.users values ('${i}') on conflict do nothing`); });
  const s = await localDb(5492, `insert into public.clinics (id, name) values ('${A}', 'A');`); db = s.db as never; stopDb = s.stop; dbUrl = "postgres://postgres@127.0.0.1:5492/postgres";
  Object.assign(process.env, { ALERT_WEBHOOK_URL: `http://127.0.0.1:${(hook.address() as { port: number }).port}/hook`, GEMINI_API_KEY: "k", GEMINI_BASE_URL: `${fakeBase}/models`, SARVAM_API_KEY: "k", SARVAM_BASE_URL: `${fakeBase}/speech-to-text`, GEMINI_MODEL_ORDER: "gemini-3.5-flash-lite" });
  delete process.env.GROQ_API_KEY;
  mode(true);
  const id = auth.add("doc@c.test", "pw pw pw pw pw"); await db.exec(`insert into auth.users values ('${id}') on conflict do nothing; insert into public.staff (user_id, clinic_id, role, name) values ('${id}', '${A}', 'doctor', 'doc');`);
  doc = jar(await call("auth/sign-in", "POST", "", { body: { email: "doc@c.test", password: "pw pw pw pw pw" } }));
  await call("consent", "POST", doc, { body: { visit: "v1", answer: "yes" } });
});
afterAll(async () => { await closeDb(); await stopDb(); await auth.stop(); hook.close(); fake.close(); });
beforeEach(() => { sent.length = 0; __reset(); mode(true); });
const all = () => sent.join("\n");
const clean_ = () => { expect(all()).not.toMatch(/Asha|Patel|9876543210|Unexpected token|postgres|SECRETPASS|[0-9a-f]{8}-[0-9a-f]{4}-|\?|v1/i); };

describe("what may leave", () => {
  it("only allow-listed, well-formed fields; everything else is dropped", () => {
    expect(clean({ code: "ai_failed", route: "draft", service: "gemini", model: "gemini-3.6-flash", status: 500, ms: 1200, message: SECRET, visit: "abc", user: A, url: "http://x/?name=Asha", stack: "at x" })).toEqual({ code: "ai_failed", route: "draft", service: "gemini", model: "gemini-3.6-flash", status: 500, ms: 1200 });
    expect(clean({ code: "x", file: "_next/static/chunks/a.js?name=Asha", line: 3 })).toEqual({ code: "x", line: 3 }); // a path with a query is dropped
    expect(clean({ code: "x", file: "https://evil.example/a.js" })).toEqual({ code: "x" });
    expect(clean({ code: "x", route: SECRET, service: "a b", model: SECRET, status: "500", browser: SECRET })).toEqual({ code: "x" });
    expect(clean({ code: "Has Spaces " + SECRET })).toBeNull(); expect(clean({ route: "draft" })).toBeNull(); expect(clean(null)).toBeNull();
  });
});

describe("through every path", () => {
  it("every AI model failing, with a reply that quotes the patient", async () => {
    mode(false); const r = await call("draft", "POST", "", { body: { transcript: SECRET } }); expect(r.status).toBe(502); await settle();
    expect(sent).toHaveLength(1); expect(all()).toMatch(/ai_failed route=draft service=gemini model=gemini-3.5-flash-lite status=500/); expect(all()).toMatch(/ at lib\/llm\.ts:\d+/); clean_();
  });
  it("speech failing", async () => {
    mode(false); const r = await call("transcribe", "POST", "", { raw: new Uint8Array(2000), headers: { "content-type": "audio/wav" } }); expect(r.status).toBe(502); await settle();
    expect(all()).toContain("speech_failed route=transcribe"); clean_();
  });
  it("a surprise error whose message and stack hold the patient's words", async () => {
    const e = new SyntaxError(`Unexpected token ${SECRET}`); failFrom(e, "check"); failFrom(new AiError("failed", SECRET), "papers"); await settle();
    expect(all()).toContain("route_crashed route=check"); expect(all()).toContain("ai_failed route=papers"); clean_();
  });
  it("the database unreachable, with a password in its address", async () => {
    await closeDb(); process.env.DATABASE_URL = "postgres://u:SECRETPASS@127.0.0.1:1/x";
    try {
      const r = await call("me", "GET", doc); expect([503, 401]).toContain(r.status);
      const h = await call("health", "GET", "", {}); expect(h.status).toBe(200);
      const deep = await ((await modules["../app/api/health/route.ts"]()) as H).GET(new Request("http://localhost/api/health?deep=1")); expect(deep.status).toBe(503); expect(await deep.json()).toMatchObject({ db: false });
      await settle(); expect(all()).toContain("db_unreachable"); expect(sent).toHaveLength(1); // grouped
    } finally { await closeDb(); process.env.DATABASE_URL = dbUrl; }
    clean_();
  });
  it("the deep health check says yes when the database answers, and shows no values", async () => {
    const deep = await ((await modules["../app/api/health/route.ts"]()) as H).GET(new Request("http://localhost/api/health?deep=1")); expect(deep.status).toBe(200);
    const j = await deep.json(); expect(j.db).toBe(true); expect(JSON.stringify(j)).not.toMatch(/127\.0\.0\.1|postgres/);
  });
  it("a save refused for a reason nobody planned, with the patient's words in the database's complaint", async () => {
    const r = await call("visits", "POST", doc, { body: { visit: { id: "v-bad", at: "2027-01-04T05:00:00Z", approvedAt: SECRET, patient: { name: "x" } }, seen: 0 } });
    expect(r.status).toBe(400); expect(await r.json()).toEqual({ error: "refused" }); await settle();
    expect(all()).toContain("save_refused route=visits"); clean_();
  });
  it("80% of the whole app's daily limit", async () => {
    await db.exec(`update public.app_limit set daily_micros = 1000000; delete from public.spending; insert into public.spending (clinic_id, user_id, kind, held_micros, cost_micros) select clinic_id, user_id, 'draft', 900000, 900000 from public.staff limit 1`); // 90% of the app's limit already gone; a visit in progress may still run
    try { const r = await call("draft", "POST", doc, { body: { transcript: SECRET }, headers: { "x-visit-id": "v1" } }); expect([200, 502]).toContain(r.status); await settle(); }
    finally { await db.exec("update public.app_limit set daily_micros = 25000000"); }
    expect(all()).toContain("app_limit_80"); clean_();
  });
});

describe("the browser", () => {
  const post = (body: unknown, h: Record<string, string> = {}) => call("report", "POST", "", { body, headers: { "user-agent": "Mozilla/5.0 Chrome/130 Safari/537", ...h } });
  it("drops every field it doesn't know, and a crash can only be a crash", async () => {
    const r = await post({ code: "ai_failed", message: SECRET, url: `http://x/?name=Asha`, visit: "v1", user: A, file: "_next/static/chunks/app.js?name=Asha", line: 12, route: "draft", status: 500, extra: { a: 1 } }); expect(r.status).toBe(200); await settle();
    expect(sent).toHaveLength(1); expect(all()).toMatch(/browser_crash browser=Chrome/); expect(all()).not.toContain("route="); expect(all()).not.toContain("ai_failed"); clean_();
  });
  it("a file and line in our own build are kept", async () => {
    await post({ file: "_next/static/chunks/app-1a2b.js", line: 41 }); await settle(); expect(all()).toContain("at _next/static/chunks/app-1a2b.js:41");
  });
  it("refuses another site, a huge body, and nonsense", async () => {
    expect((await post({ line: 1 }, { origin: "https://evil.example" })).status).toBe(403);
    expect((await call("report", "POST", "", { raw: "x".repeat(3000) })).status).toBe(413);
    expect((await call("report", "POST", "", { raw: "not json" })).status).toBe(400);
    await settle(); expect(sent).toHaveLength(0);
  });
});

describe("grouping", () => {
  it("one message per code per 15 minutes, with a count; another code is its own message", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2027-01-04T10:00:00Z"));
      for (let i = 0; i < 5; i++) await report({ code: "ai_failed", route: "draft" });
      await report({ code: "db_unreachable" });
      expect(sent).toHaveLength(2); expect(sent[0]).toContain("ai_failed route=draft"); expect(sent[0]).not.toContain("times");
      vi.setSystemTime(new Date("2027-01-04T10:14:00Z")); await report({ code: "ai_failed" }); expect(sent).toHaveLength(2);
      vi.setSystemTime(new Date("2027-01-04T10:16:00Z")); await report({ code: "ai_failed", route: "draft" });
      expect(sent).toHaveLength(3); expect(sent[2]).toContain("(6 times in 15 minutes)"); // the first was sent; five were held back (four at 10:00, one at 10:14); this is the sixth
    } finally { vi.useRealTimers(); }
  });
  it("with no webhook set it does nothing, and an unreachable one never throws", async () => {
    const url = process.env.ALERT_WEBHOOK_URL; delete process.env.ALERT_WEBHOOK_URL; await report({ code: "x_y" }); expect(sent).toHaveLength(0);
    process.env.ALERT_WEBHOOK_URL = "http://127.0.0.1:1/none"; await expect(report({ code: "x_z" })).resolves.toBeUndefined(); process.env.ALERT_WEBHOOK_URL = url;
  });
});
