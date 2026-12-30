import "server-only";
import { fail, guard, sameOrigin } from "../llm";
import { clinicMode, missing } from "./mode";
import { whoAmI, type Me, type Role } from "./session";

type Options = { per?: number; roles?: Role[]; allowChange?: boolean };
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
  const no = o.per ? guard(req, o.per) : null;
  return no || { me };
}
