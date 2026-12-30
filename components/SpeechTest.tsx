"use client";
import { useEffect, useRef, useState } from "react";
import { Recorder, wav } from "@/lib/recorder";
import { CASES, score, summary } from "@/lib/speech-cases";
import { COMMON_TERMS } from "@/lib/spoken";

const KEY = "parchi.speech-test";
type Heard = Record<string, string>;
/** Twelve lines to read aloud. What was heard stays in this browser, so scoring again is free. A line is sent again only on "Record again". */
export function SpeechTest() {
  const [heard, setHeard] = useState<Heard>({}), [at, setAt] = useState(0), [state, setState] = useState<"idle" | "on" | "busy">("idle"), [level, setLevel] = useState(0), [err, setErr] = useState(""), [copied, setCopied] = useState(false);
  const rec = useRef<Recorder | null>(null), clips = useRef<Float32Array[]>([]);
  useEffect(() => { try { setHeard(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch { /* start empty */ } return () => rec.current?.stop(); }, []);
  const c = CASES[at], text = heard[c.id], s = text === undefined ? null : score(text, c), done = CASES.filter((x) => heard[x.id] !== undefined);
  const start = async () => {
    setErr(""); clips.current = [];
    const r = new Recorder((p) => { clips.current.push(p); }, setLevel, () => { rec.current = null; setState("idle"); setErr("The microphone was disconnected."); });
    try { await r.start(); rec.current = r; setState("on"); } catch { setErr("The microphone is blocked or missing."); }
  };
  const stop = async () => {
    rec.current?.stop(); rec.current = null; setLevel(0); setState("busy");
    try {
      if (!clips.current.length) throw new Error("I didn't hear any speech.");
      const parts: string[] = [];
      for (const p of clips.current) {
        const r = await fetch("/api/transcribe", { method: "POST", headers: { "content-type": "audio/wav", "x-lang": c.lang, "x-terms": COMMON_TERMS.map(encodeURIComponent).join(",") }, body: wav(p) });
        const j = await r.json().catch(() => ({ error: "failed" }));
        if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? "This page works in demo mode only. Remove PARCHI_MODE from .env.local and restart." : `Not transcribed (${j.error}).`);
        parts.push(j.text);
      }
      const next = { ...heard, [c.id]: parts.join(" ") }; setHeard(next); localStorage.setItem(KEY, JSON.stringify(next));
    } catch (e) { setErr((e as Error).message); }
    setState("idle");
  };
  const result = summary(done.map((x) => ({ id: x.id, text: heard[x.id] })));
  return (
    <main className="deskpage">
      <h1 className="mark">Speech test</h1>
      <section className="card">
        <h2>Line {at + 1} of {CASES.length}</h2>
        <p style={{ fontSize: 22, margin: 0 }} lang={c.lang}>{c.say}</p>
        <div className="row">
          {state === "on" ? <button className="go" onClick={stop}>Stop</button> : <button className="go" disabled={state === "busy"} onClick={start}>{state === "busy" ? "Listening back" : text === undefined ? "Record" : "Record again"}</button>}
          <button className="plain" disabled={at === 0 || state !== "idle"} onClick={() => setAt(at - 1)}>Back</button>
          <button className="plain" disabled={at === CASES.length - 1 || state !== "idle"} onClick={() => setAt(at + 1)}>Next line</button>
        </div>
        {state === "on" && <progress max={1} value={Math.min(1, level)} aria-label="Sound level" />}
        {err && <p className="err" role="alert">{err}</p>}
        {s && <div role="status"><p style={{ margin: 0 }}>Heard: {text}</p><p style={{ margin: 0 }}><b>{s.right.length} of {s.right.length + s.wrong.length} right.</b>{s.wrong.length > 0 && ` Missed: ${s.wrong.join(", ")}`}</p></div>}
      </section>
      {done.length > 0 && <section className="card"><h2>Result, {done.length} of {CASES.length} lines</h2><pre style={{ whiteSpace: "pre-wrap", margin: 0, font: "inherit" }}>{result}</pre><button className="plain" onClick={() => navigator.clipboard.writeText(result).then(() => setCopied(true)).catch(() => setErr("Couldn't copy. Select the text instead."))}>{copied ? "Copied" : "Copy"}</button></section>}
    </main>
  );
}
