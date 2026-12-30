// What changed between two versions of a slip, in plain words, by plain code. Medicines are matched by medKey, so a renamed brand of the same medicine is one change, not a removal and an addition.
import { runChecks } from "./checks";
import { lineText } from "./slip";
import { medKey } from "./store";
import type { Med, MedField, Visit } from "./types";

const medName = (m: Med) => m.brand || m.generic || m.heard || "A medicine";
const FIELDS: MedField[] = ["strength", "form", "qty", "freq", "timing", "duration", "note"];
const WORD: Record<MedField, string> = { strength: "strength", form: "form", qty: "amount", freq: "how often", timing: "timing", duration: "days", note: "note" };
const show = (f: MedField, v: string) => (!v ? "none" : f === "duration" ? `${v} day${v === "1" ? "" : "s"}` : v);
const SECTION: Record<string, string> = { complaint: "Complaint", history: "History", allergy: "Allergy", vital: "Reading", exam: "Finding", diagnosis: "Diagnosis", test: "Test", advice: "Advice", followup: "Follow-up" };

export function changes(a: Visit, b: Visit): string[] {
  const out: string[] = [];
  for (const k of ["name", "age", "sex", "weight", "phone"] as const) if ((a.patient[k] || "") !== (b.patient[k] || "")) out.push(`Patient ${k}: ${a.patient[k] || "none"} → ${b.patient[k] || "none"}`);
  if (!!a.patient.pregnant !== !!b.patient.pregnant) out.push(`Pregnant: ${a.patient.pregnant ? "yes" : "no"} → ${b.patient.pregnant ? "yes" : "no"}`);
  // medicines
  const am = new Map(a.meds.map((m) => [medKey(m), m])), bm = new Map(b.meds.map((m) => [medKey(m), m]));
  for (const [k, m] of bm) {
    const o = am.get(k);
    if (!o) { out.push(`Added ${[medName(m), m.strength, m.freq, m.duration && show("duration", m.duration)].filter(Boolean).join(" ")}`); continue; }
    if (o.action !== m.action) out.push(`${medName(m)}: ${o.action} → ${m.action}`);
    for (const f of FIELDS) if ((o[f] || "") !== (m[f] || "")) out.push(f === "duration" ? `${medName(m)} ${m.strength}`.trim() + `, ${show(f, o[f])} → ${show(f, m[f])}` : `${medName(m)} ${f === "strength" ? "" : m.strength}`.trim() + `: ${WORD[f]} ${show(f, o[f])} → ${show(f, m[f])}`);
  }
  for (const [k, m] of am) if (!bm.has(k)) out.push(`Removed ${medName(m)} ${m.strength}`.trim());
  // lines, matched by id, then by section and wording
  const bi = new Set(b.lines.map((l) => l.id));
  for (const l of b.lines) {
    const o = a.lines.find((x) => x.id === l.id);
    if (o) { if (lineText(o) !== lineText(l)) out.push(`${SECTION[l.section]}: ${lineText(o)} → ${lineText(l)}`); continue; }
    if (!a.lines.some((x) => x.section === l.section && lineText(x) === lineText(l))) out.push(`Added ${SECTION[l.section].toLowerCase()}: ${lineText(l)}`);
  }
  for (const l of a.lines) if (!bi.has(l.id) && !b.lines.some((x) => x.section === l.section && lineText(x) === lineText(l))) out.push(`Removed ${SECTION[l.section].toLowerCase()}: ${lineText(l)}`);
  return out;
}

/** The warnings a doctor passed, in the words the doctor saw, with the reason given. */
export function passedWarnings(v: Visit): { id: string; text: string; reason: string }[] {
  const flags = runChecks(v, undefined);
  return v.acked.map((id) => ({ id, text: flags.find((f) => f.id === id)?.msg ?? "A warning that no longer applies after later changes", reason: v.reasons?.[id] || "" }));
}
