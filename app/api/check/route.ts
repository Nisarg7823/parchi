import { CHECK_PROMPT, CHECK_SCHEMA } from "@/lib/prompts";
import { askJson, fail, failFrom, reply } from "@/lib/llm";
import { gate } from "@/lib/server/gate";
export const maxDuration = 60;
export async function POST(req: Request) {
  const g = await gate(req, { per: 20, consent: true }); if (g instanceof Response) return g;
  try {
    const { transcript, note } = await req.json();
    if (typeof transcript !== "string" || typeof note !== "string" || transcript.length > 24_000 || note.length > 12_000) return fail(413, "size");
    return reply(await askJson(CHECK_PROMPT, `TRANSCRIPT:\n<<<\n${transcript}\n>>>\n\nNOTE:\n<<<\n${note}\n>>>`, CHECK_SCHEMA));
  } catch (e) { return failFrom(e); }
}
