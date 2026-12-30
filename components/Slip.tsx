"use client";
import { useEffect, useState } from "react";
import { allergyText, drugTitle, howLong, instruction, LANGS, lineText, noteText, sameNumbers, shareText, slots, whenWords, type Lang } from "@/lib/slip";
import { qtyWords } from "@/lib/fields";
import { SLOTS } from "./Icons";
import { load, save } from "@/lib/store";
import type { Letterhead, Section, Visit } from "@/lib/types";

export function Slip({ v, head, note, onEdit, onNext, onLetterhead, translate, onEvent, onHistory }: { onEvent?: (a: "printed" | "shared" | "copied") => void; onHistory?: () => void; v: Visit; head: Letterhead; note: string; onEdit: () => void; onNext: () => void; onLetterhead: () => void; translate: (l: string[], lang: Lang) => Promise<string[]> }) {
  const [lang, setLang] = useState<Lang>(() => load<Lang>("lang", "hi")), [advice, setAdvice] = useState<string[]>([]), [state, setState] = useState(""), [copied, setCopied] = useState(false);
  const get = (s: Section) => v.lines.filter((l) => l.section === s).map(lineText);
  const base = [...get("advice"), ...get("followup")], key = base.join("\n");
  useEffect(() => {
    let on = true; setAdvice(base); setState(""); save("lang", lang);
    if (lang === "en" || !base.length) return;
    setState("busy");
    translate(base, lang).then((t) => { if (!on) return; const ok = t.length === base.length; const kept = base.map((b, i) => (ok && sameNumbers(b, t[i]) ? t[i] : b)); setAdvice(kept); setState(kept.some((k, i) => k === base[i]) ? "part" : ""); }).catch(() => on && setState("failed"));
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, key]);
  const p = v.patient, row = (l: string, x: string[]) => x.length > 0 && <p><b>{l}</b> {x.join("; ")}</p>;
  const wa = `https://wa.me/${p.phone.replace(/\D/g, "").replace(/^0/, "").replace(/^(\d{10})$/, "91$1")}?text=${encodeURIComponent(shareText(v, head, lang, advice))}`;
  return (
    <main className="out">
      <h1 className="sr">Finished slip</h1>
      <div className="outbar noprint">
        <button className="go" onClick={() => { onEvent?.("printed"); print(); }} disabled={state === "busy"}>Print</button>
        <a className="plain" href={wa} target="_blank" rel="noreferrer" onClick={() => onEvent?.("shared")}>WhatsApp</a>
        <button className="plain" onClick={() => navigator.clipboard.writeText(noteText(v)).then(() => { onEvent?.("copied"); setCopied(true); setTimeout(() => setCopied(false), 1500); })}>{copied ? "Copied" : "Copy for EMR"}</button>
        <label>Patient reads <select value={lang} onChange={(e) => setLang(e.target.value as Lang)}>{(Object.keys(LANGS) as Lang[]).map((l) => <option key={l} value={l}>{LANGS[l].label}</option>)}</select></label>
        <button className="plain" onClick={onEdit}>Edit</button>
        {onHistory && <button className="plain" onClick={onHistory}>History</button>}
        <button className="go next" onClick={onNext}>Next patient</button>
      </div>
      {note && <p className="note noprint">{note}</p>}
      {(!head.name || !head.reg) && <p className="note noprint">Your name and registration number must be on a prescription. <button onClick={onLetterhead}>Set up letterhead</button></p>}
      {state === "busy" && <p className="quiet noprint">Translating the advice…</p>}
      {state === "failed" && <p className="quiet noprint">The advice couldn't be translated, so it's in English. Doses are in {LANGS[lang].label}.</p>}
      {state === "part" && <p className="quiet noprint">Some advice stayed in English because the translation changed a number or didn't change at all.</p>}
      <article className="slip">
        <header><div><h2 className="doc">{head.name || "Doctor's name"}</h2><p>{head.quals}</p><p>{head.reg ? `Reg. No. ${head.reg}` : "Reg. No."}</p></div><div className="right"><b>{head.clinic}</b><p>{head.address}</p><p>{head.phone}</p></div></header>
        <div className="who"><b>{p.name}</b><span>{p.age} {/^\d+$/.test(p.age) ? "yrs" : ""} {p.sex}</span>{p.weight && <span>{p.weight}{/^\d+(\.\d+)?$/.test(p.weight) ? " kg" : ""}</span>}<span>{new Date(v.approvedAt!).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</span></div>
        <div className={"allergybox" + (get("allergy").length ? "" : " none")}><b>Allergy:</b> {get("allergy").length ? allergyText(v) : "Not recorded"}</div>
        <div className="clin">
          {row("Complaints:", get("complaint"))}{row("History:", get("history"))}{row("Vitals:", get("vital"))}{row("On examination:", get("exam"))}{row("Diagnosis:", get("diagnosis"))}
        </div>
        {v.meds.length > 0 && <><div className="rxmark">℞</div><ol>{v.meds.map((m) => { const d = drugTitle(m); return (
          <li key={m.id} className={m.action === "stop" ? "stopmed" : ""}>
            <div className="rxtext">
              <div><b>{m.action === "stop" ? "STOP " : ""}{d.generic} {d.strength}</b> {d.form && <span>{d.form}</span>} {d.brand && <span>({d.brand})</span>}</div>
              {m.action !== "stop" && lang !== "en" && <div className="en">{[qtyWords(m.qty), whenWords(m.freq, "en"), m.timing, howLong(m.duration, "en")].filter(Boolean).join(", ")}</div>}
              <div className="tell" lang={lang}>{instruction(m, lang)}</div>
              {m.note && <div className="en">{m.note}</div>}
            </div>
            {m.action !== "stop" && slots(m.freq) && <div className="pics" lang={lang} aria-label={whenWords(m.freq, lang)}>{SLOTS.map(([label, Icon], i) => { const n = slots(m.freq)![i]; if (i === 2 && !n) return null; return <span key={label} className={n ? "on" : ""}><em>{[LANGS[lang].m, LANGS[lang].n, LANGS[lang].e, LANGS[lang].r][i]}</em><span className="pic"><Icon size={26} /><b>{n || "–"}</b></span></span>; })}</div>}
          </li>); })}</ol></>}
        {get("test").length > 0 && <p className="clin"><b>Tests:</b> {get("test").join("; ")}</p>}
        {advice.length > 0 && <ul lang={lang}>{advice.map((a, i) => <li key={i}>{a}</li>)}</ul>}
        <footer>Signature</footer>
      </article>
      {v.ai && <details className="ai noprint"><summary>What the AI wrote first</summary><pre>{v.ai}</pre>{v.acked.length > 0 && <p>Warnings the doctor confirmed: {v.acked.length}</p>}</details>}
    </main>
  );
}
