// The app's own database door, over a real connection.
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { asPerson, asServer, closeDb } from "../lib/server/db";
import { localDb } from "./local-db.mjs";
const C = "a0000000-0000-4000-8000-000000000001", D = "b0000000-0000-4000-8000-000000000001", [doc, helper, other] = [1, 2, 3].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
let stop: () => Promise<void>;
beforeAll(async () => {
  stop = (await localDb(5498, `insert into auth.users values ('${doc}'), ('${helper}'), ('${other}'); insert into public.clinics (id, name) values ('${C}', 'A'), ('${D}', 'B');
    insert into public.staff (user_id, clinic_id, role, name) values ('${doc}', '${C}', 'doctor', 'D'), ('${helper}', '${C}', 'assistant', 'H'), ('${other}', '${D}', 'doctor', 'X');`)).stop;
  process.env.DATABASE_URL = "postgres://postgres@127.0.0.1:5498/postgres";
});
afterAll(async () => { await closeDb(); await stop(); });
const count = (u: string) => asPerson(u, async (run) => (await run<{ n: number }>("select count(*)::int n from public.visits"))[0].n);
it("each person sees only what the database allows, one after another on the same connection", async () => {
  await asPerson(doc, (run) => run("select public.save_visit($1, 0)", [{ id: "v1", at: "2027-01-04T05:00:00Z", patient: { name: "Asha" } }]));
  expect([await count(doc), await count(helper), await count(other), await count(doc)]).toEqual([1, 0, 0, 1]);
});
it("a failed call undoes its work and doesn't carry its identity over", async () => {
  await expect(asPerson(doc, async (run) => { await run("select public.save_visit($1, 0)", [{ id: "v2", at: "2027-01-04T05:00:00Z" }]); throw new Error("stop"); })).rejects.toThrow("stop");
  expect([await count(doc), await count(other)]).toEqual([1, 0]);
});
it("a made-up id is refused, and a person can't use the server's jobs", async () => {
  await expect(count("' or 1=1")).rejects.toThrow("signed_out");
  await expect(asPerson(doc, (run) => run("select public.hold_spend($1, 'draft', 1, true, 9)", [doc]))).rejects.toThrow(/permission denied/);
  expect((await asServer((run) => run<{ h: { ok: boolean } }>("select public.hold_spend($1, 'draft', 1, true, 9) h", [doc])))[0].h.ok).toBe(true);
});
