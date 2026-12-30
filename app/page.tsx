"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { History, LetterheadForm } from "@/components/Drawer";
import { Lines, MedRow, AddMed } from "@/components/Note";
import { PaperList, PhotoButton, Trends } from "@/components/Papers";
import { Slip } from "@/components/Slip";
import { Live, Speaks, Start, Talk, type Clip } from "@/components/Talk";
import { isGap, openStops, runChecks, type Flag } from "@/lib/checks";
import { resolveDrug } from "@/lib/formulary";
import { readPaper, sameName, shrink, type Paper } from "@/lib/papers";
import { sameFile, trends } from "@/lib/trends";
import { decodeFile, Recorder, wav } from "@/lib/recorder";
import { SAMPLE_LAST, SAMPLES } from "@/lib/samples";
import { LANGS, lineText, noteText } from "@/lib/slip";
import { timeForDraft, words } from "@/lib/early";
import { forget, forgetAll, forgetVisit, keep, kept } from "@/lib/keep";
import type { Spoken } from "@/lib/spoken";
import { BLANK_HEAD, learn, lineKeyOf, load, medKey, mergeDraft, readMissed, save, spokenSets } from "@/lib/store";
import { blankMed, blankVisit, uid, type Habit, type Letterhead, type Line, type Med, type MedSet, type Missed, type Section, type Visit } from "@/lib/types";

const WHY: Record<string, string> = {
  no_key: "The AI isn't set up on this site yet. You can still fill the slip by hand.",
  quota: "The AI is over its limit for now. Wait a minute and press Write again, or fill the slip by hand.",
  slow_down: "Too many requests in a minute. Wait a little and try again.",
  timeout: "The AI took too long. Press Write to try again. Your words are safe.",
  size: "That's too long for one consultation. Keep it under about 4,000 words.",
  photo_size: "That photo is too large. Take it again a little further away.",
  photo_type: "That file isn't a photo I can read. Use a JPG or PNG.",
  offline: "No internet. Your words are safe here. Fill the slip by hand, or press Write when you're back online.",
  failed: "The AI didn't answer properly. Press Write to try again. Your words are safe.",
};
class Fail extends Error {}
async function call<T>(path: string, body: unknown): Promise<T> {
  let r: Response;
  try { r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); } catch { throw new Fail("offline"); }
  const j = await r.json().catch(() => ({ error: "failed" }));
  if (!r.ok) throw new Fail(j.error || "failed");
  return j;
}
const why = (e: unknown) => WHY[(e as Error).message] || WHY.failed;

const NORMALS = ["Chest clear", "Abdomen soft", "Throat normal", "No pallor", "No pedal oedema", "Heart sounds normal"];

