// The daily spending cap, over the real routes and database, with a fake Gemini and Sarvam whose token counts the test controls.
import { createServer } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sarvamMicros, tokenMicros } from "../lib/prices";
import { closeDb } from "../lib/server/db";
import { localDb } from "./local-db.mjs";
import { mockAuth } from "./mock-auth.mjs";

const A = "a0000000-0000-4000-8000-000000000001";
const modules = import.meta.glob("../app/api/**/route.ts");
type H = Record<string, (r: Request) => Promise<Response>>;
let auth: Awaited<ReturnType<typeof mockAuth>>, db: { exec: (s: string) => Promise<unknown>; query: <T>(s: string) => Promise<{ rows: T[] }> }, stopDb: () => Promise<void>, fake: ReturnType<typeof createServer>;
const ck: Record<string, string> = {}, ids: Record<string, string> = {};
const jar = (r: Response) => r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
async function call(name: string, method: string, cookie: string, o: { body?: unknown; raw?: BodyInit; visit?: string; headers?: Record<string, string> } = {}) {
  return ((await modules[`../app/api/${name}/route.ts`]()) as H)[method](new Request(`http://localhost/api/${name}`, { method, headers: { host: "localhost", cookie, "content-type": "application/json", ...(o.visit ? { "x-visit-id": o.visit } : {}), ...o.headers }, body: o.raw ?? (o.body === undefined ? undefined : JSON.stringify(o.body)) }));
}
const rows = async <T,>(sql: string) => (await db.query<T>(sql)).rows;
// What the fake Gemini does, per model.
type Plan = { status?: number; delay?: number; prompt?: number; output?: number; thoughts?: number; text?: string };
const plan: Record<string, Plan> = {};
const FLITE = (p: number, o: number) => tokenMicros("gemini-3.5-flash-lite", p, o, new Date());
const draft = (cookie: string, visit: string, early = false) => call("draft", "POST", cookie, { body: { transcript: "fever for two days" }, visit, headers: early ? { "x-draft": "early" } : {} });

beforeAll(async () => {
  fake = createServer((req, res) => {
    let body = ""; req.on("data", (c) => (body += c)); req.on("end", async () => {
      if (req.url!.includes("speech-to-text")) { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ transcript: "namaste", language_code: "hi-IN" })); }
      const model = decodeURIComponent(req.url!.split("/").pop()!.split(":")[0]), p = plan[model] || {};
      if (p.delay) await new Promise((r) => setTimeout(r, p.delay));
      if (res.destroyed) return;
      res.writeHead(p.status || 200, { "content-type": "application/json" });
      res.end(p.status && p.status !== 200 ? JSON.stringify({ error: "x" }) : JSON.stringify({ candidates: [{ content: { parts: [{ text: p.text ?? '{"lines":[],"meds":[]}' }] } }], ...(p.prompt === undefined ? {} : { usageMetadata: { promptTokenCount: p.prompt, candidatesTokenCount: p.output ?? 0, thoughtsTokenCount: p.thoughts ?? 0 } }) }));
    });
  });
  await new Promise<void>((ok) => fake.listen(0, "127.0.0.1", ok));
  const base = `http://127.0.0.1:${(fake.address() as { port: number }).port}`;
  auth = await mockAuth(0, async (i) => { await db.exec(`insert into auth.users values ('${i}') on conflict do nothing`); });
  const s = await localDb(5493, `insert into public.clinics (id, name, daily_limit_micros) values ('${A}', 'A', 1000000);`); db = s.db as never; stopDb = s.stop;
  Object.assign(process.env, { PARCHI_MODE: "clinic", SUPABASE_URL: auth.url, SUPABASE_PUBLISHABLE_KEY: "pub", SUPABASE_SECRET_KEY: "secret", DATABASE_URL: "postgres://postgres@127.0.0.1:5493/postgres", GEMINI_API_KEY: "k", GEMINI_BASE_URL: `${base}/models`, SARVAM_API_KEY: "k", SARVAM_BASE_URL: `${base}/speech-to-text`, GEMINI_MODEL_ORDER: "gemini-3.5-flash-lite", GEMINI_HEDGE_MS: "100" });
  delete process.env.GROQ_API_KEY;
  for (const [k, role] of [["doc", "doctor"], ["doc2", "doctor"], ["owner", "owner"], ["desk", "assistant"]]) {
    const id = auth.add(`${k}@c.test`, "pw pw pw pw pw"); ids[k] = id; await db.exec(`insert into auth.users values ('${id}') on conflict do nothing; insert into public.staff (user_id, clinic_id, role, name) values ('${id}', '${A}', '${role}', '${k}');`);
    ck[k] = jar(await call("auth/sign-in", "POST", "", { body: { email: `${k}@c.test`, password: "pw pw pw pw pw" } }));
  }
  for (const [who, v] of [["doc", "vd"], ["doc2", "vd2"], ["owner", "vo"]]) await call("consent", "POST", ck[who], { body: { visit: v, answer: "yes" } });
});
afterAll(async () => { await closeDb(); await stopDb(); await auth.stop(); await new Promise((r) => fake.close(r)); });
beforeEach(async () => { for (const k of Object.keys(plan)) delete plan[k]; await db.exec("delete from public.spending; update public.app_limit set daily_micros = 25000000; update public.clinics set daily_limit_micros = 1000000"); });

