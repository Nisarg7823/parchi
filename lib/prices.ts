// What the AI services charge, so a daily cap can be kept. Read from the providers' own pages on 30 December 2026:
//   Gemini: https://ai.google.dev/gemini-api/docs/pricing (now served at aistudio.google.com/docs/pricing), paid tier, standard.
//   Sarvam: https://www.sarvam.ai/api-pricing, pay as you go: speech to text ₹0.49 a minute (about ₹29.4 an hour). Rounded up to ₹30 an hour here.
// Prices change. When they do, change this file and nothing else.
export const PRICES_AS_OF = "2026-12-30";
type Rate = { in: number; out: number }; // US dollars per million tokens. Thinking tokens are billed as output.
const TABLE: Record<string, { now: Rate; from?: string; later?: Rate }> = {
  // $0.75 / $3.75 through 31 December 2026, then $1.50 / $7.50. Both models are listed at the same price on the page.
  "gemini-3.6-flash": { now: { in: 0.75, out: 3.75 }, from: "2027-01-01T00:00:00+05:30", later: { in: 1.5, out: 7.5 } },
  "gemini-3.8-flash": { now: { in: 0.75, out: 3.75 }, from: "2027-01-01T00:00:00+05:30", later: { in: 1.5, out: 7.5 } },
  "gemini-3.5-flash-lite": { now: { in: 0.3, out: 2.5 } },
};
export const SARVAM_INR_PER_HOUR = 30;
export const inrPerUsd = () => Number(process.env.INR_PER_USD) || 85; // rupees to the dollar. A lower number counts speech as dearer, which is the safe side, so set it to the real rate or a little below

const rateAt = (e: (typeof TABLE)[string], at: Date): Rate => (e.from && e.later && at >= new Date(e.from) ? e.later : e.now);
/** A model that isn't in the table is charged at the dearest price in it, input and output separately. */
export function rateFor(model: string, at = new Date()): Rate {
  const e = TABLE[model]; if (e) return rateAt(e, at);
  const all = Object.values(TABLE).map((x) => rateAt(x, at));
  return { in: Math.max(...all.map((r) => r.in)), out: Math.max(...all.map((r) => r.out)) };
}
/** Millionths of a dollar, rounded up. (A price in dollars per million tokens is the same number as micros per token.) */
export const tokenMicros = (model: string, prompt: number, output: number, at = new Date()) => { const r = rateFor(model, at); return Math.ceil(prompt * r.in + output * r.out); };
export const sarvamMicros = (seconds: number) => Math.ceil(((seconds / 3600) * SARVAM_INR_PER_HOUR / inrPerUsd()) * 1e6);
export const usd = (micros: number) => micros / 1e6;

/** One call as it was billed (or as best as can be told). */
export type Spend = { service: "gemini" | "groq" | "sarvam"; model: string; prompt: number; output: number; seconds?: number; estimated: boolean };
export const spendMicros = (s: Spend, at = new Date()) => (s.service === "sarvam" ? sarvamMicros(s.seconds ?? 0) : tokenMicros(s.model, s.prompt, s.output, at));
export const totalMicros = (all: Spend[], at = new Date()) => all.reduce((n, s) => n + spendMicros(s, at), 0);

/** The day a spend belongs to is the day in India, whatever time zone the server runs in. */
export const istDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

// ---- how much to hold before a call: the worst it could reasonably cost, at the dearest price ----
const TOKENS_PER_CHAR = 0.5; // Indian scripts use far more tokens per letter than English; this errs high
const MAX_OUT = { draft: 8000, early: 8000, check: 4000, translate: 3000, papers: 4000 } as const;
export type TextKind = keyof typeof MAX_OUT;
export function holdText(kind: TextKind, chars: number, images = 0, at = new Date()) {
  const r = rateFor("?", at), prompt = Math.ceil(chars * TOKENS_PER_CHAR) + images * 2000;
  return Math.max(1, Math.ceil(prompt * r.in + MAX_OUT[kind] * r.out));
}
/** Speech: Sarvam by the second, and if it fails Gemini hears the audio instead (about 32 tokens a second), so both can be charged. */
export function holdSpeech(seconds: number, at = new Date()) { const r = rateFor("?", at); return Math.max(1, sarvamMicros(seconds) + Math.ceil(seconds * 32 * r.in + 2000 * r.out)); }
export const wavSeconds = (bytes: number, byteRate = 32000) => Math.max(0, (bytes - 44) / byteRate);
