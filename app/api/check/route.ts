import { CHECK_PROMPT, CHECK_SCHEMA } from "@/lib/prompts";
import { askJson, fail, failFrom, guard, reply } from "@/lib/llm";
export const maxDuration = 60;
export async function POST(req: Request) {
  const no = guard(req, 20); if (no) return no;
  try {
    const { transcript, note } = await req.json();
    if (typeof transcript !== "string" || typeof note !== "string" || transcript.length > 24_000 || note.length > 12_000) return fail(413, "size");
    return reply(await askJson(CHECK_PROMPT, `TRANSCRIPT:\n<<<\n${transcript}\n>>>\n\nNOTE:\n<<<\n${note}\n>>>`, CHECK_SCHEMA));
  } catch (e) { return failFrom(e); }
}
