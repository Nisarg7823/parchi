import { fail } from "@/lib/llm";
import { asPerson } from "@/lib/server/db";
import { gate } from "@/lib/server/gate";
export const dynamic = "force-dynamic";

/** Letterhead, habits, sets, usual findings and languages: one JSON document per doctor. */
export async function GET(req: Request) {
  const g = await gate(req); if (g instanceof Response) return g;
  try {
    const [r] = await asPerson(g.me!.id, (run) => run<{ data: object; updated_at: string }>("select data, updated_at from public.doctor_settings where user_id = auth.uid()"));
    return Response.json({ data: r?.data ?? null, updatedAt: r?.updated_at ?? null });
  } catch { return fail(503, "database"); }
}
export async function PUT(req: Request) {
  const g = await gate(req); if (g instanceof Response) return g;
  const text = await req.text();
  if (text.length > 400_000) return fail(413, "size");
  let b: { data?: unknown };
  try { b = JSON.parse(text); } catch { return fail(400, "invalid"); }
  if (!b.data || typeof b.data !== "object" || Array.isArray(b.data)) return fail(400, "invalid");
  try {
    await asPerson(g.me!.id, (run) => run("insert into public.doctor_settings (user_id, data) values (auth.uid(), $1::jsonb) on conflict (user_id) do update set data = excluded.data, updated_at = now()", [JSON.stringify(b.data)]));
    return Response.json({ ok: true });
  } catch { return fail(503, "database"); }
}
