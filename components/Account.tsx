"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Modal } from "@/components/Drawer";
import { Local, wipeDevice } from "@/lib/local";
import { closePanel, ERASED, here, openPanel, swap as setPlace } from "@/lib/nav";
import { setScope, legacy } from "@/lib/store";
import { canKeepMine, label, Sync } from "@/lib/sync";
import type { Visit } from "@/lib/types";

export type Me = { id: string; clinic: string; role: "owner" | "doctor" | "assistant"; name: string; mustChange: boolean };
type Note = "showcase" | "trial" | "";
const NOTE = { showcase: "Demo clinic, open to anyone. Don't enter real patients.", trial: "Trial copy. Only you and your staff can see this clinic. Don't enter real patients." };
type State = { s: "loading" } | { s: "demo" } | { s: "unset" } | { s: "out" } | { s: "offline" } | { s: "in"; me: Me; offline?: boolean; note?: Note };
/** What the page needs to know: which mode, who, and (in clinic mode) the engine that saves visits. Demo mode has no engine. */
export const SessionCtx = createContext<{ me: Me | null; sync: Sync | null }>({ me: null, sync: null });
export const useSession = () => useContext(SessionCtx);
const WHO = "parchi.who"; // who signed in last, and when. No token: this only lets the page open offline for a day.
const DAY = 24 * 3600_000;

async function post(path: string, body?: unknown) {
  try { const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }); return { ok: r.ok, status: r.status, j: await r.json().catch(() => ({})) }; }
  catch { return { ok: false, status: 0, j: {} }; }
}

export function Gate({ children }: { children: React.ReactNode }) {
  const [st, setSt] = useState<State>({ s: "loading" });
  const ask = useCallback(async () => {
    try {
      const r = await fetch("/api/me", { cache: "no-store" });
      if (r.status === 503) return setSt({ s: "unset" });
      if (r.status === 401) { localStorage.removeItem(WHO); return setSt({ s: "out" }); }
      const j = await r.json();
      if (j.mode === "demo") return setSt({ s: "demo" });
      const note: Note = j.showcase ? "showcase" : j.trial ? "trial" : "";
      localStorage.setItem(WHO, JSON.stringify({ me: j.me, at: Date.now(), note }));
      setSt({ s: "in", me: j.me, note });
    } catch {
      try { const w = JSON.parse(localStorage.getItem(WHO) || "null"); if (w && Date.now() - w.at < DAY) return setSt({ s: "in", me: w.me, offline: true, note: w.note }); } catch { /* nothing remembered */ }
      setSt({ s: "offline" });
    }
  }, []);
  useEffect(() => { ask(); }, [ask]);

  if (st.s === "loading") return null;
  if (st.s === "demo") return <><div className="acct demo noprint" role="note">Demo. Don&apos;t enter real patients.</div>{children}</>;
  if (st.s === "unset") return <Card title="Not set up yet"><p>This clinic copy of Parchi is missing a setting, so it is switched off. Ask whoever set it up to check the settings.</p></Card>;
  if (st.s === "offline") return <Card title="No internet"><p>Connect to the internet to sign in. Once you have signed in, Parchi opens without internet for a day.</p><button className="go" onClick={() => { setSt({ s: "loading" }); ask(); }}>Try again</button></Card>;
  // Signing in always starts at the front door, which sends each role to its own screen. Staying on /desk would show a doctor the assistant's screen.
  if (st.s === "out") return <SignIn onDone={() => (location.pathname === "/" ? ask() : location.replace("/"))} />;
  if (st.me.mustChange) return <NewPassword onDone={ask} />;
  return <Signed me={st.me} note={st.note} offline={st.offline} onOut={() => setSt({ s: "out" })}>{children}</Signed>;
}

/** Signed in: this person's own storage, the engine that saves their visits, the status in the header, and the questions only they can answer. */
function Signed({ me, offline, note, onOut, children }: { me: Me; offline?: boolean; note?: Note; onOut: () => void; children: React.ReactNode }) {
  useMemo(() => setScope(me.id), [me.id]); // before the page reads anything
  const sync = useMemo(() => new Sync(Local.forPerson(me.id)), [me.id]);
  useEffect(() => { sync.start(); return () => sync.stop(); }, [sync]);
  const ctx = useMemo(() => ({ me, sync }), [me, sync]);
  return <SessionCtx.Provider value={ctx}>{note && <div className="acct demo noprint" role="note">{NOTE[note]}</div>}<Strip me={me} offline={offline} demo={note === "showcase"} sync={sync} onOut={onOut} /><Migrate sync={sync} /><Conflicts sync={sync} />{children}</SessionCtx.Provider>;
}

