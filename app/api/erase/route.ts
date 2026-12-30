import { fail } from "@/lib/llm";
import { asPerson } from "@/lib/server/db";
import { gate } from "@/lib/server/gate";

/** Owner only. Removes the visits and every version of them. What stays: that an erase happened, by whom and when. */
export async function POST(req: Request) {
  const g = await gate(req, { roles: ["owner"] }); if (g instanceof Response) return g;
  const b = await req.json().catch(() => null);
  const ids: string[] = Array.isArray(b?.ids) ? b.ids.filter((x: unknown) => typeof x === "string" && /^[\w-]{1,64}$/.test(x)).slice(0, 200) : [];
  if (!ids.length) return fail(400, "invalid");
  try {
    const [r] = await asPerson(g.me!.id, (run) => run<{ n: number }>("select public.erase_visits($1::text[]) n", [ids]));
    return Response.json({ erased: r.n });
  } catch { return fail(503, "database"); }
}
