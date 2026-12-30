import { fail } from "@/lib/llm";
import { asPerson } from "@/lib/server/db";
import { gate } from "@/lib/server/gate";

/** Things the database can't see for itself: opened, printed, shared, copied. { action, visit }. */
export async function POST(req: Request) {
  const g = await gate(req); if (g instanceof Response) return g;
  const b = await req.json().catch(() => null);
  const action = b?.action, visit = typeof b?.visit === "string" && /^[\w-]{1,64}$/.test(b.visit) ? b.visit : null;
  if (!["opened", "printed", "shared", "copied"].includes(action) || !visit) return fail(400, "invalid");
  try { await asPerson(g.me!.id, (run) => run("select public.log_event($1, $2)", [action, visit])); return Response.json({ ok: true }); }
  catch { return fail(503, "database"); }
}
