"use client";
import { ASK_HINGLISH, WORDING } from "@/lib/consent-text";
import { useEffect, useMemo, useRef, useState } from "react";
import { SAMPLES } from "@/lib/samples";
import { locate } from "@/lib/text";
import { needs } from "@/lib/unsaid";
import { SPOKEN, type Spoken } from "@/lib/spoken";
import { Mic } from "./Icons";
export type Clip = { id: string; state: "wait" | "busy" | "failed"; secs: number };

export function Speaks({ value, onChange, heard }: { value: Spoken; onChange: (l: Spoken) => void; heard?: string }) {
  return <label className="speaks">Language spoken<select value={value} onChange={(e) => onChange(e.target.value as Spoken)}>{(Object.keys(SPOKEN) as Spoken[]).map((k) => <option key={k} value={k}>{SPOKEN[k][0]}</option>)}</select>{value === "unknown" && heard && heard in SPOKEN && heard !== "unknown" && <span className="soft">Hearing {SPOKEN[heard as Spoken][1]}</span>}</label>;
}

function useFile(onUpload: (f: File) => void) {
  const file = useRef<HTMLInputElement>(null);
  return { open: () => file.current?.click(), input: <input ref={file} type="file" accept="audio/*,video/mp4,video/webm" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onUpload(f); e.target.value = ""; }} /> };
}

