"use client";
import { useState } from "react";
import { genericOf, isGap, openItems, tagsOf, type Flag } from "@/lib/checks";
import { GENERICS, ingredientChoices, ingredients, resolveDrug, searchDrug, type Hit } from "@/lib/formulary";
import { fromSlots, lineText, slots } from "@/lib/slip";
import { QtyField, SpanField } from "./Fields";
import { SLOTS, Warn } from "./Icons";
import type { Habit, Line, Med, MedField, Section, Visit } from "@/lib/types";

const NAMES: Record<Section, string> = { complaint: "Complaints", history: "History", allergy: "Allergies", vital: "Vitals", exam: "On examination", diagnosis: "Diagnosis", test: "Tests", advice: "Advice", followup: "Review" };
const EMPTY: Partial<Record<Section, string>> = { allergy: "Not discussed", diagnosis: "Not said" };
const statusOf = (t: string): Line["status"] => (/^(no|not|nil|denies)\b/i.test(t) ? "denied" : /^\?/.test(t) ? "unsure" : "present");

const ackLabel = (f: Flag) => (/:no-/.test(f.id) ? "Leave blank" : /:(src|num|odd|neg|pos|kin|range|unknown|map|freq|unit|listed)/.test(f.id) ? "It's right" : "Keep it");
const TAG = (f: Flag) => (f.level === "stop" ? "Stop" : isGap(f) ? "Fill" : "Check");
/** Red flags always sit above amber ones. */
/** An unknown medicine name: say which ingredient it is, and it is remembered for this clinic. */
function Pick({ f, onPick }: { f: Flag; onPick: (f: Flag, ingredient: string) => void }) {
  const [v, setV] = useState(""), ok = ingredientChoices().includes(v.trim().toLowerCase());
  return <span className="pick"><label>Its ingredient<input list="ingredients" value={v} onChange={(e) => setV(e.target.value)} onClick={(e) => e.stopPropagation()} placeholder="start typing" autoComplete="off" /></label><button disabled={!ok} onClick={(e) => { e.stopPropagation(); onPick(f, v.trim().toLowerCase()); }}>Save it</button></span>;
}
function Flags({ flags, onAck, onFix, onPick }: { flags: Flag[]; onAck: (f: Flag) => void; onFix?: (f: Flag) => void; onPick?: (f: Flag, ingredient: string) => void }) {
  return <>{openItems(flags, []).map((f) => <div key={f.id} data-flag={f.id} className={"flag " + f.level}><span><b className="tag">{TAG(f)}</b> {f.msg}</span><span className="acts">{f.pick && onPick && <Pick f={f} onPick={onPick} />}{f.fix && onFix && <button data-main onClick={(e) => { e.stopPropagation(); onFix(f); }}>{f.fix.label}</button>}<button data-main={!f.fix || undefined} onClick={(e) => { e.stopPropagation(); onAck(f); }}>{ackLabel(f)}</button></span></div>)}</>;
}