export default function Page() {
  const [ready, setReady] = useState(false);
  const [v, setV] = useState<Visit>(blankVisit);
  const [last, setLast] = useState<Visit | undefined>();
  const [visits, setVisits] = useState<Visit[]>([]);
  const [head, setHead] = useState<Letterhead>(BLANK_HEAD);
  const [habits, setHabits] = useState<Record<string, Habit>>({});
  const [sets, setSets] = useState<MedSet[]>([]);
  const [missed, setMissed] = useState<{ state: "idle" | "busy" | "done" | "failed"; items: Missed[] }>({ state: "idle", items: [] });
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [active, setActive] = useState("");
  const [panel, setPanel] = useState<"" | "history" | "letterhead">("");
  const [rec, setRec] = useState<"off" | "on" | "paused">("off");
  const [level, setLevel] = useState(0);
  const [clips, setClips] = useState<Clip[]>([]);
  const [undo, setUndo] = useState<{ msg: string; v: Visit; last?: Visit } | null>(null);
  const [reading, setReading] = useState(false);
  const [paperNote, setPaperNote] = useState("");
  const [naming, setNaming] = useState(false);
  const [spoken, setSpoken] = useState<Spoken>("unknown");
  const [heardAs, setHeardAs] = useState("");
  const sp = useRef(spoken); sp.current = spoken;
  const [byHand, setByHand] = useState(false);
  const [normals, setNormals] = useState<string[]>(NORMALS);
  const [health, setHealth] = useState({ write: true, listen: true });
  const vr = useRef(v); vr.current = v;
  const lr = useRef(last); lr.current = last;
  const run = useRef(0), chain = useRef<Promise<unknown>>(Promise.resolve()), recorder = useRef<Recorder | null>(null), pcm = useRef(new Map<string, Float32Array>());
  const update = useCallback((f: (v: Visit) => Visit) => { vr.current = f(vr.current); setV(vr.current); }, []);

  useEffect(() => {
    const cur = load<Visit | null>("current", null);
    if (cur) { vr.current = cur; setV(cur); }
    setLast(load("last", undefined) ?? undefined); setVisits(load("visits", [])); setHead(load("head", BLANK_HEAD)); setHabits(load("habits", {})); setSets(load("sets", [])); setNormals(load("normals", NORMALS)); setSpoken(load<Spoken>("spoken", "unknown"));
    setReady(true);
    fetch("/api/health").then((r) => r.json()).then(setHealth).catch(() => {});
  }, []);
  useEffect(() => { if (ready) save("current", v); }, [v, ready]);
  useEffect(() => { if (ready) save("last", last ?? null); }, [last, ready]);
  useEffect(() => { const h = (e: BeforeUnloadEvent) => { if (rec !== "off" || busy) e.preventDefault(); }; addEventListener("beforeunload", h); return () => removeEventListener("beforeunload", h); }, [rec, busy]);

  const flags = useMemo(() => runChecks(v, last), [v, last]);
  const open = useMemo(() => openStops(flags, v.acked), [flags, v.acked]);
  const urgent = missed.items.filter((m) => m.critical).length;
  const lostClips = clips.filter((c) => c.state === "failed");

  // ---- a draft in the background while they are still talking ----
  const early = useRef<{ raw: object | null; words: number; at: number; count: number; busy: boolean }>({ raw: null, words: 0, at: 0, count: 0, busy: false });
  const listening = useRef(false);
  const draftEarly = useCallback(async () => {
    const e = early.current, t = vr.current.transcript, now = { words: words(t), at: Date.now() };
    if (!listening.current || e.busy || !timeForDraft(now, e)) return;
    const visit = vr.current.id;
    Object.assign(e, { busy: true, words: now.words, at: now.at, count: e.count + 1 });
    try { const raw = await call<{ lines?: unknown[]; meds?: unknown[] }>("/api/draft", { transcript: t, last: lr.current }); if (visit === vr.current.id && (raw.lines?.length || raw.meds?.length)) e.raw = raw; }
    catch { e.count = 99; } // over the limit or offline: stop trying until the next recording
    e.busy = false;
  }, []);

  // ---- writing the note ----
  const write = useCallback(async (from = performance.now(), head: object | null = null) => {
    const cur = vr.current;
    if (!cur.transcript.trim()) { setNote("Record or type something first."); return; }
    const me = ++run.current;
    setNote(""); setBusy(head ? "Adding the last words" : "Writing the slip"); setMissed({ state: "idle", items: [] });
    try {
      const raw = await call<object>("/api/draft", { transcript: cur.transcript, last: lr.current });
      if (me !== run.current) return;
      const clean = mergeDraft({ ...blankVisit(), transcript: vr.current.transcript }, raw);
      update((x) => ({ ...mergeDraft(x, raw), ai: noteText(clean), readyAt: x.readyAt || new Date().toISOString(), draftMs: head ? x.draftMs : Math.round(performance.now() - from) }));
    } catch (e) { if (me === run.current) { setNote(why(e)); setBusy(""); } return; }
    setBusy(""); setMissed({ state: "busy", items: [] });
    if (innerWidth <= 860) document.querySelector(".sheet")?.scrollIntoView({ block: "start" });
    try {
      const raw = await call<object>("/api/check", { transcript: vr.current.transcript, note: noteText(vr.current) });
      if (me === run.current) setMissed({ state: "done", items: readMissed(raw, vr.current) });
    } catch { if (me === run.current) setMissed({ state: "failed", items: [] }); }
  }, [update]);

  // ---- listening ----
  const hear = useCallback((id: string) => {
    chain.current = chain.current.then(async () => {
      const p = pcm.current.get(id); if (!p) return;
      const mark = `[part ${id} not heard]`;
      setClips((c) => c.map((x) => (x.id === id ? { ...x, state: "busy" } : x)));
      const terms = Object.values(vr.current.meds).map((m) => m.brand).concat(Object.keys(load<Record<string, Habit>>("habits", {}))).filter(Boolean).slice(0, 20).concat(["Dolo", "Pan-D", "Augmentin", "Azithral", "Telma", "Glycomet", "Ecosprin", "Montair-LC", "Combiflam", "Thyronorm", "Zerodol-SP", "Meftal-Spas", "Amlokind", "Cetzine", "Omez", "Taxim-O"]);
      let code = "failed";
      for (let a = 0; a < 2; a++) {
        try {
          const r = await fetch("/api/transcribe", { method: "POST", headers: { "content-type": "audio/wav", "x-lang": sp.current, "x-terms": terms.map(encodeURIComponent).join(",") }, body: wav(p) });
          const j = await r.json().catch(() => ({ error: "failed" }));
          if (r.ok) {
            if (j.lang) setHeardAs(j.lang);
            pcm.current.delete(id); forget(id); setClips((c) => c.filter((x) => x.id !== id));
            update((x) => ({ ...x, transcript: x.transcript.includes(mark) ? x.transcript.replace(mark, j.text) : [x.transcript.trim(), j.text].filter(Boolean).join(" ") }));
            draftEarly();
            return;
          }
          code = j.error; if (code === "no_key") break;
        } catch { code = "offline"; }
        await new Promise((r) => setTimeout(r, 1200));
      }
      setClips((c) => c.map((x) => (x.id === id ? { ...x, state: "failed" } : x)));
      setNote(code === "offline" ? "No internet. The recording is saved on this device. I'll try again when you're back online." : why(new Error(code)));
      update((x) => (x.transcript.includes(mark) ? x : { ...x, transcript: `${x.transcript.trim()} ${mark}`.trim() }));
    });
    return chain.current;
  }, [update, draftEarly]);
  const addClip = useCallback((p: Float32Array) => { const id = uid().slice(0, 4); pcm.current.set(id, p); keep({ id, visit: vr.current.id, at: Date.now(), pcm: p }); setClips((c) => [...c, { id, state: "wait", secs: Math.round(p.length / 16000) }]); hear(id); }, [hear]);
  /** Bring back audio that was never turned into words, after a crash, a closed tab or a lost connection. */
  const recover = useCallback(async (visit: string) => {
    const left = (await kept(visit)).filter((c) => !pcm.current.has(c.id));
    if (!left.length || vr.current.id !== visit) return;
    left.forEach((c) => pcm.current.set(c.id, c.pcm));
    setClips((c) => [...c, ...left.map((x) => ({ id: x.id, state: "failed" as const, secs: Math.round(x.pcm.length / 16000) }))]);
    update((x) => ({ ...x, transcript: left.reduce((t, c) => (t.includes(`[part ${c.id} not heard]`) ? t : `${t.trim()} [part ${c.id} not heard]`.trim()), x.transcript) }));
    setNote(`${left.length === 1 ? "One part" : `${left.length} parts`} of the recording ${left.length === 1 ? "wasn't" : "weren't"} turned into words. Nothing is lost.`);
  }, [update]);
  const finish = useCallback(async () => {
    const from = performance.now(), head = early.current.raw;
    listening.current = false;
    if (head) { setBusy("Catching the last words"); update((x) => ({ ...mergeDraft(x, head), readyAt: x.readyAt || new Date().toISOString(), draftMs: Math.round(performance.now() - from) })); }
    else setBusy("Catching the last words");
    await chain.current; setBusy("");
    if (vr.current.transcript.trim() && !/^(\s*\[part \w+ not heard\]\s*)+$/.test(vr.current.transcript)) await write(from, head); else setNote((n) => n || "I didn't hear any speech. Check the microphone and try again.");
  }, [write, update]);
  const start = async () => {
    setNote("");
    early.current = { raw: null, words: words(vr.current.transcript), at: 0, count: 0, busy: false };
    const r = new Recorder(addClip, setLevel, () => { setNote("The microphone was disconnected. What was said so far is kept."); stop(); });
    try { await r.start(); recorder.current = r; listening.current = true; setRec("on"); }
    catch (e) { setNote((e as Error).name === "NotAllowedError" ? "The microphone is blocked. Allow it in the browser's site settings, or type instead." : "No microphone found. You can type or upload a recording instead."); }
  };
  const stop = () => { if (!recorder.current) return; recorder.current.stop(); recorder.current = null; setRec("off"); setLevel(0); finish(); };
  const pause = () => { if (recorder.current) { recorder.current.paused = !recorder.current.paused; setRec(recorder.current.paused ? "paused" : "on"); setLevel(0); } };
  const upload = async (f: File) => {
    setNote(""); setBusy("Reading the recording");
    try { const parts = await decodeFile(f); if (!parts.length) { setBusy(""); setNote("I didn't hear any speech in that file."); return; } parts.forEach(addClip); setBusy("Listening to the recording"); early.current.raw = null; await finish(); }
    catch { setBusy(""); setNote("This file couldn't be opened. Try MP3, M4A or WAV."); }
  };
  const retry = async () => { setNote(""); early.current.raw = null; lostClips.forEach((c) => hear(c.id)); await finish(); };

  const again = useRef(retry); again.current = retry;
  const lost = useRef(0); lost.current = lostClips.length;
  useEffect(() => { if (ready) recover(vr.current.id); }, [ready, recover]);
  useEffect(() => {
    const back = () => { if (lost.current && !recorder.current) again.current(); };
    const leave = () => recorder.current?.save(); // the last few seconds, if the tab is closed mid-visit
    addEventListener("online", back); addEventListener("pagehide", leave);
    return () => { removeEventListener("online", back); removeEventListener("pagehide", leave); };
  }, []);

  // ---- editing ----
  const undoable = (msg: string) => setUndo({ msg, v: vr.current, last: lr.current });
  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(null), 8000); return () => clearTimeout(t); }, [undo]);
  const dropLine = (l: Line) => { undoable(`Removed "${lineText(l)}"`); update((x) => ({ ...x, lines: x.lines.filter((y) => y.id !== l.id), dropped: l.source === "heard" ? [...x.dropped, lineKeyOf(l)] : x.dropped })); };
  const dropMed = (m: Med) => { undoable(`Removed ${m.brand || m.heard || m.generic}`); update((x) => ({ ...x, meds: x.meds.filter((y) => y.id !== m.id), dropped: m.source === "heard" ? [...x.dropped, medKey(m)] : x.dropped })); };
  const photos = async (files: File[]) => {
    setReading(true); setPaperNote("");
    const visit = vr.current.id, notes: string[] = [];
    for (const f of files) {
      try {
        const jpeg = await shrink(f).catch(() => { throw new Fail("photo_type"); });
        const r = await fetch("/api/papers", { method: "POST", headers: { "content-type": "image/jpeg" }, body: jpeg }).catch(() => { throw new Fail("offline"); });
        const j = await r.json().catch(() => ({ error: "failed" }));
        if (!r.ok) throw new Fail(j.error);
        if (vr.current.id !== visit) return setReading(false);
        const got = readPaper(j), who = vr.current.patient.name;
        if (got.note) notes.push(got.note);
        if (got.name && who && !sameName(got.name, who)) notes.push(`This paper has the name "${got.name}". Is it ${who}'s?`);
        update((x) => ({ ...x, papers: [...(x.papers || []), ...got.items.filter((i) => !(x.papers || []).some((y) => y.text === i.text))] }));
      } catch (e) { const c = (e as Error).message; notes.push(c === "offline" ? "No internet. Add the photo again when you're back online." : c.startsWith("photo") ? WHY[c] : c === "quota" ? "The AI is over its limit for now. Try the photo again in a minute." : c === "no_key" ? WHY.no_key : "That photo couldn't be read just now. Try it again."); }
    }
    setPaperNote([...new Set(notes)].join(" ")); setReading(false);
  };
  const donePaper = (p: Paper) => update((x) => ({ ...x, papers: (x.papers || []).filter((y) => y.id !== p.id) }));
  const keepPaper = (p: Paper) => { donePaper(p); update((x) => ({ ...x, lines: [...x.lines, { id: uid(), section: p.type === "allergy" ? "allergy" : "history", text: p.type === "med" ? `On ${p.text}` : p.text, quote: "", status: "present", source: "paper" }] })); };
  const continuePaper = (p: Paper) => { donePaper(p); const m = p.med!; const n: Med = { ...blankMed(), heard: m.name, brand: m.brand, generic: m.generic, strength: m.strength, freq: m.freq, duration: "", action: "continue" }; update((x) => ({ ...x, meds: x.meds.some((y) => medKey(y) === medKey(n)) ? x.meds : [...x.meds, n] })); setByHand(true); };
  const setMed = (id: string, m: Partial<Med>) => update((x) => ({ ...x, meds: x.meds.map((y) => (y.id === id ? { ...y, ...m, conflict: undefined } : y)) }));
  const setLine = (id: string, l: Partial<Line>) => update((x) => ({ ...x, lines: x.lines.map((y) => (y.id === id ? { ...y, key: lineKeyOf(y), ...l } : y)) }));
  const addLine = (section: Section, text: string, quote = "") => { const l: Line = { id: uid(), section, text, quote, status: /^(no|not|nil|denies)\b/i.test(text) ? "denied" : /^\?/.test(text) ? "unsure" : "present", source: "typed" }; update((x) => ({ ...x, lines: [...x.lines, l] })); return l.id; };
  const addMed = (name: string, quote = "") => { const h = resolveDrug(name); const m: Med = { ...blankMed(), heard: name, brand: h?.brand ? name.replace(/\b\w/g, (c) => c.toUpperCase()) : "", generic: h?.generic.id || name, strength: h?.fixed || "", quote }; update((x) => ({ ...x, meds: [...x.meds, m] })); setActive(m.id); };
  const addSet = (s: MedSet) => update((x) => ({ ...x, meds: [...x.meds, ...s.meds.filter((m) => !x.meds.some((y) => medKey(y) === medKey(m))).map((m) => ({ ...m, id: uid(), source: "typed" as const, quote: "" }))] }));
  const ack = (f: Flag) => update((x) => ({ ...x, acked: [...x.acked, f.id] }));
  const fix = (f: Flag) => {
    if (f.target === "note") return addMed(f.fix!.name);
    const h = resolveDrug(f.fix!.name)!;
    setMed(f.target, { brand: h.brand ? h.name.replace(/\b\w/g, (c) => c.toUpperCase()) : "", generic: h.generic.id, nameEdited: true });
  };
  const takeMissed = (m: Missed) => { if (m.section === "med") addMed(m.fact, m.quote); else addLine(m.section, m.fact, m.quote); setMissed((s) => ({ ...s, items: s.items.filter((x) => x.id !== m.id) })); };
  const dropMissed = (m: Missed) => { update((x) => ({ ...x, dropped: [...x.dropped, "missed:" + m.fact.toLowerCase()] })); setMissed((s) => ({ ...s, items: s.items.filter((x) => x.id !== m.id) })); };

  const approve = () => {
    const done = { ...vr.current, approvedAt: new Date().toISOString() };
    update(() => done); forgetVisit(done.id);
    const all = [done, ...visits.filter((x) => x.id !== done.id)].slice(0, 300), h = learn(habits, done);
    const mine = done.lines.filter((l) => l.section === "exam" && l.source === "typed").map((l) => l.text), known = new Set(mine.map((x) => x.toLowerCase()));
    const ns = [...mine, ...normals.filter((x) => !known.has(x.toLowerCase()))].slice(0, 8);
    setNormals(ns); save("normals", ns);
    setVisits(all); setHabits(h); save("habits", h);
    if (!save("visits", all)) setNote("This browser's storage is full, so this visit wasn't saved. Print it now.");
    scrollTo({ top: 0 });
  };
  const fresh = (x: Visit = blankVisit(), l?: Visit) => { run.current++; pcm.current.clear(); setClips([]); setMissed({ state: "idle", items: [] }); setNote(""); setBusy(""); setActive(""); setByHand(false); setPaperNote(""); update(() => x); lr.current = l; setLast(l); scrollTo({ top: 0 }); };
  const sample = (i: number) => { const s = SAMPLES[i]; fresh({ ...blankVisit(), transcript: s.text, patient: { ...blankVisit().patient, ...s.patient } }, s.last ? SAMPLE_LAST() : undefined); write(); };
  const jump = () => { const f = open[0]; if (!f) return; setActive(f.target); goTo(f.target); };

  const p = v.patient, setP = (x: Partial<Visit["patient"]>) => update((y) => ({ ...y, patient: { ...y.patient, ...x } }));
  const seen = useMemo(() => (p.name.trim().length < 3 || last ? [] : visits.filter((x) => x.id !== v.id && x.patient.name.toLowerCase().startsWith(p.name.trim().toLowerCase())).slice(0, 3)), [p.name, visits, last, v.id]);
  const forRow = (id: string) => flags.filter((f) => f.target === id && !v.acked.includes(f.id));
  const working = !!busy || rec !== "off", empty = !v.lines.length && !v.meds.length;
  const heardSets = spokenSets(sets, v.transcript).filter((s) => s.meds.some((m) => !v.meds.some((y) => medKey(y) === medKey(m))));
  const quote = [...v.lines, ...v.meds].find((x) => x.id === active)?.quote || missed.items.find((m) => m.id === active)?.quote || "";

  const patientStrip = (
    <>
            <div className="patient" id="row-patient">
              <label className="pname"><span>Patient&apos;s name</span><input data-first autoComplete="off" value={p.name} onChange={(e) => setP({ name: e.target.value })} /></label>
              <label className="short"><span>Age</span><input autoComplete="off" value={p.age} onChange={(e) => setP({ age: e.target.value })} /></label>
              <label className="sex"><span>Sex</span><select value={p.sex} onChange={(e) => setP({ sex: e.target.value })}><option value=""></option><option value="M">M</option><option value="F">F</option><option value="O">Other</option></select></label>
              <label className="short"><span>Weight, kg</span><input inputMode="decimal" autoComplete="off" value={p.weight} onChange={(e) => setP({ weight: e.target.value })} /></label>
              <label className="phone"><span>Phone</span><input type="tel" autoComplete="off" value={p.phone} onChange={(e) => setP({ phone: e.target.value })} /></label>
              {(p.sex === "F" || p.pregnant) && <label className="tick"><input type="checkbox" checked={p.pregnant} onChange={(e) => setP({ pregnant: e.target.checked })} />Pregnant</label>}
            </div>
            {seen.map((x) => <p key={x.id} className="hint">Seen {new Date(x.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}: {x.patient.name}, {x.patient.age} {x.patient.sex} {x.patient.phone}. <button onClick={() => { setLast(x); lr.current = x; setP({ name: x.patient.name, sex: p.sex || x.patient.sex, age: p.age || x.patient.age, phone: p.phone || x.patient.phone }); }}>Same patient</button></p>)}
            {last && <p className="hint">Last visit {new Date(last.at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}: {last.meds.filter((m) => m.action !== "stop").map((m) => `${m.brand || m.generic} ${m.strength}`).join(", ") || "no medicines"}. <button onClick={() => update((x) => ({ ...x, meds: [...x.meds, ...last.meds.filter((m) => m.action !== "stop" && !x.meds.some((y) => medKey(y) === medKey(m))).map((m) => ({ ...m, id: uid(), source: "last" as const, action: "continue" as const, edited: [], drafted: undefined, conflict: undefined }))] }))}>Repeat these</button> <button onClick={() => setLast(undefined)}>Not this patient</button></p>}
    </>
  );
  const papers = <PaperList items={v.papers || []} warn={paperNote} onKeep={keepPaper} onContinue={continuePaper} onDrop={donePaper} onDropAll={() => { setPaperNote(""); update((x) => ({ ...x, papers: [] })); }} />;
  const photo = <PhotoButton busy={reading} onPhotos={photos} className="link" />;
  const heardNotes = forRow("note"), extra = heardNotes.length + missed.items.length;
  const tray = !empty && (
    <section className="tray" id="row-note" tabIndex={-1} aria-label="Heard, but not on the slip">
      <h2>Heard, but not on the slip</h2>
      {heardNotes.map((f) => <div key={f.id} className={"flag " + f.level}><span>{f.msg}</span><span className="acts">{f.fix && <button data-first onClick={() => fix(f)}>{f.fix.label}</button>}<button data-first={f.fix ? undefined : true} onClick={() => ack(f)}>{f.fix ? "Leave it out" : "I've seen this"}</button></span></div>)}
      {missed.items.map((m) => <div key={m.id} className={"flag " + (m.critical ? "stop" : "check")}><span><b>{m.fact}</b> <q>{m.quote}</q></span><span className="acts"><button data-first onClick={() => takeMissed(m)}>Add it</button><button onClick={() => dropMissed(m)}>Leave it out</button></span></div>)}
      <p className="quiet" role="status">{missed.state === "busy" ? "Checking if anything was missed…" : missed.state === "failed" ? "The check for missed details didn't run. Read the words once before you approve." : missed.state === "done" && !extra ? "Nothing else found." : ""}</p>
    </section>
  );
  const goTo = (id: string) => { const el = document.getElementById("row-" + id); el?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); el?.querySelector<HTMLElement>("[data-first]")?.focus({ preventScroll: true }); };
  const speaks = <Speaks value={spoken} heard={heardAs} onChange={(l) => { setSpoken(l); save("spoken", l); const s = l.slice(0, 2); if (s in LANGS) save("lang", s); }} />;
  const text = (t: string) => update((x) => ({ ...x, transcript: t }));
  const stage = rec !== "off" ? "live" : !empty || byHand || busy || (note && v.transcript.trim()) ? "note" : "start";

  if (!ready) return null;
  return (
    <>
      <header className="top noprint">
        <span className="mark">Parchi</span>
        <nav>
          <button onClick={() => setPanel("history")}>Visits{visits.length ? ` (${visits.length})` : ""}</button>
          <button onClick={() => setPanel("letterhead")}>Letterhead</button>
          {!v.approvedAt && !empty && <button disabled={working} onClick={() => { undoable("Started a new patient"); fresh(); }}>New patient</button>}
        </nav>
      </header>
      {undo && <div className="toast noprint" role="status"><span>{undo.msg}</span><button onClick={() => { const u = undo; setUndo(null); run.current++; setBusy(""); lr.current = u.last; setLast(u.last); update(() => u.v); recover(u.v.id); }}>Undo</button></div>}
      {panel === "history" && <History visits={visits} onClose={() => setPanel("")} onOpen={(x) => { if (working) return; if (!v.approvedAt && !empty) undoable("Opened a past visit"); fresh(x); setPanel(""); }} onWipe={() => { forgetAll(); setVisits([]); setHabits({}); setSets([]); setPanel(""); fresh(); }} />}
      {panel === "letterhead" && <LetterheadForm head={head} onClose={() => setPanel("")} onSave={(h) => { setHead(h); save("head", h); setPanel(""); }} />}

      {v.approvedAt ? (
        <Slip v={v} head={head} note={note} onLetterhead={() => setPanel("letterhead")} onEdit={() => update((x) => ({ ...x, approvedAt: undefined }))} onNext={() => fresh()} translate={(lines, lang) => call<{ lines: string[] }>("/api/translate", { lines, lang }).then((r) => r.lines)} />
      ) : stage === "start" ? (
        <Start speaks={speaks} photo={photo} papers={papers} transcript={v.transcript} note={note} health={health} patient={patientStrip} onText={text} onStart={start} onWrite={() => write()} onUpload={upload} onSample={sample} onHand={() => setByHand(true)} />
      ) : stage === "live" ? (
        <Live speaks={speaks} transcript={v.transcript} paused={rec === "paused"} level={level} waiting={clips.some((c) => c.state !== "failed")} note={note} onStop={stop} onPause={pause} />
      ) : (
        <main className="desk">
          <h1 className="sr">Check the slip</h1>
          <div className="side">
          <Talk photo={photo} transcript={v.transcript} quote={quote} busy={busy} clips={clips} note={note} draftMs={v.draftMs} onText={text} onStart={start} onWrite={() => write()} onRetry={retry} />
          {papers}
          {tray}
          </div>

          <section className={"sheet" + (busy ? " writing" : "")} aria-label="Slip" aria-busy={!!busy}>
            {patientStrip}
            {last && <Trends rows={trends(v, [last, ...visits.filter((x) => x.id !== last.id && sameFile(x, last))])} />}

            {busy && empty ? <div className="skeleton" aria-hidden>{[62, 44, 78, 0, 90, 70, 84].map((w, i) => <i key={i} style={{ width: `${w}%` }} />)}</div> : <>
            <Lines v={v} active={active} onActive={setActive} flagsFor={forRow} onChange={setLine} onAck={ack} onAdd={addLine}
              onDrop={dropLine} only={["complaint", "history", "allergy", "vital", "exam", "diagnosis"]} normals={normals} />

            <div className="rx">
              <h2>Medicines</h2>
              {heardSets.map((s) => <p key={s.name} className="hint">You mentioned "{s.name}". <button onClick={() => addSet(s)}>Add that set</button></p>)}
              {v.meds.map((m, i) => (
                <MedRow key={m.id} n={i + 1} m={m} active={active === m.id} habit={habits} flags={forRow(m.id)} child={Number.parseFloat(p.age) < 12 || /month|day/i.test(p.age)} onActive={() => setActive(m.id)} onChange={(x) => setMed(m.id, x)} onAck={ack} onFix={fix}
                  onDrop={() => dropMed(m)} />
              ))}
              <AddMed onAdd={addMed} />
              <div className="setbar">
                {sets.map((s) => <span key={s.name} className="set"><button onClick={() => addSet(s)}>{s.name}</button><button aria-label={`Delete set ${s.name}`} onClick={() => { const n = sets.filter((x) => x !== s); setSets(n); save("sets", n); }}>×</button></span>)}
                {v.meds.length > 0 && !naming && <button className="link" onClick={() => setNaming(true)}>Save these as a set</button>}
                {naming && <form className="nameset" onSubmit={(e) => { e.preventDefault(); const name = String(new FormData(e.currentTarget).get("name")).trim(); setNaming(false); if (!name) return; const n = [...sets.filter((x) => x.name.toLowerCase() !== name.toLowerCase()), { name, meds: v.meds.filter((m) => m.action !== "stop") }]; setSets(n); save("sets", n); }}>
                  <label>Name this set<input name="name" autoFocus placeholder="usual viral fever" onKeyDown={(e) => { if (e.key === "Escape") setNaming(false); }} /></label><button className="go">Save set</button><p className="help">Say this name in a visit and Parchi offers the set.</p>
                </form>}
              </div>
            </div>

            <Lines v={v} active={active} onActive={setActive} flagsFor={forRow} onChange={setLine} onAck={ack} onAdd={addLine}
              onDrop={dropLine} only={["test", "advice", "followup"]} />
            </>}
          </section>

          {!empty && (
            <div className="bar" role="region" aria-label="Approve">
              {lostClips.length > 0 ? <><span>Part of the recording wasn't heard.</span><button className="go warn" onClick={retry} disabled={working}>Try it again</button></>
                : !open.length && urgent ? <><span aria-live="polite">{urgent === 1 ? "An important detail isn't" : `${urgent} important details aren't`} on the slip</span><button className="go" onClick={() => goTo("note")} disabled={working}>Look at it</button></>
                : open.length ? <><span aria-live="polite">{open.length === 1 ? "1 thing needs you" : `${open.length} things need you`}{open.every(isGap) ? " (blanks)" : ""}</span><button className="go" onClick={jump} disabled={working}>Fix {open.length > 1 ? "next" : "it"}</button></>
                : <><span aria-live="polite">{missed.state === "busy" ? "Still checking for missed details" : extra ? <button className="link" onClick={() => goTo("note")}>{extra === 1 ? "1 detail" : `${extra} details`} heard but not on the slip</button> : "Read it once, then approve"}</span><button className="go" onClick={approve} disabled={working}>Approve</button></>}
            </div>
          )}
        </main>
      )}
    </>
  );
}
