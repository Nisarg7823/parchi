import { fail } from "@/lib/llm";
import { clinicMode, missing, showcaseRoles, signUpOpen } from "@/lib/server/mode";
import { whoAmI } from "@/lib/server/session";
export const dynamic = "force-dynamic";

/** What the page asks first: which mode, and who is signed in. */
export async function GET(req: Request) {
  if (!clinicMode()) return Response.json({ mode: "demo" });
  if (missing().length) return fail(503, "not_set_up");
  const me = await whoAmI(req);
  return me instanceof Response ? me : Response.json({ mode: "clinic", me, ...(me.shared ? { showcase: true } : showcaseRoles().length || signUpOpen() ? { trial: true } : {}) }, { headers: { "cache-control": "private, no-store" } });
}
