import { DRAFT_PROMPT, DRAFT_SCHEMA, draftInput } from "@/lib/prompts";
import { askJson, fail, failFrom, reply } from "@/lib/llm";
import { gate } from "@/lib/server/gate";
export const maxDuration = 60;
export async function POST(req: Request) {
  const g = await gate(req, { per: 20, consent: true }); if (g instanceof Response) return g;
  try {
    const { transcript, last } = await req.json();
    if (typeof transcript !== "string" || !transcript.trim() || transcript.length > 24_000) return fail(413, "size");
    return reply(await askJson(DRAFT_PROMPT, draftInput(transcript, last && Array.isArray(last.meds) ? { ...last, meds: last.meds.slice(0, 25) } : undefined), DRAFT_SCHEMA));
  } catch (e) { return failFrom(e); }
}
