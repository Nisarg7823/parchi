"use client";
import { useEffect, useRef, useState } from "react";
import { measure } from "@/lib/measure";
import { wipe } from "@/lib/store";
import type { Letterhead, Visit } from "@/lib/types";

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const d = useRef<HTMLDialogElement>(null);
  useEffect(() => { d.current?.showModal(); }, []);
  return <dialog ref={d} onClose={onClose} onClick={(e) => { if (e.target === d.current) d.current?.close(); }} aria-label={title}><div className="dlg"><div className="dlghead"><h2>{title}</h2><button className="x" aria-label="Close" onClick={() => d.current?.close()}>×</button></div>{children}</div></dialog>;
}
export function History({ visits, onClose, onOpen, onWipe }: { visits: Visit[]; onClose: () => void; onOpen: (v: Visit) => void; onWipe: () => void }) {
  const [q, setQ] = useState("");
  const list = visits.filter((v) => `${v.patient.name} ${v.patient.phone}`.toLowerCase().includes(q.toLowerCase()));
  const m = measure(visits), sec = (n: number | null) => (n === null ? "–" : n < 1 ? "under 1 s" : n < 90 ? `${Math.round(n)} s` : `${Math.round(n / 60)} min`);
  return (
    <Modal title="Past visits" onClose={onClose}>
      <p className="help">Kept only in this browser. Nothing is saved on a server.</p>
      {m.slips > 2 && <dl className="nums"><div><dt>Slip ready after</dt><dd>{sec(m.ready)}</dd></div><div><dt>Time to check it</dt><dd>{sec(m.review)}</dd></div><div><dt>Changes per slip</dt><dd>{m.changes}</dd></div><div><dt>Approved as written</dt><dd>{m.untouched} of {m.slips}</dd></div></dl>}
      {visits.length > 0 && <input aria-label="Search visits" placeholder="Name or phone" value={q} onChange={(e) => setQ(e.target.value)} />}
      <ul className="visits">{list.map((v) => <li key={v.id}><button onClick={() => onOpen(v)}><b>{v.patient.name}</b> {v.patient.age} {v.patient.sex}<span>{new Date(v.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span><span>{v.lines.filter((l) => l.section === "diagnosis").map((l) => l.text).join(", ")}</span></button></li>)}</ul>
      {!visits.length && <p>Approved slips will show up here. When a patient comes back, type their name to bring in the last visit.</p>}
      {visits.length > 0 && <button className="link danger" onClick={() => { if (confirm("Delete all visits, sets and habits from this browser? This can't be undone.")) { wipe(); onWipe(); } }}>Delete everything on this device</button>}
    </Modal>
  );
}
export function LetterheadForm({ head, onSave, onClose }: { head: Letterhead; onSave: (h: Letterhead) => void; onClose: () => void }) {
  const [h, setH] = useState(head);
  const f = (k: keyof Letterhead, l: string, ph: string) => <label>{l}<input value={h[k]} placeholder={ph} onChange={(e) => setH({ ...h, [k]: e.target.value })} /></label>;
  return <Modal title="Letterhead" onClose={onClose}><form className="form" onSubmit={(e) => { e.preventDefault(); onSave(h); }}>{f("name", "Name", "Dr. A. Mehta")}{f("quals", "Qualifications", "MBBS, MD (Medicine)")}{f("reg", "Registration number", "G-12345")}{f("clinic", "Clinic", "")}{f("address", "Address and timings", "")}{f("phone", "Phone", "")}<button className="go">Save letterhead</button></form></Modal>;
}
