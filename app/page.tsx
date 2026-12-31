"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Gate, useSession } from "@/components/Account";
import { VisitLog } from "@/components/VisitLog";
import { parseAge } from "@/components/Fields";
import { History, LetterheadForm } from "@/components/Drawer";
import { Lines, MedRow, AddMed, SwapBox } from "@/components/Note";
import { PaperList, PhotoButton, Trends } from "@/components/Papers";
import { Slip } from "@/components/Slip";
import { Waiting } from "@/components/Waiting";
import { setWorking } from "@/lib/busy";
import { closePanel, ERASED, here, openPanel, push, swap, type Place } from "@/lib/nav";
import { confirmName, loadConfirmed, loadMedicines } from "@/lib/medicines";
import { consentOf, deskLines, flushDone, markDone, patientOf, type DeskRow } from "@/lib/desk";
import { Live, Speaks, Start, Talk, type Clip } from "@/components/Talk";
import { blocking, forgetAcks, genericOf, isGap, openItems, runChecks, tagsOf, type Flag } from "@/lib/checks";
import { Approve, type Row } from "@/components/Approve";
import { PatientBar, PatientFields } from "@/components/PatientBar";
import { ingredientChoices, ingredients, resolveDrug } from "@/lib/formulary";
import { readPaper, sameName, shrink, type Paper } from "@/lib/papers";
import { sameFile, trends } from "@/lib/trends";
import { decodeFile, Recorder, wav } from "@/lib/recorder";
import { SAMPLE_LAST, SAMPLES } from "@/lib/samples";
import { LANGS, lineText, noteText } from "@/lib/slip";
import { timeForDraft, words } from "@/lib/early";
import { forget, forgetAll, forgetVisit, keep, kept } from "@/lib/keep";
import { COMMON_TERMS, type Spoken } from "@/lib/spoken";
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
  daily_limit: "Today's AI limit is used up. You can still write slips by hand. It starts again at midnight.",
  consent: "The patient hasn't agreed to the AI for this visit, so nothing is sent to it. Fill the slip by hand.",
  offline: "No internet. Your words are safe here. Fill the slip by hand, or press Write when you're back online.",
  failed: "The AI didn't answer properly. Press Write to try again. Your words are safe.",
};
class Fail extends Error {}
type MissedState = { state: "idle" | "busy" | "done" | "failed"; items: Missed[] };
/** A visit as it was when the doctor left its screen, so Back, Forward and "Continue" bring all of it back, open warnings included. */
type Left = { v: Visit; last?: Visit; byHand: boolean; missed: MissedState; screen: "start" | "visit" };
/** Set by the page. Every AI call names its visit, waits for any consent still on the device to be sent, and is refused here, before the server, if the patient hasn't agreed. */
const ai = { visit: () => "", before: async () => {}, allowed: () => true, used: (_n: number | null) => {} };
const usedOf = (r: Response) => { const h = r.headers.get("x-ai-used"); ai.used(h === null ? null : Number(h)); };
async function call<T>(path: string, body: unknown, extra: Record<string, string> = {}): Promise<T> {
  let r: Response;
  if (!ai.allowed()) throw new Fail("consent");
  await ai.before();
  try { r = await fetch(path, { method: "POST", headers: { "content-type": "application/json", "x-visit-id": ai.visit(), ...extra }, body: JSON.stringify(body) }); } catch { throw new Fail("offline"); }
  const j = await r.json().catch(() => ({ error: "failed" }));
  if (!r.ok) { if (j.error === "daily_limit") ai.used(1); throw new Fail(j.error || "failed"); }
  usedOf(r);
  return j;
}
const why = (e: unknown) => WHY[(e as Error).message] || WHY.failed;

/** Under 18 (or an age in months or days): a parent or guardian has to be the one who agrees. */
const isMinor = (age: string) => { const a = parseAge(age); return "unit" in a && !!a.n && (a.unit !== "years" || Number(a.n) < 18); };
const NORMALS = ["Chest clear", "Abdomen soft", "Throat normal", "No pallor", "No pedal oedema", "Heart sounds normal"];