type LineProps = { v: Visit; only: Section[]; active: string; normals?: string[]; onActive: (id: string) => void; flagsFor: (id: string) => Flag[]; onChange: (id: string, l: Partial<Line>) => void; onAck: (f: Flag) => void; onAdd: (s: Section, t: string) => string; onDrop: (l: Line) => void };
export function Lines(p: LineProps) {
  const [adding, setAdding] = useState<Section | "">(""), [text, setText] = useState("");
  const commit = (s: Section) => { if (text.trim()) p.onAdd(s, text.trim()); setText(""); setAdding(""); };
  const has = (s: Section) => p.v.lines.some((l) => l.section === s);
  const shown = p.only.filter((s) => has(s) || EMPTY[s] || adding === s), rest = p.only.filter((s) => !shown.includes(s));
  const left = (p.normals || []).filter((n) => !p.v.lines.some((l) => l.section === "exam" && lineText(l).toLowerCase() === n.toLowerCase()));
  const normals = left.length > 0 && <div className="normals"><span>Tap only what you examined</span>{left.slice(0, 8).map((n) => <button key={n} onMouseDown={(e) => e.preventDefault()} onClick={() => { p.onAdd("exam", n); }}>{n}</button>)}</div>;
  return (
    <div className="sections">
      {shown.map((s) => (
        <div key={s} className={"sec " + s}>
          <h2>{NAMES[s]}</h2>
          <div className="items">
            {p.v.lines.filter((l) => l.section === s).map((l) => (
              <div key={l.id} id={"row-" + l.id} className={"item" + (p.active === l.id ? " active" : "")} onClick={() => p.onActive(l.id)}>
                <div className="itemrow">
                  <textarea data-first rows={1} aria-label={NAMES[s]} className={l.status} defaultValue={lineText(l)} key={lineText(l)} onFocus={() => p.onActive(l.id)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
                    onBlur={(e) => { const t = e.target.value.trim(); if (!t) p.onDrop(l); else if (t !== lineText(l)) p.onChange(l.id, { text: t, status: statusOf(t), edited: true }); }} />
                  {l.source === "desk" && !l.edited && <span className="from">from the desk</span>}
                  <button className="x" aria-label={`Remove ${lineText(l)}`} onClick={(e) => { e.stopPropagation(); p.onDrop(l); }}>×</button>
                </div>
                {p.active === l.id && l.quote && <q>{l.quote}</q>}
                <Flags flags={p.flagsFor(l.id)} onAck={p.onAck} />
              </div>
            ))}
            {!has(s) && adding !== s && <em className="none">{EMPTY[s]}</em>}
            {adding === s && <input autoFocus aria-label={`Add to ${NAMES[s]}`} className="adder" placeholder={s === "exam" ? "What you found" : ""} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => commit(s)} onKeyDown={(e) => { if (e.key === "Enter") commit(s); if (e.key === "Escape") { setText(""); setAdding(""); } }} />}
            {s === "exam" && normals}
          </div>
          {adding !== s && <button className="plus" onClick={() => { setText(""); setAdding(s); }} aria-label={`Add to ${NAMES[s]}`}>+</button>}
        </div>
      ))}
      {rest.length > 0 && <div className="rest">{rest.map((s) => <button key={s} onClick={() => { setText(""); setAdding(s); }}>+ {NAMES[s]}</button>)}</div>}
      {p.normals && rest.includes("exam") && normals}
    </div>
  );
}

const OTHER: [string, string][] = [["SOS", "Only when needed"], ["OD", "Once a day, any time"], ["WEEKLY", "Once a week"], ["ALT", "Alternate days"], ["STAT", "Once, now"], ["Q4H", "Every 4 hours"], ["Q6H", "Every 6 hours"], ["Q8H", "Every 8 hours"], ["Q12H", "Every 12 hours"]];
const TIMES = ["", "before food", "after food", "with food", "empty stomach", "bedtime"];

const REASONS = ["Tolerated it since", "Allergy is doubtful", "Benefit outweighs risk"];
const CLASS_WORD: Record<string, string> = { nsaid: "NSAIDs (painkillers like ibuprofen)", cephalosporin: "cephalosporins", quinolone: "quinolones", sulfa: "sulfa drugs", penicillin: "penicillin" };
const cap = (x: string) => x.replace(/^\w/, (c) => c.toUpperCase());

