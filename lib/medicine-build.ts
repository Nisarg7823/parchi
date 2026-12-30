// Turns the two source lists into public/medicines.json. Plain functions, no files: scripts/build-medicines.mts reads the files, and the tests feed these small samples.
// Every row that can't be read cleanly is dropped and counted. Nothing is guessed.
import { cleanName, GENERICS, resolveDrug, ALL_NAMES } from "./formulary";

export type Dropped = Record<string, number>;
const drop = (d: Dropped, why: string) => { d[why] = (d[why] || 0) + 1; };

// ---- Jan Aushadhi ----
// Expected shape, one product per row, a row sometimes wrapping onto the next line:   <no.> <code> <name with form and strength> <pack> <price>
const FORM = "tablets?|capsules?|injections?|syrup|suspension|cream|ointment|gel|lotion|drops?|inhaler|respules?|solution|sachets?|granules|dry syrup|infusion|powder for injection";
const NAME_RE = new RegExp(`^(.+?)\\s+(?:${FORM})\\b`, "i");
const JA_START = /^\s*(\d{1,4})\s+(\d{2,6})\s+(\S.*)$/;
const NOT_MEDICINE = /\b(protein|pad|pads|napkin|mask|gloves?|syringe|bandage|cotton|gauze|catheter|sanitary|condom|soap|shampoo|thermometer|sticks?|lancets?|glucometer|strip|diaper|cap\b.*surgical|surgical|suture|cannula|needle)\b/i;
export type JaProduct = { ingredient: string; strength: string };
/** An ingredient name from a product name: "Amoxycillin and Potassium Clavulanate Tablets IP 625 mg" -> two ingredients. */
export function ingredientOf(name: string): string | null {
  const m = name.match(NAME_RE); if (!m) return null;
  const head = m[1].replace(/\b(eye|ear|nasal|oral|vaginal|rectal|topical|dispersible|chewable|effervescent|enteric coated|film coated|sustained release|extended release|modified release|prolonged release|gastro resistant|dry|soluble|mouth|nose|skin)\b/gi, " ").replace(/\b(i\.?p\.?|b\.?p\.?|u\.?s\.?p\.?)\b\.?/gi, " ").replace(/\s+/g, " ").trim();
  if (!head || /\d/.test(head) || head.length > 80) return null;
  const parts = head.split(/\s*(?:\+|&|\band\b|\/)\s*/i).map((x) => x.trim().toLowerCase()).filter(Boolean);
  return parts.length && parts.every((x) => /^[a-z][a-z .'-]*$/.test(x)) ? parts.join(" + ") : null;
}
export function parseJanAushadhi(text: string): { products: JaProduct[]; rows: number; dropped: Dropped } {
  const rows: string[] = [], dropped: Dropped = {};
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim(); if (!t) continue;
    if (JA_START.test(t)) rows.push(t);
    else if (rows.length && !/^(page|sr\.?\s*no|drug code|s\.?\s*no)/i.test(t) && !/^\d+$/.test(t)) rows[rows.length - 1] += " " + t; // a wrapped row
  }
  const products: JaProduct[] = [];
  for (const r of rows) {
    const body = r.match(JA_START)![3].replace(/\s+[\d.,]+\s*$/, "").replace(/\s+(?:\d+\s*['’]?s|\d+\s*x\s*\d+|\d+\s*(?:ml|gm?|mg|mcg)\b)\s*(?:\S+\s*)?$/i, "").trim();
    if (NOT_MEDICINE.test(body)) { drop(dropped, "not a medicine"); continue; }
    const ing = ingredientOf(body);
    if (!ing) { drop(dropped, "can't read the name"); continue; }
    products.push({ ingredient: ing, strength: (body.match(/(\d+(?:\.\d+)?\s*(?:mg|mcg|g|gm|iu|ml|%))/gi) || []).join(" + ") });
  }
  return { products, rows: rows.length, dropped };
}

// ---- the brand list ----
export function csvRows(text: string): string[][] {
  const out: string[][] = []; let row: string[] = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cur); cur = ""; if (row.length > 1 || row[0]) out.push(row); row = []; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); out.push(row); }
  return out;
}
const SALT = /\s*\(.*?\)|\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|gm|iu|ml|%)\b/gi;
/** "Amoxycillin (500mg)" -> "amoxycillin" -> the name our list uses ("amoxicillin"), or null if our lists don't have it. */
function ingredientName(raw: string, allowed: Set<string>): string | null {
  const x = raw.replace(SALT, " ").replace(/\s+/g, " ").trim().toLowerCase(); if (!x) return null;
  const h = resolveDrug(x);
  if (h && !h.brand && !h.generic.id.includes("+") && !h.level) return h.generic.id; // a reviewed ingredient, by any of its spellings
  return allowed.has(x) ? x : null;
}
export type Built = { v: 1; ingredients: string[]; comps: string[]; brands: Record<string, number> };
export type Report = { janAushadhi: { rows: number; read: number; dropped: Dropped; ingredients: number }; brands: { rows: number; kept: number; dropped: Dropped } };
export function buildMedicines(jaText: string, csv: string): { file: Built; report: Report } {
  const ja = parseJanAushadhi(jaText);
  const allowed = new Set<string>(); // ingredients we will accept: the reviewed list, and every single ingredient Jan Aushadhi sells
  for (const g of GENERICS.keys()) if (!g.includes("+")) allowed.add(g);
  for (const p of ja.products) for (const i of p.ingredient.split(" + ")) allowed.add(i);

  const [head, ...rows] = csvRows(csv), col = (n: string) => head.findIndex((h) => h.trim().toLowerCase() === n);
  const c = { name: col("name"), disc: col("is_discontinued"), c1: col("short_composition1"), c2: col("short_composition2"), type: col("type") };
  if (c.name < 0 || c.c1 < 0 || c.disc < 0) throw new Error(`The brand list needs the columns name, Is_discontinued and short_composition1. It has: ${head.join(", ")}`);
  const dropped: Dropped = {}, seen = new Map<string, string>(), out = new Map<string, string>(); // brand -> its one composition; brand -> why it is left out
  for (const r of rows) {
    if (/^(true|1|yes)$/i.test((r[c.disc] || "").trim())) { drop(dropped, "no longer sold"); continue; }
    if (c.type >= 0 && r[c.type] && !/allopath/i.test(r[c.type])) { drop(dropped, "not allopathy"); continue; }
    const key = cleanName(r[c.name] || "");
    if (key.length < 3 || !/^[a-z][a-z ]*$/.test(key)) { drop(dropped, "can't read the brand name"); continue; }
    const parts = [r[c.c1], c.c2 >= 0 ? r[c.c2] : ""].map((x) => (x || "").trim()).filter(Boolean);
    if (!parts.length) { drop(dropped, "no ingredients"); continue; }
    const names = parts.map((p) => ingredientName(p, allowed));
    // One ingredient we don't know leaves the whole brand out: its other ingredients must not pass for the whole.
    if (!names.every(Boolean)) { out.set(key, "an ingredient isn't on our list"); continue; }
    const comp = [...new Set(names as string[])].sort().join(" + ");
    if (seen.has(key) && seen.get(key) !== comp) out.set(key, "one brand name with two compositions");
    else seen.set(key, comp);
  }
  const reviewed = new Set(ALL_NAMES), comps: string[] = [], index = new Map<string, number>(), brands: Record<string, number> = {};
  for (const [key, comp] of [...seen].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (out.has(key)) continue;
    if (reviewed.has(key)) { out.set(key, "already on the reviewed list"); continue; }
    if (!index.has(comp)) { index.set(comp, comps.length); comps.push(comp); }
    brands[key] = index.get(comp)!;
  }
  for (const why of out.values()) drop(dropped, "brand left out: " + why);
  const kept = Object.keys(brands).length;
  return { file: { v: 1, ingredients: [...allowed].filter((x) => !GENERICS.has(x)).sort(), comps, brands }, report: { janAushadhi: { rows: ja.rows, read: ja.products.length, dropped: ja.dropped, ingredients: [...allowed].length }, brands: { rows: rows.length, kept, dropped } } };
}
