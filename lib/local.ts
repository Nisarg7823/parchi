// What a signed-in person keeps on this device: their last 300 visits for quick opening, and the outbox of saves the server hasn't confirmed yet.
// One database per person, so two people on one computer never see each other's slips.
import { forgetAll } from "./keep";
import type { Visit } from "./types";

export type Theirs = { rev: number; visit: Visit; updatedAt?: string };
export type Entry = {
  id: string; visit: Visit;
  seen: number;      // the server's rev when this device last knew it
  seq: number;       // goes up each time a newer copy replaces the waiting one
  queuedAt: number;
  sent?: string;     // what was last posted, so a reply lost after the save can be recognised
  conflict?: Theirs; // the server has a different version; the doctor decides
  refused?: boolean; // the server said no for a reason retrying won't fix
};
export type Stored = { id: string; visit: Visit; rev: number };
export const KEEP = 300;

const wrap = <T,>(r: IDBRequest<T>) => new Promise<T>((ok, bad) => { r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); });
const done = (t: IDBTransaction) => new Promise<void>((ok, bad) => { t.oncomplete = () => ok(); t.onerror = () => bad(t.error); t.onabort = () => bad(t.error); });

export class Local {
  private open: Promise<IDBDatabase> | null = null;
  constructor(readonly name: string) {}
  static forPerson(userId: string, device = "") { return new Local(`parchi-${userId}${device}`); }
  private db() {
    return (this.open ||= new Promise((ok, bad) => {
      const r = indexedDB.open(this.name, 1);
      r.onupgradeneeded = () => { r.result.createObjectStore("visits", { keyPath: "id" }); r.result.createObjectStore("outbox", { keyPath: "id" }); r.result.createObjectStore("meta", { keyPath: "k" }); };
      r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); this.open = null; }; ok(d); }; r.onerror = () => bad(r.error); // let a wipe through when someone signs out
    }));
  }
  private async tx<R>(stores: ("visits" | "outbox" | "meta")[], mode: IDBTransactionMode, f: (s: Record<string, IDBObjectStore>) => Promise<R> | R): Promise<R> {
    const t = (await this.db()).transaction(stores, mode), s = Object.fromEntries(stores.map((n) => [n, t.objectStore(n)]));
    const out = await f(s); await done(t); return out;
  }

  getVisit = (id: string) => this.tx(["visits"], "readonly", (s) => wrap<Stored | undefined>(s.visits.get(id)));
  /** Keep a copy at the rev the server gave it. */
  putVisit = (visit: Visit, rev: number) => this.tx(["visits"], "readwrite", (s) => { s.visits.put({ id: visit.id, visit, rev } satisfies Stored); });
  /** Newest first, at most 300. */
  async recent(n = KEEP): Promise<Visit[]> {
    const all = await this.tx(["visits"], "readonly", (s) => wrap<Stored[]>(s.visits.getAll()));
    return all.map((x) => x.visit).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, n);
  }
  /** Drop the oldest beyond 300, but never one that is still waiting to be sent. */
  async trim() {
    await this.tx(["visits", "outbox"], "readwrite", async (s) => {
      const all = await wrap<Stored[]>(s.visits.getAll()), waiting = new Set(await wrap<string[]>(s.outbox.getAllKeys() as IDBRequest<string[]>));
      all.sort((a, b) => (a.visit.at < b.visit.at ? 1 : -1)).slice(KEEP).filter((x) => !waiting.has(x.id)).forEach((x) => s.visits.delete(x.id));
    });
  }

  /** Put a save in the outbox. A newer copy of the same visit replaces the waiting one but keeps the rev it started from. */
  queue(visit: Visit): Promise<Entry> {
    return this.tx(["visits", "outbox"], "readwrite", async (s) => {
      const old = await wrap<Entry | undefined>(s.outbox.get(visit.id)), stored = await wrap<Stored | undefined>(s.visits.get(visit.id));
      const e: Entry = { id: visit.id, visit, seen: old?.seen ?? stored?.rev ?? 0, seq: (old?.seq ?? 0) + 1, queuedAt: Date.now(), sent: old?.sent, conflict: old?.conflict, refused: undefined };
      s.outbox.put(e); s.visits.put({ id: visit.id, visit, rev: stored?.rev ?? 0 } satisfies Stored);
      return e;
    });
  }
  outbox = () => this.tx(["outbox"], "readonly", (s) => wrap<Entry[]>(s.outbox.getAll())).then((l) => l.sort((a, b) => a.queuedAt - b.queuedAt));
  patch = (id: string, f: (e: Entry) => Entry) => this.tx(["outbox"], "readwrite", async (s) => { const e = await wrap<Entry | undefined>(s.outbox.get(id)); if (e) s.outbox.put(f(e)); });
  remove = (id: string) => this.tx(["outbox"], "readwrite", (s) => { s.outbox.delete(id); });
  /** The server confirmed seq. It leaves the outbox only if nothing newer has been queued meanwhile. */
  confirm(id: string, seq: number, rev: number) {
    return this.tx(["visits", "outbox"], "readwrite", async (s) => {
      const e = await wrap<Entry | undefined>(s.outbox.get(id)), st = await wrap<Stored | undefined>(s.visits.get(id));
      if (st) s.visits.put({ ...st, rev });
      if (!e) return;
      if (e.seq === seq) s.outbox.delete(id); else s.outbox.put({ ...e, seen: rev, sent: undefined });
    });
  }
  /** Remove these visits from this device: copies, anything waiting to send. */
  erase = (ids: string[]) => this.tx(["visits", "outbox"], "readwrite", (s) => { for (const id of ids) { s.visits.delete(id); s.outbox.delete(id); } });
  getMeta = <T,>(k: string) => this.tx(["meta"], "readonly", async (s) => (await wrap<{ k: string; v: T } | undefined>(s.meta.get(k)))?.v);
  setMeta = (k: string, v: unknown) => this.tx(["meta"], "readwrite", (s) => { s.meta.put({ k, v }); });
}

/** Everything Parchi keeps on this device: used when someone signs out. */
export async function wipeDevice() {
  await forgetAll(); // unsent recordings are patient audio too
  try { Object.keys(localStorage).filter((k) => k.startsWith("parchi")).forEach((k) => localStorage.removeItem(k)); } catch { /* storage refused */ }
  try { for (const d of (await indexedDB.databases?.()) || []) if (d.name?.startsWith("parchi")) await new Promise<void>((ok) => { const r = indexedDB.deleteDatabase(d.name!); r.onsuccess = r.onerror = r.onblocked = () => ok(); }); } catch { /* nothing to delete */ }
}