function Migrate({ sync }: { sync: Sync }) {
  const [old, setOld] = useState<Visit[]>([]), [state, setState] = useState<"ask" | "moving" | "stuck" | "">(""), [n, setN] = useState(0), [skipped, setSkipped] = useState(false);
  useEffect(() => { const l = legacy.visits(); if (l.length) { setOld(l); setState("ask"); } }, []);
  if (!state || skipped) return null;
  const go = async () => {
    setState("moving"); const r = await sync.migrate(old, setN);
    if (r.missing === 0) { legacy.adopt(); legacy.clear(); setState(""); } else setState("stuck"); // the old copy stays until the server has every one
  };
  return (
    <div className="banner noprint" role="status">
      {state === "ask" && <><span>{old.length} visit{old.length > 1 ? "s are" : " is"} saved in this browser. Move {old.length > 1 ? "them" : "it"} to your clinic?</span><button className="go" onClick={go}>Move</button><button className="link" onClick={() => setSkipped(true)}>Not now</button></>}
      {state === "moving" && <span>Moving… {n} of {old.length}</span>}
      {state === "stuck" && <><span>Stopped after {n} of {old.length}. Nothing was lost; the old copy is still here.</span><button className="go" onClick={go}>Try again</button><button className="link" onClick={() => setSkipped(true)}>Later</button></>}
    </div>
  );
}

