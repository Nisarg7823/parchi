import { SPOKEN, type Spoken } from "@/lib/spoken";
import { ASR_PROMPT } from "@/lib/prompts";
import { fail, failFrom, transcribe } from "@/lib/llm";
import { gate } from "@/lib/server/gate";
import { metered } from "@/lib/server/spend";
import { holdSpeech, wavSeconds } from "@/lib/prices";

export const maxDuration = 60;
export async function POST(req: Request) {
  const g = await gate(req, { per: 40, consent: true }); if (g instanceof Response) return g;
  try {
    const wav = await req.arrayBuffer();
    if (wav.byteLength < 1000 || wav.byteLength > 1_200_000) return fail(413, "size");
    const terms = (req.headers.get("x-terms") || "").split(",").map((s) => decodeURIComponent(s).trim()).filter((s) => s && s.length <= 64).slice(0, 50);
    const asked = req.headers.get("x-lang") || "unknown", lang = (asked in SPOKEN ? asked : "unknown") as Spoken;
    const prompt = lang === "unknown" ? ASR_PROMPT : `${ASR_PROMPT}\n- The main language here is ${SPOKEN[lang][1]}. Do not write it as another language.`;
    const r = await metered(g.me, { kind: "transcribe", per: 40, urgent: true, hold: holdSpeech(wavSeconds(wav.byteLength)) }, (m) => transcribe(wav, prompt, terms, lang, m));
    return r instanceof Response ? r : Response.json(r.value, r.used === null ? undefined : { headers: { "x-ai-used": String(r.used) } });
  } catch (e) { return failFrom(e, "transcribe"); }
}
