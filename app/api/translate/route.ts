import { TRANSLATE_PROMPT, TRANSLATE_SCHEMA } from "@/lib/prompts";
import { LANGS, type Lang } from "@/lib/slip";
import { askJson, fail, failFrom, guard, reply } from "@/lib/llm";
export const maxDuration = 60;
export async function POST(req: Request) {
  const no = guard(req, 20); if (no) return no;
  try {
    const { lines, lang } = await req.json();
    if (!Array.isArray(lines) || !lines.length || lines.length > 25 || !(lang in LANGS) || JSON.stringify(lines).length > 6000) return fail(413, "size");
    const r = await askJson<{ lines: string[] }>(TRANSLATE_PROMPT(LANGS[lang as Lang].english), JSON.stringify(lines), TRANSLATE_SCHEMA);
    return reply(r);
  } catch (e) { return failFrom(e); }
}
