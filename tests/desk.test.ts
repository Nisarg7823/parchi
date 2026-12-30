// The front desk: the assistant's list, calling a patient in, who may see what, and the shared reading limits. Over the real routes and database.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { runChecks } from "../lib/checks";
import { bpOdd, oddReading, pulseOdd, readingOf, spo2Odd, tempOdd } from "../lib/readings";
import { asPerson, closeDb } from "../lib/server/db";
import { blankVisit, type Line } from "../lib/types";
import { localDb } from "./local-db.mjs";
import { mockAuth } from "./mock-auth.mjs";

const A = "a0000000-0000-4000-8000-000000000001", B = "b0000000-0000-4000-8000-000000000001";
const modules = import.meta.glob("../app/api/**/route.ts");
type H = Record<string, (r: Request) => Promise<Response>>;
let auth: Awaited<ReturnType<typeof mockAuth>>, db: { exec: (s: string) => Promise<unknown>; query: <T>(s: string) => Promise<{ rows: T[] }> }, stopDb: () => Promise<void>;
const ck: Record<string, string> = {}, ids: Record<string, string> = {};
const jar = (r: Response) => r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const call = async (name: string, method: string, cookie: string, body?: unknown, search = "") =>
  ((await modules[`../app/api/${name}/route.ts`]()) as H)[method](new Request(`http://localhost/api/${name}${search}`, { method, headers: { host: "localhost", cookie, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }));
const rows = async <T,>(sql: string) => (await db.query<T>(sql)).rows;
let n = 0; const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const form = (o: Record<string, unknown> = {}) => ({ id: uuid(), visit: uuid(), patient: { name: "Ramesh Shah", age: "54", sex: "M", phone: "9876543210", weight: "70", allergy: "Penicillin" }, readings: { bp: "150/90", pulse: "88", temp: "99", spo2: "98", sugar: "140" }, doctor: "", ...o });

beforeAll(async () => {
  auth = await mockAuth(0, async (i) => { await db.exec(`insert into auth.users values ('${i}') on conflict do nothing`); });
  const s = await localDb(5491, `insert into public.clinics (id, name) values ('${A}', 'A'), ('${B}', 'B');`); db = s.db as never; stopDb = s.stop;
  Object.assign(process.env, { PARCHI_MODE: "clinic", SUPABASE_URL: auth.url, SUPABASE_PUBLISHABLE_KEY: "pub", SUPABASE_SECRET_KEY: "secret", DATABASE_URL: "postgres://postgres@127.0.0.1:5491/postgres" });
  for (const [k, role, clinic] of [["docA", "doctor", A], ["docB", "doctor", A], ["desk", "assistant", A], ["desk2", "assistant", A], ["far", "assistant", B]]) {
    const id = auth.add(`${k}@c.test`, "pw pw pw pw pw"); ids[k] = id; await db.exec(`insert into auth.users values ('${id}') on conflict do nothing; insert into public.staff (user_id, clinic_id, role, name) values ('${id}', '${clinic}', '${role}', '${k}');`);
    ck[k] = jar(await call("auth/sign-in", "POST", "", { email: `${k}@c.test`, password: "pw pw pw pw pw" }));
  }
});
afterAll(async () => { await closeDb(); await stopDb(); await auth.stop(); });
beforeEach(async () => { await db.exec("delete from public.waiting"); });

describe("the same limits as the slip's checks", () => {
  it("every limit, at its edges", () => {
    expect([bpOdd(260, 100), bpOdd(261, 100), bpOdd(60, 40), bpOdd(59, 40), bpOdd(200, 160), bpOdd(200, 161), bpOdd(200, 30), bpOdd(200, 29), bpOdd(80, 80)]).toEqual([false, true, false, true, false, true, false, true, true]);
    expect([tempOdd(34), tempOdd(43), tempOdd(44), tempOdd(93), tempOdd(109), tempOdd(110), tempOdd(60)]).toEqual([false, false, true, false, false, true, true]);
    expect([spo2Odd(100), spo2Odd(101), spo2Odd(50), spo2Odd(49)]).toEqual([false, true, false, true]);
    expect([pulseOdd(25), pulseOdd(24), pulseOdd(230), pulseOdd(231)]).toEqual([false, true, false, true]);
    expect(oddReading("bp", "300/20")).toBe(true); expect(oddReading("bp", "120/80")).toBe(false); expect(oddReading("sugar", "9999")).toBe(false);
  });
  it("a reading the slip calls wrong, the desk calls wrong too", () => {
    for (const [k, v, text] of [["bp", "300/20", "BP 300/20"], ["temp", "50", "Temp 50"], ["spo2", "30", "SpO2 30"], ["pulse", "300", "Pulse 300"]] as const) {
      const line: Line = { id: "x", section: "vital", text, quote: "", status: "present", source: "typed" };
      expect(runChecks({ ...blankVisit(), lines: [line] }).some((f) => f.id.includes("range:")), text).toBe(oddReading(k, v));
    }
  });
  it("reads a line back into a kind and value", () => { expect(readingOf("BP 150/90")).toEqual({ kind: "bp", value: "150/90" }); expect(readingOf("SpO2 98")).toEqual({ kind: "spo2", value: "98" }); expect(readingOf("Temp 101.5")).toEqual({ kind: "temp", value: "101.5" }); expect(readingOf("Cough")).toBeNull(); });
});

describe("desk readings on the slip", () => {
  const desk = (text: string, id = "desk-bp"): Line => ({ id, section: "vital", text, quote: "", status: "present", source: "desk" });
  const room = (text: string): Line => ({ id: "r1", section: "vital", text, quote: "BP 140 by 90", status: "present", source: "heard" });
  it("a reading from the desk alone raises nothing: it isn't 'not found in the words'", () => {
    expect(runChecks({ ...blankVisit(), transcript: "Fever two days.", lines: [desk("BP 150/90")] }).filter((f) => f.target === "desk-bp")).toEqual([]);
  });
  it("a different one said in the room keeps both and asks", () => {
    const f = runChecks({ ...blankVisit(), transcript: "BP 140 by 90 hai.", lines: [desk("BP 150/90"), room("BP 140/90")] }).filter((x) => x.target === "desk-bp");
    expect(f).toHaveLength(1); expect(f[0]).toMatchObject({ level: "check", msg: "BP was 150/90 at the desk and 140/90 in the room. Keep the right one." });
  });
  it("the same value, or another reading, raises nothing", () => {
    expect(runChecks({ ...blankVisit(), transcript: "BP 150 by 90.", lines: [desk("BP 150/90"), { ...room("BP 150/90"), quote: "BP 150 by 90" }] }).filter((x) => x.target === "desk-bp")).toEqual([]);
    expect(runChecks({ ...blankVisit(), transcript: "Pulse 90.", lines: [desk("BP 150/90"), { ...room("Pulse 90"), quote: "Pulse 90" }] }).filter((x) => x.target === "desk-bp")).toEqual([]);
  });
  it("an odd reading from the desk is still asked about on the slip", () => {
    expect(runChecks({ ...blankVisit(), lines: [desk("BP 300/20")] }).some((f) => f.id.includes("range:"))).toBe(true);
  });
});

describe("adding to the list", () => {
  it("gives token numbers 1, 2, 3 and shows the list to everyone in the clinic, and no one in another", async () => {
    const a = await (await call("desk", "POST", ck.desk, form())).json(), b = await (await call("desk", "POST", ck.desk2, form())).json();
    expect([a.token, b.token]).toEqual([1, 2]);
    const l = await (await call("desk", "GET", ck.docA)).json();
    expect(l.list.map((x: { token: number }) => x.token)).toEqual([1, 2]); expect(l.list[0]).toMatchObject({ status: "waiting", patient: { name: "Ramesh Shah", allergy: "Penicillin" }, readings: { bp: "150/90" }, consent: null });
    expect(l.doctors.map((d: { name: string }) => d.name)).toEqual(["docA", "docB"]);
    expect((await (await call("desk", "GET", ck.far)).json()).list).toEqual([]);
  });
  it("sending the same patient twice (a retry after a lost connection) adds one", async () => {
    const f = form(); const a = await (await call("desk", "POST", ck.desk, f)).json(), b = await (await call("desk", "POST", ck.desk, f)).json();
    expect(b).toEqual(a); expect((await rows("select 1 from public.waiting")).length).toBe(1);
  });
  it("only a name and an age are needed", async () => {
    expect((await call("desk", "POST", ck.desk, form({ patient: { name: "Sita", age: "3 months" }, readings: {} }))).status).toBe(200);
    for (const bad of [{ patient: { name: "", age: "5" } }, { patient: { name: "X", age: "" } }, { patient: { name: "X", age: "5", phone: "12345" } }, { readings: { bp: "abc" } }, { readings: { pulse: "1; drop table" } }, { id: "nope" }, { visit: "" }, { doctor: "not-a-uuid-but-8-chars" }])
      expect((await call("desk", "POST", ck.desk, form(bad))).status, JSON.stringify(bad)).toBe(400);
    expect((await call("desk", "POST", ck.desk, form({ doctor: uuid() }))).status).toBe(400); // a doctor who isn't in the clinic
  });
  it("an odd reading can still be added: the desk only asks", async () => {
    expect((await call("desk", "POST", ck.desk, form({ readings: { bp: "300/20" } }))).status).toBe(200);
  });
  it("another clinic's assistant, and anyone signed out, can't touch it", async () => {
    expect((await call("desk", "GET", "")).status).toBe(401);
    const a = form(); await call("desk", "POST", ck.desk, a);
    const [w] = await rows<{ id: string }>("select id from public.waiting");
    expect((await call("desk", "PATCH", ck.far, { action: "left", id: w.id })).status).toBe(200); // reaches no row of ours
    expect((await rows<{ status: string }>("select status from public.waiting"))[0].status).toBe("waiting");
  });
});

describe("same person?", () => {
  it("returns only a name, an age and a date, and only for a whole number", async () => {
    await db.exec(`insert into public.visits (clinic_id, id, doctor_id, patient_name, phone, visit_at, approved_at, data) values ('${A}', 'old-1', '${ids.docA}', 'Ramesh Shah', '9876543210', now() - interval '40 days', now() - interval '40 days', '{"patient":{"age":"54"},"transcript":"SECRET TALK","meds":[{"brand":"Dolo"}]}')`);
    const r = await (await call("desk", "GET", ck.desk, undefined, "?phone=9876543210")).json();
    expect(r.matches).toHaveLength(1); expect(Object.keys(r.matches[0]).sort()).toEqual(["age", "last_visit", "name"]); expect(r.matches[0]).toMatchObject({ name: "Ramesh Shah", age: "54" });
    expect(JSON.stringify(r)).not.toMatch(/SECRET|Dolo/);
    expect((await (await call("desk", "GET", ck.desk, undefined, "?phone=98765")).json()).matches).toEqual([]);
    expect((await (await call("desk", "GET", ck.far, undefined, "?phone=9876543210")).json()).matches).toEqual([]); // another clinic
  });
});

describe("an assistant never sees what a doctor writes", () => {
  it("not through the routes, and not through the database", async () => {
    for (const [name, m] of [["visits", "GET"], ["history", "GET"], ["activity", "GET"], ["staff", "GET"], ["erase", "POST"]]) expect((await call(name, m, ck.desk, m === "POST" ? { ids: ["x"] } : undefined, name === "visits" ? "?q=ramesh" : "")).status, name).toBe(403);
    for (const t of ["visits", "visit_versions", "audit"]) expect(await asPerson(ids.desk, (run) => run(`select * from public.${t}`)), t).toEqual([]);
    expect(await asPerson(ids.docA, (run) => run("select id from public.visits"))).not.toEqual([]);
    await expect(asPerson(ids.desk, (run) => run("insert into public.visits (clinic_id, id, doctor_id, patient_name, visit_at, data) values ($1, 'x', $2, 'x', now(), '{}')", [A, ids.desk]))).rejects.toThrow();
  });
});

describe("calling a patient in", () => {
  const add = async (o: Record<string, unknown> = {}) => (await (await call("desk", "POST", ck.desk, form(o))).json()) as { id: string; token: number; visit: string };
  it("a doctor takes a waiting patient and gets the card", async () => {
    const w = await add(); const r = await call("desk", "PATCH", ck.docA, { action: "call", id: w.id });
    expect(r.status).toBe(200); expect(await r.json()).toMatchObject({ id: w.id, token: 1, visit: w.visit, patient: { name: "Ramesh Shah" }, readings: { bp: "150/90" } });
    expect(await rows("select status, doctor_id from public.waiting")).toEqual([{ status: "inside", doctor_id: ids.docA }]);
  });
  it("two doctors at the same moment: exactly one gets them", async () => {
    for (let i = 0; i < 5; i++) {
      await db.exec("delete from public.waiting"); const w = await add();
      const [x, y] = await Promise.all([call("desk", "PATCH", ck.docA, { action: "call", id: w.id }), call("desk", "PATCH", ck.docB, { action: "call", id: w.id })]);
      expect([x.status, y.status].sort(), `round ${i}`).toEqual([200, 409]);
    }
  });
  it("a second call after the first is refused, and a patient meant for one doctor can't be taken by another", async () => {
    const w = await add(); await call("desk", "PATCH", ck.docA, { action: "call", id: w.id });
    const again = await call("desk", "PATCH", ck.docB, { action: "call", id: w.id }); expect(again.status).toBe(409); expect(await again.json()).toEqual({ error: "taken" });
    const mine = await add({ doctor: ids.docA }); expect((await call("desk", "PATCH", ck.docB, { action: "call", id: mine.id })).status).toBe(409);
    expect((await call("desk", "PATCH", ck.docA, { action: "call", id: mine.id })).status).toBe(200);
  });
  it("an assistant can't call anyone in, and a patient who left can't be called", async () => {
    const w = await add(); expect((await call("desk", "PATCH", ck.desk, { action: "call", id: w.id })).status).toBe(403);
    await call("desk", "PATCH", ck.desk, { action: "left", id: w.id }); expect((await call("desk", "PATCH", ck.docA, { action: "call", id: w.id })).status).toBe(409);
  });
  it("approving marks them done, once, for the doctor who has them", async () => {
    const w = await add(); await call("desk", "PATCH", ck.docA, { action: "call", id: w.id });
    expect((await call("desk", "PATCH", ck.docB, { action: "done", visit: w.visit })).status).toBe(200); expect((await rows<{ status: string }>("select status from public.waiting"))[0].status).toBe("inside"); // not theirs
    expect((await call("desk", "PATCH", ck.desk, { action: "done", visit: w.visit })).status).toBe(400); // an assistant can't
    await call("desk", "PATCH", ck.docA, { action: "done", visit: w.visit }); expect((await rows<{ status: string }>("select status from public.waiting"))[0].status).toBe("done");
    expect((await (await call("desk", "GET", ck.desk)).json()).list[0].status).toBe("done");
  });
  it("a slip approved without a desk entry (the usual way) is fine", async () => { expect((await call("desk", "PATCH", ck.docA, { action: "done", visit: uuid() })).status).toBe(200); });
});

describe("consent at the desk", () => {
  it("the assistant records it for the visit that was created with the patient, and the doctor sees it", async () => {
    const w = (await (await call("desk", "POST", ck.desk, form())).json()) as { visit: string };
    expect((await call("consent", "POST", ck.desk, { visit: w.visit, answer: "yes" })).status).toBe(200);
    expect((await (await call("desk", "GET", ck.docA)).json()).list[0].consent).toBe("yes");
    await call("consent", "POST", ck.desk, { visit: w.visit, answer: "withdrawn" });
    expect((await (await call("desk", "GET", ck.docA)).json()).list[0].consent).toBe("withdrawn");
  });
});
