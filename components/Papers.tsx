"use client";
import { useRef } from "react";
import type { Paper } from "@/lib/papers";
import type { Reading } from "@/lib/trends";

export function PhotoButton({ busy, onPhotos, className }: { busy: boolean; onPhotos: (f: File[]) => void; className: string }) {
  const f = useRef<HTMLInputElement>(null);
  return <><button className={className} disabled={busy} onClick={() => f.current?.click()}>{busy ? "Reading the photo…" : "Photo of old papers"}</button><input ref={f} type="file" accept="image/*" multiple hidden onChange={(e) => { const x = [...(e.target.files || [])]; if (x.length) onPhotos(x.slice(0, 5)); e.target.value = ""; }} /></>;
}
const NAME = { allergy: "Allergy", condition: "Illness", med: "Medicine", result: "Result" };
export function PaperList({ items, warn, onKeep, onContinue, onDrop, onDropAll }: { items: Paper[]; warn: string; onKeep: (p: Paper) => void; onContinue: (p: Paper) => void; onDrop: (p: Paper) => void; onDropAll: () => void }) {
  if (!items.length && !warn) return null;
  return (
    <section className="papers" aria-label="From old papers">
      <div className="papershead"><h2>From old papers</h2>{items.length > 1 && <button className="link" onClick={onDropAll}>Skip the rest</button>}</div>
      {warn && <p className="note" role="alert">{warn}</p>}
      {items.map((p) => <div key={p.id} className="paper">
        <span><small>{NAME[p.type]}</small>{p.text}{!p.sure && <em>Hard to read. Check it against the paper.</em>}</span>
        <span className="acts">{p.type === "med" && <button onClick={() => onContinue(p)}>Continue it</button>}<button onClick={() => onKeep(p)}>{p.type === "med" ? "Note as past" : "Add it"}</button><button aria-label={`Skip ${p.text}`} onClick={() => onDrop(p)}>Skip</button></span>
      </div>)}
    </section>
  );
}
export function Trends({ rows }: { rows: { name: string; readings: Reading[] }[] }) {
  if (!rows.length) return null;
  const d = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return <dl className="trends" aria-label="Past readings">{rows.map((r) => <div key={r.name}><dt>{r.name}</dt><dd>{r.readings.map((x, i) => <span key={i} className={x.today ? "now" : ""}><b>{x.value}</b><small>{x.today ? "today" : d(x.at)}</small></span>)}</dd></div>)}</dl>;
}
