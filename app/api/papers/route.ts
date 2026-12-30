import { PAPER_PROMPT, PAPER_SCHEMA } from "@/lib/papers";
import { askJson, fail, failFrom, reply } from "@/lib/llm";
import { gate } from "@/lib/server/gate";
export const maxDuration = 60;
export async function POST(req: Request) {
  const g = await gate(req, { per: 12, consent: true }); if (g instanceof Response) return g;
  try {
    const b = await req.arrayBuffer();
    if (b.byteLength < 500 || b.byteLength > 4_000_000) return fail(413, "photo_size");
    const head = new Uint8Array(b, 0, 3);
    if (head[0] !== 0xff || head[1] !== 0xd8) return fail(415, "photo_type");
    return reply(await askJson(PAPER_PROMPT, "Read this photo.", PAPER_SCHEMA, Buffer.from(b).toString("base64")));
  } catch (e) { return failFrom(e); }
}
