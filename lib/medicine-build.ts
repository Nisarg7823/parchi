// Turns the two source lists into public/medicines.json. Plain functions, no files: scripts/build-medicines.mts reads the files, and the tests feed these small samples.
// Every row that can't be read cleanly is dropped and counted. Nothing is guessed.
import { cleanName, GENERICS, resolveDrug, ALL_NAMES } from "./formulary";

export type Dropped = Record<string, number>;
const drop = (d: Dropped, why: string) => { d[why] = (d[why] || 0) + 1; };

// ---- Jan Aushadhi ----
// One product per row, a row sometimes wrapping onto the next line:   <no.> <code> <name with form and strength> [<pack> <price>]
const FORM = "tablets?|tab|cap|rotacaps?|nasal spray|spray|capsules?|injections?|syrup|suspension|cream|ointment|gel|lotion|drops?|inhaler|respules?|solution|sachets?|granules|dry syrup|infusion|powder for injection";
const NAME_RE = new RegExp(`^(.+?)\\s+(?:${FORM})\\b`, "i");
const JA_START = /^\s*(\d{1,4})\s+(\d{1,6})\s+(\S.*)$/;
const NOT_MEDICINE = /\b(protein|pad|pads|napkin|mask|gloves?|syringe|bandage|cotton|gauze|catheter|sanitary|condom|soap|shampoo|thermometer|sticks?|lancets?|glucometer|strip|diaper|cap\b.*surgical|surgical|suture|cannula|needle)\b/i;
export type JaProduct = { ingredient: string; strength: string };
const DOSE = /\b\d[\d.,]*\s*(?:mg|mcg|gm?|iu|au|ml|%|units?|million|lakh)(?:\s*(?:w\/w|w\/v|v\/v))?(?:\s*(?:\/|per)\s*[\d.]*\s*(?:ml|gm?|mg|dose)\b)?/gi;
/** Ingredient names from a product name: "Amoxycillin 500mg and Potassium Clavulanate 125mg Tablets IP" -> two ingredients. A dose in the middle also ends a name, so "Risperidone 2mg Trihexyphenidyl 2mg" can't become one. */
export function ingredientOf(name: string): string | null {
  const m = name.replace(/\([^)]*\)/g, " ").replace(DOSE, " | ").match(NAME_RE); if (!m) return null;
  const head = m[1].replace(/\b(eye|ear|nasal|oral|vaginal|rectal|topical|dispersible|chewable|effervescent|enteric coated|film coated|sustained release|extended release|modified release|prolonged[- ]release|gastro[- ]resistant|mouth dissolving|orally disintegrating|orodispersible|paediatric|pediatric|dry|soluble|mouth|nose|skin|soft)\b/gi, " ").replace(/\b(i\.?p\.?|b\.?p\.?|u\.?s\.?p\.?)\b\.?/gi, " ").replace(/\s+/g, " ").trim();
  if (!head || /\d/.test(head) || head.length > 160) return null;
  const parts = head.split(/\s*(?:\+|&|,|\||\band\b|\bwith\b|\/)\s*/i).map((x) => x.trim().toLowerCase()).filter(Boolean);
  return parts.length && parts.every((x) => /^[a-z][a-z .'-]*$/.test(x)) ? [...new Set(parts)].join(" + ") : null;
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
// The same ingredient under another name. Only true synonyms belong here.
const SAME: Record<string, string> = { "acetylsalicylic acid": "aspirin", aciclovir: "acyclovir", "ascorbic acid": "vitamin c", cefalexin: "cephalexin", "divalproex": "valproate", "valproic acid": "valproate", "sodium valproate": "valproate", "magnesium valproate": "valproate", "glyceryl trinitrate": "nitroglycerin", nitroglycerine: "nitroglycerin", methylcobalamin: "mecobalamin", "potassium clavulanate": "clavulanic acid", clavulanate: "clavulanic acid", torasemide: "torsemide", nicoumalone: "acenocoumarol", "sitagliptin phosphate": "sitagliptin", "co-trimoxazole": "sulfamethoxazole + trimethoprim" };
const SALTS = /\s+(?:hydrochloride|hcl|hydrobromide|butylbromide|maleate|succinate|tartrate|besylate|besilate|mesylate|fumarate|oxalate|trihydrate|dihydrate|monohydrate|dihydrochloride|sodium|potassium|diethylamine|tromethamine|proxetil|axetil|medoxomil|magnesium)$/;
const MINERAL = /^(?:calcium|sodium|potassium|magnesium|zinc|iron|ferrous|ferric|lithium|aluminium|copper|barium|silver|bismuth|disodium)\b/;
const reviewedName = (x: string): string | null => { const y = SAME[x] ?? x, h = resolveDrug(y); return h && !h.brand && !h.generic.id.includes("+") && !h.level ? h.generic.id : null; };
/** One name for an ingredient, whatever its salt: "diclofenac sodium" -> "diclofenac". Without this a salt's name would miss the allergy group and dose rules of the ingredient. */
export function plainName(raw: string): string {
  let x = raw.replace(SALT, " ").replace(/\s+/g, " ").trim().toLowerCase();
  for (;;) {
    const r = reviewedName(x); if (r) return r;
    if (SAME[x]) return SAME[x];
    if (MINERAL.test(x) || !SALTS.test(x)) return x;
    x = x.replace(SALTS, "");
  }
}
/** The name our lists use, or null if they don't have it. */
const ingredientName = (raw: string, allowed: Set<string>): string | null => { const x = plainName(raw); return x && allowed.has(x) ? x : null; };
export type Built = { v: 1; ingredients: string[]; comps: string[]; brands: Record<string, number> };
export type Report = { janAushadhi: { rows: number; read: number; dropped: Dropped; ingredients: number }; brands: { rows: number; kept: number; dropped: Dropped } };
export function buildMedicines(jaText: string, csv: string): { file: Built; report: Report } {
  const ja = parseJanAushadhi(jaText);
  const allowed = new Set<string>(); // ingredients we will accept: the reviewed list, and every single ingredient Jan Aushadhi sells
  for (const g of GENERICS.keys()) if (!g.includes("+")) allowed.add(g);
  for (const p of ja.products) for (const i of p.ingredient.split(" + ")) allowed.add(plainName(i));

  const [head, ...rows] = csvRows(csv), col = (n: string) => head.findIndex((h) => h.trim().toLowerCase() === n);
  const c = { name: col("name"), disc: col("is_discontinued"), c1: col("short_composition1"), c2: col("short_composition2"), full: col("salt_composition"), type: col("type") };
  if (c.name < 0 || c.c1 < 0 || c.c2 < 0 || c.full < 0 || c.disc < 0) throw new Error(`The brand list needs the columns name, Is_discontinued, short_composition1, short_composition2 and salt_composition. It has: ${head.join(", ")}`);
  const dropped: Dropped = {}, seen = new Map<string, string>(), out = new Map<string, string>(); // brand -> its one composition; brand -> why it is left out
  for (const r of rows) {
    if (/^(true|1|yes)$/i.test((r[c.disc] || "").trim())) { drop(dropped, "no longer sold"); continue; }
    if (c.type >= 0 && r[c.type] && !/allopath/i.test(r[c.type])) { drop(dropped, "not allopathy"); continue; }
    const key = cleanName(r[c.name] || "");
    if (key.length < 3 || !/^[a-z][a-z ]*$/.test(key)) { drop(dropped, "can't read the brand name"); continue; }
    const short = [r[c.c1], r[c.c2]].map((x) => (x || "").trim()).filter(Boolean), full = (r[c.full] || "").split("+").map((x) => x.trim()).filter(Boolean), parts = full.length ? full : short;
    if (!parts.length) { drop(dropped, "no ingredients"); continue; }
    // The short columns stop at two. Where the full list is there to compare, 3 in 10 such brands really have a third ingredient, so two without the full list proves nothing.
    if (!full.length && short.length > 1) { out.set(key, "may have more ingredients than the file shows"); continue; }
    const names = parts.map((p) => ingredientName(p, allowed));
    // One ingredient we don't know leaves the whole brand out: its other ingredients must not pass for the whole.
    if (!names.every(Boolean)) { out.set(key, "an ingredient isn't on our list"); continue; }
    const comp = [...new Set((names as string[]).flatMap((x) => x.split(" + ")))].sort().join(" + ");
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
  // The doctor picks from "ingredients", so it holds only names both sources use. Jan Aushadhi alone leaves scraps such as "ophthalmic".
  return { file: { v: 1, ingredients: [...new Set(comps.flatMap((x) => x.split(" + ")))].filter((x) => !GENERICS.has(x)).sort(), comps, brands }, report: { janAushadhi: { rows: ja.rows, read: ja.products.length, dropped: ja.dropped, ingredients: [...allowed].length }, brands: { rows: rows.length, kept, dropped } } };
}
