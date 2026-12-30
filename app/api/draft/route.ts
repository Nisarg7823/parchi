import { DRAFT_PROMPT, DRAFT_SCHEMA, draftInput } from "@/lib/prompts";
import { askJson, fail, failFrom, guard, reply } from "@/lib/llm";
export const maxDuration = 60;
export async function POST(req: Request) {
  const no = guard(req, 20); if (no) return no;
  try {
    const { transcript, last } = await req.json();
    if (typeof transcript !== "string" || !transcript.trim() || transcript.length > 24_000) return fail(413, "size");
    return reply(await askJson(DRAFT_PROMPT, draftInput(transcript, last && Array.isArray(last.meds) ? { ...last, meds: last.meds.slice(0, 25) } : undefined), DRAFT_SCHEMA));
  } catch (e) { return failFrom(e); }
}
