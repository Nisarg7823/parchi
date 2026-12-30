// Is it saving time? Worked out on this device from approved slips.
import type { Visit } from "./types";
/** Everything the doctor had to change, add or remove. Fewer is better. */
export function changes(v: Visit): number {
  return v.lines.filter((l) => l.edited || l.source === "typed").length + v.meds.reduce((n, m) => n + (m.source === "typed" ? 1 : m.edited.length + (m.nameEdited ? 1 : 0)), 0) + v.dropped.filter((d) => !d.startsWith("missed:")).length;
}
const mid = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
export function measure(visits: Visit[]) {
  const v = visits.filter((x) => x.approvedAt && x.readyAt && x.ai).slice(0, 50);
  return { slips: v.length, ready: mid(v.map((x) => (x.draftMs || 0) / 1000)), review: mid(v.map((x) => (+new Date(x.approvedAt!) - +new Date(x.readyAt!)) / 1000).filter((s) => s >= 0 && s < 1800)), changes: mid(v.map(changes)), untouched: v.filter((x) => changes(x) === 0).length };
}
