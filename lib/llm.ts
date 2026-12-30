import "server-only";
import { wavSeconds, type Spend } from "./prices";
import { report, whereAmI } from "./report";

/** Collects what each call used, for the spending cap. Filled even when the call fails or loses a race. */
export type Meter = Spend[];

export class AiError extends Error { constructor(public code: "no_key" | "quota" | "timeout" | "failed", msg: string, public info?: { service: string; model: string; status: number }) { super(msg); } }

/** The only thing that is ever logged about a failed call: who, what status, how long, our own code. Never what was said or what came back. */
export const note = (service: string, model: string, status: number, ms: number, code: string) => console.error(JSON.stringify({ at: "ai", service, model, status, ms, code }));

const GEMINI = "https://generativelanguage.googleapis.com/v1beta/models";
// 3.8 Flash has been slow since late November 2026, worst with a response schema, so 3.6 goes first.
const models = () => (process.env.GEMINI_MODEL_ORDER || "gemini-3.6-flash,gemini-3.8-flash,gemini-3.5-flash-lite").split(",").map((s) => s.trim()).filter(Boolean);
const gBase = () => process.env.GEMINI_BASE_URL || GEMINI;

async function post(url: string, headers: Record<string, string>, body: BodyInit, ms: number, cancel?: AbortSignal) {
  try {
    const r = await fetch(url, { method: "POST", headers, body, signal: cancel ? AbortSignal.any([cancel, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms) });
    return { status: r.status, text: await r.text() };
  } catch (e) {
    return { status: (e as Error).name === "TimeoutError" ? 408 : 0, text: "" }; // the error's own words are dropped on purpose
  }
}

/** Models that were slow or down a moment ago go to the back of the queue. */
const slowUntil = new Map<string, number>();
const rest = (m: string) => slowUntil.set(m, Date.now() + 180_000);
type Try<T> = { name: string; run: (cancel: AbortSignal) => Promise<T> };
/** Start one; if it fails, or hasn't answered after a few seconds, start the next beside it. First good answer wins. */
export function race<T>(all: Try<T>[], wait: number): Promise<{ out: T; by: string }> {
  const now = Date.now(), late = (t: Try<T>) => Number((slowUntil.get(t.name) || 0) > now);
  const queue = [...all].sort((a, b) => late(a) - late(b));
  return new Promise((ok, bad) => {
    const stops = new Map<string, AbortController>(), running = new Map<string, Promise<unknown>>(); let over = false, live = 0, timer: ReturnType<typeof setTimeout> | undefined, err: unknown;
    const next = () => {
      clearTimeout(timer);
      const t = queue.shift();
      if (!t) { if (!live) { over = true; bad(err); } return; }
      const c = new AbortController(), at = Date.now(); stops.set(t.name, c); live++;
      if (queue.length) timer = setTimeout(next, wait);
      const p = t.run(c.signal); running.set(t.name, p.catch(() => {}));
      p.then((out) => {
        if (over) return;
        over = true; clearTimeout(timer); stops.delete(t.name);
        const others = [...stops.keys()].filter((n) => n !== t.name).map((n) => running.get(n));
        stops.forEach((x, n) => { rest(n); x.abort(); }); // the ones still thinking were too slow
        console.log(`${t.name} answered in ${((Date.now() - at) / 1000).toFixed(1)} s`);
        // Give the stopped ones a moment to finish their own bookkeeping, so what they may have cost is counted before the answer goes back.
        Promise.race([Promise.all(others), new Promise((r) => setTimeout(r, 300))]).then(() => ok({ out, by: t.name }));
      }, (e) => {
        if (over) return;
        live--; stops.delete(t.name); rest(t.name);
        if (!(err instanceof AiError && err.code === "quota")) err = e;
        next();
      });
    };
    next();
  });
}

// The API has more than one accepted way to ask for JSON. Try the documented one, then plainer ones, and remember what worked.
const shapeFor = new Map<string, number>();
const SHAPES: ((schema: object) => object)[] = [
  (schema) => ({ responseFormat: { text: { mimeType: "application/json", schema } }, thinkingConfig: { thinkingLevel: "low" } }),
  (schema) => ({ responseMimeType: "application/json", responseJsonSchema: schema, thinkingConfig: { thinkingLevel: "low" } }),
  () => ({ responseMimeType: "application/json", thinkingConfig: { thinkingLevel: "low" } }),
  () => ({ responseMimeType: "application/json" }),
];

async function gemini(model: string, system: string, parts: object[], schema: object | null, ms: number, cancel?: AbortSignal, meter?: Meter, inTok = 1000): Promise<string> {
  let last = { status: 0, text: "" };
  const t0 = Date.now();
  for (let s = schema ? shapeFor.get(model) ?? (model.includes("3.8") ? 2 : 0) : SHAPES.length - 1; s < SHAPES.length; s++) {
    const sys = schema ? `${system}\n\nJSON schema:\n${JSON.stringify(schema)}` : system;
    last = await post(`${gBase()}/${model}:generateContent`, { "x-goog-api-key": process.env.GEMINI_API_KEY!, "content-type": "application/json" },
      JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: "user", parts }], ...(schema ? { generationConfig: SHAPES[s](schema) } : {}) }), ms, cancel);
    if (last.status === 200) {
      if (schema) shapeFor.set(model, s);
      let body: { candidates?: { content?: { parts?: { thought?: boolean; text?: string }[] } }[]; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number } };
      try { body = JSON.parse(last.text); } catch { meter?.push({ service: "gemini", model, prompt: inTok, output: 1000, estimated: true }); note("gemini", model, 200, Date.now() - t0, "bad_reply"); throw new AiError("failed", "Bad reply"); }
      const u = body.usageMetadata; // thinking tokens are billed as output
      meter?.push(u?.promptTokenCount ? { service: "gemini", model, prompt: u.promptTokenCount, output: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0), estimated: false } : { service: "gemini", model, prompt: inTok, output: 1000, estimated: true });
      const out = (body.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
      if (!out) throw new AiError("failed", "Empty reply");
      return out;
    }
    if (last.status !== 400) break; // only a rejected request shape is worth another shape
  }
  const code = last.status === 429 ? "quota" : last.status === 408 ? "timeout" : "failed";
  // A call we gave up on (too slow, or the other model won) may still be billed. No numbers came back, so it is counted by estimate.
  if (last.status === 408 || (cancel?.aborted && last.status === 0)) meter?.push({ service: "gemini", model, prompt: inTok, output: 500, estimated: true });
  if (!cancel?.aborted) note("gemini", model, last.status, Date.now() - t0, code);
  throw new AiError(code, `${model} ${last.status}`, { service: "gemini", model, status: last.status });
}

