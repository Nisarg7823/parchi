import { TRANSLATE_PROMPT, TRANSLATE_SCHEMA } from "@/lib/prompts";
import { LANGS, type Lang } from "@/lib/slip";
import { askJson, fail, failFrom, reply } from "@/lib/llm";
import { gate } from "@/lib/server/gate";
export const maxDuration = 60;
export async function POST(req: Request) {
  const g = await gate(req, { per: 20, consent: true }); if (g instanceof Response) return g;
  try {
    const { lines, lang } = await req.json();
    if (!Array.isArray(lines) || !lines.length || lines.length > 25 || !(lang in LANGS) || JSON.stringify(lines).length > 6000) return fail(413, "size");
    const r = await askJson<{ lines: string[] }>(TRANSLATE_PROMPT(LANGS[lang as Lang].english), JSON.stringify(lines), TRANSLATE_SCHEMA);
    return reply(r);
  } catch (e) { return failFrom(e); }
}
