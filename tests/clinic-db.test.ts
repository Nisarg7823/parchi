// Runs the real database file in a small Postgres inside the test, so no account or Docker is needed.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const db = new PGlite(), A = "a0000000-0000-4000-8000-000000000001", B = "b0000000-0000-4000-8000-000000000001";
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [owner, doctor, helper, other, gone, stranger] = [1, 2, 3, 4, 5, 6].map(id);
/** Run as a signed-in person, the way Supabase does. */
async function as<T = Record<string, unknown>>(user: string, sql: string, args: unknown[] = [], role = "authenticated"): Promise<T[]> {
  return db.transaction(async (t) => { await t.query("select set_config('request.jwt.claim.sub', $1, true)", [user]); await t.exec(`set local role ${role}`); return (await t.query<T>(sql, args)).rows; });
}
const server = <T,>(sql: string, args: unknown[] = []) => as<T>("", sql, args, "service_role");
const visit = (vid: string, x: object = {}) => ({ id: vid, at: "2027-01-04T05:00:00Z", patient: { name: "Asha", phone: "9876543210" }, meds: [], acked: [], ...x });
const save = async (u: string, v: object, seen: number) => (await as<{ save_visit: number }>(u, "select public.save_visit($1, $2)", [v, seen]))[0].save_visit;
const hold = async (u: string, m: number, urgent = true, per = 1000, kind = "draft") => (await server<{ h: { ok: boolean; why?: string; id?: number; used?: number } }>("select public.hold_spend($1, $2, $3, $4, $5) h", [u, kind, m, urgent, per]))[0].h;

beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated, anon, service_role; grant usage on schema public to anon, authenticated, service_role;`);
  await db.exec(readFileSync(new URL("../supabase/migrations/001_clinic.sql", import.meta.url), "utf8"));
  await db.exec(`insert into auth.users values ('${owner}'), ('${doctor}'), ('${helper}'), ('${other}'), ('${gone}'), ('${stranger}');
    insert into public.clinics (id, name, daily_limit_micros) values ('${A}', 'A', 1000000), ('${B}', 'B', 1000000);
    insert into public.staff (user_id, clinic_id, role, name, active) values ('${owner}', '${A}', 'owner', 'O', true), ('${doctor}', '${A}', 'doctor', 'D', true), ('${helper}', '${A}', 'assistant', 'H', true), ('${other}', '${B}', 'owner', 'X', true), ('${gone}', '${A}', 'doctor', 'G', false);`);
});

describe("who can see a visit", () => {
  it("doctors of the same clinic, and nobody else", async () => {
    expect(await save(doctor, visit("v1"), 0)).toBe(1);
    for (const [u, n] of [[doctor, 1], [owner, 1], [helper, 0], [other, 0], [gone, 0], [stranger, 0]] as const) expect(await as(u, "select id from public.visits"), u).toHaveLength(n);
    await expect(as("", "select id from public.visits", [], "anon")).rejects.toThrow(/permission denied/);
  });
  it("an assistant, a removed doctor and a stranger can't add one", async () => { for (const u of [helper, gone, stranger]) await expect(save(u, visit("x"), 0)).rejects.toThrow(); });
  it("another doctor can't change it, and nobody can delete it", async () => {
    await as(owner, "update public.visits set patient_name = 'Z'"); expect(await as(owner, "select patient_name from public.visits")).toEqual([{ patient_name: "Asha" }]);
    await expect(as(doctor, "delete from public.visits")).rejects.toThrow(/permission denied/);
  });
  it("nobody can give themselves a role", async () => { await expect(as(helper, "update public.staff set role = 'owner'")).rejects.toThrow(/permission denied/); });
});

describe("saving", () => {
  it("the same save twice is safe; an old copy is refused", async () => {
    const v = visit("v2", { note: 1 }); expect(await save(doctor, v, 0)).toBe(1); expect(await save(doctor, v, 0)).toBe(1);
    expect(await save(doctor, visit("v2", { note: 2 }), 1)).toBe(2);
    await expect(save(doctor, visit("v2", { note: 3 }), 1)).rejects.toThrow(/changed_elsewhere/);
  });
  it("an approved slip is frozen, and approving again keeps both versions", async () => {
    const one = visit("v3", { approvedAt: "2027-01-04T05:10:00Z", acked: ["m1:allergy:penicillin"], reasons: { "m1:allergy:penicillin": "Tolerated it since" } });
    expect(await save(doctor, one, 0)).toBe(1);
    await expect(save(doctor, { ...one, meds: [1] }, 1)).rejects.toThrow(/frozen/);
    await expect(save(doctor, visit("v3"), 1)).rejects.toThrow(/frozen/);
    expect(await save(doctor, { ...one, meds: [1], approvedAt: "2027-01-04T06:00:00Z" }, 1)).toBe(2);
    expect((await as<{ version: number; approved_by: string }>(doctor, "select version, approved_by from public.visit_versions where visit_id = 'v3' order by 1"))).toEqual([{ version: 1, approved_by: doctor }, { version: 2, approved_by: doctor }]);
    const log = await as<{ action: string; actor: string; detail: { reasons: object } }>(owner, "select action, actor, detail from public.audit where visit_id = 'v3' order by id");
    expect(log.map((l) => [l.action, l.actor])).toEqual([["approved", doctor], ["approved_again", doctor]]);
    expect(log[0].detail.reasons).toEqual({ "m1:allergy:penicillin": "Tolerated it since" });
  });
});

describe("the record of what happened", () => {
  it("can't be changed, deleted or faked", async () => {
    for (const q of ["update public.audit set action = 'x'", "delete from public.audit", "insert into public.audit (clinic_id, action) select clinic_id, 'x' from public.staff limit 1", "delete from public.visit_versions", "update public.consents set answer = 'yes'"]) await expect(as(owner, q), q).rejects.toThrow(/permission denied/);
    await expect(db.exec("delete from public.audit")).rejects.toThrow(/add_only/); // not even by the database owner by accident
    await expect(as(doctor, "select public.log_event('approved', 'v1')")).rejects.toThrow(/not_allowed/);
    await as(doctor, "select public.log_event('printed', 'v3')"); expect(await as(owner, "select 1 from public.audit where action = 'printed'")).toHaveLength(1);
  });
  it("consent is stored with who asked", async () => {
    await as(helper, "insert into public.consents (clinic_id, visit_id, answer, wording) values ($1, 'v3', 'yes', '2027-01')", [A]);
    await expect(as(helper, "insert into public.consents (clinic_id, visit_id, answer, wording, recorded_by) values ($1, 'v3', 'yes', '2027-01', $2)", [A, doctor])).rejects.toThrow(/row-level/);
    expect(await as(other, "select 1 from public.consents")).toHaveLength(0);
  });
  it("erasing removes the patient but keeps that it happened", async () => {
    await expect(as(doctor, "select public.erase_visits(array['v3'])")).rejects.toThrow(/not_allowed/);
    await as(other, "select public.erase_visits(array['v3'])"); expect(await as(owner, "select 1 from public.visits where id = 'v3'")).toHaveLength(1); // another clinic's owner changes nothing here
    await as(owner, "select public.erase_visits(array['v3'])");
    expect(await as(owner, "select 1 from public.visits where id = 'v3' union all select 1 from public.visit_versions where visit_id = 'v3'")).toHaveLength(0);
    expect(await as(owner, "select 1 from public.audit where visit_id = 'v3' and detail <> '{}'")).toHaveLength(0);
    expect(await as(owner, "select actor from public.audit where action = 'erased'")).toEqual([{ actor: owner }]);
    await expect(db.exec("delete from public.audit")).rejects.toThrow(/add_only/);
  });
});

describe("waiting list", () => {
  it("numbers patients in order; assistants use it, other clinics don't see it", async () => {
    const add = (u: string, c: string) => as<{ token: number }>(u, "insert into public.waiting (clinic_id, patient) values ($1, '{\"name\":\"R\"}') returning token", [c]);
    expect([(await add(helper, A))[0].token, (await add(helper, A))[0].token, (await add(other, B))[0].token]).toEqual([1, 2, 1]);
    await as(doctor, "update public.waiting set status = 'inside', visit_id = 'v9' where token = 1");
    expect(await as(helper, "select status from public.waiting order by token")).toEqual([{ status: "inside" }, { status: "waiting" }]);
    await expect(add(helper, B)).rejects.toThrow(/row-level/); await expect(as(helper, "update public.waiting set token = 9")).rejects.toThrow(/permission denied/);
  });
});

describe("spending", () => {
  it("only the server can hold or settle money", async () => { for (const q of [`select public.hold_spend('${doctor}', 'draft', 1, true, 9)`, "select public.settle_spend(1, 0, 'x')"]) await expect(as(owner, q)).rejects.toThrow(/permission denied/); });
  it("extras stop at 80%, a visit in progress at 120%", async () => {
    const h = await hold(doctor, 790_000); expect(h).toMatchObject({ ok: true, used: 0.79 });
    expect(await hold(doctor, 20_000, false)).toMatchObject({ ok: false, why: "daily_limit" });
    expect((await hold(doctor, 400_000)).ok).toBe(true); expect((await hold(doctor, 20_000)).ok).toBe(false);
    await server("select public.settle_spend($1, 100000, 'm')", [h.id]); expect((await hold(doctor, 20_000)).ok).toBe(true); // the true cost was lower
    expect((await hold(owner, 20_000)).ok).toBe(true); // one doctor's limit doesn't stop another
  });
  it("limits calls in a minute, and refuses people who can't write slips", async () => {
    expect((await hold(other, 1, true, 2, "photo")).ok && (await hold(other, 1, true, 2, "photo")).ok).toBe(true); expect(await hold(other, 1, true, 2, "photo")).toMatchObject({ why: "slow_down" });
    for (const u of [helper, gone, stranger]) expect(await hold(u, 1)).toMatchObject({ why: "signed_out" });
  });
  it("the whole app has a limit too", async () => { await server("update public.app_limit set daily_micros = 1000"); expect(await hold(owner, 5_000)).toMatchObject({ why: "daily_limit" }); });
});

it("eight wrong passwords, then a wait", async () => {
  const may = async (w: string) => (await server<{ m: boolean }>("select public.may_sign_in($1) m", [w]))[0].m;
  for (let i = 0; i < 8; i++) expect(await may("k")).toBe(true); expect(await may("k")).toBe(false); expect(await may("other")).toBe(true);
  await server("select public.signed_in('k')"); expect(await may("k")).toBe(true);
  await expect(as(doctor, "select public.may_sign_in('k')")).rejects.toThrow(/permission denied/);
});

it("the front desk can recognise a phone number, and learns nothing more", async () => {
  await save(doctor, visit("v7", { patient: { name: "Meena", phone: "9123456780", age: "50" }, approvedAt: "2027-01-04T07:00:00Z" }), 0);
  const find = (u: string, p: string) => as(u, "select name, age, last_visit::text from public.desk_matches($1)", [p]);
  expect(await find(helper, "9123456780")).toEqual([{ name: "Meena", age: "50", last_visit: "2027-01-04" }]);
  for (const [u, p] of [[helper, "91234"], [helper, "%"], [other, "9123456780"], [gone, "9123456780"]]) expect(await find(u, p)).toEqual([]);
});