async function groq(system: string, user: string, schema: object, ms: number, cancel?: AbortSignal, meter?: Meter): Promise<string> {
  const t0 = Date.now();
  const r = await post(process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1/chat/completions", { authorization: `Bearer ${process.env.GROQ_API_KEY}`, "content-type": "application/json" },
    JSON.stringify({ model: "openai/gpt-oss-120b", messages: [{ role: "system", content: system }, { role: "user", content: user }], response_format: { type: "json_schema", json_schema: { name: "note", strict: true, schema } } }), ms, cancel);
  if (r.status === 200) { try { const j = JSON.parse(r.text); meter?.push({ service: "groq", model: "openai/gpt-oss-120b", prompt: j.usage?.prompt_tokens ?? Math.ceil((system.length + user.length) / 2), output: j.usage?.completion_tokens ?? 1000, estimated: !j.usage }); return j.choices[0].message.content; } catch { note("groq", "gpt-oss-120b", 200, Date.now() - t0, "bad_reply"); throw new AiError("failed", "Bad reply"); } }
  if (r.status === 408 || (cancel?.aborted && r.status === 0)) meter?.push({ service: "groq", model: "openai/gpt-oss-120b", prompt: Math.ceil((system.length + user.length) / 2), output: 500, estimated: true });
  if (!cancel?.aborted) note("groq", "gpt-oss-120b", r.status, Date.now() - t0, r.status === 429 ? "quota" : "failed");
  throw new AiError(r.status === 429 ? "quota" : "failed", `groq ${r.status}`, { service: "groq", model: "gpt-oss-120b", status: r.status });
}

const parse = <T,>(s: string): T => JSON.parse(s.replace(/^\s*```(?:json)?/i, "").replace(/```\s*$/, ""));

export async function askJson<T>(system: string, user: string, schema: object, jpeg?: string, meter?: Meter): Promise<{ out: T; by: string }> {
  const tries: Try<T>[] = [], inTok = Math.ceil((system.length + user.length + JSON.stringify(schema).length) / 2) + (jpeg ? 2000 : 0);
  if (process.env.GEMINI_API_KEY) for (const m of models()) tries.push({ name: m, run: async (c) => parse<T>(await gemini(m, system, [...(jpeg ? [{ inlineData: { mimeType: "image/jpeg", data: jpeg } }] : []), { text: user }], schema, 30_000, c, meter, inTok)) });
  if (process.env.GROQ_API_KEY && !jpeg) tries.splice(Math.min(1, tries.length), 0, { name: "groq", run: async (c) => parse<T>(await groq(system, user, schema, 20_000, c, meter)) });
  if (!tries.length) throw new AiError("no_key", "No key");
  try { return await race(tries, Number(process.env.GEMINI_HEDGE_MS) || (jpeg ? 10_000 : 6000)); } catch (e) { throw e instanceof AiError ? e : new AiError("failed", "Unreadable reply"); }
}

