import { gate } from "@/lib/server/gate";
import { usedToday } from "@/lib/server/spend";
import { fail } from "@/lib/llm";
export const dynamic = "force-dynamic";
/** How much of today's AI limit this doctor has used (0 to 1). */
export async function GET(req: Request) {
  const g = await gate(req); if (g instanceof Response) return g;
  if (!g.me) return Response.json({ used: 0 });
  try { return Response.json({ used: await usedToday(g.me.id) }); } catch { return fail(503, "database"); }
}
