import "server-only";
import { fail, guard, sameOrigin } from "../llm";
import { clinicMode, missing } from "./mode";
import { asPerson } from "./db";
import { whoAmI, type Me, type Role } from "./session";

type Options = { per?: number; roles?: Role[]; allowChange?: boolean; consent?: boolean };
/**
 * Every API route starts here. Demo mode: today's rules, no login. Clinic mode: settings must be complete (or 503), the request must come from this site,
 * the person must be signed in and still active, and their role must fit the route.
 */
export async function gate(req: Request, o: Options = {}): Promise<{ me: Me | null } | Response> {
  if (!clinicMode()) { const no = o.per ? guard(req, o.per) : null; return no || { me: null }; }
  if (missing().length) return fail(503, "not_set_up");
  if (!sameOrigin(req)) return fail(403, "origin");
  const me = await whoAmI(req);
  if (me instanceof Response) return me;
  if (me.mustChange && !o.allowChange) return fail(403, "change_password");
  if (!(o.roles || ["owner", "doctor"]).includes(me.role)) return fail(403, "not_allowed");
  // An AI route only runs for a visit whose latest consent answer is "yes". After a "no" or a withdrawal it refuses, whatever the page does.
  if (o.consent) {
    const visit = req.headers.get("x-visit-id") || "";
    if (!/^[\w-]{1,64}$/.test(visit)) return fail(403, "no_consent");
    try {
      const [c] = await asPerson(me.id, (run) => run<{ answer: string }>("select answer from public.consents where visit_id = $1 order by at desc limit 1", [visit]));
      if (c?.answer !== "yes") return fail(403, "no_consent");
    } catch { return fail(503, "database"); }
  }
  return { me }; // the per-minute limit is kept by the database together with the spending cap
}