/** First screen: one big thing to do, then the patient, then other ways to start. */
export type ConsentUI = { state: "unknown" | "yes" | "no" | "withdrawn"; minor: boolean; onYes: (by: "patient" | "guardian", guardian: string) => void; onNo: () => void; onReset: () => void };
export function Start(p: { consent?: ConsentUI; speaks: React.ReactNode; photo: React.ReactNode; papers: React.ReactNode; transcript: string; note: string; health: { write: boolean }; patient: React.ReactNode; onText: (t: string) => void; onStart: () => void; onWrite: () => void; onUpload: (f: File) => void; onSample: (i: number) => void; onHand: () => void }) {
  const f = useFile(p.onUpload), [typing, setTyping] = useState(false), box = useRef<HTMLTextAreaElement>(null);
  const c = p.consent, [guardian, setGuardian] = useState(""), [asking, setAsking] = useState(false);
  const yes = !c || c.state === "yes", off = !!c && (c.state === "no" || c.state === "withdrawn");
  const needGuardian = !!c?.minor && !guardian.trim();
  const agree = () => { if (needGuardian) return; c!.onYes(c!.minor ? "guardian" : "patient", c!.minor ? guardian.trim() : ""); };
  const gated = (open: () => void) => () => { if (yes) open(); else setAsking(true); };
  const showBox = (typing && yes) || !!p.transcript.trim();
  useEffect(() => { if (typing) box.current?.focus(); }, [typing]);
  return (
    <main className="start">
      <h1>New visit</h1>
      {!p.health.write && <p className="note">The AI isn&apos;t set up on this site yet. You can still fill the slip by hand.</p>}
      {p.note && <p className="note" role="alert">{p.note}</p>}
      <section className="card" aria-label="Record">
        {p.speaks}
        {!c && <><button className="recbig" onClick={p.onStart}><Mic size={34} />Start recording</button>
        <div className="consent"><p><b>Ask the patient first: &quot;Main likhne ke liye record kar raha hoon, theek hai?&quot;</b></p><p className="soft">The audio is deleted once it&apos;s turned into words.</p></div></>}
        {c && !off && <>
          <p className="ask"><b>Ask the patient: &quot;{ASK_HINGLISH}&quot;</b></p>
          <p className="soft">{WORDING.en.text}</p>
          {c.minor && c.state !== "yes" && <label className="guardian">Parent or guardian&apos;s name (required, the patient is under 18)<input value={guardian} onChange={(e) => setGuardian(e.target.value)} autoComplete="off" /></label>}
          <div className="consentrow">
            <button className="recbig" disabled={needGuardian} onClick={() => { agree(); p.onStart(); }}><Mic size={34} />Patient agreed. Start recording</button>
            {c.state !== "yes" && <button className="btn" onClick={c.onNo}>Patient said no</button>}
          </div>
        </>}
        {c && off && <div className="declined" role="status"><p><b>{c.state === "no" ? "The patient said no." : "The patient changed their mind."}</b> Write this slip by hand. Nothing will be recorded, no photos are read and nothing is sent to an AI.</p><div className="row"><button className="go" onClick={p.onHand}>Fill the slip by hand</button><button className="link" onClick={c.onReset}>The patient has now agreed</button></div></div>}
      </section>
      <section className="card" aria-label="Patient details"><h2>Patient</h2><p className="soft">You can fill this now, or while recording.</p>{p.patient}</section>
      {p.papers}
      <section aria-label="Other ways to start"><h2>Not recording?</h2>
        {off ? null : <div className="row"><button type="button" className="btn" aria-expanded={showBox} onClick={gated(() => setTyping(true))}>Type or paste notes</button><button type="button" className="btn" onClick={gated(f.open)}>Upload a recording</button><span className="gatewrap" onClickCapture={(e) => { if (!yes) { e.preventDefault(); e.stopPropagation(); setAsking(true); } }}>{p.photo}</span><button type="button" className="btn" onClick={p.onHand}>Fill the slip by hand</button></div>}
        {asking && !yes && !off && c && <div className="asking" role="group" aria-label="Patient's answer"><p><b>These send the words or photos to an AI.</b> {WORDING.en.text}</p>{c.minor && <label className="guardian">Parent or guardian&apos;s name<input value={guardian} onChange={(e) => setGuardian(e.target.value)} autoComplete="off" /></label>}<div className="row"><button className="go" disabled={needGuardian} onClick={() => { agree(); setAsking(false); }}>Patient agreed</button><button className="btn" onClick={() => { c.onNo(); setAsking(false); }}>Patient said no</button></div></div>}
        {asking && yes && <p className="soft">Thank you. Now choose how to start.</p>}
        {f.input}
        {showBox && <div className="typed"><label htmlFor="typedwords">What was said</label><textarea id="typedwords" ref={box} rows={p.transcript ? 7 : 4} placeholder="Type or paste what was said, in any language" value={p.transcript} onChange={(e) => p.onText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) p.onWrite(); }} />{p.transcript.trim() && <button className="go" onClick={p.onWrite}>Write the slip</button>}</div>}
      </section>
      {!p.transcript && !c && <section className="samples" aria-label="Sample visits"><h2>Trying Parchi for the first time?</h2><p className="soft">Open a sample visit. No real patient is involved.</p><div className="links">{SAMPLES.map((s, i) => <button key={s.title} className="link" onClick={() => p.onSample(i)} title={s.tests}>{s.title}</button>)}</div></section>}
    </main>
  );
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** While recording: the words, and what hasn't been said yet. */
export function Live(p: { speaks: React.ReactNode; patient: React.ReactNode; transcript: string; paused: boolean; level: number; waiting: boolean; note: string; onStop: () => void; onPause: () => void }) {
  const [secs, setSecs] = useState(0), [wave, setWave] = useState<number[]>(() => Array(56).fill(0)), box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (p.paused) return; const t = setInterval(() => setSecs((s) => s + 1), 1000); return () => clearInterval(t); }, [p.paused]);
  const lv = useRef(0); lv.current = p.level;
  useEffect(() => { if (p.paused) return; const t = setInterval(() => setWave((w) => [...w.slice(1), lv.current]), 90); return () => clearInterval(t); }, [p.paused]);
  useEffect(() => { box.current?.scrollTo({ top: 1e6 }); }, [p.transcript]);
  const list = useMemo(() => needs(p.transcript), [p.transcript]);
  return (
    <main className="live">
      <h1 className="sr">Recording</h1>
      <div className="livehead">
        <div className="clockrow"><span className="clock" role="timer">{clock(secs)}</span><span className="wave" aria-hidden>{wave.map((l, i) => <i key={i} style={{ height: `${Math.min(100, 6 + Math.sqrt(l) * 210)}%` }} />)}</span></div>
        <div className="onair">{p.paused ? "Paused" : "Recording"}{p.speaks}</div>
      </div>
      <div className="livemain">
        {p.note && <p className="note" role="alert">{p.note}</p>}
        <div className="livebody">
          <div className="words" ref={box} aria-live="polite" tabIndex={0} aria-label="What was said so far">{p.transcript || <span className="soft">{p.paused ? "Paused" : "Speak normally, in any mix of languages. Words appear after each pause."}</span>}{p.waiting && <span className="soft"> …</span>}</div>
          <aside><h2>Before the patient leaves</h2><ul>{list.map((n) => <li key={n.label} className={n.done ? "done" : ""}><i aria-hidden />{n.label}<span className="sr">{n.done ? ", said" : ", not said yet"}</span></li>)}</ul></aside>
        </div>
        <details className="card livepatient" open><summary>Patient details while you talk</summary>{p.patient}</details>
      </div>
      <div className="liveacts"><button className="plain" onClick={p.onPause}>{p.paused ? "Resume" : "Pause"}</button><button className="rec on" onClick={p.onStop}><i aria-hidden />Stop and write slip</button></div>
    </main>
  );
}

