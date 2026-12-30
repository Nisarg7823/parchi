import { PAPER_PROMPT, PAPER_SCHEMA } from "@/lib/papers";
import { askJson, fail, failFrom, reply } from "@/lib/llm";
import { gate } from "@/lib/server/gate";
import { metered } from "@/lib/server/spend";
import { holdText } from "@/lib/prices";

export const maxDuration = 60;
export async function POST(req: Request) {
  const g = await gate(req, { per: 12, consent: true }); if (g instanceof Response) return g;
  try {
    const b = await req.arrayBuffer();
    if (b.byteLength < 500 || b.byteLength > 4_000_000) return fail(413, "photo_size");
    const head = new Uint8Array(b, 0, 3);
    if (head[0] !== 0xff || head[1] !== 0xd8) return fail(415, "photo_type");
    const r = await metered(g.me, { kind: "papers", per: 12, urgent: false, hold: holdText("papers", PAPER_PROMPT.length + 20, 1) }, (m) => askJson(PAPER_PROMPT, "Read this photo.", PAPER_SCHEMA, Buffer.from(b).toString("base64"), m));
    return r instanceof Response ? r : reply(r.value, r.used);
  } catch (e) { return failFrom(e, "papers"); }
}
