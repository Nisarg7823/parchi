// Login, over the real routes, a real database connection and a stand-in for Supabase sign-in.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { closeDb } from "../lib/server/db";
import { localDb } from "./local-db.mjs";
import { mockAuth } from "./mock-auth.mjs";

const C = "a0000000-0000-4000-8000-000000000001";
let stopDb: () => Promise<void>, db: { exec: (s: string) => Promise<unknown> }, auth: Awaited<ReturnType<typeof mockAuth>>;
const ids: Record<string, string> = {};
const base = "http://localhost:3000";
const req = (path: string, init: { method?: string; body?: unknown; cookie?: string; origin?: string } = {}) =>
  new Request(base + path, { method: init.method || "GET", headers: { host: "localhost:3000", "content-type": "application/json", ...(init.cookie ? { cookie: init.cookie } : {}), ...(init.origin ? { origin: init.origin } : {}) }, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
const jar = (res: Response) => res.headers.getSetCookie().map((c) => c.split(";")[0]).filter((c) => !/=$/.test(c)).join("; ");
const modules = import.meta.glob("../app/api/**/route.ts");
async function route(name: string) { return (await modules[`../app/api/${name}/route.ts`]()) as Record<"GET" | "POST" | "PATCH", (r: Request) => Promise<Response>>; }
async function signIn(email: string, password: string, origin?: string) { const { POST } = await route("auth/sign-in"); return POST(req("/api/auth/sign-in", { method: "POST", body: { email, password }, origin })); }
async function cookieFor(email: string, password = "correct horse") { const r = await signIn(email, password); expect(r.status, `${email} signs in`).toBe(200); return jar(r); }

beforeAll(async () => {
  // Supabase puts a new person into its own users table; the stand-in does the same for the test database.
  auth = await mockAuth(0, async (id) => { await db.exec(`insert into auth.users values ('${id}')`); });
  const started = await localDb(5497, `insert into public.clinics (id, name) values ('${C}', 'A');`);
  stopDb = started.stop; db = started.db as never;
  Object.assign(process.env, { PARCHI_MODE: "clinic", SUPABASE_URL: auth.url, SUPABASE_PUBLISHABLE_KEY: "pub", SUPABASE_SECRET_KEY: "secret", DATABASE_URL: "postgres://postgres@127.0.0.1:5497/postgres" });
  for (const [k, role, meta] of [["owner", "owner", {}], ["doctor", "doctor", {}], ["helper", "assistant", {}], ["fresh", "doctor", { must_change: true }]] as const) {
    ids[k] = auth.add(`${k}@clinic.test`, "correct horse", meta);
    await db.exec(`insert into auth.users values ('${ids[k]}'); insert into public.staff (user_id, clinic_id, role, name) values ('${ids[k]}', '${C}', '${role}', '${k}');`);
  }
});
afterAll(async () => { await closeDb(); await stopDb(); await auth.stop(); });

describe("signing in", () => {
  it("a wrong password and a wrong email get the same answer", async () => {
    const a = await signIn("doctor@clinic.test", "nope"), b = await signIn("nobody@clinic.test", "nope");
    expect([a.status, b.status]).toEqual([401, 401]);
    expect(await a.json()).toEqual(await b.json());
  });
  it("the right password signs in; the cookie is httpOnly and lax, and the browser sees no token", async () => {
    const r = await signIn("doctor@clinic.test", "correct horse");
    expect(r.status).toBe(200);
    const cookies = r.headers.getSetCookie(); expect(cookies.length).toBeGreaterThan(0);
    for (const c of cookies) { expect(c).toMatch(/HttpOnly/i); expect(c).toMatch(/SameSite=Lax/i); expect(c).not.toMatch(/Secure/i); } // localhost is not https
    expect(JSON.stringify(await r.json())).not.toMatch(/token|jwt/i);
  });
  it("the cookie opens /api/me, and no cookie doesn't", async () => {
    const { GET } = await route("me");
    const ok = await GET(req("/api/me", { cookie: await cookieFor("doctor@clinic.test") }));
    expect(await ok.json()).toMatchObject({ mode: "clinic", me: { id: ids.doctor, clinic: C, role: "doctor", name: "doctor", mustChange: false } });
    expect((await GET(req("/api/me"))).status).toBe(401);
  });
  it("another site can't ask for a sign-in", async () => { expect((await signIn("doctor@clinic.test", "correct horse", "https://evil.example")).status).toBe(403); });
  it("the ninth try is refused, even with the right password", async () => {
    for (let i = 0; i < 8; i++) expect((await signIn("tries@clinic.test", "wrong")).status).toBe(401);
    auth.add("tries@clinic.test", "right"); // the account exists, but the door is shut for 15 minutes
    expect((await signIn("tries@clinic.test", "right")).status).toBe(429);
  });
});

describe("being removed, and who may do what", () => {
  it("a removed doctor loses access on the next request, without signing out", async () => {
    const { GET } = await route("me"), cookie = await cookieFor("doctor@clinic.test");
    expect((await GET(req("/api/me", { cookie }))).status).toBe(200);
    await db.exec(`update public.staff set active = false where user_id = '${ids.doctor}'`);
    expect((await GET(req("/api/me", { cookie }))).status).toBe(401);
    expect((await (await route("draft")).POST(req("/api/draft", { method: "POST", body: { transcript: "x" }, cookie }))).status).toBe(401);
    expect((await signIn("doctor@clinic.test", "correct horse")).status).toBe(401); // and can't come back in
    await db.exec(`update public.staff set active = true where user_id = '${ids.doctor}'`);
  });
  it("an assistant is refused by every route that is for doctors", async () => {
    const cookie = await cookieFor("helper@clinic.test");
    for (const n of ["draft", "check", "translate", "papers", "transcribe", "staff"]) {
      const r = await (await route(n)).POST(req(`/api/${n}`, { method: "POST", body: { transcript: "x" }, cookie }));
      expect(r.status, n).toBe(403);
    }
    expect((await (await route("staff")).GET(req("/api/staff", { cookie }))).status).toBe(403);
  });
  it("a doctor can't manage staff either; only the owner can", async () => {
    const cookie = await cookieFor("doctor@clinic.test");
    expect((await (await route("staff")).GET(req("/api/staff", { cookie }))).status).toBe(403);
    expect((await (await route("staff")).GET(req("/api/staff", { cookie: await cookieFor("owner@clinic.test") }))).status).toBe(200);
  });
  it("a person set up by the owner must choose a new password before anything else", async () => {
    const cookie = await cookieFor("fresh@clinic.test");
    expect((await (await route("draft")).POST(req("/api/draft", { method: "POST", body: { transcript: "x" }, cookie }))).status).toBe(403);
    const pw = (await route("auth/password")).POST;
    expect((await pw(req("/api/auth/password", { method: "POST", body: { password: "short" }, cookie }))).status).toBe(400);
    const done = await pw(req("/api/auth/password", { method: "POST", body: { password: "a much longer one" }, cookie }));
    expect(done.status).toBe(200);
    const next = jar(done) || cookie;
    expect(((await (await route("me")).GET(req("/api/me", { cookie: next }))).status)).toBe(200);
    expect((await signIn("fresh@clinic.test", "a much longer one")).status).toBe(200);
    const me = await (await (await route("me")).GET(req("/api/me", { cookie: await cookieFor("fresh@clinic.test", "a much longer one") }))).json();
    expect(me.me.mustChange).toBe(false);
  });
});

describe("staff", () => {
  it("the owner adds a person, sees a one-time password, resets it, and removes them; not themself", async () => {
    const { GET, POST, PATCH } = await route("staff"), cookie = await cookieFor("owner@clinic.test");
    const added = await POST(req("/api/staff", { method: "POST", cookie, body: { name: "Dr. New", email: "new@clinic.test", role: "doctor" } }));
    expect(added.status).toBe(200); const { id, password } = await added.json();
    expect(password).toHaveLength(16);
    expect((await POST(req("/api/staff", { method: "POST", cookie, body: { name: "Dr. New", email: "new@clinic.test", role: "doctor" } }))).status).toBe(409);
    expect((await POST(req("/api/staff", { method: "POST", cookie, body: { name: "x", email: "not an email", role: "doctor" } }))).status).toBe(400);
    expect((await POST(req("/api/staff", { method: "POST", cookie, body: { name: "x", email: "a@b.test", role: "owner" } }))).status).toBe(400);
    expect((await signIn("new@clinic.test", password)).status).toBe(200);
    const reset = await (await PATCH(req("/api/staff", { method: "PATCH", cookie, body: { id, action: "reset" } }))).json();
    expect(reset.password).not.toBe(password);
    expect((await signIn("new@clinic.test", password)).status).toBe(401);
    expect((await PATCH(req("/api/staff", { method: "PATCH", cookie, body: { id: ids.owner, action: "remove" } }))).status).toBe(400);
    expect((await PATCH(req("/api/staff", { method: "PATCH", cookie, body: { id, action: "remove" } }))).status).toBe(200);
    expect((await signIn("new@clinic.test", reset.password)).status).toBe(401);
    const list = await (await GET(req("/api/staff", { cookie }))).json();
    expect(list.staff.find((s: { id: string }) => s.id === id)).toMatchObject({ active: false });
    expect(JSON.stringify(list)).not.toMatch(/password/i);
  });
  it("a person from another clinic can't be reached by id", async () => {
    await db.exec(`insert into public.clinics (id, name) values ('b0000000-0000-4000-8000-000000000001', 'B')`);
    const other = auth.add("far@away.test", "pw pw pw pw pw"); await db.exec(`insert into auth.users values ('${other}'); insert into public.staff (user_id, clinic_id, role, name) values ('${other}', 'b0000000-0000-4000-8000-000000000001', 'doctor', 'F');`);
    const { PATCH } = await route("staff"), cookie = await cookieFor("owner@clinic.test");
    expect((await PATCH(req("/api/staff", { method: "PATCH", cookie, body: { id: other, action: "remove" } }))).status).toBe(404);
  });
});

describe("clinic mode never falls back to demo", () => {
  const routes = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? routes(p) : f === "route.ts" ? [p] : []; });
  const all = routes("app/api"), open = ["auth/sign-in", "auth/sign-out", "auth/showcase", "auth/sign-up", "health", "report"];
  it("every API route starts with the gate (or is sign-in, sign-out, health or report)", () => {
    expect(all.length).toBeGreaterThan(8);
    for (const f of all) { if (open.some((o) => f.includes(`api/${o}/`))) continue; expect(readFileSync(f, "utf8"), f).toMatch(/gate\(|whoAmI\(/); }
  });
  for (const key of ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "DATABASE_URL"]) {
    it(`with ${key} missing, every route answers 503`, async () => {
      const saved = process.env[key]; delete process.env[key];
      try {
        for (const f of all) {
          const name = f.replace(/^app\/api\//, "").replace(/\/route\.ts$/, ""); if (name === "health" || name === "report") continue; // open on purpose: health reports, report only accepts allow-listed crash fields
          const m = await route(name); const fn = m.POST || m.GET;
          expect((await fn(req(`/api/${name}`, { method: "POST", body: { transcript: "x" } }))).status, name).toBe(503);
        }
      } finally { process.env[key] = saved; }
    });
  }
  it("the health route says which settings are set, never their values", async () => {
    const body = await (await (await route("health")).GET(req("/api/health"))).json();
    expect(body).toMatchObject({ mode: "clinic", settings: { SUPABASE_URL: true, SUPABASE_PUBLISHABLE_KEY: true, SUPABASE_SECRET_KEY: true, DATABASE_URL: true } });
    expect(JSON.stringify(body)).not.toContain("secret"); expect(JSON.stringify(body)).not.toContain("127.0.0.1");
  });
});

describe("demo mode still works with no settings", () => {
  it("the AI routes answer as before and /api/me says demo", async () => {
    const saved = { ...process.env }; for (const k of ["PARCHI_MODE", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "DATABASE_URL", "GEMINI_API_KEY", "GROQ_API_KEY"]) delete process.env[k];
    try {
      expect(await (await (await route("me")).GET(req("/api/me"))).json()).toEqual({ mode: "demo" });
      const r = await (await route("draft")).POST(req("/api/draft", { method: "POST", body: { transcript: "fever" } }));
      expect(r.status).toBe(503); expect(await r.json()).toEqual({ error: "no_key" }); // no AI key, so it gets as far as asking the AI
      expect((await signIn("a@b.test", "x")).status).toBe(404);
    } finally { Object.assign(process.env, saved); }
  });
});
