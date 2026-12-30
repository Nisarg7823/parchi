import { createHash } from "node:crypto";
import { fail, sameOrigin } from "@/lib/llm";
import { asPerson, asServer } from "@/lib/server/db";
import { clinicMode, missing } from "@/lib/server/mode";
import { authClient } from "@/lib/server/session";

// Same answer for a wrong email and a wrong password. Only a scrambled form of the email is kept for counting tries.
export async function POST(req: Request) {
  if (!clinicMode()) return fail(404, "demo");
  if (missing().length) return fail(503, "not_set_up");
  if (!sameOrigin(req)) return fail(403, "origin");
  const b = await req.json().catch(() => null);
  const email = typeof b?.email === "string" ? b.email.trim().toLowerCase() : "", password = typeof b?.password === "string" ? b.password : "";
  if (!email || !password || email.length > 320 || password.length > 200) return fail(401, "wrong");
  const who = createHash("sha256").update(email).digest("hex");
  try {
    if (!(await asServer((run) => run<{ m: boolean }>("select public.may_sign_in($1) m", [who])))[0].m) return fail(429, "too_many");
    const a = authClient(req);
    const { data, error } = await a.client.auth.signInWithPassword({ email, password });
    if (error || !data.user) return fail(401, "wrong");
    const row = (await asPerson(data.user.id, (run) => run<{ clinic_id: string; role: string; name: string }>("select clinic_id, role, name from public.staff where user_id = auth.uid() and active")))[0];
    if (!row) { await a.client.auth.signOut(); return fail(401, "wrong"); }
    await asServer((run) => run("select public.signed_in($1)", [who]));
    await asPerson(data.user.id, (run) => run("select public.log_event('signed_in', null)")).catch(() => {}); // the trail never blocks a sign-in
    return a.apply(Response.json({ me: { id: data.user.id, clinic: row.clinic_id, role: row.role, name: row.name, mustChange: data.user.user_metadata?.must_change === true } }));
  } catch { return fail(503, "database"); }
}