describe("each doctor's daily limit", () => {
  it("extras stop at 80%, the words and slip of a visit in progress may run to 120%, and the doctor is told", async () => {
    const cost = 400_000; plan["gemini-3.5-flash-lite"] = { prompt: 400_000, output: 112_000 }; expect(FLITE(400_000, 112_000)).toBe(cost);
    const a = await draft(ck.doc, "vd", true); expect(a.status).toBe(200); expect(Number(a.headers.get("x-ai-used"))).toBeCloseTo(0.4, 3);
    const b = await draft(ck.doc, "vd", true); expect(b.status).toBe(200); expect(Number(b.headers.get("x-ai-used"))).toBeCloseTo(0.8, 3); // the page shows "80% of today's AI limit is used"
    const c = await draft(ck.doc, "vd", true); expect(c.status).toBe(429); expect(await c.json()).toEqual({ error: "daily_limit" });
    expect((await call("papers", "POST", ck.doc, { raw: new Uint8Array([0xff, 0xd8, 0xff, ...new Array(600).fill(1)]), visit: "vd" })).status).toBe(429); // photos are an extra too
    const d = await draft(ck.doc, "vd", false); expect(d.status).toBe(200); expect(Number(d.headers.get("x-ai-used"))).toBeCloseTo(1.2, 3);
    expect((await draft(ck.doc, "vd", false)).status).toBe(429); // even the urgent ones stop at 120%
    expect((await call("check", "POST", ck.doc, { body: { transcript: "x", note: "y" }, visit: "vd" })).status).toBe(429);
    expect((await draft(ck.doc2, "vd2", true)).status).toBe(200); // one doctor's limit doesn't stop another
  });
  it("the page can ask how much is used, and the owner sees every doctor and can change the limit", async () => {
    plan["gemini-3.5-flash-lite"] = { prompt: 400_000, output: 112_000 }; await draft(ck.doc, "vd");
    expect((await (await call("usage", "GET", ck.doc)).json()).used).toBeCloseTo(0.4, 3);
    const s = await (await call("spend", "GET", ck.owner)).json();
    expect(s.limit).toBe(1); expect(s.doctors.find((d: { name: string }) => d.name === "doc")).toMatchObject({ today: 0.4, month: 0.4 }); expect(s.doctors.find((d: { name: string }) => d.name === "doc2").today).toBe(0);
    expect((await call("spend", "PUT", ck.owner, { body: { dailyUsd: 2 } })).status).toBe(200);
    expect((await (await call("usage", "GET", ck.doc)).json()).used).toBeCloseTo(0.2, 3); // the same spend is now half of the limit
    for (const bad of [0, 51, "x", null]) expect((await call("spend", "PUT", ck.owner, { body: { dailyUsd: bad } })).status).toBe(400);
    expect((await call("spend", "GET", ck.doc)).status).toBe(403); expect((await call("spend", "PUT", ck.doc, { body: { dailyUsd: 40 } })).status).toBe(403);
  });
  it("yesterday in India doesn't count, today does", async () => {
    await db.exec(`insert into public.spending (clinic_id, user_id, day, kind, held_micros, cost_micros) values ('${A}', '${ids.doc}', (now() at time zone 'Asia/Kolkata')::date - 1, 'draft', 5000000, 5000000)`);
    expect((await draft(ck.doc, "vd")).status).toBe(200);
    await db.exec(`insert into public.spending (clinic_id, user_id, day, kind, held_micros, cost_micros) values ('${A}', '${ids.doc}', (now() at time zone 'Asia/Kolkata')::date, 'draft', 1300000, 1300000)`);
    expect((await draft(ck.doc, "vd")).status).toBe(429);
    expect((await (await call("spend", "GET", ck.owner)).json()).doctors.find((d: { name: string }) => d.name === "doc").today).toBeCloseTo(1.3, 1);
  });
});

