import { fail, sameOrigin } from "@/lib/llm";
import { clinicMode, missing } from "@/lib/server/mode";
import { authClient } from "@/lib/server/session";

export async function POST(req: Request) {
  if (!clinicMode()) return fail(404, "demo");
  if (missing().length) return fail(503, "not_set_up");
  if (!sameOrigin(req)) return fail(403, "origin");
  const a = authClient(req);
  await a.client.auth.signOut({ scope: "local" }).catch(() => {});
  const res = a.apply(Response.json({ ok: true }));
  // Whatever the client managed to clear, the cookies end here.
  for (const c of (req.headers.get("cookie") || "").split(";").map((x) => x.split("=")[0].trim()).filter((n) => n.startsWith("sb-"))) res.headers.append("set-cookie", `${c}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`);
  return res;
}
