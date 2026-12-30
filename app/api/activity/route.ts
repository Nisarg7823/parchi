import { fail } from "@/lib/llm";
import { asPerson } from "@/lib/server/db";
import { gate } from "@/lib/server/gate";
export const dynamic = "force-dynamic";

/** Owner only. ?day=YYYY-MM-DD (India time, default today): counts per person, then the events of that day. */
export async function GET(req: Request) {
  const g = await gate(req, { roles: ["owner"] }); if (g instanceof Response) return g;
  const d = new URL(req.url).searchParams.get("day") || "";
  if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) return fail(400, "invalid");
  try {
    const out = await asPerson(g.me!.id, async (run) => {
      const [{ day }] = await run<{ day: string }>("select coalesce(nullif($1, '')::date, (now() at time zone 'Asia/Kolkata')::date)::text as day", [d]);
      const where = "(a.at at time zone 'Asia/Kolkata')::date = $1::date";
      return {
        day,
        days: await run<{ day: string; n: number }>("select (at at time zone 'Asia/Kolkata')::date::text as day, count(*)::int as n from public.audit where at > now() - interval '30 days' group by 1 order by 1 desc"),
        people: await run<{ name: string | null; action: string; n: number }>(`select s.name, a.action, count(*)::int as n from public.audit a left join public.staff s on s.user_id = a.actor where ${where} group by 1, 2 order by 1, 2`, [day]),
        events: await run<{ at: string; name: string | null; action: string; patient: string | null }>(`select a.at, s.name, a.action, v.patient_name as patient from public.audit a left join public.staff s on s.user_id = a.actor left join public.visits v on v.clinic_id = a.clinic_id and v.id = a.visit_id where ${where} order by a.id desc limit 300`, [day]),
      };
    });
    return Response.json(out);
  } catch { return fail(503, "database"); }
}