describe("the whole app's limit", () => {
  it("stops everyone, whatever each doctor has left", async () => {
    plan["gemini-3.5-flash-lite"] = { prompt: 400_000, output: 112_000 }; await draft(ck.doc, "vd");
    await db.exec("update public.app_limit set daily_micros = 500000"); // extras stop at 80% of this, which is 400,000
    expect((await draft(ck.doc2, "vd2", true)).status).toBe(429);
    expect((await draft(ck.doc2, "vd2", false)).status).toBe(200); // a visit in progress may go to 120%
  });
});

describe("a call that fails, and one that costs but returns nothing useful", () => {
  it("a refusal from the AI costs nothing, and the hold is released", async () => {
    plan["gemini-3.5-flash-lite"] = { status: 500 };
    const r = await draft(ck.doc, "vd"); expect(r.status).toBe(502);
    expect(await rows("select cost_micros::int c, held_micros::int h from public.spending")).toEqual([{ c: 0, h: expect.any(Number) }]);
    expect((await (await call("usage", "GET", ck.doc)).json()).used).toBe(0);
  });
  it("an answer that can't be read still cost what it used", async () => {
    plan["gemini-3.5-flash-lite"] = { prompt: 1000, output: 200, text: "not json at all" };
    expect((await draft(ck.doc, "vd")).status).toBe(502);
    const [r] = await rows<{ c: number }>("select cost_micros::int c from public.spending"); expect(r.c).toBeGreaterThan(0);
  });
  it("a call to a model that isn't in the price list is charged at the dearest price", async () => {
    process.env.GEMINI_MODEL_ORDER = "gemini-9-ultra"; plan["gemini-9-ultra"] = { prompt: 1000, output: 1000 };
    try { expect((await draft(ck.doc, "vd")).status).toBe(200); } finally { process.env.GEMINI_MODEL_ORDER = "gemini-3.5-flash-lite"; }
    const [r] = await rows<{ c: number; m: string }>("select cost_micros::int c, model m from public.spending");
    expect(r).toEqual({ c: tokenMicros("gemini-9-ultra", 1000, 1000), m: "gemini-9-ultra" }); expect(r.c).toBeGreaterThan(FLITE(1000, 1000));
  });
});

describe("two models racing", () => {
  it("both are counted: the winner by its numbers, the one stopped by an estimate", async () => {
    process.env.GEMINI_MODEL_ORDER = "gemini-3.6-flash,gemini-3.5-flash-lite";
    plan["gemini-3.6-flash"] = { delay: 1500, prompt: 5000, output: 100 }; plan["gemini-3.5-flash-lite"] = { prompt: 2000, output: 300, thoughts: 200 };
    try { expect((await draft(ck.doc, "vd")).status).toBe(200); } finally { process.env.GEMINI_MODEL_ORDER = "gemini-3.5-flash-lite"; }
    const [r] = await rows<{ c: number; m: string }>("select cost_micros::int c, model m from public.spending");
    const winner = FLITE(2000, 300 + 200); expect(r.c).toBeGreaterThan(winner); // the loser added to it
    expect(r.m.split("+").sort()).toEqual(["gemini-3.5-flash-lite", "gemini-3.6-flash"]);
  });
});

describe("speech is charged by the second", () => {
  it("Sarvam: the audio's length at ₹30 an hour", async () => {
    const wav = new Uint8Array(44 + 32000 * 10); // ten seconds
    const r = await call("transcribe", "POST", ck.doc, { raw: wav, visit: "vd", headers: { "content-type": "audio/wav" } });
    expect(r.status).toBe(200); expect((await r.json()).text).toBe("namaste");
    const [s] = await rows<{ c: number; m: string }>("select cost_micros::int c, model m from public.spending"); expect(s).toEqual({ c: sarvamMicros(10), m: "saaras:v4" });
  });
});

describe("demo mode keeps its own small limit and holds no money", () => {
  it("runs with no database", async () => {
    const saved = { ...process.env }; for (const k of ["PARCHI_MODE", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "DATABASE_URL"]) delete process.env[k];
    plan["gemini-3.5-flash-lite"] = { prompt: 10, output: 10 };
    try { const r = await call("draft", "POST", "", { body: { transcript: "fever" } }); expect(r.status).toBe(200); expect(r.headers.get("x-ai-used")).toBeNull(); }
    finally { Object.assign(process.env, saved); }
    expect(await rows("select 1 from public.spending")).toHaveLength(0);
  });
});
