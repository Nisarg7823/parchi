import { CONSENT_VERSION } from "@/lib/consent-text";
import { fail } from "@/lib/llm";
import { asPerson } from "@/lib/server/db";
import { gate } from "@/lib/server/gate";

/** { visit, answer: yes | no | withdrawn, by: patient | guardian, guardian }. Doctors and assistants may record it; nobody can change one afterwards. */
export async function POST(req: Request) {
  const g = await gate(req, { roles: ["owner", "doctor", "assistant"] }); if (g instanceof Response) return g;
  const b = await req.json().catch(() => null);
  const visit = typeof b?.visit === "string" && /^[\w-]{1,64}$/.test(b.visit) ? b.visit : "", answer = b?.answer, by = b?.by === "guardian" ? "guardian" : "patient";
  const guardian = typeof b?.guardian === "string" ? b.guardian.trim().slice(0, 80) : "";
  if (!visit || !["yes", "no", "withdrawn"].includes(answer) || (by === "guardian" && !guardian)) return fail(400, "invalid");
  try {
    await asPerson(g.me!.id, (run) => run("insert into public.consents (clinic_id, visit_id, answer, given_by, guardian_name, wording) values ($1, $2, $3, $4, $5, $6)", [g.me!.clinic, visit, answer, by, by === "guardian" ? guardian : "", CONSENT_VERSION]));
    return Response.json({ ok: true });
  } catch { return fail(503, "database"); }
}
