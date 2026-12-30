import { DRAFT_PROMPT, DRAFT_SCHEMA, draftInput } from "@/lib/prompts";
import { askJson, fail, failFrom, reply } from "@/lib/llm";
import { gate } from "@/lib/server/gate";
import { metered } from "@/lib/server/spend";
import { holdText } from "@/lib/prices";

export const maxDuration = 60;
export async function POST(req: Request) {
  const g = await gate(req, { per: 20, consent: true }); if (g instanceof Response) return g;
  try {
    const { transcript, last } = await req.json();
    if (typeof transcript !== "string" || !transcript.trim() || transcript.length > 24_000) return fail(413, "size");
    const input = draftInput(transcript, last && Array.isArray(last.meds) ? { ...last, meds: last.meds.slice(0, 25) } : undefined), early = req.headers.get("x-draft") === "early";
    const r = await metered(g.me, { kind: early ? "early" : "draft", per: 20, urgent: !early, hold: holdText("draft", DRAFT_PROMPT.length + input.length) }, (m) => askJson(DRAFT_PROMPT, input, DRAFT_SCHEMA, undefined, m));
    return r instanceof Response ? r : reply(r.value, r.used);
  } catch (e) { return failFrom(e, "draft"); }
}
