// The front desk, as the screens use it: the shapes, the lines a called-in patient brings to the slip, and the two small queues that
// keep working with no internet (new patients without a token yet, and "approved" notices for the list). Both live in this person's own scoped storage.
import { LABEL, lineFor, type Reading } from "./readings";
import { load, save } from "./store";
import { blankPatient, type Line, type Patient } from "./types";
import type { ConsentRecord } from "./consent-text";

export type DeskPatient = { name: string; age: string; sex: string; weight: string; phone: string; allergy: string };
export type DeskRow = { id: string; token: number; status: "waiting" | "inside" | "done" | "left"; doctor: string | null; visit: string; patient: DeskPatient; readings: Partial<Record<Reading, string>>; at: string; consent: "yes" | "no" | "withdrawn" | null };
export type Doctor = { id: string; name: string };
export type Queued = { id: string; visit: string; patient: DeskPatient; readings: Partial<Record<Reading, string>>; doctor: string; at: string };
export const ORDER: Reading[] = ["bp", "pulse", "temp", "spo2", "sugar"];

/** What the doctor's slip gets when a patient is called in: the allergy as the typed one (so it behaves exactly like it), and each reading marked as from the desk. */
export function deskLines(r: Pick<DeskRow, "patient" | "readings">): Line[] {
  const out: Line[] = [];
  const a = r.patient.allergy.trim();
  if (a) out.push({ id: "known-allergy", section: "allergy", text: a, quote: "", status: /^(no|not|nil|denies)\b/i.test(a) ? "denied" : "present", source: "typed" });
  for (const k of ORDER) { const v = r.readings[k]; if (v) out.push({ id: `desk-${k}`, section: "vital", text: lineFor(k, v), quote: "", status: "present", source: "desk" }); }
  return out;
}
export const patientOf = (p: DeskPatient): Patient => ({ ...blankPatient(), name: p.name, age: p.age, sex: p.sex, weight: p.weight, phone: p.phone });
export const consentOf = (r: DeskRow): ConsentRecord | undefined => (r.consent ? { answer: r.consent, by: "patient", at: r.at } : undefined);
export const minutesSince = (at: string, now = Date.now()) => Math.max(0, Math.floor((now - new Date(at).getTime()) / 60_000));
export const readingsText = (r: Partial<Record<Reading, string>>) => ORDER.filter((k) => r[k]).map((k) => `${LABEL[k]} ${r[k]}`).join(" · ");

// ---- the queues ----
export const queued = () => load<Queued[]>("deskq", []);
export const enqueue = (q: Queued) => save("deskq", [...queued().filter((x) => x.id !== q.id), q]);
const post = (body: unknown, method = "POST") => fetch("/api/desk", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
/** Send what waited for the connection. Stops at the first sign of no network; a refusal (a bad entry) is dropped so it can't block the rest. Returns what was sent. */
export async function flushQueue(): Promise<{ id: string; token: number }[]> {
  const sent: { id: string; token: number }[] = [];
  for (const q of queued()) {
    try {
      const r = await post(q);
      if (r.ok) sent.push({ id: q.id, token: (await r.json()).token });
      else if (r.status >= 500 || r.status === 401 || r.status === 429) break;
      save("deskq", queued().filter((x) => x.id !== q.id));
    } catch { break; }
  }
  return sent;
}
export const pendingDone = () => load<string[]>("deskdone", []);
/** The doctor approved this slip: the list should show the patient as done. Kept and retried if there is no connection. */
export async function markDone(visit: string) { save("deskdone", [...new Set([...pendingDone(), visit])]); await flushDone(); }
export async function flushDone() {
  for (const v of pendingDone()) {
    try { const r = await post({ action: "done", visit: v }, "PATCH"); if (r.status >= 500 || r.status === 401 || r.status === 429) break; save("deskdone", pendingDone().filter((x) => x !== v)); } catch { break; }
  }
}
