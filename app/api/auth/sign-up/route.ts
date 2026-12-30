import { createHash } from "node:crypto";
import { fail, sameOrigin } from "@/lib/llm";
import { asPerson, asServer } from "@/lib/server/db";
import { clinicMode, missing, signUpOpen, TRIAL } from "@/lib/server/mode";
import { EMAIL } from "@/lib/server/people";
import { adminClient, authClient } from "@/lib/server/session";
export const dynamic = "force-dynamic";

export async function GET() {
  if (clinicMode() && missing().length) return fail(503, "not_set_up");
  return Response.json({ open: signUpOpen() });
}

/** { clinic, name, email, password }. Makes a new, empty clinic with this person as its owner, and signs them in. It can never join an existing clinic: only an owner adds staff. */
export async function POST(req: Request) {
  if (clinicMode() && missing().length) return fail(503, "not_set_up");
  if (!signUpOpen()) return fail(404, "off");
  if (!sameOrigin(req)) return fail(403, "origin");
  const b = await req.json().catch(() => null), text = (x: unknown) => (typeof x === "string" ? x.trim() : "");
  const clinic = text(b?.clinic), name = text(b?.name), email = text(b?.email).toLowerCase(), password = typeof b?.password === "string" ? b.password : "";
  if (!clinic || clinic.length > 80 || !name || name.length > 80 || !EMAIL.test(email)) return fail(400, "invalid");
  if (password.length < 10 || password.length > 200) return fail(400, "short");
  try {
    // Tries are counted by a scrambled form of the address they come from, in the same place as sign-in tries.
    const from = createHash("sha256").update("sign-up:" + (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim()).digest("hex");
    const room = await asServer(async (run) => {
      if (!(await run<{ m: boolean }>("select public.may_sign_in($1) m", [from]))[0].m) return "too_many";
      return (await run<{ n: number }>("select count(*)::int as n from public.clinics where created_at > now() - interval '1 day'"))[0].n >= TRIAL.clinicsPerDay ? "full" : "";
    });
    if (room) return fail(429, room);
    const admin = adminClient(), { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !data.user) return error?.code === "email_exists" ? fail(409, "email_taken") : error?.code === "weak_password" ? fail(400, "weak") : fail(503, "sign_up");
    const id = data.user.id;
    try {
      await asServer(async (run) => {
        const [c] = await run<{ id: string }>("insert into public.clinics (name, daily_limit_micros) values ($1, $2) returning id", [clinic, TRIAL.dailyUsd * 1_000_000]);
        await run("insert into public.staff (user_id, clinic_id, role, name) values ($1, $2, 'owner', $3)", [id, c.id, name]);
      });
    } catch { await admin.auth.admin.deleteUser(id).catch(() => {}); return fail(503, "database"); }
    const a = authClient(req), signed = await a.client.auth.signInWithPassword({ email, password });
    if (!signed.error) await asPerson(id, (run) => run("select public.log_event('signed_in', null)")).catch(() => {});
    return a.apply(Response.json({ ok: true })); // if the sign-in itself failed, the account exists and the page shows the sign-in form
  } catch { return fail(503, "database"); }
}
