"use client";
import { useEffect, useState } from "react";
import { cleanNumber, cleanPhone, decimalsFor, joinQty, joinSpan, parseQty, parseSpan, phoneOk, phoneProblem, UNITS, unitFor, type Span, type Unit } from "@/lib/fields";

/** A fixed prefix outside the box; digits only, at most 10. Never uses maxLength, so a pasted "+91 98765 43210" can be cleaned. */
export function PhoneField({ value, onChange, label = "Phone", id = "phone" }: { value: string; onChange: (v: string) => void; label?: string; id?: string }) {
  const [shown, setShown] = useState(false);
  const bad = shown && !phoneOk(value);
  useEffect(() => { if (phoneOk(value)) setShown(false); }, [value]);
  return (
    <div className="fld">
      <label htmlFor={id}>{label}</label>
      <div className="affix"><span aria-hidden>+91</span><input id={id} data-field="phone" type="tel" inputMode="numeric" autoComplete="off" value={value} aria-invalid={bad || undefined} aria-describedby={bad ? id + "-err" : undefined} onChange={(e) => onChange(cleanPhone(e.target.value))} onBlur={() => setShown(true)} /></div>
      {bad && <p className="err" id={id + "-err"}>{phoneProblem(value)}</p>}
    </div>
  );
}

export function WeightField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const shown = /^\d+(\.\d+)?\s*kg$/i.test(value.trim()) ? value.replace(/\s*kg$/i, "") : value;
  return <div className="fld"><label htmlFor="weight">Weight</label><div className="affix"><input id="weight" data-field="weight" inputMode="decimal" autoComplete="off" value={shown} onChange={(e) => onChange(cleanNumber(e.target.value, 3, 1))} /><span aria-hidden>kg</span></div></div>;
}

const AGE_UNITS = ["years", "months", "days"] as const;
type AgeUnit = (typeof AGE_UNITS)[number];
export function parseAge(a: string): { n: string; unit: AgeUnit } | { text: string } {
  if (!a.trim()) return { n: "", unit: "years" };
  const m = a.trim().match(/^(\d{1,3})(?:\s*(y|yr|yrs|year|years|m|mo|month|months|d|day|days))?$/i);
  if (!m) return { text: a };
  const u = (m[2] || "y").toLowerCase()[0];
  return { n: m[1], unit: u === "m" ? "months" : u === "d" ? "days" : "years" };
}
export const joinAge = (n: string, unit: AgeUnit) => (!n || Number(n) <= 0 ? "" : unit === "years" ? String(Number(n)) : `${Number(n)} ${unit}`);

function Split<U extends string>({ label, id, field, n, unit, units, whole, decimals = () => 0, onChange, inputMode = "numeric" }: { label: string; id: string; field: string; n: string; unit: U; units: readonly U[]; whole: number; decimals?: (u: U) => number; onChange: (n: string, u: U) => void; inputMode?: "numeric" | "decimal" }) {
  return (
    <div className="split">
      <input id={id} data-field={field} aria-label={label} inputMode={inputMode} autoComplete="off" value={n} onChange={(e) => onChange(cleanNumber(e.target.value, whole, decimals(unit)), unit)} />
      <select aria-label={`${label}, unit`} value={unit} onChange={(e) => { const u = e.target.value as U; onChange(cleanNumber(n, whole, decimals(u)), u); }}>{units.map((u) => <option key={u} value={u}>{u}</option>)}</select>
    </div>
  );
}
function Fallback({ text, onChange }: { text: string; onChange: () => void }) { return <span className="asis"><span>{text}</span><button type="button" className="link" onClick={onChange}>Change</button></span>; }

/** Keeps what is being typed ("1.") apart from what is saved, and follows outside changes. */
function useDraft(saved: string, parse: (s: string) => { n: string; unit: string } | { text: string }, join: (n: string, u: never) => string) {
  const p = parse(saved);
  const [local, setLocal] = useState<{ n: string; unit: string } | null>(null);
  const [forced, setForced] = useState(false);
  useEffect(() => { setLocal((l) => (l && join(l.n, l.unit as never) === saved ? l : null)); }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps
  return { p, local, setLocal, forced, setForced };
}

export function QtyField({ value, form, label, onChange, need, id }: { value: string; form: string; label: string; onChange: (v: string) => void; need?: boolean; id: string }) {
  const d = useDraft(value, (s) => parseQty(s, form), joinQty as never);
  if ("text" in d.p && !d.forced) return <Fallback text={d.p.text} onChange={() => { d.setForced(true); d.setLocal({ n: "", unit: unitFor(form) }); }} />;
  const c = (d.local ?? d.p) as { n: string; unit: Unit };
  return <div className={need ? "need" : undefined}><Split label={label} id={id} field="qty" n={c.n} unit={c.unit} units={UNITS} whole={3} decimals={decimalsFor} inputMode="decimal" onChange={(n, u) => { d.setLocal({ n, unit: u }); onChange(joinQty(n, u)); }} /></div>;
}

export function SpanField({ value, label, onChange, id }: { value: string; label: string; onChange: (v: string) => void; id: string }) {
  const d = useDraft(value, parseSpan, joinSpan as never);
  if ("text" in d.p && !d.forced) return <Fallback text={d.p.text} onChange={() => { d.setForced(true); d.setLocal({ n: "", unit: "days" }); }} />;
  const c = (d.local ?? d.p) as { n: string; unit: Span };
  return <Split label={label} id={id} field="duration" n={c.n} unit={c.unit} units={["days", "weeks", "months"] as const} whole={3} onChange={(n, u) => { d.setLocal({ n, unit: u }); onChange(joinSpan(n, u)); }} />;
}

export function AgeField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const d = useDraft(value, parseAge, joinAge as never);
  const body = "text" in d.p && !d.forced
    ? <Fallback text={d.p.text} onChange={() => { d.setForced(true); d.setLocal({ n: "", unit: "years" }); }} />
    : (() => { const c = (d.local ?? d.p) as { n: string; unit: AgeUnit }; return <Split label="Age" id="age" field="age" n={c.n} unit={c.unit} units={AGE_UNITS} whole={3} onChange={(n, u) => { const x = u === "years" && Number(n) > 120 ? "120" : n; d.setLocal({ n: x, unit: u }); onChange(joinAge(x, u)); }} />; })();
  return <div className="fld"><label htmlFor="age">Age</label>{body}</div>;
}
