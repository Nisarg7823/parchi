import { fail } from "@/lib/llm";
import { oddReading, type Reading } from "@/lib/readings";
import { cleanNumber, phoneOk } from "@/lib/fields";
import { asPerson } from "@/lib/server/db";
import { gate } from "@/lib/server/gate";
import { report, whereAmI } from "@/lib/report";
export const dynamic = "force-dynamic";

const ALL = ["owner", "doctor", "assistant"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TODAY = "(now() at time zone 'Asia/Kolkata')::date";
const down = (e?: unknown) => { if (process.env.DESK_DEBUG) console.log("DESKERR", String(e)); void report({ code: "desk_db", route: "desk", ...whereAmI() }); return fail(503, "database"); };

/**
 * Today's waiting list (token, name, age, allergy, readings, who is with them, whether consent is asked), the doctors to choose from,
 * and with ?phone=: only name, age and last visit date of earlier patients with that number. An assistant never gets a diagnosis, a medicine or a transcript.
 */
export async function GET(req: Request) {
  const g = await gate(req, { roles: [...ALL] }); if (g instanceof Response) return g;
  const phone = new URL(req.url).searchParams.get("phone");
  try {
    return Response.json(await asPerson(g.me!.id, async (run) => {
      if (phone !== null) return { matches: await run<{ name: string; age: string; last_visit: string }>("select name, age, last_visit::text from public.desk_matches($1)", [phone]) };
      const list = await run(`select w.id, w.token, w.status, w.doctor_id as doctor, w.visit_id as visit, w.patient, w.readings, w.at,
        (select c.answer from public.consents c where c.visit_id = w.visit_id order by c.at desc limit 1) as consent
        from public.waiting w where w.day = ${TODAY} order by w.token`);
      const doctors = await run("select user_id as id, name from public.staff where active and role in ('owner', 'doctor') order by name");
      return { list, doctors };
    }));
  } catch (e) { return down(e); }
}

const word = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max) : "");
/** The form, checked again here. Only name and age are needed. */
export function readForm(b: Record<string, unknown> | null) {
  const p = (b?.patient ?? {}) as Record<string, unknown>, r = (b?.readings ?? {}) as Record<string, unknown>;
  const patient = { name: word(p.name, 80), age: word(p.age, 20), sex: ["M", "F", "O"].includes(p.sex as string) ? (p.sex as string) : "", weight: cleanNumber(word(p.weight, 6), 3, 1), phone: word(p.phone, 10), allergy: word(p.allergy, 120) };
  if (!patient.name || !patient.age || !phoneOk(patient.phone)) return null;
  const readings: Partial<Record<Reading, string>> = {};
  for (const [k, re] of [["bp", /^\d{2,3}\/\d{2,3}$/], ["pulse", /^\d{1,3}$/], ["temp", /^\d{2,3}(\.\d)?$/], ["spo2", /^\d{2,3}$/], ["sugar", /^\d{2,4}$/]] as [Reading, RegExp][]) {
    const v = word(r[k], 8); if (!v) continue; if (!re.test(v)) return null; readings[k] = v;
  }
  return { patient, readings, odd: (Object.entries(readings) as [Reading, string][]).filter(([k, v]) => oddReading(k, v)).map(([k]) => k) };
}

/** Add to the list. { id, visit, patient, readings, doctor, kept }. The same id sent twice adds one patient, so a retry after a lost connection is safe. */
export async function POST(req: Request) {
  const g = await gate(req, { roles: [...ALL] }); if (g instanceof Response) return g;
  const b = await req.json().catch(() => null), f = readForm(b);
  const id = typeof b?.id === "string" && UUID.test(b.id) ? b.id : "", visit = typeof b?.visit === "string" && UUID.test(b.visit) ? b.visit : "", doctor = typeof b?.doctor === "string" && UUID.test(b.doctor) ? b.doctor : null, doctorBad = !!b?.doctor && !doctor; // blank means any doctor; a bad value is refused, not turned into "any"
  if (!f || !id || !visit || doctorBad) return fail(400, "invalid");
  try {
    const row = await asPerson(g.me!.id, async (run) => {
      if (doctor && !(await run("select 1 from public.staff where user_id = $1 and active and role in ('owner', 'doctor')", [doctor])).length) return null;
      await run("insert into public.waiting (clinic_id, id, doctor_id, visit_id, patient, readings) values ($6, $1, $2, $3, $4, $5) on conflict (clinic_id, id) do nothing", [id, doctor, visit, JSON.stringify(f.patient), JSON.stringify(f.readings), g.me!.clinic]);
      return (await run<{ token: number; visit: string }>("select token, visit_id as visit from public.waiting where id = $1", [id]))[0];
    });
    if (!row) return fail(400, "invalid");
    return Response.json({ id, token: row.token, visit: row.visit });
  } catch (e) { return down(e); }
}

/**
 * { action: "call", id }  a doctor takes a waiting patient. One update that only works while the patient is still waiting, and still theirs, so two doctors can't call one person: the second gets 409.
 * { action: "left", id }  they went home.   { action: "done", visit }  the doctor approved the slip.
 */
export async function PATCH(req: Request) {
  const g = await gate(req, { roles: [...ALL] }); if (g instanceof Response) return g;
  const b = await req.json().catch(() => null), me = g.me!;
  try {
    if (b?.action === "call") {
      if (me.role === "assistant" || typeof b.id !== "string" || !UUID.test(b.id)) return fail(me.role === "assistant" ? 403 : 400, me.role === "assistant" ? "not_allowed" : "invalid");
      const r = await asPerson(me.id, (run) => run<{ id: string; token: number; visit: string; patient: object; readings: object }>(
        `update public.waiting set status = 'inside', doctor_id = $2 where id = $1 and day = ${TODAY} and status = 'waiting' and (doctor_id is null or doctor_id = $2) returning id, token, visit_id as visit, patient, readings`, [b.id, me.id]));
      return r.length ? Response.json(r[0]) : fail(409, "taken");
    }
    if (b?.action === "left" && typeof b.id === "string" && UUID.test(b.id)) {
      await asPerson(me.id, (run) => run(`update public.waiting set status = 'left' where id = $1 and day = ${TODAY} and status = 'waiting'`, [b.id]));
      return Response.json({ ok: true });
    }
    if (b?.action === "done" && typeof b.visit === "string" && UUID.test(b.visit) && me.role !== "assistant") {
      await asPerson(me.id, (run) => run("update public.waiting set status = 'done' where visit_id = $1 and status in ('inside', 'waiting') and (doctor_id is null or doctor_id = $2)", [b.visit, me.id]));
      return Response.json({ ok: true });
    }
    return fail(400, "invalid");
  } catch (e) { return down(e); }
}
