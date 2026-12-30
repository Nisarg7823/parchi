import { ASR_PROMPT } from "@/lib/prompts";
import { fail, failFrom, guard, transcribe } from "@/lib/llm";
export const maxDuration = 60;
export async function POST(req: Request) {
  const no = guard(req, 40); if (no) return no;
  try {
    const wav = await req.arrayBuffer();
    if (wav.byteLength < 1000 || wav.byteLength > 1_200_000) return fail(413, "size");
    const terms = (req.headers.get("x-terms") || "").split(",").map((s) => decodeURIComponent(s).trim()).filter((s) => s && s.length <= 64).slice(0, 50);
    return Response.json(await transcribe(wav, ASR_PROMPT, terms));
  } catch (e) { return failFrom(e); }
}
