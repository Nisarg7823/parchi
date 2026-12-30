import { TRANSLATE_PROMPT, TRANSLATE_SCHEMA } from "@/lib/prompts";
import { LANGS, type Lang } from "@/lib/slip";
import { askJson, fail, failFrom, reply } from "@/lib/llm";
import { gate } from "@/lib/server/gate";
import { metered } from "@/lib/server/spend";
import { holdText } from "@/lib/prices";

export const maxDuration = 60;
export async function POST(req: Request) {
  const g = await gate(req, { per: 20, consent: true }); if (g instanceof Response) return g;
  try {
    const { lines, lang } = await req.json();
    if (!Array.isArray(lines) || !lines.length || lines.length > 25 || !(lang in LANGS) || JSON.stringify(lines).length > 6000) return fail(413, "size");
    const system = TRANSLATE_PROMPT(LANGS[lang as Lang].english), input = JSON.stringify(lines);
    const r = await metered(g.me, { kind: "translate", per: 20, urgent: true, hold: holdText("translate", system.length + input.length) }, (m) => askJson<{ lines: string[] }>(system, input, TRANSLATE_SCHEMA, undefined, m));
    return r instanceof Response ? r : reply(r.value, r.used);
  } catch (e) { return failFrom(e, "translate"); }
}
