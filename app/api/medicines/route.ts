import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fail } from "@/lib/llm";
import { cleanName, GENERICS } from "@/lib/formulary";
import { asPerson } from "@/lib/server/db";
import { gate } from "@/lib/server/gate";
export const dynamic = "force-dynamic";

/** The names doctors in this clinic confirmed. */
export async function GET(req: Request) {
  const g = await gate(req); if (g instanceof Response) return g;
  if (!g.me) return Response.json({ items: [] });
  try { return Response.json({ items: await asPerson(g.me.id, (run) => run("select name, generic from public.clinic_medicines order by name")) }); } catch { return fail(503, "database"); }
}
let extra: Set<string> | null = null;
/** Ingredients only the imported list has. Read once. */
function importedIngredients() {
  if (!extra) { try { extra = new Set((JSON.parse(readFileSync(join(process.cwd(), "public", "medicines.json"), "utf8")) as { ingredients?: string[] }).ingredients || []); } catch { extra = new Set(); } }
  return extra;
}
/** { name, generic }: confirm a name once for the clinic. Every ingredient must be one we know about, so a typo can't make a name safe-looking. */
export async function POST(req: Request) {
  const g = await gate(req); if (g instanceof Response) return g;
  const b = await req.json().catch(() => null);
  const name = typeof b?.name === "string" ? cleanName(b.name) : "", generic = typeof b?.generic === "string" ? b.generic.toLowerCase().trim() : "";
  const parts: string[] = generic.split(/\s*\+\s*/);
  if (!g.me) return Response.json({ ok: true }); // demo: the page keeps it on this device
  if (!/^[a-z][a-z ]{1,59}$/.test(name) || !generic || generic.length > 120 || !(GENERICS.has(generic) || parts.every((p) => GENERICS.has(p) || importedIngredients().has(p)))) return fail(400, "invalid");
  try {
    await asPerson(g.me.id, (run) => run("insert into public.clinic_medicines (clinic_id, name, generic) values ($1, $2, $3) on conflict (clinic_id, name) do nothing", [g.me!.clinic, name, parts.join(" + ")]));
    return Response.json({ ok: true });
  } catch { return fail(503, "database"); }
}
