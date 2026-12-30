import { fail } from "@/lib/llm";
import { asPerson, asServer } from "@/lib/server/db";
import { gate } from "@/lib/server/gate";
import { signUpOpen } from "@/lib/server/mode";
export const dynamic = "force-dynamic";

/** Owner only. Today's and this month's spend for each doctor, and the daily limit. Dollars to two places. */
export async function GET(req: Request) {
  const g = await gate(req, { roles: ["owner"] }); if (g instanceof Response) return g;
  try {
    const out = await asPerson(g.me!.id, async (run) => ({
      limit: Number((await run<{ l: string }>("select daily_limit_micros::text as l from public.clinics limit 1"))[0].l) / 1e6,
      doctors: (await run<{ name: string; today: string; month: string }>(
        `select s.name, coalesce(sum(coalesce(p.cost_micros, p.held_micros)) filter (where p.day = (now() at time zone 'Asia/Kolkata')::date), 0)::text as today,
                coalesce(sum(coalesce(p.cost_micros, p.held_micros)) filter (where date_trunc('month', p.day) = date_trunc('month', (now() at time zone 'Asia/Kolkata')::date)), 0)::text as month
         from public.staff s left join public.spending p on p.user_id = s.user_id where s.role in ('owner', 'doctor') and s.active group by s.name order by s.name`)).map((r) => ({ name: r.name, today: Number(r.today) / 1e6, month: Number(r.month) / 1e6 })),
    }));
    return Response.json(out);
  } catch { return fail(503, "database"); }
}
/** { dailyUsd } for each doctor: from $1 to $50. The whole app has its own, higher limit that only the server's settings change. */
export async function PUT(req: Request) {
  const g = await gate(req, { roles: ["owner"] }); if (g instanceof Response) return g;
  if (signUpOpen()) return fail(403, "trial"); // anyone can be an owner on this copy, so an owner can't raise the limit
  const b = await req.json().catch(() => null), usd = Number(b?.dailyUsd);
  if (!Number.isFinite(usd) || usd < 1 || usd > 50) return fail(400, "invalid");
  try { await asServer((run) => run("update public.clinics set daily_limit_micros = $1 where id = $2", [Math.round(usd * 1e6), g.me!.clinic])); return Response.json({ ok: true }); }
  catch { return fail(503, "database"); }
}