/** Beside the slip: where every line came from. */
export function Talk(p: { photo: React.ReactNode; transcript: string; quote: string; busy: string; clips: Clip[]; note: string; draftMs?: number; onText: (t: string) => void; onStart: () => void; onWrite: () => void; onRetry: () => void }) {
  const [edit, setEdit] = useState(false), mark = useRef<HTMLElement>(null);
  useEffect(() => { setEdit(false); }, [p.draftMs]);
  useEffect(() => { const m = mark.current, b = m?.parentElement; if (m && b) b.scrollTop = m.offsetTop - b.clientHeight / 2; }, [p.quote]);
  const at = p.quote ? locate(p.quote, p.transcript) : null;
  return (
    <section className="talk" aria-label="Conversation">
      <div className="talkhead"><h2>What was said</h2><button className="recsmall" onClick={p.onStart} disabled={!!p.busy}><Mic size={17} />{p.transcript ? "Record more" : "Record"}</button></div>
      {p.busy && <p className="working" role="status"><i aria-hidden />{p.busy}…</p>}
      {p.note && <p className="note" role="alert">{p.note}{p.clips.some((c) => c.state === "failed") && <button onClick={p.onRetry} disabled={!!p.busy}>Retry the recording</button>}</p>}
      {edit || !p.transcript ? <textarea aria-label="What was said" rows={8} placeholder="Type or paste what was said" value={p.transcript} onChange={(e) => p.onText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) p.onWrite(); }} />
        : <div className="words" tabIndex={0} aria-label="What was said">{at ? <>{p.transcript.slice(0, at.start)}<mark ref={mark}>{p.transcript.slice(at.start, at.end)}</mark>{p.transcript.slice(at.end)}</> : p.transcript}</div>}
      <div className="talkacts">
        {p.transcript.trim() && <button className="link" onClick={p.onWrite} disabled={!!p.busy}>Write again</button>}
        {p.photo}
        {!edit && p.transcript && <button className="link" onClick={() => setEdit(true)}>Correct the words</button>}
      </div>
      {!p.busy && p.transcript && <p className="help">Tap any line on the slip to see the words it came from.{p.draftMs ? p.draftMs < 1000 ? " Ready in under a second." : ` Ready in ${(p.draftMs / 1000).toFixed(1)} seconds.` : ""}</p>}
    </section>
  );
}
