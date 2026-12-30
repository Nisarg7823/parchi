// What counts as an odd reading. One set of limits, used by the slip's checks and by the front desk, so the two can never disagree.
// These are the limits the checks always had. Nothing here was added or changed.
export const bpOdd = (sys: number, dia: number) => sys > 260 || sys < 60 || dia > 160 || dia < 30 || dia >= sys;
export const tempOdd = (n: number) => !((n >= 34 && n <= 43) || (n >= 93 && n <= 109)); // °C or °F
export const spo2Odd = (n: number) => n > 100 || n < 50;
export const pulseOdd = (n: number) => n > 230 || n < 25;

export type Reading = "bp" | "pulse" | "temp" | "spo2" | "sugar";
export const LABEL: Record<Reading, string> = { bp: "BP", pulse: "Pulse", temp: "Temp", spo2: "SpO2", sugar: "Sugar" };
/** What a doctor sees on the slip. "BP 150/90", "Pulse 88". */
export const lineFor = (k: Reading, v: string) => `${LABEL[k]} ${v}`;
/** Which reading a written line is about, and its value, so a desk reading and a spoken one can be compared. */
export function readingOf(text: string): { kind: Reading; value: string } | null {
  const bp = text.match(/(\d{2,4})\s*\/\s*(\d{2,3})/);
  if (bp) return { kind: "bp", value: `${Number(bp[1])}/${Number(bp[2])}` };
  const n = text.match(/\d+(?:\.\d+)?/);
  if (!n) return null;
  const kind: Reading | null = /temp|fever/i.test(text) ? "temp" : /spo|sat|oxygen/i.test(text) ? "spo2" : /pulse|heart rate|\bhr\b/i.test(text) ? "pulse" : /sugar|glucose|\brbs\b|\bfbs\b/i.test(text) ? "sugar" : null;
  return kind ? { kind, value: String(Number(kind === "spo2" ? (text.replace(/spo2/i, "").match(/\d+(?:\.\d+)?/) || n)[0] : n[0])) } : null;
}
/** Is this typed value odd? null means fine. */
export function oddReading(k: Reading, v: string): boolean {
  if (k === "bp") { const m = v.match(/^(\d{2,4})\/(\d{2,3})$/); return !m || bpOdd(Number(m[1]), Number(m[2])); }
  const n = Number(v);
  return k === "temp" ? tempOdd(n) : k === "spo2" ? spo2Odd(n) : k === "pulse" ? pulseOdd(n) : false; // sugar has no limit in the checks, so none is added here
}
/** The same question the desk asks, in words. */
export const askRight = (k: Reading, v: string) => `${LABEL[k]} ${v}. Is that right?`;
