import { SPOKEN, type Spoken } from "@/lib/spoken";
import { ASR_PROMPT } from "@/lib/prompts";
import { fail, failFrom, transcribe } from "@/lib/llm";
import { gate } from "@/lib/server/gate";
export const maxDuration = 60;
export async function POST(req: Request) {
  const g = await gate(req, { per: 40, consent: true }); if (g instanceof Response) return g;
  try {
    const wav = await req.arrayBuffer();
    if (wav.byteLength < 1000 || wav.byteLength > 1_200_000) return fail(413, "size");
    const terms = (req.headers.get("x-terms") || "").split(",").map((s) => decodeURIComponent(s).trim()).filter((s) => s && s.length <= 64).slice(0, 50);
    const asked = req.headers.get("x-lang") || "unknown", lang = (asked in SPOKEN ? asked : "unknown") as Spoken;
    return Response.json(await transcribe(wav, lang === "unknown" ? ASR_PROMPT : `${ASR_PROMPT}\n- The main language here is ${SPOKEN[lang][1]}. Do not write it as another language.`, terms, lang));
  } catch (e) { return failFrom(e); }
}
