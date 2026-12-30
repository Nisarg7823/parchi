import { fail } from "@/lib/llm";
import { gate } from "@/lib/server/gate";
import { showcaseRoles } from "@/lib/server/mode";
import { authClient } from "@/lib/server/session";

/** A new password of at least 10 characters. A person set up by the owner has to do this once before anything else. */
export async function POST(req: Request) {
  const g = await gate(req, { allowChange: true, roles: ["owner", "doctor", "assistant"] }); if (g instanceof Response) return g;
  if (showcaseRoles().length && !g.me!.mustChange) return fail(403, "showcase"); // shared accounts: one visitor must not lock out the next
  const b = await req.json().catch(() => null);
  const password = typeof b?.password === "string" ? b.password : "";
  if (password.length < 10 || password.length > 200) return fail(400, "short");
  const a = authClient(req);
  const { error } = await a.client.auth.updateUser({ password, data: { must_change: false } });
  if (error) return fail(400, "password_refused");
  await a.client.auth.refreshSession(); // so the next request carries the new state
  return a.apply(Response.json({ ok: true }));
}