type MedProps = { onPick?: (f: Flag, ingredient: string) => void; m: Med; active: boolean; habit: Record<string, Habit>; child: boolean; flags: Flag[]; all: Flag[]; acked: string[]; reasons: Record<string, string>; allergyText: string; onActive: () => void; onChange: (m: Partial<Med>) => void; onAck: (f: Flag) => void; onUnack: (f: Flag) => void; onFix: (f: Flag) => void; onDrop: () => void; onSwap: () => void; onOverride: (f: Flag, reason: string) => void };
export function MedRow(p: MedProps) {
  const { m } = p, g = genericOf(m), G = GENERICS.get(g), hit = resolveDrug(m.brand) || resolveDrug(m.heard), [naming, setNaming] = useState(false), [why, setWhy] = useState(false);
  const set = (f: MedField, x: string) => p.onChange({ [f]: x, edited: [...new Set([...m.edited, f])] });
  const name = m.brand || (hit?.brand ? hit.name.replace(/\b\w/g, (c) => c.toUpperCase()) : "") || (G ? cap(g) : m.heard || m.generic);
  const need = (f: string) => p.flags.some((x) => x.field === f);
  const h = p.child ? undefined : p.habit[g];
  const gaps = h ? (["strength", "qty", "freq", "timing", "duration"] as MedField[]).filter((f) => !m[f] && h[f as keyof Habit] && !(f === "strength" && hit?.fixed)) : [];
  const topical = !!m.form && /gel|cream|ointment|lotion/i.test(m.form) || /\b(gel|cream|ointment|lotion)\b/i.test(`${m.brand} ${m.heard}`);
  const ask = G?.strengths.length && !/syrup|susp|inj|drop/i.test(m.form) ? p.flags.find((f) => f.id.endsWith(":no-strength")) : undefined;
  const qtyFlag = p.flags.find((f) => f.id.includes(":num-qty:"));
  const sl = slots(m.freq), other = sl || !m.freq ? "" : m.freq;
  const allergy = p.all.find((f) => f.level === "stop" && f.id.includes(":allergy:"));
  const aOpen = allergy && !p.acked.includes(allergy.id), aKept = allergy && p.acked.includes(allergy.id);
  const cls = allergy ? allergy.id.split(":allergy:")[1] : "";
  const label = OTHER.find(([x]) => x === other)?.[1] || other;
  const shown = p.flags.filter((f) => f !== ask && f !== qtyFlag && f !== allergy);
  return (
    <article id={"row-" + m.id} aria-label={name} className={"med" + (p.active ? " active" : "") + (m.action === "stop" ? " stopped" : "") + (aOpen ? " allergic" : "")} onClick={p.onActive}>
      {aOpen && <div className="stopbox" role="alert" data-flag={allergy.id}>
        <div><div className="stoptitle"><Warn size={22} /> Stop: this patient is allergic to {CLASS_WORD[cls] ? cls === "nsaid" ? "NSAIDs" : cls : cls}</div>
          <p>{name} contains {g}. Allergy on record: {p.allergyText}.</p></div>
        <div className="row">
          <button type="button" data-main className="solidred" onClick={(e) => { e.stopPropagation(); p.onSwap(); }}>Change medicine</button>
          <button type="button" className="outred" aria-expanded={why} onClick={(e) => { e.stopPropagation(); setWhy(!why); }}>Prescribe anyway</button>
        </div>
        {why && <div className="why"><b>Choose a reason. It stays in the visit record.</b><div className="row">{REASONS.map((r) => <button key={r} type="button" onClick={(e) => { e.stopPropagation(); setWhy(false); p.onOverride(allergy, r); }}>{r}</button>)}</div></div>}
      </div>}
      {aKept && <div className="keptbar" data-flag={allergy.id}><span>Prescribed despite the allergy. Reason: {p.reasons[allergy.id] || "not given"}</span><button type="button" data-main className="link" onClick={(e) => { e.stopPropagation(); p.onUnack(allergy); }}>Undo</button></div>}
      <div className="medmain">
        <div className="medbody">
          {naming ? <input autoFocus className="adder" aria-label="Medicine name" defaultValue={name} onBlur={(e) => { const t = e.target.value.trim(); setNaming(false); if (t && t !== name) { const r = resolveDrug(t); p.onChange({ brand: r && !r.brand ? "" : t, generic: r?.generic.id || t, heard: m.heard || t, nameEdited: true }); } }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
            : <button className="medname" onClick={() => setNaming(true)} title="Change the medicine"><b>{m.action === "stop" && "Stop "}{name}{m.strength && !hit?.fixed ? ` ${m.strength}` : ""}</b>{g && g.toLowerCase() !== name.toLowerCase() && <span>{cap(g)}</span>}</button>}
        </div>
        {m.action !== "stop" && <div className={"dial" + (need("freq") ? " need" : "")} role="group" aria-label={`When to take ${name}`}>
          {sl || !m.freq ? <div className="slots">{SLOTS.map(([lab], i) => { const n = sl?.[i] || 0; if (i === 2 && !n) return null; return <button key={lab} data-field={!i ? "freq" : undefined} aria-pressed={n > 0} aria-label={`${lab}: ${n}`} className={n ? "on" : ""} onClick={(e) => { e.stopPropagation(); const next = [...(sl || [0, 0, 0, 0])]; next[i] = n ? 0 : 1; set("freq", fromSlots(next)); }}><b>{n}</b><span>{lab}</span></button>; })}</div>
            : <div className="whenlabel" data-field="freq" tabIndex={-1}>{label}</div>}
          <select aria-label={`Other timing for ${name}`} value={other} className={other ? "set" : ""} onChange={(e) => { const x = e.target.value; if (x === "EVENING") { const next = [...(sl || [0, 0, 0, 0])]; next[2] = 1; set("freq", fromSlots(next)); } else if (x) set("freq", x); }}><option value="">{sl || !m.freq ? "Other timing" : "Change timing"}</option>{!sl?.[2] && <option value="EVENING">Evening dose</option>}{other && !OTHER.some(([x]) => x === other) && <option value={other}>{other}</option>}{OTHER.map(([x, l]) => <option key={x} value={x}>{l}</option>)}</select>
        </div>}
        <button className="x" aria-label={`Remove ${name}`} onClick={(e) => { e.stopPropagation(); p.onDrop(); }}>×</button>
      </div>
      {m.action !== "stop" && <div className="fields">
        {hit?.fixed && !m.strength ? <span className="fixed">{hit.fixed}</span> : <label className="mini"><span>Strength</span><input data-field="strength" className={"f" + (need("strength") ? " need" : "")} value={m.strength} placeholder="e.g. 500 mg" size={Math.max(m.strength.length, 8)} onChange={(e) => set("strength", e.target.value)} /></label>}
        <div className="mini"><span>Amount each time</span>{topical || /gel|cream|ointment|lotion/i.test(m.form) ? <input data-field="qty" className="f" aria-label={`Amount each time for ${name}`} value={m.qty} onChange={(e) => set("qty", e.target.value)} /> : <QtyField id={`qty-${m.id}`} label={`Amount each time for ${name}`} value={m.qty} form={m.form} need={need("qty")} onChange={(x) => set("qty", x)} />}</div>
        <label className="mini"><span>Food</span><select aria-label={`Food timing for ${name}`} className="f" value={m.timing} onChange={(e) => set("timing", e.target.value)}>{TIMES.map((x) => <option key={x} value={x}>{x || "Not said"}</option>)}</select></label>
        <div className="mini"><span>How long</span><SpanField id={`dur-${m.id}`} label={`How long for ${name}`} value={m.duration} onChange={(x) => set("duration", x)} /></div>
        {(m.note || p.active) && <label className="mini"><span>Note</span><input className="f" value={m.note} onChange={(e) => set("note", e.target.value)} /></label>}
      </div>}
      {qtyFlag && m.qty && <div className={"strip " + qtyFlag.level} data-flag={qtyFlag.id}><span>Amount wasn&apos;t spoken. Is it <b>{m.qty}</b> each time?</span><button type="button" data-main onClick={(e) => { e.stopPropagation(); p.onAck(qtyFlag); }}>Yes, {m.qty}</button><button type="button" className="link" onClick={(e) => { e.stopPropagation(); document.querySelector<HTMLElement>(`#row-${m.id} [data-field="qty"]`)?.focus(); }}>Change</button></div>}
      {(p.active || m.action !== "start") && <div className="actrow" role="group" aria-label={`Start, continue or stop ${name}`}>{(["start", "continue", "stop"] as const).map((a) => <button key={a} aria-pressed={m.action === a} onClick={(e) => { e.stopPropagation(); p.onChange({ action: a }); }}>{a === "start" ? "New" : a === "continue" ? "Continue" : "Stop it"}</button>)}</div>}
      {ask && <div className="flag stop pick" data-flag={ask.id}><span><b className="tag">Fill</b> {ask.msg}</span><div className="picks">{G!.strengths.map((x) => <button key={x} data-main={x === G!.strengths[0] || undefined} onClick={(e) => { e.stopPropagation(); set("strength", `${x} ${G!.unit}`); }}>{x} {G!.unit}</button>)}<button className="skip" onClick={(e) => { e.stopPropagation(); p.onAck(ask); }}>Leave blank</button></div></div>}
      {gaps.length > 0 && <p className="hint">You usually write {gaps.map((f) => h![f as keyof Habit]).join(", ")}. <button onClick={(e) => { e.stopPropagation(); p.onChange({ ...Object.fromEntries(gaps.map((f) => [f, h![f as keyof Habit]])), edited: [...new Set([...m.edited, ...gaps])] }); }}>Use it</button></p>}
      {m.conflict && <p className="hint">{m.conflict}</p>}
      {p.active && m.quote && <q>{m.quote}</q>}
      <Flags flags={shown} onAck={p.onAck} onFix={p.onFix} onPick={p.onPick} />
    </article>
  );
}

/** Replaces a medicine while the doctor picks another. Approval stays blocked while this is open. */
export function SwapBox({ old, name, group, onPick, onLeave, onBack }: { old: Med; name: string; group: (h: Hit) => boolean; onPick: (n: string) => void; onLeave: () => void; onBack: () => void }) {
  const [q, setQ] = useState(""), found = q.trim().length > 1 ? searchDrug(q) : [];
  return (
    <div className="swap" data-flag={`${old.id}:swap`} id={"row-" + old.id}>
      <label htmlFor={"rep-" + old.id}>Replacement for {name}</label>
      <input id={"rep-" + old.id} data-main autoFocus autoComplete="off" placeholder="Type a medicine name" value={q} onChange={(e) => setQ(e.target.value)} />
      {found.length > 0 && <ul className="found">{found.slice(0, 8).map((h) => <li key={h.name}><button type="button" onClick={() => onPick(h.name)}><b>{cap(h.name)}</b> {h.brand && h.generic.id}{group(h) && <em className="grp">Same allergy group</em>}</button></li>)}</ul>}
      {q.trim().length > 1 && <button type="button" className="link" onClick={() => onPick(q.trim())}>Use &quot;{q.trim()}&quot; as typed</button>}
      <p className="soft">Strength, amount, timing and days are needed before it can print.</p>
      <div className="row"><button type="button" className="outgreen" onClick={onLeave}>Leave it out</button><button type="button" className="link" onClick={onBack}>Bring {name} back</button></div>
    </div>
  );
}

export function AddMed({ onAdd }: { onAdd: (n: string) => void }) {
  const [q, setQ] = useState(""), found = searchDrug(q);
  const pick = (n: string) => { if (n.trim()) onAdd(n.trim()); setQ(""); };
  return (
    <div className="addmed">
      <input aria-label="Add a medicine" placeholder="Add a medicine" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") pick(found[0]?.name.startsWith(q.toLowerCase().trim()) ? found[0].name : q); }} />
      {q.trim().length > 1 && <ul>{found.map((h) => <li key={h.name}><button onClick={() => pick(h.name)}><b>{h.name}</b> {h.brand && h.generic.id}</button></li>)}<li><button onClick={() => pick(q)}>Add "{q.trim()}" as typed</button></li></ul>}
    </div>
  );
}