const when = (t?: string | number) => (t ? new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");
const meds = (v: Visit) => v.meds.filter((m) => m.action !== "stop").map((m) => [m.brand || m.generic || m.heard, m.strength, m.freq, m.duration && m.duration + "d"].filter(Boolean).join(" "));
function Conflicts({ sync }: { sync: Sync }) {
  const snap = useSyncExternalStore(sync.subscribe, sync.snapshot, sync.snapshot), e = snap.conflicts[0];
  if (!e?.conflict) return null;
  const mine = e.visit, theirs = e.conflict.visit, can = canKeepMine(e);
  const side = (title: string, v: Visit, at: string) => <section className="side"><h3>{title}</h3><p className="soft">{at}{v.approvedAt ? " · approved" : " · not approved yet"}</p><p><b>{v.patient.name || "No name"}</b> {v.patient.age} {v.patient.sex}</p><ul>{meds(v).map((m, i) => <li key={i}>{m}</li>)}{!meds(v).length && <li className="soft">No medicines</li>}</ul></section>;
  return (
    <Modal title="This visit was changed somewhere else" locked onClose={() => {}}>
      <p className="help">The slip for {mine.patient.name || "this patient"} was changed on another device, and also here. Choose which to keep. Parchi never mixes the two.</p>
      <div className="sides">{side("Mine, on this device", mine, when(e.queuedAt))}{side("The other one", theirs, when(e.conflict.updatedAt))}</div>
      {!can && <p className="help">The other one was approved, so a draft can&apos;t replace it. To change it, open it and press Edit.</p>}
      <div className="actions"><button className="btn" disabled={!can} onClick={() => sync.resolve(e.id, "mine")}>Keep mine</button><button className="go" onClick={() => sync.resolve(e.id, "theirs")}>Use the other one</button></div>
    </Modal>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return <main className="signin"><h1 className="mark">Parchi</h1><div className="card"><h2>{title}</h2>{children}</div></main>;
}

function SignIn({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState(""), [password, setPassword] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false), [quick, setQuick] = useState<string[]>([]);
  useEffect(() => { fetch("/api/auth/showcase", { cache: "no-store" }).then((r) => r.json()).then((j) => setQuick(Array.isArray(j.roles) ? j.roles : [])).catch(() => {}); }, []);
  const [canJoin, setCanJoin] = useState(false), [joining, setJoining] = useState(false);
  useEffect(() => { fetch("/api/auth/sign-up", { cache: "no-store" }).then((r) => r.json()).then((j) => setCanJoin(j.open === true)).catch(() => {}); }, []);
  const tap = async (role: string) => { setBusy(true); setErr(""); const r = await post("/api/auth/showcase", { role }); setBusy(false); if (r.ok) onDone(); else setErr(r.status === 0 ? "No internet. Connect and try again." : "The demo login isn't working right now. Try again in a minute."); };
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await post("/api/auth/sign-in", { email, password });
    setBusy(false);
    if (r.ok) return onDone();
    setErr(r.status === 429 ? "Too many tries. Wait 15 minutes, then try again." : r.status === 0 ? "No internet. Connect and try again." : r.status === 401 ? "The email or password isn't right." : "Parchi can't reach its server. Try again in a minute.");
  };
  useEffect(() => { const h = () => setJoining(here()?.panel === "join"); addEventListener("popstate", h); return () => removeEventListener("popstate", h); }, []);
  if (joining) return <SignUp onDone={onDone} onBack={() => { setJoining(false); closePanel(); }} />;
  return (
    <Card title="Sign in">
      {quick.length > 0 && <section className="quick" aria-label="Try the demo clinic">
        <p><b>Just looking? Tap one to go in.</b> No password needed. Don&apos;t enter real patients.</p>
        {quick.includes("doctor") && <button className="go" disabled={busy} onClick={() => tap("doctor")}>Log in as doctor</button>}
        {quick.includes("assistant") && <button className="plain" disabled={busy} onClick={() => tap("assistant")}>Log in as front desk assistant</button>}
      </section>}
      <form className="form" onSubmit={go}>
        <label>Email<input type="email" autoComplete="username" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="go" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
      <p className="help">Joining a clinic that already uses Parchi? Its owner gives you your first password.{canJoin ? "" : " There is no sign-up here."}</p>
      {canJoin && <div className="quick join"><p><b>New to Parchi?</b></p><button className="plain" disabled={busy} onClick={() => { openPanel("join"); setJoining(true); }}>Create your own clinic</button></div>}
    </Card>
  );
}

/** A new clinic, with this person as its owner. */
function SignUp({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const [f, setF] = useState({ clinic: "", name: "", email: "", password: "" }), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setErr("");
    if (f.password.length < 10) return setErr("Use a password of at least 10 characters.");
    setBusy(true); const r = await post("/api/auth/sign-up", f); setBusy(false);
    if (r.ok) return onDone();
    setErr(r.status === 0 ? "No internet. Connect and try again." : r.status === 409 ? "That email already has an account. Go back and sign in." : r.status === 429 ? (r.j.error === "full" ? "No more new clinics today. Try again tomorrow." : "Too many tries. Wait 15 minutes, then try again.") : r.status === 400 ? (r.j.error === "weak" ? "That password is too easy to guess. Try a longer one." : "Check the clinic, name and email.") : "Parchi can't reach its server. Try again in a minute.");
  };
  return (
    <Card title="Create your clinic">
      <p className="help">You will be its owner, and you can add doctors and front desk staff. This is a trial: <b>don&apos;t enter real patients.</b></p>
      <form className="form" onSubmit={go}>
        <label>Clinic&apos;s name<input required maxLength={80} autoFocus value={f.clinic} onChange={set("clinic")} /></label>
        <label>Your name<input required maxLength={80} autoComplete="name" placeholder="Dr. A. Mehta" value={f.name} onChange={set("name")} /></label>
        <label>Email<input required type="email" autoComplete="username" value={f.email} onChange={set("email")} /></label>
        <label>Password (at least 10 characters)<input required type="password" autoComplete="new-password" value={f.password} onChange={set("password")} /></label>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="go" disabled={busy}>{busy ? "Creating…" : "Create clinic"}</button>
      </form>
      <p className="help">Keep your password safe. Parchi can&apos;t email you a new one yet.</p>
      <button className="link" onClick={onBack}>Back to sign in</button>
    </Card>
  );
}

function NewPassword({ onDone }: { onDone: () => void }) {
  const [a, setA] = useState(""), [b, setB] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setErr("");
    if (a.length < 10) return setErr("Use at least 10 characters.");
    if (a !== b) return setErr("The two don't match.");
    setBusy(true); const r = await post("/api/auth/password", { password: a }); setBusy(false);
    if (r.ok) onDone(); else setErr(r.status === 0 ? "No internet. Connect and try again." : "That password was refused. Try a longer one.");
  };
  return (
    <Card title="Choose your own password">
      <p className="help">The one you were given works only for this step.</p>
      <form className="form" onSubmit={go}>
        <label>New password (at least 10 characters)<input type="password" autoComplete="new-password" autoFocus required value={a} onChange={(e) => setA(e.target.value)} /></label>
        <label>Type it again<input type="password" autoComplete="new-password" required value={b} onChange={(e) => setB(e.target.value)} /></label>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="go" disabled={busy}>Save and continue</button>
      </form>
    </Card>
  );
}

