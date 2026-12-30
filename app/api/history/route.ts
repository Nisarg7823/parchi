import { fail } from "@/lib/llm";
import { asPerson } from "@/lib/server/db";
import { gate } from "@/lib/server/gate";
export const dynamic = "force-dynamic";

/** ?visit=id: who did what to this visit, and every approved version of it. */
export async function GET(req: Request) {
  const g = await gate(req); if (g instanceof Response) return g;
  const visit = new URL(req.url).searchParams.get("visit") || "";
  if (!/^[\w-]{1,64}$/.test(visit)) return fail(400, "invalid");
  try {
    const out = await asPerson(g.me!.id, async (run) => ({
      events: await run<{ action: string; at: string; actor: string | null; detail: object }>("select a.action, a.at, s.name actor, a.detail from public.audit a left join public.staff s on s.user_id = a.actor where a.visit_id = $1 order by a.id", [visit]),
      versions: await run<{ version: number; approved_at: string; by: string | null; data: object }>("select v.version, v.approved_at, s.name \"by\", v.data from public.visit_versions v left join public.staff s on s.user_id = v.approved_by where v.visit_id = $1 order by v.version", [visit]),
    }));
    return Response.json(out);
  } catch { return fail(503, "database"); }
}
