"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Modal } from "@/components/Drawer";
import { Local, wipeDevice } from "@/lib/local";
import { setScope, legacy } from "@/lib/store";
import { canKeepMine, label, Sync } from "@/lib/sync";
import type { Visit } from "@/lib/types";

export type Me = { id: string; clinic: string; role: "owner" | "doctor" | "assistant"; name: string; mustChange: boolean };
type State = { s: "loading" } | { s: "demo" } | { s: "unset" } | { s: "out" } | { s: "offline" } | { s: "in"; me: Me; offline?: boolean };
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
      localStorage.setItem(WHO, JSON.stringify({ me: j.me, at: Date.now() }));
      setSt({ s: "in", me: j.me });
    } catch {
      try { const w = JSON.parse(localStorage.getItem(WHO) || "null"); if (w && Date.now() - w.at < DAY) return setSt({ s: "in", me: w.me, offline: true }); } catch { /* nothing remembered */ }
      setSt({ s: "offline" });
    }
  }, []);
  useEffect(() => { ask(); }, [ask]);

  if (st.s === "loading") return null;
  if (st.s === "demo") return <><div className="acct demo noprint" role="note">Demo. Don&apos;t enter real patients.</div>{children}</>;
  if (st.s === "unset") return <Card title="Not set up yet"><p>This clinic copy of Parchi is missing a setting, so it is switched off. Ask whoever set it up to check the settings.</p></Card>;
  if (st.s === "offline") return <Card title="No internet"><p>Connect to the internet to sign in. Once you have signed in, Parchi opens without internet for a day.</p><button className="go" onClick={() => { setSt({ s: "loading" }); ask(); }}>Try again</button></Card>;
  if (st.s === "out") return <SignIn onDone={ask} />;
  if (st.me.mustChange) return <NewPassword onDone={ask} />;
  return <Signed me={st.me} offline={st.offline} onOut={() => setSt({ s: "out" })}>{children}</Signed>;
}

/** Signed in: this person's own storage, the engine that saves their visits, the status in the header, and the questions only they can answer. */
function Signed({ me, offline, onOut, children }: { me: Me; offline?: boolean; onOut: () => void; children: React.ReactNode }) {
  useMemo(() => setScope(me.id), [me.id]); // before the page reads anything
  const sync = useMemo(() => new Sync(Local.forPerson(me.id)), [me.id]);
  useEffect(() => { sync.start(); return () => sync.stop(); }, [sync]);
  const ctx = useMemo(() => ({ me, sync }), [me, sync]);
  return <SessionCtx.Provider value={ctx}><Strip me={me} offline={offline} sync={sync} onOut={onOut} /><Migrate sync={sync} /><Conflicts sync={sync} />{children}</SessionCtx.Provider>;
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
  const [email, setEmail] = useState(""), [password, setPassword] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await post("/api/auth/sign-in", { email, password });
    setBusy(false);
    if (r.ok) return onDone();
    setErr(r.status === 429 ? "Too many tries. Wait 15 minutes, then try again." : r.status === 0 ? "No internet. Connect and try again." : r.status === 401 ? "The email or password isn't right." : "Parchi can't reach its server. Try again in a minute.");
  };
  return (
    <Card title="Sign in">
      <form className="form" onSubmit={go}>
        <label>Email<input type="email" autoComplete="username" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="go" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
      <p className="help">Your clinic owner gives you your first password. There is no sign-up here.</p>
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

function Strip({ me, offline, sync, onOut }: { me: Me; offline?: boolean; sync: Sync; onOut: () => void }) {
  const [panel, setPanel] = useState(false), [busy, setBusy] = useState(false), [ask, setAsk] = useState(0);
  const snap = useSyncExternalStore(sync.subscribe, sync.snapshot, sync.snapshot), status = label(snap);
  const finish = async () => { setBusy(true); await post("/api/auth/sign-out"); await sync.stop(); await wipeDevice(); setBusy(false); onOut(); }; // everything Parchi kept on this device goes
  const out = async () => { await sync.commit(); const n = (await sync.local.outbox()).length; if (n) setAsk(n); else finish(); };
  const sendNow = async () => { setBusy(true); await sync.flush(); const n = (await sync.local.outbox()).length; setBusy(false); if (n) setAsk(n); else finish(); };
  return (
    <div className="acct noprint">
      <span>{me.name}{me.role === "assistant" ? " (assistant)" : ""}{offline ? " · no internet" : ""}</span>
      <span className={"sync" + (status === "Saved" ? " ok" : status ? " warn" : "")} role="status" aria-live="polite">{status}</span>
      <span className="grow" />
      {ask > 0 && <Modal title="Some slips haven't been sent" onClose={() => setAsk(0)}><p>{ask} slip{ask > 1 ? "s haven't" : " hasn't"} reached the server yet. Signing out now would delete {ask > 1 ? "them" : "it"} from this device.</p><div className="actions"><button className="go" disabled={busy} onClick={sendNow}>Send now</button><button className="solidred" disabled={busy} onClick={finish}>Sign out and lose {ask > 1 ? "them" : "it"}</button><button className="link" onClick={() => setAsk(0)}>Cancel</button></div></Modal>}
      {me.role === "owner" && <button onClick={() => setPanel(true)}>Clinic</button>}
      <button onClick={out} disabled={busy}>Sign out</button>
      {panel && <ClinicPanel me={me} onClose={() => setPanel(false)} />}
    </div>
  );
}

type Person = { id: string; name: string; role: string; active: boolean };
function ClinicPanel({ me, onClose }: { me: Me; onClose: () => void }) {
  const [staff, setStaff] = useState<Person[] | null>(null), [err, setErr] = useState(""), [shown, setShown] = useState<{ who: string; password: string } | null>(null), [sure, setSure] = useState("");
  const [f, setF] = useState({ name: "", email: "", role: "doctor" }), [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { const r = await fetch("/api/staff", { cache: "no-store" }); if (r.ok) setStaff((await r.json()).staff); else setErr("Couldn't load the list."); } catch { setErr("No internet."); } }, []);
  useEffect(() => { load(); }, [load]);
  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await post("/api/staff", f); setBusy(false);
    if (r.ok) { setShown({ who: f.name, password: r.j.password }); setF({ name: "", email: "", role: "doctor" }); load(); }
    else setErr(r.status === 409 ? "That email already has an account." : r.status === 400 ? "Check the name, email and role." : "Couldn't add them. Try again.");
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
    </Modal>
  );
}
