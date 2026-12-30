import { fail, sameOrigin } from "@/lib/llm";
import { asPerson } from "@/lib/server/db";
import { clinicMode, missing, showcase, showcaseRoles } from "@/lib/server/mode";
import { authClient } from "@/lib/server/session";
export const dynamic = "force-dynamic";

/** Which one-tap buttons to show. An empty list on every copy that isn't a showcase. */
export async function GET() {
  if (clinicMode() && missing().length) return fail(503, "not_set_up");
  return Response.json({ roles: showcaseRoles() });
}

/** { role }. Signs in with the showcase account. Its password stays on the server: the browser only names the role. */
export async function POST(req: Request) {
  if (clinicMode() && missing().length) return fail(503, "not_set_up");
  const role = (await req.json().catch(() => null))?.role, who = role === "doctor" || role === "assistant" ? showcase(role) : null;
  if (!who) return fail(404, "off");
  if (!sameOrigin(req)) return fail(403, "origin");
  try {
    const a = authClient(req), { data, error } = await a.client.auth.signInWithPassword(who);
    if (error || !data.user) return fail(503, "showcase");
    const [row] = await asPerson(data.user.id, (run) => run<{ role: string }>("select role from public.staff where user_id = auth.uid() and active"));
    if (row?.role !== role) { await a.client.auth.signOut(); return fail(503, "showcase"); } // a wrong setting must never hand out an owner
    await asPerson(data.user.id, (run) => run("select public.log_event('signed_in', null)")).catch(() => {});
    return a.apply(Response.json({ ok: true }));
  } catch { return fail(503, "database"); }
}
