"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Gate, useSession } from "./Account";
import { parseAge } from "./Fields";
import { PatientFields } from "./PatientBar";
import { ASK_HINGLISH, wordingFor } from "@/lib/consent-text";
import { consentOf as _c, enqueue, flushQueue, minutesSince, ORDER, queued, readingsText, type DeskRow, type Doctor, type Queued } from "@/lib/desk";
import { phoneOk } from "@/lib/fields";
import { askRight, LABEL, oddReading, type Reading } from "@/lib/readings";
import { load, save } from "@/lib/store";
import { blankPatient, visitId, type Patient } from "@/lib/types";
void _c;

const isMinor = (age: string) => { const a = parseAge(age); return "unit" in a && !!a.n && (a.unit !== "years" || Number(a.n) < 18); };
const HINT: Record<Reading, string> = { bp: "120/80", pulse: "80", temp: "98.6", spo2: "98", sugar: "110" };
const FIELD: Record<Reading, string> = { bp: "BP", pulse: "Pulse", temp: "Temperature", spo2: "SpO2", sugar: "Sugar" };
const clean = (k: Reading, v: string) => (k === "bp" ? v.replace(/[^\d/]/g, "").slice(0, 7) : k === "temp" ? v.replace(/[^\d.]/g, "").slice(0, 5) : v.replace(/\D/g, "").slice(0, k === "sugar" ? 4 : 3));
const WORD: Record<string, string> = { waiting: "Waiting", inside: "With the doctor", done: "Done", left: "Left" };

export default function DeskScreen() {
  return <Gate><DeskInner /></Gate>;
}

function DeskInner() {
  const { me } = useSession();
  if (!me) return <main className="deskpage"><h1 className="mark">Parchi</h1><div className="card"><h2>Front desk</h2><p>The front desk works in a clinic setup, where each person signs in. This copy is the demo.</p></div></main>;
  return <DeskList role={me.role} />;
}

