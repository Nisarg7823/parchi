import { genericOf } from "./checks";
import { locate } from "./text";
import { SECTIONS, uid, type Habit, type Letterhead, type Line, type Med, type MedField, type MedSet, type Missed, type Section, type Status, type Visit } from "./types";

let P = "parchi:";
/** Signed-in people each get their own keys on a shared computer. Demo mode never calls this. */
export const setScope = (userId: string) => { P = `parchi:${userId}:`; };
/** What this browser kept before anyone signed in (the demo). Offered to the first person who does. */
const OLD = ["head", "habits", "sets", "normals", "spoken", "lang"];
export const legacy = {
  visits: (): Visit[] => { try { const v = JSON.parse(localStorage.getItem("parchi:visits") || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } },
  adopt: () => { for (const k of OLD) { const raw = localStorage.getItem("parchi:" + k); if (raw !== null && localStorage.getItem(P + k) === null) localStorage.setItem(P + k, raw); } },
  clear: () => { for (const k of ["visits", "current", "last", ...OLD]) localStorage.removeItem("parchi:" + k); },
};
export function load<T>(k: string, d: T): T { try { const s = localStorage.getItem(P + k); return s ? (JSON.parse(s) as T) : d; } catch { return d; } }
export function save(k: string, v: unknown): boolean { try { localStorage.setItem(P + k, JSON.stringify(v)); return true; } catch { return false; } }
export const wipe = () => { try { Object.keys(localStorage).filter((k) => k.startsWith(P)).forEach((k) => localStorage.removeItem(k)); } catch {} };
export const BLANK_HEAD: Letterhead = { name: "", quals: "", reg: "", clinic: "", address: "", phone: "" };

const S = (x: unknown) => (typeof x === "string" ? x.trim() : typeof x === "number" ? String(x) : "");
const FIELDS: MedField[] = ["strength", "form", "qty", "freq", "timing", "duration", "note"];
const lineKey = (section: string, text: string) => `${section}:${text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim()}`;
export const medKey = (m: Med) => `med:${genericOf(m) || m.heard.toLowerCase()}`;
const pick = <T extends string>(v: string, ok: readonly T[], d: T): T => (ok.includes(v as T) ? (v as T) : d);
const FREQ = /^(\d-\d-\d(-\d)?|OD|BD|TDS|QID|HS|SOS|STAT|WEEKLY|ALT|Q\d+H)$/;
export function normFreq(s: string) {
  const f = s.toUpperCase().replace(/\s|\./g, "").replace("BID", "BD").replace("TID", "TDS").replace("PRN", "SOS");
  return FREQ.test(f) ? f : s.trim();
}

type Raw = { patient?: Record<string, unknown>; lines?: Record<string, unknown>[]; meds?: Record<string, unknown>[] };

/** Fold a new draft into the visit. Anything the doctor typed, changed or deleted wins. */
export function mergeDraft(v: Visit, raw: Raw): Visit {
  const lines: Line[] = [];
  for (const r of raw.lines || []) {
    const text = S(r.text), section = S(r.section) as Section;
    if (!text || !SECTIONS.includes(section)) continue;
    const key = lineKey(section, text);
    if (v.dropped.includes(key) || lines.some((l) => l.key === key)) continue;
    const old = v.lines.find((l) => l.key === key);
    if (old?.edited) continue; // kept below, with the doctor's wording
    lines.push({ id: old?.id || uid(), section, text, quote: S(r.quote), status: pick<Status>(S(r.status), ["present", "denied", "unsure"], "present"), source: "heard", key });
  }
  const ownLines = v.lines.filter((l) => (l.source !== "heard" || l.edited) && !lines.some((n) => n.key === l.key || (l.edited && n.section === l.section && n.quote === l.quote)));
  const editedQuotes = new Set(ownLines.filter((l) => l.edited).map((l) => l.section + l.quote));
  const meds: Med[] = [];
  for (const r of raw.meds || []) {
    const drafted = Object.fromEntries(FIELDS.map((f) => [f, f === "freq" ? normFreq(S(r[f])) : S(r[f])])) as Record<MedField, string>;
    const m: Med = { id: uid(), heard: S(r.heard), brand: S(r.brand), generic: S(r.generic), ...drafted, action: pick(S(r.action), ["start", "continue", "stop"] as const, "start"), quote: S(r.quote), source: "heard", edited: [], drafted };
    if (!m.heard && !m.brand && !m.generic) continue;
    const key = medKey(m);
    if (v.dropped.includes(key) || meds.some((x) => medKey(x) === key && x.action === m.action)) continue;
    const old = v.meds.find((x) => medKey(x) === key || (x.nameEdited && x.heard && x.heard === m.heard));
    if (old) {
      m.id = old.id; m.edited = old.edited; m.source = old.source === "typed" ? "typed" : m.source;
      if (old.nameEdited) { m.brand = old.brand; m.generic = old.generic; m.nameEdited = true; }
      const clash: string[] = [];
      for (const f of old.edited) {
        if (old.drafted && drafted[f] && drafted[f] !== old.drafted[f] && drafted[f] !== old[f]) clash.push(`${drafted[f]}`);
        m[f] = old[f];
      }
      if (clash.length) m.conflict = `You just said ${clash.join(", ")}. I kept your typed value.`;
    }
    meds.push(m);
  }
  const ownMeds = v.meds.filter((m) => (m.source !== "heard" || m.edited.length || m.nameEdited) && !meds.some((x) => x.id === m.id));
  const p = raw.patient || {};
  const patient = { ...v.patient };
  for (const f of ["name", "age", "sex", "weight"] as const) if (!patient[f]) patient[f] = S(p[f]);
  if (p.pregnant === true) patient.pregnant = true;
  const order = (s: Section) => SECTIONS.indexOf(s);
  return { ...v, patient, lines: [...lines.filter((l) => !editedQuotes.has(l.section + l.quote)), ...ownLines].sort((a, b) => order(a.section) - order(b.section)), meds: [...meds, ...ownMeds] };
}

export function readMissed(raw: { facts?: Record<string, unknown>[] }, v: Visit): Missed[] {
  return (raw.facts || []).filter((f) => S(f.in_note) !== "full" && S(f.fact) && locate(S(f.quote), v.transcript)) // a "missed" fact must itself be real
    .map((f) => ({ id: uid(), fact: S(f.fact), quote: S(f.quote), section: (S(f.section) === "med" ? "med" : pick(S(f.section), SECTIONS, "history")) as Missed["section"], critical: f.critical === true }))
    .filter((f) => !v.dropped.includes("missed:" + f.fact.toLowerCase()))
    .sort((a, b) => Number(b.critical) - Number(a.critical)).slice(0, 8);
}

export function learn(h: Record<string, Habit>, v: Visit): Record<string, Habit> {
  const out = { ...h };
  for (const m of v.meds) {
    if (m.action === "stop") continue;
    const g = genericOf(m), child = Number.parseFloat(v.patient.age) < 12 || /month|day/i.test(v.patient.age);
    if (!g || child) continue; // children's doses depend on weight, so they are never remembered
    out[g] = { strength: m.strength, form: m.form, qty: m.qty, freq: m.freq, timing: m.timing, duration: m.duration, n: (h[g]?.n || 0) + 1 };
  }
  return out;
}
export const lineKeyOf = (l: Line) => l.key || lineKey(l.section, l.text);
/** Sets the doctor named aloud: "usual viral fever". */
export const spokenSets = (sets: MedSet[], t: string) => sets.filter((s) => s.name.length > 3 && t.toLowerCase().includes(s.name.toLowerCase()));