function Strip({ me, offline, demo, sync, onOut }: { me: Me; offline?: boolean; demo?: boolean; sync: Sync; onOut: () => void }) {
  const [panel, setPanel] = useState(false), [busy, setBusy] = useState(false), [ask, setAsk] = useState(0);
  const snap = useSyncExternalStore(sync.subscribe, sync.snapshot, sync.snapshot), status = label(snap);
  const finish = async () => { setBusy(true); await post("/api/auth/sign-out"); await sync.stop(); await wipeDevice(); setBusy(false); onOut(); }; // everything Parchi kept on this device goes
  const out = async () => { await sync.commit(); const n = (await sync.local.outbox()).length; if (n) setAsk(n); else finish(); };
  const other = me.role === "assistant" ? "doctor" : "assistant", atDesk = usePathname() === "/desk";
  /** Demo accounts only: straight to the other person. Unsent slips are asked about first, as when signing out. */
  const swap = async () => {
    await sync.commit(); const n = (await sync.local.outbox()).length; if (n) return setAsk(n);
    setBusy(true); await post("/api/auth/sign-out"); await sync.stop(); await wipeDevice(); await post("/api/auth/showcase", { role: other }); location.replace("/");
  };
  const sendNow = async () => { setBusy(true); await sync.flush(); const n = (await sync.local.outbox()).length; setBusy(false); if (n) setAsk(n); else finish(); };
  useEffect(() => { const p = here(), h = () => setPanel(here()?.panel === "clinic"); if (p?.panel) setPlace({ screen: p.screen, visit: p.visit }); addEventListener("popstate", h); return () => removeEventListener("popstate", h); }, []);
  return (
    <div className="acct noprint">
      <span>{me.name}{me.role === "assistant" ? " (assistant)" : ""}{offline ? " · no internet" : ""}</span>
      <span className={"sync" + (status === "Saved" ? " ok" : status ? " warn" : "")} role="status" aria-live="polite">{status}</span>
      <span className="grow" />
      {ask > 0 && <Modal title="Some slips haven't been sent" onClose={() => setAsk(0)}><p>{ask} slip{ask > 1 ? "s haven't" : " hasn't"} reached the server yet. Signing out now would delete {ask > 1 ? "them" : "it"} from this device.</p><div className="actions"><button className="go" disabled={busy} onClick={sendNow}>Send now</button><button className="solidred" disabled={busy} onClick={finish}>Sign out and lose {ask > 1 ? "them" : "it"}</button><button className="link" onClick={() => setAsk(0)}>Cancel</button></div></Modal>}
      {me.role !== "assistant" && (atDesk ? <a className="deskl" href="/">Doctor&apos;s screen</a> : <a className="deskl" href="/desk">Front desk</a>)}
      {demo && <button onClick={swap} disabled={busy || offline}>Switch to {other}</button>}
      {me.role === "owner" && <button onClick={() => { openPanel("clinic"); setPanel(true); }}>Clinic</button>}
      <button onClick={out} disabled={busy}>Sign out</button>
      {panel && <ClinicPanel me={me} sync={sync} onClose={() => { setPanel(false); closePanel(); }} />}
    </div>
  );
}