function DeskList({ role }: { role: string }) {
  const [list, setList] = useState<DeskRow[]>(() => load<{ list: DeskRow[] }>("desklist", { list: [] }).list);
  const [doctors, setDoctors] = useState<Doctor[]>(() => load<{ doctors: Doctor[] }>("desklist", { doctors: [] } as never).doctors || []);
  const [at, setAt] = useState<number>(() => load<{ at?: number }>("desklist", {}).at || 0);
  const [online, setOnline] = useState(true), [now, setNow] = useState(Date.now());
  const [waiting, setWaiting] = useState<Queued[]>(() => queued());
  const [p, setP] = useState<Patient>(blankPatient()), [allergy, setAllergy] = useState(""), [doctor, setDoctor] = useState("");
  const [rd, setRd] = useState<Partial<Record<Reading, string>>>({});
  const [err, setErr] = useState(""), [asking, setAsking] = useState<Reading[]>([]), [done, setDone] = useState(""), [busy, setBusy] = useState(false);
  const [same, setSame] = useState<{ name: string; age: string; last_visit: string }[]>([]);
  const nameBox = useRef<HTMLElement | null>(null);

  const refresh = useCallback(async () => {
    if (document.visibilityState !== "visible") return;
    const sent = await flushQueue(); if (sent.length) setWaiting(queued());
    try {
      const r = await fetch("/api/desk", { cache: "no-store" });
      if (!r.ok) throw new Error("x");
      const j = await r.json(); setList(j.list); setDoctors(j.doctors); setAt(Date.now()); setOnline(true); save("desklist", { list: j.list, doctors: j.doctors, at: Date.now() });
    } catch { setOnline(false); }
    setNow(Date.now());
  }, []);
  useEffect(() => { refresh(); const t = setInterval(refresh, 10_000); const on = () => refresh(); document.addEventListener("visibilitychange", on); addEventListener("online", on); return () => { clearInterval(t); document.removeEventListener("visibilitychange", on); removeEventListener("online", on); }; }, [refresh]);

  // "Same person?": only a whole number is looked up, and only the name, age and date come back
  useEffect(() => {
    const ph = p.phone.replace(/\D/g, ""); if (ph.length !== 10 || !phoneOk(ph)) { setSame([]); return; }
    let live = true; fetch(`/api/desk?phone=${ph}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => live && setSame(j?.matches || [])).catch(() => live && setSame([]));
    return () => { live = false; };
  }, [p.phone]);

  const setR = (k: Reading, v: string) => { setRd((x) => ({ ...x, [k]: clean(k, v) })); setAsking([]); };
  const reset = () => { setP(blankPatient()); setAllergy(""); setDoctor(""); setRd({}); setAsking([]); setSame([]); setErr(""); };
  const add = async (confirmed = false) => {
    setErr(""); setDone("");
    const name = p.name.trim(), age = p.age.trim();
    if (!name || !age) return setErr("Add the name and the age.");
    if (!phoneOk(p.phone)) return setErr("The phone number isn't complete. Finish it or clear it.");
    const given = ORDER.filter((k) => rd[k]);
    for (const k of given) if (k === "bp" ? !/^\d{2,3}\/\d{2,3}$/.test(rd[k]!) : !rd[k]!.trim() || Number.isNaN(Number(rd[k]))) return setErr(`${FIELD[k]} isn't complete. Finish it or clear it.`);
    const odd = given.filter((k) => oddReading(k, rd[k]!));
    if (odd.length && !confirmed) { setAsking(odd); return; } // it can be kept; it is only asked about
    const q: Queued = { id: visitId(), visit: visitId(), patient: { name, age, sex: p.sex, weight: p.weight, phone: p.phone, allergy: allergy.trim() }, readings: Object.fromEntries(given.map((k) => [k, rd[k]!.trim()])), doctor, at: new Date().toISOString() };
    setBusy(true); enqueue(q);
    const sent = await flushQueue(); setWaiting(queued());
    const mine = sent.find((s) => s.id === q.id);
    setDone(mine ? `Token ${mine.token}: ${name}. Added to the list.` : `${name} is kept on this device and gets a token number when the internet is back.`);
    reset(); setBusy(false); refresh();
    document.getElementById("pname")?.focus({ preventScroll: true }); void nameBox;
  };

  const act = async (r: DeskRow, action: "left") => { await fetch("/api/desk", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, id: r.id }) }).catch(() => {}); refresh(); };
  const consent = async (r: DeskRow, answer: "yes" | "no", guardian = "") => {
    const res = await fetch("/api/consent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ visit: r.visit, answer, by: guardian ? "guardian" : "patient", guardian }) }).catch(() => null);
    if (!res?.ok) setErr("Couldn't save the answer. Try again."); else refresh();
  };
  const name = useMemo(() => new Map(doctors.map((d) => [d.id, d.name])), [doctors]);
  const time = at ? new Date(at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "";

  return (
    <main className="deskpage">
      <h1 className="mark">Front desk</h1>
      <form className="card deskform" onSubmit={(e) => { e.preventDefault(); add(); }} noValidate>
        <h2>New patient</h2>
        <PatientFields p={p} setP={(x) => { setP((y) => ({ ...y, ...x })); setAsking([]); }}>
          <div className="fld wide"><label htmlFor="allergy">Known allergy</label><input id="allergy" autoComplete="off" value={allergy} placeholder="none, or what they are allergic to" onChange={(e) => setAllergy(e.target.value.slice(0, 120))} /></div>
        </PatientFields>
        {same.length > 0 && <div className="same" role="status"><b>Same person?</b>{same.map((m) => <button type="button" key={m.name} className="plain" onClick={() => { setP((y) => ({ ...y, name: m.name, age: m.age || y.age })); setSame([]); }}>{m.name}, {m.age} · last visit {new Date(m.last_visit).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</button>)}</div>}
        <div className="fld wide"><label htmlFor="doctor">Which doctor</label><select id="doctor" value={doctor} onChange={(e) => setDoctor(e.target.value)}><option value="">Any doctor</option>{doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
        <div className="vitals" role="group" aria-label="Readings">{ORDER.map((k) => <div className="fld" key={k}><label htmlFor={"r-" + k}>{FIELD[k]}</label><input id={"r-" + k} inputMode={k === "bp" ? "text" : "decimal"} autoComplete="off" placeholder={HINT[k]} value={rd[k] || ""} onChange={(e) => setR(k, e.target.value)} /></div>)}</div>
        {asking.length > 0 && <div className="ask" role="alert">{asking.map((k) => <p key={k}><b>{askRight(k, rd[k]!)}</b></p>)}<div className="row"><button type="button" className="go" onClick={() => add(true)}>Yes, keep {asking.length > 1 ? "them" : "it"}</button><button type="button" className="plain" onClick={() => { setAsking([]); document.getElementById("r-" + asking[0])?.focus(); }}>No, let me fix {asking.length > 1 ? "them" : "it"}</button></div></div>}
        {err && <p className="err" role="alert">{err}</p>}
        {done && <p className="okmsg" role="status"><b>{done}</b></p>}
        <button className="go big" disabled={busy || asking.length > 0}>Add to the list</button>
      </form>

      <section className="dlist" aria-label="Today's list">
        <h2>Today</h2>
        {!online && <p className="warnnote" role="status">No internet. {time ? `This is the list as of ${time}.` : "There is no saved list yet."} New patients are kept here and get a token number when it is back.</p>}
        {err && online && null}
        <ul>
          {waiting.map((q) => <li key={q.id} className="queued"><span className="tok">–</span><span className="who"><span className="nm"><b>{q.patient.name}</b>, {q.patient.age} <em>Not sent yet</em></span></span></li>)}
          {list.map((r) => <Entry key={r.id} r={r} now={now} doctor={r.doctor ? name.get(r.doctor) || "" : ""} role={role} onLeft={() => act(r, "left")} onConsent={(a, g) => consent(r, a, g)} />)}
        </ul>
        {!list.length && !waiting.length && <p className="help">No one yet today.</p>}
      </section>
    </main>
  );
}

function Entry({ r, now, doctor, onLeft, onConsent }: { r: DeskRow; now: number; doctor: string; role: string; onLeft: () => void; onConsent: (a: "yes" | "no", guardian?: string) => void }) {
  const [guardian, setGuardian] = useState(""), minor = isMinor(r.patient.age), open = r.status === "waiting" || r.status === "inside";
  const state = r.consent === "yes" ? "Agreed to the recording" : r.consent === "no" ? "Said no to the recording" : r.consent === "withdrawn" ? "Changed their mind about the recording" : "Recording not asked yet";
  return (
    <li className={"entry " + r.status}>
      <span className="tok" aria-label={`Token ${r.token}`}>{r.token}</span>
      <span className="who">
        <span className="nm"><b>{r.patient.name}</b>, {r.patient.age}{r.patient.sex ? ` ${r.patient.sex}` : ""}{r.patient.allergy && <span className="dallergy"> Allergy: {r.patient.allergy}</span>}</span>
        <small>{readingsText(r.readings)}</small>
        <small>{WORD[r.status]}{r.status === "inside" && doctor ? `, ${doctor}` : r.status === "waiting" ? `, ${minutesSince(r.at, now)} min${doctor ? `, for ${doctor}` : ""}` : ""}</small>
        {open && <>
          <small className={r.consent === "yes" ? "yes" : ""}>{state}</small>
          {r.consent !== "yes" && r.consent !== "no" && (
            <span className="consent">
              <span className="help">Ask: &ldquo;{ASK_HINGLISH}&rdquo; {wordingFor("en")}</span>
              {minor && <label>Guardian&apos;s name<input value={guardian} onChange={(e) => setGuardian(e.target.value.slice(0, 80))} autoComplete="off" /></label>}
              <span className="row"><button type="button" className="plain" disabled={minor && !guardian.trim()} onClick={() => onConsent("yes", minor ? guardian.trim() : "")}>Patient agreed</button><button type="button" className="plain" onClick={() => onConsent("no")}>Patient said no</button></span>
            </span>
          )}
        </>}
      </span>
      {r.status === "waiting" && <button type="button" className="plain" onClick={onLeft}>Left</button>}
    </li>
  );
}
