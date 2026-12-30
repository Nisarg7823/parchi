import { CHECK_PROMPT, CHECK_SCHEMA } from "@/lib/prompts";
import { askJson, fail, failFrom, reply } from "@/lib/llm";
import { gate } from "@/lib/server/gate";
import { metered } from "@/lib/server/spend";
import { holdText } from "@/lib/prices";

export const maxDuration = 60;
export async function POST(req: Request) {
  const g = await gate(req, { per: 20, consent: true }); if (g instanceof Response) return g;
  try {
    const { transcript, note } = await req.json();
    if (typeof transcript !== "string" || typeof note !== "string" || transcript.length > 24_000 || note.length > 12_000) return fail(413, "size");
    const input = `TRANSCRIPT:\n<<<\n${transcript}\n>>>\n\nNOTE:\n<<<\n${note}\n>>>`;
    const r = await metered(g.me, { kind: "check", per: 20, urgent: true, hold: holdText("check", CHECK_PROMPT.length + input.length) }, (m) => askJson(CHECK_PROMPT, input, CHECK_SCHEMA, undefined, m));
    return r instanceof Response ? r : reply(r.value, r.used);
  } catch (e) { return failFrom(e, "check"); }
}