type Person = { id: string; name: string; role: string; active: boolean };
function ClinicPanel({ me, sync, onClose }: { me: Me; sync: Sync; onClose: () => void }) {
  const [staff, setStaff] = useState<Person[] | null>(null), [err, setErr] = useState(""), [shown, setShown] = useState<{ who: string; password: string } | null>(null), [sure, setSure] = useState("");
  const [f, setF] = useState({ name: "", email: "", role: "doctor" }), [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { const r = await fetch("/api/staff", { cache: "no-store" }); if (r.ok) setStaff((await r.json()).staff); else setErr("Couldn't load the list."); } catch { setErr("No internet."); } }, []);
  useEffect(() => { load(); }, [load]);
  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await post("/api/staff", f); setBusy(false);
    if (r.ok) { setShown({ who: f.name, password: r.j.password }); setF({ name: "", email: "", role: "doctor" }); load(); }
    else setErr(r.status === 409 ? (r.j.error === "full" ? "A trial clinic can have 5 people. Remove someone first." : "That email already has an account.") : r.status === 400 ? "Check the name, email and role." : "Couldn't add them. Try again.");
  };
  const act = async (p: Person, action: "reset" | "remove") => {
    setSure(""); setErr("");
    const r = await fetch("/api/staff", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: p.id, action }) }).then(async (x) => ({ ok: x.ok, j: await x.json().catch(() => ({})) })).catch(() => ({ ok: false, j: {} as { password?: string } }));
    if (!r.ok) return setErr("That didn't work. Try again.");
    if (action === "reset") setShown({ who: p.name, password: r.j.password });
    load();
  };
  return (
    <Modal title="Clinic" onClose={onClose}>
      <h3>People</h3>
      {err && <p className="err" role="alert">{err}</p>}
      {shown && <div className="onetime" role="status"><p><b>{shown.who}</b>&apos;s one-time password. It is shown once. Give it to them; they choose their own at first sign-in.</p><code>{shown.password}</code><button className="btn" onClick={() => navigator.clipboard?.writeText(shown.password)}>Copy</button><button className="link" onClick={() => setShown(null)}>Done</button></div>}
      <ul className="visits staff">
        {(staff || []).map((p) => (
          <li key={p.id} className={p.active ? "" : "gone"}>
            <span><b>{p.name}</b> <span className="soft">{p.role}{p.active ? "" : ", removed"}</span></span>
            {p.active && p.id !== me.id && (sure === p.id
              ? <span><button className="solidred" onClick={() => act(p, "remove")}>Remove {p.name}</button><button className="link" onClick={() => setSure("")}>Cancel</button></span>
              : <span><button className="link" onClick={() => act(p, "reset")}>Reset password</button><button className="link danger" onClick={() => setSure(p.id)}>Remove</button></span>)}
          </li>
        ))}
      </ul>
      <h3>Add a person</h3>
      <form className="form" onSubmit={add}>
        <label>Name<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label>Email<input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        <label>Role<select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}><option value="doctor">Doctor</option><option value="assistant">Assistant (front desk)</option></select></label>
        <button className="go" disabled={busy}>Add person</button>
      </form>
      <p className="help">Removing someone stops their access on their next tap.</p>
      <Spending />
      <Activity />
      <Erase sync={sync} />
    </Modal>
  );
}

/** A patient asked for their data to be removed. Find, tick, type the name. */
function Erase({ sync }: { sync: Sync }) {
  const [q, setQ] = useState(""), [found, setFound] = useState<Visit[] | null>(null), [ticked, setTicked] = useState<string[]>([]), [typed, setTyped] = useState(""), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  const find = async (e: React.FormEvent) => { e.preventDefault(); setMsg(""); setTicked([]); setTyped(""); const r = await sync.search(q.trim()); if (!r) return setMsg("No internet. Try again when you are online."); setFound(r.visits.map((x) => x.visit)); };
  const chosen = (found || []).filter((v) => ticked.includes(v.id)), names = [...new Set(chosen.map((v) => v.patient.name.trim().toLowerCase()))];
  const ready = chosen.length > 0 && names.length === 1 && typed.trim().toLowerCase() === names[0];
  const go = async () => {
    setBusy(true); const r = await post("/api/erase", { ids: ticked }); setBusy(false);
    if (!r.ok) return setMsg(r.status === 0 ? "No internet. Nothing was removed." : "That didn't work. Nothing was removed.");
    await sync.local.erase(ticked); dispatchEvent(new CustomEvent(ERASED, { detail: ticked })); setMsg(`Removed ${r.j.erased} visit${r.j.erased === 1 ? "" : "s"}. This device is cleared too.`); setFound(null); setTicked([]); setTyped("");
  };
  return (
    <>
      <h3>Remove a patient&apos;s data</h3>
      <p className="help">This can&apos;t be undone. Backups keep a copy for up to 7 days. Doctors may have to keep records for a set time, so check before you erase. Other devices are cleared when their person signs out.</p>
      <form className="form" onSubmit={find}><label>Patient&apos;s name or phone<input value={q} onChange={(e) => setQ(e.target.value)} /></label><button className="btn" disabled={q.trim().length < 3}>Find visits</button></form>
      {msg && <p role="status" className="help"><b>{msg}</b></p>}
      {found && !found.length && <p className="help">No visits match.</p>}
      {found && found.length > 0 && <>
        <ul className="visits staff">{found.map((v) => <li key={v.id}><label className="tick"><input type="checkbox" checked={ticked.includes(v.id)} onChange={(e) => setTicked(e.target.checked ? [...ticked, v.id] : ticked.filter((x) => x !== v.id))} /> <b>{v.patient.name}</b> {v.patient.age} {v.patient.sex} <span className="soft">{when(v.at)}</span></label></li>)}</ul>
        {names.length > 1 && <p className="err">The ticked visits are for different names. Tick one patient&apos;s visits at a time.</p>}
        <label>Type the patient&apos;s name to confirm<input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" /></label>
        <button className="solidred" disabled={!ready || busy} onClick={go}>Remove {chosen.length || ""} visit{chosen.length === 1 ? "" : "s"} for good</button>
      </>}
    </>
  );
}

