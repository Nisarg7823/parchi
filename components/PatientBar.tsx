"use client";
import { useState } from "react";
import { parseAge, AgeField, PhoneField, WeightField } from "./Fields";
import { phoneOk } from "@/lib/fields";
import { lineText } from "@/lib/slip";
import type { Line, Patient } from "@/lib/types";
import { Warn } from "./Icons";

const SEX = [["M", "Male"], ["F", "Female"], ["O", "Other"]] as const;
export function PatientFields({ p, setP, children }: { p: Patient; setP: (x: Partial<Patient>) => void; children?: React.ReactNode }) {
  return (
    <div className="pfields" id="row-patient">
      <div className="fld wide"><label htmlFor="pname">Patient&apos;s name</label><input id="pname" data-field="name" autoComplete="off" value={p.name} onChange={(e) => setP({ name: e.target.value })} /></div>
      <AgeField value={p.age} onChange={(age) => setP({ age })} />
      <fieldset className="fld sexset"><legend>Sex</legend><div className="seg">{SEX.map(([k, l]) => <button key={k} type="button" aria-pressed={p.sex === k} onClick={() => setP({ sex: p.sex === k ? "" : k })}>{l}</button>)}</div></fieldset>
      {children}
      <WeightField value={p.weight} onChange={(weight) => setP({ weight })} />
      <PhoneField value={p.phone} onChange={(phone) => setP({ phone })} />
      {(p.sex === "F" || p.pregnant) && <label className="tick"><input type="checkbox" checked={p.pregnant} onChange={(e) => setP({ pregnant: e.target.checked })} />Pregnant</label>}
    </div>
  );
}

const sexWord = (s: string) => ({ M: "male", F: "female", O: "other" } as Record<string, string>)[s] || "";
export function ageWords(a: string) { const x = parseAge(a); return "text" in x ? x.text : x.n ? (x.unit === "years" ? `${x.n} ${x.n === "1" ? "year" : "years"}` : `${x.n} ${x.unit}`) : ""; }

export function AllergyStatus({ lines }: { lines: Line[] }) {
  const a = lines.filter((l) => l.section === "allergy");
  const live = a.filter((l) => l.status !== "denied");
  if (live.length) return <div className="allergy red"><Warn size={20} /><span>Allergy: {live.map(lineText).join(", ")}</span></div>;
  if (a.length) return <div className="allergy"><span>{a.map(lineText).join(", ")}</span></div>;
  return <div className="allergy"><span>Allergies not discussed</span></div>;
}

export function PatientBar({ p, setP, lines, forceOpen, extra }: { p: Patient; setP: (x: Partial<Patient>) => void; lines: Line[]; forceOpen: boolean; extra: React.ReactNode }) {
  const [edit, setEdit] = useState(false);
  const open = edit || forceOpen || !p.name.trim() || !p.age.trim() || !phoneOk(p.phone);
  const sw = sexWord(p.sex);
  return (
    <section className={"pbar" + (open ? "" : " closed")} aria-label="Patient">
      <div className="pmain">
        {open ? <PatientFields p={p} setP={setP}>{p.name.trim() && p.age.trim() && phoneOk(p.phone) && <button type="button" className="outgreen" onClick={() => setEdit(false)}>Done</button>}</PatientFields> : <>
          <h1><button type="button" className="pname" onClick={() => setEdit(true)} aria-label={`${p.name}. Edit patient details`}>{p.name}</button></h1>
          <button type="button" className="page" onClick={() => setEdit(true)}>{[ageWords(p.age), sw].filter(Boolean).join(", ")}</button>
          {!p.weight.trim() && <button type="button" className="dashed" onClick={() => { setEdit(true); setTimeout(() => document.getElementById("weight")?.focus(), 0); }}>Add weight</button>}
          {!p.phone && <button type="button" className="dashed" onClick={() => { setEdit(true); setTimeout(() => document.getElementById("phone")?.focus(), 0); }}>Add phone</button>}
          {(p.weight.trim() || p.phone) && <span className="soft">{[p.weight.trim() && `${p.weight.replace(/\s*kg$/i, "")} kg`, p.phone && `+91 ${p.phone}`].filter(Boolean).join(" · ")}</span>}
          {p.pregnant && <span className="soft">Pregnant</span>}
        </>}
        <AllergyStatus lines={lines} />
      </div>
      {extra}
    </section>
  );
}
