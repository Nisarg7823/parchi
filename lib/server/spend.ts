import "server-only";
import { fail, type Meter } from "../llm";
import { totalMicros } from "../prices";
import { asPerson, asServer } from "./db";
import type { Me } from "./session";

export type Kind = "transcribe" | "draft" | "early" | "check" | "translate" | "papers";
type Held = { ok: boolean; why?: string; id?: number };
/** How much of today's limit this doctor has used, 0 to 1 and beyond. Reads what was actually spent, not what was held. */
export async function usedToday(me: string): Promise<number> {
  const [r] = await asPerson(me, (run) => run<{ spent: string; lim: string }>(
    `select coalesce((select sum(coalesce(cost_micros, held_micros)) from public.spending where user_id = auth.uid() and day = (now() at time zone 'Asia/Kolkata')::date), 0)::text as spent,
            (select daily_limit_micros from public.clinics limit 1)::text as lim`));
  return Number(r.spent) / Number(r.lim);
}
/**
 * Every AI call in clinic mode goes through here: hold the money first, make the call, then settle with what it truly cost, even if it failed.
 * Urgent calls (speech, the draft after Stop, the check, translation) may run to 120% of the limit; the others stop at 80%.
 * In demo mode there is nothing to hold: the call just runs.
 */
export async function metered<T>(me: Me | null, o: { kind: Kind; per: number; urgent: boolean; hold: number }, work: (m: Meter) => Promise<T>): Promise<{ value: T; used: number | null } | Response> {
  if (!me) return { value: await work([]), used: null };
  let h: Held;
  try { h = (await asServer((run) => run<{ h: Held }>("select public.hold_spend($1, $2, $3, $4, $5) h", [me.id, o.kind, o.hold, o.urgent, o.per])))[0].h; }
  catch { return fail(503, "database"); }
  if (!h.ok) return fail(h.why === "signed_out" ? 401 : h.why === "slow_down" || h.why === "daily_limit" ? 429 : 503, h.why || "database");
  const meter: Meter = [];
  const settle = () => asServer((run) => run("select public.settle_spend($1, $2, $3)", [h.id, totalMicros(meter), [...new Set(meter.map((s) => s.model))].join("+").slice(0, 80)])).catch(() => {}); // a failed settle leaves the hold, which is the safe side
  let value: T;
  try { value = await work(meter); } catch (e) { await settle(); throw e; }
  await settle();
  return { value, used: await usedToday(me.id).catch(() => null) };
}
