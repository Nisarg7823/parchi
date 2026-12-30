import { fail } from "@/lib/llm";
import { asPerson, asServer } from "@/lib/server/db";
import { signUpOpen, TRIAL } from "@/lib/server/mode";
import { gate } from "@/lib/server/gate";
import { EMAIL, newPassword } from "@/lib/server/people";
import { adminClient } from "@/lib/server/session";
export const dynamic = "force-dynamic";

const owner = (req: Request) => gate(req, { roles: ["owner"] });

export async function GET(req: Request) {
  const g = await owner(req); if (g instanceof Response) return g;
  const rows = await asPerson(g.me!.id, (run) => run<{ user_id: string; name: string; role: string; active: boolean }>("select user_id, name, role, active from public.staff order by created_at"));
  return Response.json({ staff: rows.map((r) => ({ id: r.user_id, name: r.name, role: r.role, active: r.active })) });
}

/** Add a doctor or an assistant. The one-time password is in this answer and nowhere else. */
export async function POST(req: Request) {
  const g = await owner(req); if (g instanceof Response) return g;
  const b = await req.json().catch(() => null);
  const name = typeof b?.name === "string" ? b.name.trim() : "", email = typeof b?.email === "string" ? b.email.trim().toLowerCase() : "", role = b?.role;
  if (!name || name.length > 80 || !EMAIL.test(email) || (role !== "doctor" && role !== "assistant")) return fail(400, "invalid");
  if (signUpOpen() && (await asPerson(g.me!.id, (run) => run("select 1 from public.staff where active"))).length >= TRIAL.people) return fail(409, "full");
  const password = newPassword(), admin = adminClient();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { must_change: true } });
  if (error || !data.user) return fail(409, "email_taken");
  try {
    await asServer((run) => run("insert into public.staff (user_id, clinic_id, role, name) values ($1, $2, $3, $4)", [data.user.id, g.me!.clinic, role, name]));
  } catch { await admin.auth.admin.deleteUser(data.user.id).catch(() => {}); return fail(503, "database"); }
  return Response.json({ id: data.user.id, password });
}

/** { id, action: "reset" | "remove" }. Removing sets active to false, which the database applies on the next request. */
export async function PATCH(req: Request) {
  const g = await owner(req); if (g instanceof Response) return g;
  const b = await req.json().catch(() => null), id = typeof b?.id === "string" ? b.id : "", action = b?.action;
  if ((action !== "reset" && action !== "remove") || !/^[0-9a-f-]{36}$/i.test(id)) return fail(400, "invalid");
  if (action === "remove" && id === g.me!.id) return fail(400, "not_yourself");
  const mine = (await asPerson(g.me!.id, (run) => run("select 1 from public.staff where user_id = $1", [id]))).length > 0; // the database shows only this clinic's people
  if (!mine) return fail(404, "not_found");
  if (action === "remove") { await asServer((run) => run("update public.staff set active = false where user_id = $1 and clinic_id = $2", [id, g.me!.clinic])); return Response.json({ ok: true }); }
  const password = newPassword();
  const { error } = await adminClient().auth.admin.updateUserById(id, { password, user_metadata: { must_change: true } });
  if (error) return fail(502, "failed");
  return Response.json({ password });
}
