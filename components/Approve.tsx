"use client";
export type Row = { key: string; tag: "Stop" | "Check" | "Fill"; text: string; onClick: () => void; action?: { label: string; onClick: () => void } };

/** Everything that still needs the doctor, in order, and one button that stays off until it's empty. */
export function Approve({ finishing, rows, quiet, yesAll, working, onApprove }: { finishing: boolean; rows: Row[]; quiet: string[]; yesAll?: { items: string[]; onYes: () => void }; working: boolean; onApprove: () => void }) {
  const n = rows.length;
  const heading = finishing ? "Adding the last words" : n ? `${n} ${n === 1 ? "thing" : "things"} to settle before printing` : "Ready to print";
  return (
    <section className="approve" aria-label="Approve">
      <h2 aria-live="polite">{heading}</h2>
      {n > 0 && <ul className="rows">{rows.map((r) => <li key={r.key}><span className={"tagbox " + r.tag.toLowerCase()}>{r.tag}</span><button type="button" className="rowbtn" onClick={r.onClick}>{r.text}</button>{r.action && <button type="button" className="miniact" onClick={r.action.onClick}>{r.action.label}</button>}</li>)}</ul>}
      {yesAll && <div className="yesall"><p>Amounts that weren&apos;t spoken: {yesAll.items.join("; ")}.</p><button type="button" className="outgreen" onClick={yesAll.onYes}>Yes to all amounts</button></div>}
      {quiet.map((q) => <p key={q} className="quiet" role="status">{q}</p>)}
      <button type="button" className="approvebtn" disabled={n > 0 || working} onClick={onApprove}>Approve</button>
    </section>
  );
}
