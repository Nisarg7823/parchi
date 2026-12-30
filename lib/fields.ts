// What a doctor may type into the number boxes. Values stay strings, so saved visits, checks and the printed slip keep working.

const INDIC = [0x966, 0xae6, 0x9e6, 0xbe6, 0xc66, 0xce6]; // Devanagari, Gujarati, Bengali, Tamil, Telugu, Kannada
const latin = (s: string) => s.replace(/[०-९૦-૯০-৯௦-௯౦-౯೦-೯]/g, (c) => { const n = c.charCodeAt(0), z = INDIC.find((x) => n >= x && n <= x + 9)!; return String(n - z); });

/** Digits only, at most 10. A pasted +91, 0091, 91 or 0 in front is removed. */
export function cleanPhone(raw: string): string {
  let d = latin(raw).replace(/\D/g, "").replace(/^0+/, "");
  if (d.length > 10 && d.startsWith("91")) d = d.slice(2).replace(/^0+/, "");
  return d.slice(0, 10);
}
export const phoneOk = (s: string) => s === "" || /^[6-9]\d{9}$/.test(s);
/** What is wrong with the number, or "". A full-length number with a wrong start must not be called incomplete. */
export const phoneProblem = (s: string) => phoneOk(s) ? "" : /^[6-9]/.test(s) ? "The phone number isn't complete. Finish it or clear it." : "Indian mobile numbers start with 6, 7, 8 or 9. Check the number or clear it.";
/** Clinic numbers can be landlines. */
export const cleanClinicPhone = (raw: string) => latin(raw).replace(/[^\d+\-\s,/()]/g, "").slice(0, 40);

/** Digits with at most one dot. Letters, signs and extra digits never get in. */
export function cleanNumber(raw: string, whole = 3, decimals = 0): string {
  const s = latin(raw).replace(/[^\d.]/g, ""), i = s.indexOf(".");
  const a = (i < 0 ? s : s.slice(0, i)).slice(0, whole);
  if (!decimals || i < 0) return a;
  return `${a || "0"}.${s.slice(i + 1).replace(/\./g, "").slice(0, decimals)}`;
}

export const UNITS = ["tablet", "capsule", "ml", "puff", "drop", "sachet", "unit"] as const;
export type Unit = (typeof UNITS)[number];
/** Tablets can be halved or quartered and liquids measured. The rest are counted. */
export const decimalsFor = (u: Unit) => (u === "tablet" || u === "ml" ? 2 : 0);
export const unitFor = (form: string): Unit =>
  /caps?/i.test(form) ? "capsule" : /syrup|syp|susp|solution/i.test(form) ? "ml" : /inhal|puff|spray/i.test(form) ? "puff" : /drop/i.test(form) ? "drop" : /sachet|powder/i.test(form) ? "sachet" : /inj/i.test(form) ? "ml" : "tablet";

export type Qty = { n: string; unit: Unit } | { text: string };
/** Splits "1 tablet" into a number and a unit. Anything it can't split safely comes back whole, so nothing is lost. */
export function parseQty(qty: string, form: string): Qty {
  const s = latin(qty).trim().toLowerCase();
  if (!s) return { n: "", unit: unitFor(form) };
  const t = s.replace(/^(?:a )?half\b(?: a)?/, "0.5").replace(/^(?:a )?quarter\b(?: a)?/, "0.25").replace(/^(\d+)\s*½/, "$1.5").replace(/^½/, "0.5").replace(/^¼/, "0.25");
  const m = t.match(/^(\d{1,3}(?:\.\d{1,2})?)\s*(tablets?|tabs?|capsules?|caps?|ml|puffs?|drops?|sachets?|units?)?\.?$/);
  if (!m) return { text: qty };
  const u = m[2]?.replace(/s$/, "").replace(/^tab$/, "tablet").replace(/^cap$/, "capsule") as Unit | undefined;
  return { n: m[1], unit: u ?? unitFor(form) };
}
export function joinQty(n: string, unit: Unit): string {
  const x = Number(n);
  return n === "" || !(x > 0) ? "" : `${x} ${unit}${x > 1 && unit !== "ml" ? "s" : ""}`;
}
/** For the printed slip: half a tablet reads better as a fraction than as 0.5. */
export const qtyWords = (qty: string) => qty.replace(/^half(?= )/i, "½").replace(/^0\.5(?= tab)/, "½").replace(/^0\.25(?= tab)/, "¼").replace(/^0\.75(?= tab)/, "¾").replace(/^(\d+)\.5(?= tab)/, "$1½");

const SPANS = ["days", "weeks", "months"] as const;
export type Span = (typeof SPANS)[number];
export function parseSpan(d: string): { n: string; unit: Span } | { text: string } {
  if (!d.trim()) return { n: "", unit: "days" };
  const m = latin(d).trim().match(/^(\d{1,3})\s*(day|week|month)s?$/i);
  return m ? { n: m[1], unit: `${m[2].toLowerCase()}s` as Span } : { text: d };
}
export const joinSpan = (n: string, unit: Span) => (Number(n) > 0 ? `${Number(n)} ${Number(n) === 1 ? unit.slice(0, -1) : unit}` : "");