function Desk() {
  const { sync, me } = useSession(); // null in the demo: visits stay in this browser, as before
  const [ready, setReady] = useState(false), [medsVer, setMedsVer] = useState(0);
  useEffect(() => { loadMedicines().then(() => loadConfirmed(!!sync)).then(() => setMedsVer((n) => n + 1)); }, [sync]); // the bigger list loads in the background; until it does, unlisted names are stopped as before
  useEffect(() => { if (me?.role === "assistant") location.replace("/desk"); }, [me]); // the front desk has its own screen
  useEffect(() => { if (!sync) return; flushDone(); addEventListener("online", flushDone); return () => removeEventListener("online", flushDone); }, [sync]);
  const [remote, setRemote] = useState<Visit[]>([]);
  const settingsOk = useRef(false);
  const [v, setV] = useState<Visit>(blankVisit);
  const [last, setLast] = useState<Visit | undefined>();
  const [visits, setVisits] = useState<Visit[]>([]);
  const [head, setHead] = useState<Letterhead>(BLANK_HEAD);
  const [habits, setHabits] = useState<Record<string, Habit>>({});
  const [sets, setSets] = useState<MedSet[]>([]);
  const [missed, setMissed] = useState<MissedState>({ state: "idle", items: [] });
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [active, setActive] = useState("");
  const [panel, setPanel] = useState("");
  const openP = (name: "history" | "letterhead" | "log") => { openPanel(name); setPanel(name); }, closeP = () => { setPanel(""); closePanel(); };
  const [paused, setPaused] = useState<Left[]>([]), [held, setHeld] = useState(false); // slips left unfinished with Back or the logo
  const [rec, setRec] = useState<"off" | "on" | "paused">("off");
  const [level, setLevel] = useState(0);
  const [clips, setClips] = useState<Clip[]>([]);
  const [undo, setUndo] = useState<{ msg: string; v: Visit; last?: Visit; back?: Left } | null>(null);
  const [reading, setReading] = useState(false);
  const [paperNote, setPaperNote] = useState("");
  const [naming, setNaming] = useState(false);
  const [swapId, setSwapId] = useState("");
  const [left, setLeft] = useState<{ med: Med; at: number } | null>(null);
  const [tab, setTab] = useState<"slip" | "said">("slip");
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
  // ---- consent: in a clinic, nothing goes to an AI until the patient has said yes ----
  ai.visit = () => vr.current.id;
  ai.allowed = () => !sync || vr.current.consent?.answer === "yes";
  ai.before = async () => { if (sync) await sync.flushConsents(); };
  const answer = (a: "yes" | "no" | "withdrawn", by: "patient" | "guardian" = "patient", guardian = "") => {
    update((x) => ({ ...x, consent: { answer: a, by, ...(guardian ? { guardian } : {}), at: new Date().toISOString() } }));
    sync?.consent({ visit: vr.current.id, answer: a, by, ...(guardian ? { guardian } : {}) });
  };
  const [sureWithdraw, setSureWithdraw] = useState(false), [used, setUsed] = useState(0);
  ai.used = (n) => { if (n !== null) setUsed(n); };
  useEffect(() => { if (sync) fetch("/api/usage", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => j && setUsed(j.used)).catch(() => {}); }, [sync]);

  useEffect(() => {
    const cur = load<Visit | null>("current", null);
    if (cur && !cur.approvedAt) { vr.current = cur; setV(cur); } // a finished slip is in Past visits; a new session starts blank
    setLast(load("last", undefined) ?? undefined); if (sync) sync.local.recent().then(setVisits); else setVisits(load("visits", [])); setHead(load("head", BLANK_HEAD)); setHabits(load("habits", {})); setSets(load("sets", [])); setNormals(load("normals", NORMALS)); setSpoken(load<Spoken>("spoken", "unknown")); setPaused(load<Left[]>("paused", []).filter((x) => x.v.id !== vr.current.id));
    setReady(true);
    fetch("/api/health").then((r) => r.json()).then(setHealth).catch(() => {});
  }, [sync]);
  useEffect(() => { if (ready) save("current", v); }, [v, ready]);
  useEffect(() => { if (ready) save("last", last ?? null); }, [last, ready]);
  useEffect(() => { if (ready) save("paused", paused); }, [paused, ready]);
  // ---- clinic mode: drafts go to the server 5 seconds after the last change ----
  useEffect(() => { if (ready && sync) sync.touch(v); }, [v, ready, sync]);
  useEffect(() => sync?.onReplaced((x) => { if (x.id === vr.current.id) fresh(x); snaps.current.delete(x.id); setPaused((all) => all.flatMap((y) => (y.v.id !== x.id ? [y] : x.approvedAt ? [] : [{ ...y, v: x }]))); setVisits((all) => [x, ...all.filter((y) => y.id !== x.id)]); }), [sync]); // eslint-disable-line react-hooks/exhaustive-deps
  // ---- clinic mode: letterhead, habits and sets follow the doctor to any device. The server copy is read first, so a blank device never overwrites it. ----
  useEffect(() => {
    if (!ready || !sync) return; let live = true;
    fetch("/api/settings", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (!live || !j) return;
      if (j.data) { const d = j.data; if (d.head) { setHead(d.head); save("head", d.head); } if (d.habits) { setHabits(d.habits); save("habits", d.habits); } if (d.sets) { setSets(d.sets); save("sets", d.sets); } if (d.normals) { setNormals(d.normals); save("normals", d.normals); } }
      settingsOk.current = true;
      if (!j.data) fetch("/api/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ data: { head, habits, sets, normals } }) }).catch(() => {});
    }).catch(() => {});
    return () => { live = false; };
  }, [ready, sync]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!sync || !settingsOk.current) return;
    const t = setTimeout(() => { fetch("/api/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ data: { head, habits, sets, normals } }) }).catch(() => {}); }, 2000);
    return () => clearTimeout(t);
  }, [head, habits, sets, normals, sync]);
  // ---- clinic mode: a returning patient is looked up in the whole clinic, by name or phone ----
  useEffect(() => {
    const n = v.patient.name.trim(), ph = v.patient.phone.replace(/\D/g, "");
    const q = n.length >= 3 ? n : ph.length === 10 ? ph : "";
    if (!sync || !q) { setRemote([]); return; }
    let live = true; const t = setTimeout(() => { sync.search(q).then((r) => { if (live && r) setRemote(r.visits.map((x) => x.visit).filter((x) => x.approvedAt)); }); }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [v.patient.name, v.patient.phone, sync]);
  useEffect(() => { const h = (e: BeforeUnloadEvent) => { if (rec !== "off" || busy) e.preventDefault(); }; addEventListener("beforeunload", h); return () => removeEventListener("beforeunload", h); }, [rec, busy]);

  const choices = useMemo(() => ingredientChoices().map((g) => <option key={g} value={g} />), [medsVer]); // eslint-disable-line react-hooks/exhaustive-deps
  const flags = useMemo(() => runChecks(v, last), [v, last, medsVer]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setWorking(rec !== "off" || !!busy || !empty || !!v.approvedAt); }); // a new version of the app waits while a visit is on screen
  const items = useMemo(() => openItems(flags, v.acked), [flags, v.acked]);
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
    try { const raw = await call<{ lines?: unknown[]; meds?: unknown[] }>("/api/draft", { transcript: t, last: lr.current }, { "x-draft": "early" }); if (visit === vr.current.id && (raw.lines?.length || raw.meds?.length)) e.raw = raw; }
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
    if (innerWidth <= 900) { setTab("slip"); scrollTo({ top: 0 }); }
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
      const terms = Object.values(vr.current.meds).map((m) => m.brand).concat(Object.keys(load<Record<string, Habit>>("habits", {}))).filter(Boolean).slice(0, 20).concat(COMMON_TERMS);
      let code = "failed";
      for (let a = 0; a < 2; a++) {
        try {
          if (!ai.allowed()) throw new Fail("consent");
          await ai.before();
          const r = await fetch("/api/transcribe", { method: "POST", headers: { "content-type": "audio/wav", "x-visit-id": ai.visit(), "x-lang": sp.current, "x-terms": terms.map(encodeURIComponent).join(",") }, body: wav(p) });
          const j = await r.json().catch(() => ({ error: "failed" }));
          if (r.ok) {
            usedOf(r);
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
    if (!ai.allowed()) return;
    setNote("");
    early.current = { raw: null, words: words(vr.current.transcript), at: 0, count: 0, busy: false };
    const r = new Recorder(addClip, setLevel, () => { setNote("The microphone was disconnected. What was said so far is kept."); stop(); });
    try { await r.start(); recorder.current = r; listening.current = true; setRec("on"); }
    catch (e) { setNote((e as Error).name === "NotAllowedError" ? "The microphone is blocked. Allow it in the browser's site settings, or type instead." : "No microphone found. You can type or upload a recording instead."); }
  };
  const stop = () => { if (!recorder.current) return; recorder.current.stop(); recorder.current = null; setRec("off"); setLevel(0); finish(); };
  const pause = () => { if (recorder.current) { recorder.current.paused = !recorder.current.paused; setRec(recorder.current.paused ? "paused" : "on"); setLevel(0); } };
  /** "Patient changed their mind": stop, delete audio that wasn't sent, clear the words. The slip stays. */
  const withdraw = () => {
    run.current++; listening.current = false;
    if (recorder.current) { recorder.current.stop(); recorder.current = null; setRec("off"); setLevel(0); }
    pcm.current.clear(); setClips([]); forgetVisit(vr.current.id); early.current = { raw: null, words: 0, at: 0, count: 0, busy: false };
    answer("withdrawn"); update((x) => ({ ...x, transcript: "", papers: [] })); setBusy(""); setSureWithdraw(false);
    setNote("The patient changed their mind. Recording stopped and the words were cleared. The slip stays; you can still fill it by hand.");
  };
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
        if (!ai.allowed()) throw new Fail("consent");
        await ai.before();
        const r = await fetch("/api/papers", { method: "POST", headers: { "content-type": "image/jpeg", "x-visit-id": ai.visit() }, body: jpeg }).catch(() => { throw new Fail("offline"); });
        const j = await r.json().catch(() => ({ error: "failed" }));
        if (!r.ok) { if (j.error === "daily_limit") ai.used(1); throw new Fail(j.error); }
        usedOf(r);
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
  const nameOf = (m: Med) => (m.brand || m.generic).toLowerCase();
  /** A changed medicine is a new question: its old confirmations and reasons go. */
  const setMed = (id: string, m: Partial<Med>) => update((x) => {
    const old = x.meds.find((y) => y.id === id), nx = { ...x, meds: x.meds.map((y) => (y.id === id ? { ...y, ...m, conflict: undefined } : y)) }, now = nx.meds.find((y) => y.id === id);
    return old && now && nameOf(old) !== nameOf(now) ? forgetAcks(nx, id) : nx;
  });
  const setLine = (id: string, l: Partial<Line>) => update((x) => ({ ...x, lines: x.lines.map((y) => (y.id === id ? { ...y, key: lineKeyOf(y), ...l } : y)) }));
  const addLine = (section: Section, text: string, quote = "") => { const l: Line = { id: uid(), section, text, quote, status: /^(no|not|nil|denies)\b/i.test(text) ? "denied" : /^\?/.test(text) ? "unsure" : "present", source: "typed" }; update((x) => ({ ...x, lines: [...x.lines, l] })); return l.id; };
  const addMed = (name: string, quote = "") => { const h = resolveDrug(name); const m: Med = { ...blankMed(), heard: name, brand: h?.brand ? name.replace(/\b\w/g, (c) => c.toUpperCase()) : "", generic: h?.generic.id || name, strength: h?.fixed || "", quote }; update((x) => ({ ...x, meds: [...x.meds, m] })); setActive(m.id); };
  const addSet = (s: MedSet) => update((x) => ({ ...x, meds: [...x.meds, ...s.meds.filter((m) => !x.meds.some((y) => medKey(y) === medKey(m))).map((m) => ({ ...m, id: uid(), source: "typed" as const, quote: "" }))] }));
  const ack = (f: Flag) => {
    if (f.confirm) confirmName(f.confirm.name, f.confirm.generic, !!sync).then(() => setMedsVer((n) => n + 1)); // "Rantac is ranitidine" said once is kept for the whole clinic
    update((x) => ({ ...x, acked: x.acked.includes(f.id) ? x.acked : [...x.acked, f.id] }));
  };
  const pickIngredient = (f: Flag, ingredient: string) => { if (f.pick) confirmName(f.pick.name, ingredient, !!sync).then(() => setMedsVer((n) => n + 1)); };
  const unack = (f: Flag) => update((x) => ({ ...x, acked: x.acked.filter((a) => a !== f.id), reasons: Object.fromEntries(Object.entries(x.reasons || {}).filter(([k]) => k !== f.id)) }));
  const override = (f: Flag, reason: string) => update((x) => ({ ...x, acked: [...x.acked, f.id], reasons: { ...(x.reasons || {}), [f.id]: reason } }));
  const sameGroup = (m: Med, cls: string) => tagsOf(m).has(cls) || ingredients(genericOf(m)).includes(cls);
  const swapPick = (old: Med, name: string) => {
    const h = resolveDrug(name), n: Med = { ...blankMed(), heard: name, brand: h?.brand ? name.replace(/\b\w/g, (c) => c.toUpperCase()) : "", generic: h?.generic.id || name };
    update((x) => ({ ...forgetAcks(x, old.id), meds: x.meds.map((y) => (y.id === old.id ? n : y)), dropped: [...new Set([...x.dropped, medKey(old)])] })); setSwapId(""); setActive(n.id);
  };
  const swapLeave = (old: Med) => { const at = vr.current.meds.findIndex((y) => y.id === old.id); update((x) => ({ ...forgetAcks(x, old.id), meds: x.meds.filter((y) => y.id !== old.id), dropped: [...new Set([...x.dropped, medKey(old)])] })); setSwapId(""); setLeft({ med: old, at }); };
  const bringBack = (old: Med, at: number) => { update((x) => ({ ...x, meds: x.meds.some((y) => y.id === old.id) ? x.meds : [...x.meds.slice(0, at), old, ...x.meds.slice(at)], dropped: x.dropped.filter((d) => d !== medKey(old)) })); setSwapId(""); setLeft(null); };
  const fix = (f: Flag) => {
    if (f.target === "note") return addMed(f.fix!.name);
    const h = resolveDrug(f.fix!.name)!;
    setMed(f.target, { brand: h.brand ? h.name.replace(/\b\w/g, (c) => c.toUpperCase()) : "", generic: h.generic.id, nameEdited: true });
  };
  const takeMissed = (m: Missed) => { if (m.section === "med") addMed(m.fact, m.quote); else addLine(m.section, m.fact, m.quote); setMissed((s) => ({ ...s, items: s.items.filter((x) => x.id !== m.id) })); };
  const dropMissed = (m: Missed) => { update((x) => ({ ...x, dropped: [...x.dropped, "missed:" + m.fact.toLowerCase()] })); setMissed((s) => ({ ...s, items: s.items.filter((x) => x.id !== m.id) })); };

  const approve = () => {
    const done = { ...vr.current, approvedAt: new Date().toISOString(), editing: undefined };
    update(() => done); forgetVisit(done.id);
    const all = [done, ...visits.filter((x) => x.id !== done.id)].slice(0, 300), h = learn(habits, done);
    const mine = done.lines.filter((l) => l.section === "exam" && l.source === "typed").map((l) => l.text), known = new Set(mine.map((x) => x.toLowerCase()));
    const ns = [...mine, ...normals.filter((x) => !known.has(x.toLowerCase()))].slice(0, 8);
    setNormals(ns); save("normals", ns);
    setVisits(all); setHabits(h); save("habits", h);
    if (sync) { sync.save(done).catch(() => setNote("This device couldn't keep the slip for sending. Print it now.")); markDone(done.id); }
    else if (!save("visits", all)) setNote("This browser's storage is full, so this visit wasn't saved. Print it now.");
    scrollTo({ top: 0 });
  };
  const fresh = (x: Visit = blankVisit(), l?: Visit) => { run.current++; pcm.current.clear(); setClips([]); setMissed({ state: "idle", items: [] }); setNote(""); setBusy(""); setActive(""); setByHand(false); setPaperNote(""); setSwapId(""); setLeft(null); setTab("slip"); update(() => x); lr.current = l; setLast(l); scrollTo({ top: 0 }); };
  /** A doctor took a waiting patient: the patient card, the allergy and the desk's readings fill in, and the visit keeps the id the desk made, so consent stays with it. */
  const callIn = (r: DeskRow) => { if (working) return; if (!v.approvedAt && !empty) undoable("Called in the next patient"); fresh({ ...blankVisit(), id: r.visit, patient: patientOf(r.patient), lines: deskLines(r), consent: consentOf(r) }); };
  const sample = (i: number) => { const s = SAMPLES[i]; fresh({ ...blankVisit(), transcript: s.text, patient: { ...blankVisit().patient, ...s.patient } }, s.last ? SAMPLE_LAST() : undefined); write(); };
  /** Go to exactly the thing that is wrong: its own button, or the box for a blank. */
  /** The logo goes home: a finished or empty visit just resets; one in progress can be brought back with Undo. */
  const home = () => { if (working) return; setPanel(""); leave(); fresh(); };

  // ---- the browser's Back and Forward ----
  const snaps = useRef(new Map<string, Left>());
  /** Remember this visit before another screen takes its place. Unfinished, it also waits on the start screen, and its draft goes to the server now. */
  const leave = () => {
    const x = vr.current, l: Left = { v: x, last: lr.current, byHand, missed, screen };
    snaps.current.set(x.id, l); void sync?.commit();
    if (!x.approvedAt && (!empty || x.transcript.trim() || x.patient.name.trim())) setPaused((all) => [l, ...all.filter((y) => y.v.id !== x.id)].slice(0, 10));
  };
  const bring = (l: Left) => {
    fresh(l.v, l.last); setByHand(l.byHand); recover(l.v.id);
    setMissed(l.missed.state === "busy" ? { ...l.missed, state: "failed" } : l.missed); // that check was stopped when they left, so it says it didn't run
  };
  const arrive = (p?: Place) => {
    const same = !!p && p.visit === v.id && p.screen === screen;
    if (!same && working) { const d = placeN.current - (p?.n ?? 0); setHeld(true); if (d) history.go(d); return; } // never leave a recording or a slip being written
    placeN.current = p?.n ?? 0; setPanel(p?.panel || "");
    if (same) return;
    leave();
    const l = p?.visit ? snaps.current.get(p.visit) ?? paused.find((x) => x.v.id === p.visit) : undefined, done = visits.find((x) => x.id === p?.visit && x.approvedAt);
    if (p?.screen === "visit" && (l || done)) bring(l && !(l.v.approvedAt && done) ? l : { v: done!, last: l?.last, byHand: false, missed: { state: "idle", items: [] }, screen: "visit" });
    else if (p?.screen === "start" && l?.screen === "start" && p.visit !== v.id) bring(l);
    else { const b = blankVisit(); fresh(b); swap({ screen: "start", visit: b.id }); setPanel(""); } // the start this visit began from is a clean start now, not half of the same patient
  };
  const placeN = useRef(0), arriveNow = useRef(arrive); arriveNow.current = arrive;
  useEffect(() => { const h = (e: PopStateEvent) => arriveNow.current(e.state?.parchi); addEventListener("popstate", h); history.scrollRestoration = "manual"; return () => { removeEventListener("popstate", h); history.scrollRestoration = "auto"; }; }, []); // each screen opens at its top; the browser would put back the old scroll and hide "Not finished"
  useEffect(() => { if (!held) return; const t = setTimeout(() => setHeld(false), 5000); return () => clearTimeout(t); }, [held]);
  useEffect(() => {
    const h = (e: Event) => { const ids = (e as CustomEvent<string[]>).detail; ids.forEach((i) => snaps.current.delete(i)); setPaused((all) => all.filter((x) => !ids.includes(x.v.id))); setVisits((all) => all.filter((x) => !ids.includes(x.id))); };
    addEventListener(ERASED, h); return () => removeEventListener(ERASED, h);
  }, []);
  const jump = (f: Flag) => {
    setTab("slip"); setActive(f.target);
    setTimeout(() => {
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches, esc = CSS.escape(f.id);
      const el = document.querySelector<HTMLElement>(`[data-flag="${esc}"]`), row = document.getElementById("row-" + f.target);
      const field = isGap(f) ? (f.field || f.id.split(":").pop()!.replace(/^no-/, "")) : "";
      const t = (field && (row || document).querySelector<HTMLElement>(`[data-field="${field}"]`)) || el?.querySelector<HTMLElement>("[data-main]") || (el?.matches("[data-main]") ? el : null) || row;
      (el || row)?.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" }); t?.focus({ preventScroll: true });
    }, 30);
  };

  const p = v.patient, setP = (x: Partial<Visit["patient"]>) => update((y) => ({ ...y, patient: { ...y.patient, ...x } }));
  const pool = useMemo(() => { const ids = new Set(visits.map((x) => x.id)); return [...visits, ...remote.filter((x) => !ids.has(x.id))]; }, [visits, remote]);
  const seen = useMemo(() => {
    const nm = p.name.trim().toLowerCase(), ph = p.phone.replace(/\D/g, "");
    if (last || (nm.length < 3 && ph.length !== 10)) return [];
    return pool.filter((x) => x.id !== v.id && ((nm.length >= 3 && x.patient.name.toLowerCase().startsWith(nm)) || (ph.length === 10 && x.patient.phone.replace(/\D/g, "") === ph))).slice(0, 3);
  }, [p.name, p.phone, pool, last, v.id]);
  const forRow = (id: string) => flags.filter((f) => f.target === id && !v.acked.includes(f.id));
  const working = !!busy || rec !== "off", empty = !v.meds.length && v.lines.every((l) => l.id === "known-allergy" || l.id.startsWith("desk-")); // what the desk filled in is not a started slip, like the typed allergy
  const heardSets = spokenSets(sets, v.transcript).filter((s) => s.meds.some((m) => !v.meds.some((y) => medKey(y) === medKey(m))));
  const quote = [...v.lines, ...v.meds].find((x) => x.id === active)?.quote || missed.items.find((m) => m.id === active)?.quote || "";

  const known = v.lines.find((l) => l.id === "known-allergy");
  const setKnown = (t: string) => update((x) => { const rest = x.lines.filter((l) => l.id !== "known-allergy"), tt = t.trim(); return { ...x, lines: tt ? [...rest, { id: "known-allergy", section: "allergy" as const, text: tt, quote: "", status: /^(no|not|nil|denies)\b/i.test(tt) ? "denied" as const : "present" as const, source: "typed" as const }] : rest }; });
  const hintsNode = <>
            {seen.map((x) => <p key={x.id} className="hint">Seen {new Date(x.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}: {x.patient.name}, {x.patient.age} {x.patient.sex} {x.patient.phone}. <button onClick={() => { setLast(x); lr.current = x; setP({ name: x.patient.name, sex: p.sex || x.patient.sex, age: p.age || x.patient.age, phone: p.phone || x.patient.phone }); }}>Same patient</button></p>)}
            {last && <p className="hint">Last visit {new Date(last.at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}: {last.meds.filter((m) => m.action !== "stop").map((m) => `${m.brand || m.generic} ${m.strength}`).join(", ") || "no medicines"}. <button onClick={() => update((x) => ({ ...x, meds: [...x.meds, ...last.meds.filter((m) => m.action !== "stop" && !x.meds.some((y) => medKey(y) === medKey(m))).map((m) => ({ ...m, id: uid(), source: "last" as const, action: "continue" as const, edited: [], drafted: undefined, conflict: undefined }))] }))}>Repeat these</button> <button onClick={() => setLast(undefined)}>Not this patient</button></p>}
  </>;
  const patientStrip = (
    <>
      <PatientFields p={p} setP={setP}>
        <div className="fld wide"><label htmlFor="known">Known allergies</label><input id="known" data-field="allergy" autoComplete="off" defaultValue={known?.text || ""} key={known?.text || ""} onBlur={(e) => setKnown(e.target.value)} /></div>
      </PatientFields>
      {hintsNode}
    </>
  );
  const papers = <PaperList items={v.papers || []} warn={paperNote} onKeep={keepPaper} onContinue={continuePaper} onDrop={donePaper} onDropAll={() => { setPaperNote(""); update((x) => ({ ...x, papers: [] })); }} />;
  const photo = <PhotoButton busy={reading} onPhotos={photos} className="link" />;
  const photoBtn = <PhotoButton busy={reading} onPhotos={photos} className="btn" />;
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
  const labelOf = (f: Flag) => { const m = v.meds.find((x) => x.id === f.target); return m ? `${m.brand || m.heard || m.generic}: ` : ""; };
  const lostRow = lostClips.length > 0;
  const rows: Row[] = [
    ...(lostRow ? [{ key: "lost", tag: "Stop" as const, text: "Part of the recording isn't in words yet", onClick: () => goTo("note"), action: { label: "Try it again", onClick: retry } }] : []),
    ...(swapId ? [{ key: "swap", tag: "Stop" as const, text: "Choose a replacement medicine, or leave it out", onClick: () => document.getElementById("rep-" + swapId)?.focus() }] : []),
    ...blocking(items).map((f) => ({ key: "flag:" + f.id, tag: (f.level === "stop" ? "Stop" : isGap(f) ? "Fill" : "Check") as Row["tag"], text: labelOf(f) + (f.id.includes(":num-qty:") ? `amount ${v.meds.find((m) => m.id === f.target)?.qty || ""} wasn't spoken` : f.msg), onClick: () => jump(f) })),
    ...(v.papers || []).filter((x) => x.type === "allergy").map((x) => ({ key: "paper:" + x.id, tag: "Check" as const, text: `An old paper mentions an allergy to ${x.text.replace(/^allergy( to)?:?\s*/i, "")}. Add it or skip it.`, onClick: () => document.getElementById("row-papers")?.scrollIntoView({ block: "center" }), action: { label: "Add it", onClick: () => keepPaper(x) } })),
    ...(missed.items.filter((m) => m.critical).length ? [{ key: "missed", tag: "Check" as const, text: urgent === 1 ? "An important detail isn't on the slip" : `${urgent} important details aren't on the slip`, onClick: () => goTo("note") }] : []),
  ];
  const stops = rows.filter((r) => r.tag === "Stop").length, checks = rows.length - stops;
  const summary = rows.length ? [stops && `${stops} ${stops === 1 ? "stop" : "stops"}`, checks && `${checks} to check`].filter(Boolean).join(", ") : busy ? "Adding the last words" : "Ready to print";
  const qtyOpen = items.filter((f) => f.id.includes(":num-qty:") && f.level === "check");
  const quiet = [
    ...(missed.state === "busy" ? ["Still checking for missed details."] : missed.state === "failed" ? ["The check for missed details didn't run. Read the words once before you approve."] : []),
    ...((v.papers || []).filter((x) => x.type !== "allergy").length ? [`${(v.papers || []).filter((x) => x.type !== "allergy").length} items from old papers not used.`] : []),
  ];
  const approvePanel = <Approve finishing={!!busy && !empty} rows={rows} quiet={quiet} working={working} onApprove={approve}
    yesAll={qtyOpen.length > 1 ? { items: qtyOpen.map((f) => `${labelOf(f).replace(/: $/, "")} ${v.meds.find((m) => m.id === f.target)?.qty}`), onYes: () => update((x) => ({ ...x, acked: [...new Set([...x.acked, ...qtyOpen.map((f) => f.id)])] })) } : undefined} />;
  const text = (t: string) => update((x) => ({ ...x, transcript: t }));
  const stage = rec !== "off" ? "live" : !empty || byHand || busy || (note && v.transcript.trim()) ? "note" : "start";

  // One step in the history for each visit, and one for the start screen. Recording, writing and the finished slip are the same step.
  const screen: "start" | "visit" = v.approvedAt || stage !== "start" ? "visit" : "start";
  const first = useRef(true);
  useEffect(() => {
    if (!ready) return;
    const h = here(), to = { screen, visit: v.id };
    if (first.current || !h) swap(to);
    else if (h.visit !== v.id || h.screen !== screen) {
      if (h.panel || (h.screen === "start" && screen === "start") || (h.visit === v.id && screen === "start")) swap(to); else push(to);
    }
    first.current = false; placeN.current = here()?.n ?? 0;
    setPaused((all) => (all.some((x) => x.v.id === v.id) ? all.filter((x) => x.v.id !== v.id) : all));
  }, [ready, screen, v.id]);

  if (!ready) return null;
  return (
    <>
      <header className="top noprint">
        <button className="mark" aria-label="Parchi, home" onClick={home}>Parchi</button>
        <nav>
          <button onClick={() => openP("history")}>Past visits</button>
          <button onClick={() => openP("letterhead")}>Letterhead</button>
          {sync && v.consent?.answer === "yes" && !v.approvedAt && (sureWithdraw ? <><button className="danger" onClick={withdraw}>Yes, stop and clear the words</button><button onClick={() => setSureWithdraw(false)}>Cancel</button></> : <button onClick={() => setSureWithdraw(true)}>Patient changed their mind</button>)}
          {!v.approvedAt && !empty && <button className="newp" disabled={working} onClick={() => { undoable("Started a new patient"); leave(); setPaused((all) => all.filter((x) => x.v.id !== v.id)); fresh(); }}>New patient</button>}
        </nav>
      </header>
      {sync && used >= 0.8 && <div className={"banner noprint " + (used >= 1 ? "limit" : "")} role="status">{used >= 1 ? WHY.daily_limit : "80% of today's AI limit is used."}</div>}
      <datalist id="ingredients">{choices}</datalist>
      {undo && <div className="toast noprint" role="status"><span>{undo.msg}</span><button onClick={() => { const u = undo; setUndo(null); if (u.back) return setPaused((all) => [u.back!, ...all]); run.current++; setBusy(""); lr.current = u.last; setLast(u.last); update(() => u.v); recover(u.v.id); }}>Undo</button></div>}
      {held && working && <div className="toast noprint" role="status"><span>{rec !== "off" ? "Still recording. Finish it first, then go back." : "Let the slip finish first, then go back."}</span></div>}
      {panel === "history" && <History visits={visits} find={sync ? (q, page) => sync.search(q, page).then((r) => (r ? { visits: r.visits.map((x) => x.visit), more: r.more } : null)) : undefined} onClose={closeP} onOpen={(x) => { if (working) return; if (!v.approvedAt && !empty) leave(); setPanel(""); if (x.id === v.id) swap({ screen, visit: v.id }); fresh(x); sync?.event("opened", x.id); }} onWipe={() => { forgetAll(); setVisits([]); setHabits({}); setSets([]); snaps.current.clear(); setPaused([]); setPanel(""); fresh(); }} />}
      {panel === "log" && <VisitLog id={v.id} onClose={closeP} />}
      {panel === "letterhead" && <LetterheadForm head={head} onClose={closeP} onSave={(h) => { setHead(h); save("head", h); closeP(); }} />}

      {v.approvedAt ? (
        <Slip onEvent={sync ? (a) => sync.event(a, v.id) : undefined} onHistory={sync ? () => openP("log") : undefined} v={v} head={head} note={note} onLetterhead={() => openP("letterhead")} onEdit={() => update((x) => ({ ...x, approvedAt: undefined, editing: true }))} onNext={() => fresh()} translate={(lines, lang) => call<{ lines: string[] }>("/api/translate", { lines, lang }).then((r) => r.lines)} />
      ) : stage === "start" ? (
        <>
        {paused.length > 0 && <section className="waiting noprint" aria-label="Not finished"><h2>Not finished</h2><ul>{paused.map((l) => <li key={l.v.id}><span className="dwho"><span className="nm"><b>{l.v.patient.name || "No name yet"}</b>{l.v.patient.age && `, ${l.v.patient.age}`}</span></span><button className="link" onClick={() => { setPaused((all) => all.filter((x) => x !== l)); setUndo({ msg: `Removed ${l.v.patient.name || "the slip"}`, v: l.v, back: l }); }}>Remove</button><button className="go" onClick={() => { leave(); bring(l); }}>Continue</button></li>)}</ul></section>}
        {sync && me && me.role !== "assistant" && <Waiting me={me.id} onCall={callIn} />}
        <Start speaks={speaks} photo={photoBtn} papers={papers} transcript={v.transcript} note={note} health={health} patient={patientStrip} onText={text} onStart={start} onWrite={() => write()} onUpload={upload} onSample={sample} onHand={() => setByHand(true)} consent={sync ? { state: v.consent?.answer ?? "unknown", minor: isMinor(v.patient.age), onYes: (by, g) => answer("yes", by, g), onNo: () => answer("no"), onReset: () => update((x) => ({ ...x, consent: undefined })) } : undefined} />
        </>
      ) : stage === "live" ? (
        <Live speaks={speaks} patient={patientStrip} transcript={v.transcript} paused={rec === "paused"} level={level} waiting={clips.some((c) => c.state !== "failed")} note={note} onStop={stop} onPause={pause} />
      ) : (
        <main className="desk" data-tab={tab}>
          <h1 className="sr">Check the slip</h1>
          <PatientBar p={p} setP={setP} lines={v.lines} forceOpen={items.some((f) => f.target === "patient" && ["name", "age", "phone"].includes(f.id.split(":")[1]))} extra={hintsNode} />
          <div className="tabs" role="tablist" aria-label="View" onKeyDown={(e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { const t = tab === "slip" ? "said" : "slip"; setTab(t); setTimeout(() => document.getElementById("tab-" + t)?.focus(), 0); } }}>
            {(["slip", "said"] as const).map((t) => <button key={t} id={"tab-" + t} role="tab" aria-selected={tab === t} aria-controls={"panel-" + t} tabIndex={tab === t ? 0 : -1} onClick={() => setTab(t)}>{t === "slip" ? "Slip" : "What was said"}</button>)}
          </div>
          <div className="cols">
          <section className={"sheet" + (busy ? " writing" : "")} id="panel-slip" role="tabpanel" aria-labelledby="tab-slip" aria-label="Slip" aria-busy={!!busy}>
            {last && <Trends rows={trends(v, [last, ...pool.filter((x) => x.id !== last.id && sameFile(x, last))])} />}
            {busy && empty ? <div className="skeleton" aria-hidden>{[62, 44, 78, 0, 90, 70, 84].map((w, i) => <i key={i} style={{ width: `${w}%` }} />)}</div> : <>
            <div className="notes">
              <Lines v={v} active={active} onActive={setActive} flagsFor={forRow} onChange={setLine} onAck={ack} onAdd={addLine} onDrop={dropLine} only={["diagnosis"]} />
              <div className="threecol">
                <Lines v={v} active={active} onActive={setActive} flagsFor={forRow} onChange={setLine} onAck={ack} onAdd={addLine} onDrop={dropLine} only={["complaint"]} />
                <Lines v={v} active={active} onActive={setActive} flagsFor={forRow} onChange={setLine} onAck={ack} onAdd={addLine} onDrop={dropLine} only={["history", "allergy"]} />
                <Lines v={v} active={active} onActive={setActive} flagsFor={forRow} onChange={setLine} onAck={ack} onAdd={addLine} onDrop={dropLine} only={["vital", "exam"]} normals={normals} />
              </div>
            </div>
            <div className={"rx" + (v.meds.some((m) => forRow(m.id).some((f) => f.level === "stop")) ? " hasstop" : "")}>
              <h2>Medicines</h2>
              {heardSets.map((s) => <p key={s.name} className="hint">You mentioned &quot;{s.name}&quot;. <button onClick={() => addSet(s)}>Add that set</button></p>)}
              {v.meds.map((m) => m.id === swapId
                ? <SwapBox key={m.id} old={m} name={m.brand || m.heard || m.generic} group={(h) => { const al = flags.find((f) => f.target === m.id && f.level === "stop" && f.id.includes(":allergy:")); const c = al ? al.id.split(":allergy:")[1] : ""; return !!c && sameGroup({ ...blankMed(), generic: h.generic.id, brand: h.brand ? h.name : "" }, c); }} onPick={(n) => swapPick(m, n)} onLeave={() => swapLeave(m)} onBack={() => setSwapId("")} />
                : <MedRow key={m.id} m={m} active={active === m.id} habit={habits} flags={forRow(m.id)} all={flags.filter((f) => f.target === m.id)} acked={v.acked} reasons={v.reasons || {}} allergyText={v.lines.filter((l) => l.section === "allergy" && l.status !== "denied").map(lineText).join(", ")} child={Number.parseFloat(p.age) < 12 || /month|day/i.test(p.age)} onActive={() => setActive(m.id)} onChange={(x) => setMed(m.id, x)} onAck={ack} onUnack={unack} onFix={fix} onPick={pickIngredient}
                  onDrop={() => dropMed(m)} onSwap={() => setSwapId(m.id)} onOverride={override} />)}
              {left && <div className="leftout"><span>{left.med.brand || left.med.heard || left.med.generic} left out because of the allergy.</span><button type="button" className="link" onClick={() => bringBack(left.med, left.at)}>Bring {left.med.brand || left.med.heard || left.med.generic} back</button></div>}
              <AddMed onAdd={addMed} />
              <div className="setbar">
                {sets.map((s) => <span key={s.name} className="set"><button onClick={() => addSet(s)}>{s.name}</button><button aria-label={`Delete set ${s.name}`} onClick={() => { const n = sets.filter((x) => x !== s); setSets(n); save("sets", n); }}>×</button></span>)}
                {v.meds.length > 0 && !naming && <button className="link" onClick={() => setNaming(true)}>Save these as a set</button>}
                {naming && <form className="nameset" onSubmit={(e) => { e.preventDefault(); const name = String(new FormData(e.currentTarget).get("name")).trim(); setNaming(false); if (!name) return; const n = [...sets.filter((x) => x.name.toLowerCase() !== name.toLowerCase()), { name, meds: v.meds.filter((m) => m.action !== "stop") }]; setSets(n); save("sets", n); }}>
                  <label>Name this set<input name="name" autoFocus placeholder="usual viral fever" onKeyDown={(e) => { if (e.key === "Escape") setNaming(false); }} /></label><button className="go">Save set</button><p className="help">Say this name in a visit and Parchi offers the set.</p>
                </form>}
              </div>
            </div>
            <div className="threecol tail"><Lines v={v} active={active} onActive={setActive} flagsFor={forRow} onChange={setLine} onAck={ack} onAdd={addLine} onDrop={dropLine} only={["advice"]} /><Lines v={v} active={active} onActive={setActive} flagsFor={forRow} onChange={setLine} onAck={ack} onAdd={addLine} onDrop={dropLine} only={["followup"]} /><Lines v={v} active={active} onActive={setActive} flagsFor={forRow} onChange={setLine} onAck={ack} onAdd={addLine} onDrop={dropLine} only={["test"]} /></div>
            </>}
          </section>
          <aside className="side" aria-label="Approve and conversation">
            <div className="approvewrap">{approvePanel}</div>
            <div id="panel-said" role="tabpanel" aria-labelledby="tab-said" className="saidpanel">
              <Talk photo={photo} transcript={v.transcript} quote={quote} busy={busy} clips={clips} note={note} draftMs={v.draftMs} onText={text} onStart={start} onWrite={() => write()} onRetry={retry} />
              {papers}
              {tray}
            </div>
          </aside>
          </div>
          {!empty && <div className="phonebar noprint" role="region" aria-label="Approve"><span aria-live="polite">{summary}</span><button type="button" className="go" disabled={working && !rows.length ? true : false} onClick={() => (rows.length ? jump(items.find((f) => `flag:${f.id}` === rows[0].key) || items[0]) : approve())}>{rows.length ? (stops ? "Settle the stop" : "Check next") : "Approve"}</button></div>}
        </main>
      )}
    </>
  );
}

export default function Page() { return <Gate><Desk /></Gate>; }