export async function transcribe(wav: ArrayBuffer, prompt: string, keyterms: string[], lang = "unknown", meter?: Meter): Promise<{ text: string; by: string; lang?: string }> {
  const seconds = wavSeconds(wav.byteLength);
  const { SARVAM_API_KEY: sk, GEMINI_API_KEY: gk } = process.env;
  if (!sk && !gk) throw new AiError("no_key", "No key");
  let err: unknown, silent = false;
  if (sk) {
    for (const terms of keyterms.length ? [keyterms, []] : [[]]) {
      const f = new FormData();
      f.append("file", new Blob([wav], { type: "audio/wav" }), "clip.wav");
      f.append("model", "saaras:v4");
      f.append("mode", "codemix");
      f.append("language_code", lang);
      if (terms.length) f.append("keyterms", JSON.stringify(terms));
      const t0 = Date.now();
      const r = await post(process.env.SARVAM_BASE_URL || "https://api.sarvam.ai/speech-to-text", { "api-subscription-key": sk }, f, 20_000);
      if (r.status === 200 || r.status === 408) meter?.push({ service: "sarvam", model: "saaras:v4", prompt: 0, output: 0, seconds, estimated: r.status !== 200 }); // billed by the second of audio sent
      if (r.status === 200) {
        let j: { transcript?: string; language_code?: string; language_probability?: number };
        try { j = JSON.parse(r.text); } catch { note("sarvam", "saaras:v4", 200, Date.now() - t0, "bad_reply"); err = new AiError("failed", "Bad reply"); break; }
        const text = String(j.transcript || "").trim();
        console.log(`sarvam heard ${text.length} letters, language ${j.language_code || lang} (${j.language_probability ?? "set"})`);
        if (text) return { text, by: "sarvam", lang: j.language_code || lang };
        silent = true; break; // there was sound but no words: ask the second listener
      }
      const code = r.status === 429 ? "quota" : r.status === 408 ? "timeout" : "failed";
      note("sarvam", "saaras:v4", r.status, Date.now() - t0, code);
      err = new AiError(code, `sarvam ${r.status}`, { service: "sarvam", model: "saaras:v4", status: r.status });
      if (r.status !== 400) break;
    }
  }
  if (gk) {
    const order = [...models()].sort((a, b) => Number(b.includes("lite")) - Number(a.includes("lite"))); // fastest first for speech
    try {
      const { out, by } = await race(order.map((m) => ({ name: m, run: (c: AbortSignal) => gemini(m, prompt, [{ inlineData: { mimeType: "audio/wav", data: Buffer.from(wav).toString("base64") } }, { text: "Transcribe this clip." }], null, 20_000, c, meter, Math.ceil(seconds * 32) + Math.ceil(prompt.length / 2)) })), 6000);
      return { text: /^\W*no speech\W*$/i.test(out.trim()) ? "" : out.trim(), by };
    } catch (e) { err = e; }
  }
  if (silent) return { text: "", by: "sarvam" };
  throw err instanceof AiError ? err : new AiError("failed", "Failed");
}

// ---- request guard: the link is public and the keys are not ----
const hits = new Map<string, number[]>();
/** A request that names another site as its origin is refused. */
export function sameOrigin(req: Request): boolean {
  const o = req.headers.get("origin"), h = req.headers.get("x-forwarded-host") || req.headers.get("host");
  return !(o && h && new URL(o).host !== h);
}
export function guard(req: Request, perMinute: number): Response | null {
  if (!sameOrigin(req)) return fail(403, "origin");
  const k = (req.headers.get("x-forwarded-for") || "local").split(",")[0] + new URL(req.url).pathname, now = Date.now();
  const a = (hits.get(k) || []).filter((t) => now - t < 60_000);
  if (a.length >= perMinute) return fail(429, "slow_down");
  a.push(now); hits.set(k, a);
  if (hits.size > 5000) hits.clear();
  return null;
}
export const reply = (r: { out: unknown; by: string }, used: number | null = null) => Response.json(r.out, { headers: { "x-ai": r.by, ...(used === null ? {} : { "x-ai-used": String(used) }) } });
export const fail = (status: number, code: string) => Response.json({ error: code }, { status });
/** An AI route's catch. A failure that got this far means every model was tried. It is reported with codes only, never the error's own words. */
export const failFrom = (e: unknown, route = "") => (e instanceof AiError ? (e.code !== "quota" && e.code !== "no_key" && void report({ code: route === "transcribe" ? "speech_failed" : "ai_failed", route, ...e.info, ...whereAmI() }),  fail(e.code === "quota" ? 429 : e.code === "no_key" ? 503 : 502, e.code)) : (console.error(JSON.stringify({ at: "route", code: "unexpected", type: e instanceof Error ? e.name : "unknown" })), void report({ code: "route_crashed", route, ...whereAmI() }), fail(500, "failed")));