const SAY: Record<string, string> = { signed_in: "signed in", opened: "opened a visit", printed: "printed", shared: "shared on WhatsApp", copied: "copied", approved: "approved", approved_again: "approved again", consent_yes: "consent: yes", consent_no: "consent: no", consent_withdrawn: "consent withdrawn", erased: "erased data" };
/** The whole clinic's trail, one day at a time, by person. */
function Activity() {
  const [data, setData] = useState<{ day: string; days: { day: string; n: number }[]; people: { name: string | null; action: string; n: number }[]; events: { at: string; name: string | null; action: string; patient: string | null }[] } | null>(null), [err, setErr] = useState("");
  const load = useCallback(async (day = "") => { try { const r = await fetch(`/api/activity?day=${day}`, { cache: "no-store" }); if (r.ok) { setData(await r.json()); setErr(""); } else setErr("Couldn't load the activity."); } catch { setErr("No internet."); } }, []);
  useEffect(() => { load(); }, [load]);
  const byPerson = new Map<string, string[]>(); for (const p of data?.people || []) byPerson.set(p.name || "Unknown", [...(byPerson.get(p.name || "Unknown") || []), `${p.n} ${SAY[p.action] || p.action}`]);
  return (
    <>
      <h3>Activity</h3>
      {err && <p className="err" role="alert">{err}</p>}
      {data && <>
        <label>Day<select value={data.day} onChange={(e) => load(e.target.value)}>{[...new Set([data.day, ...data.days.map((d) => d.day)])].sort().reverse().map((d) => <option key={d} value={d}>{d}</option>)}</select></label>
        {[...byPerson].map(([n, a]) => <p key={n}><b>{n}</b>: {a.join(", ")}</p>)}
        {!data.events.length && <p className="help">Nothing recorded on this day.</p>}
        <ul className="visits staff">{data.events.map((e, i) => <li key={i}><span><b>{e.name || "Unknown"}</b> {SAY[e.action] || e.action}{e.patient ? <> · {e.patient}</> : null}</span><span className="soft">{new Date(e.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</span></li>)}</ul>
      </>}
    </>
  );
}

/** Today's and this month's AI spend for each doctor, and the daily limit each may use. */
function Spending() {
  const [d, setD] = useState<{ limit: number; doctors: { name: string; today: number; month: number }[] } | null>(null), [lim, setLim] = useState(""), [msg, setMsg] = useState("");
  const load = useCallback(async () => { try { const r = await fetch("/api/spend", { cache: "no-store" }); if (r.ok) { const j = await r.json(); setD(j); setLim(String(j.limit)); } } catch { /* offline: nothing to show */ } }, []);
  useEffect(() => { load(); }, [load]);
  const save = async (e: React.FormEvent) => { e.preventDefault(); setMsg(""); const r = await fetch("/api/spend", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ dailyUsd: Number(lim) }) }).catch(() => null); setMsg(r?.ok ? "Saved." : r?.status === 403 ? "The limit is fixed at $1 a day during the trial." : "Use a number from 1 to 50."); if (r?.ok) load(); };
  const $ = (n: number) => `$${n.toFixed(2)}`;
  return (
    <>
      <h3>AI spending</h3>
      {d && <>
        <ul className="visits staff">{d.doctors.map((x) => <li key={x.name}><span><b>{x.name}</b></span><span>today {$(x.today)} · this month {$(x.month)}</span></li>)}</ul>
        <form className="form" onSubmit={save}><label>Daily limit for each doctor, in US dollars (1 to 50)<input inputMode="decimal" value={lim} onChange={(e) => setLim(e.target.value.replace(/[^\d.]/g, ""))} /></label><button className="btn">Save limit</button></form>
        {msg && <p role="status" className="help"><b>{msg}</b></p>}
        <p className="help">At 80% doctors are told. Past the limit, speech and the slip can run a little longer so a visit is never cut off; everything else stops. Writing by hand, approving and printing always work. It starts again at midnight India time.</p>
      </>}
    </>
  );
}
