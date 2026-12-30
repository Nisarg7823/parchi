"use client";
import { useEffect, useState } from "react";
import { Modal } from "@/components/Drawer";
import { changes, passedWarnings } from "@/lib/changes";
import type { Visit } from "@/lib/types";

type Ev = { action: string; at: string; actor: string | null };
type Ver = { version: number; approved_at: string; by: string | null; data: Visit };
const when = (t: string) => new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const WORDS: Record<string, string> = {
  consent_yes: "recorded that the patient agreed", consent_no: "recorded that the patient said no", consent_withdrawn: "recorded that the patient changed their mind",
  approved: "approved the slip", approved_again: "approved the slip again", opened: "opened it", printed: "printed it", shared: "shared it on WhatsApp", copied: "copied it for the EMR", signed_in: "signed in", erased: "erased data",
};

/** Who did what to this slip and when, what changed in each version, and which warnings were passed and why. */
export function VisitLog({ id, onClose }: { id: string; onClose: () => void }) {
  const [d, setD] = useState<{ events: Ev[]; versions: Ver[] } | null | "offline">(null);
  useEffect(() => { fetch(`/api/history?visit=${encodeURIComponent(id)}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject())).then(setD).catch(() => setD("offline")); }, [id]);
  let seen = 0;
  return (
    <Modal title="History of this slip" onClose={onClose}>
      {d === null && <p className="help">Loading…</p>}
      {d === "offline" && <p className="help">The history is kept on the server. Connect to the internet to see it.</p>}
      {d && d !== "offline" && <>
        <ol className="log">
          {d.events.map((e, i) => {
            const approval = e.action === "approved" || e.action === "approved_again", ver = approval ? d.versions[seen++] : undefined, prev = ver ? d.versions[d.versions.indexOf(ver) - 1] : undefined;
            const ch = ver && prev ? changes(prev.data, ver.data) : [], warn = ver ? passedWarnings(ver.data) : [];
            return (
              <li key={i}>
                <p><b>{e.actor || "Someone"}</b> {WORDS[e.action] || e.action} <span className="soft">{when(e.at)}</span></p>
                {approval && ver && <div className="vbody">
                  {prev && (ch.length ? <ul>{ch.map((c, j) => <li key={j}>{c}</li>)}</ul> : <p className="soft">Nothing changed from the earlier version.</p>)}
                  {warn.length > 0 && <><p className="soft">Warnings passed:</p><ul>{warn.map((w) => <li key={w.id}>{w.text}{w.reason ? <> <b>Reason:</b> {w.reason}</> : <span className="soft"> (no reason written)</span>}</li>)}</ul></>}
                </div>}
              </li>
            );
          })}
        </ol>
        {!d.events.length && <p className="help">Nothing has been recorded for this slip yet.</p>}
        {(() => { const last = d.versions[d.versions.length - 1]?.data; return last?.ai ? <details className="ai"><summary>What the AI wrote first</summary><pre>{last.ai}</pre></details> : null; })()}
      </>}
    </Modal>
  );
}
