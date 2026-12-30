"use client";
import { useCallback, useEffect, useState } from "react";
import { flushDone, minutesSince, readingsText, type DeskRow } from "@/lib/desk";

/** "Waiting, 5": the doctor's list from the front desk. One tap calls the patient in and fills the patient card. */
export function Waiting({ me, onCall }: { me: string; onCall: (r: DeskRow) => void }) {
  const [rows, setRows] = useState<DeskRow[] | null>(null), [now, setNow] = useState(Date.now()), [msg, setMsg] = useState(""), [busy, setBusy] = useState("");
  const load = useCallback(async () => {
    if (document.visibilityState !== "visible") return;
    try { const r = await fetch("/api/desk", { cache: "no-store" }); if (r.ok) { setRows((await r.json()).list); setNow(Date.now()); } } catch { /* offline: keep the last list */ }
  }, []);
  useEffect(() => { load(); flushDone(); const t = setInterval(load, 10_000); const on = () => { load(); flushDone(); }; document.addEventListener("visibilitychange", on); addEventListener("online", on); return () => { clearInterval(t); document.removeEventListener("visibilitychange", on); removeEventListener("online", on); }; }, [load]);
  const mine = (rows || []).filter((r) => r.status === "waiting" && (!r.doctor || r.doctor === me));
  const call = async (r: DeskRow) => {
    setBusy(r.id); setMsg("");
    try {
      const res = await fetch("/api/desk", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "call", id: r.id }) });
      if (res.ok) { setRows((all) => (all || []).map((x) => (x.id === r.id ? { ...x, status: "inside" } : x))); onCall(r); return; }
      setMsg(res.status === 409 ? `${r.patient.name} has already been called in.` : "Couldn't call this patient. Try again.");
      load();
    } catch { setMsg("No internet. Try again when you're back online."); }
    finally { setBusy(""); }
  };
  if (!mine.length && !msg) return null;
  return (
    <section className="waiting noprint" aria-label="Waiting">
      <h2>Waiting, {mine.length}</h2>
      {msg && <p role="alert" className="err">{msg}</p>}
      <ul>
        {mine.map((r) => (
          <li key={r.id}>
            <span className="tok">{r.token}</span>
            <span className="dwho"><span className="nm"><b>{r.patient.name}</b>, {r.patient.age} · {minutesSince(r.at, now)} min{r.patient.allergy && <span className="dallergy"> Allergy: {r.patient.allergy}</span>}</span>{readingsText(r.readings) && <small>{readingsText(r.readings)}</small>}</span>
            <button className="go" disabled={!!busy} onClick={() => call(r)}>Call in</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
