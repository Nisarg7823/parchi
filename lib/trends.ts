// Readings from past visits beside today's. Plain numbers with dates; the doctor does the judging.
import type { Visit } from "./types";
export type Reading = { at: string; value: string; today: boolean };
const PICK: [string, RegExp][] = [
  ["BP", /\bBP\D{0,6}(\d{2,3}\s*\/\s*\d{2,3})/i], ["HbA1c", /\bHbA1c\D{0,6}(\d{1,2}(?:\.\d+)?)/i], ["Fasting sugar", /\b(?:FBS|fasting(?: sugar| glucose)?)\D{0,6}(\d{2,3})/i], ["Sugar after food", /\b(?:PPBS|PP2BS|post ?prandial)\D{0,8}(\d{2,3})/i],
  ["Creatinine", /\bcreatinine\D{0,6}(\d{1,2}(?:\.\d+)?)/i], ["TSH", /\bTSH\D{0,6}(\d{1,3}(?:\.\d+)?)/i], ["Weight", /\b(?:wt|weight)\D{0,6}(\d{1,3}(?:\.\d+)?)/i],
];
export function sameFile(a: Visit, b: Visit) {
  const d = (s: string) => s.replace(/\D/g, "").slice(-10);
  if (d(a.patient.phone) && d(b.patient.phone) && d(a.patient.phone) !== d(b.patient.phone)) return false;
  return !!a.patient.name.trim() && a.patient.name.trim().toLowerCase() === b.patient.name.trim().toLowerCase();
}
export function trends(now: Visit, past: Visit[]): { name: string; readings: Reading[] }[] {
  const all = [...past.filter((v) => v.id !== now.id)].sort((a, b) => a.at.localeCompare(b.at)).slice(-6).concat(now);
  return PICK.map(([name, re]) => {
    const readings = all.flatMap((v) => {
      // a result copied from an old paper carries its own date, so it isn't today's
      const l = v.lines.find((x) => (x.section === "vital" || x.section === "history") && x.status === "present" && x.source !== "paper" && re.test(x.text));
      const value = l?.text.match(re)?.[1].replace(/\s/g, "") || (name === "Weight" ? v.patient.weight.match(/\d+(\.\d+)?/)?.[0] : "");
      return value ? [{ at: v.at, value, today: v === now }] : [];
    });
    return { name, readings };
  }).filter((t) => t.readings.length > 1 || (t.readings.length === 1 && !t.readings[0].today));
}
