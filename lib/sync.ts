// Gets visits to the server and keeps the doctor's own copy safe until the server has said so.
import { Local, type Entry, type Theirs } from "./local";
import type { Answer } from "./consent-text";
import type { Visit } from "./types";

export type Result =
  | { kind: "ok"; rev: number }
  | { kind: "conflict"; theirs: Theirs | null }
  | { kind: "offline" } | { kind: "signed_out" } | { kind: "refused" };
export type ConsentSend = { visit: string; answer: Answer; by: "patient" | "guardian"; guardian?: string };
export type Page = { visits: { rev: number; visit: Visit }[]; more: boolean };
export type Api = {
  save(v: Visit, seen: number): Promise<Result>;
  search(q: string, page: number): Promise<Page | null>;
  one(id: string): Promise<Theirs | null>;
  have(ids: string[]): Promise<string[] | null>;
  consent(c: ConsentSend): Promise<"ok" | "offline" | "refused">;
  event(action: EventName, visit: string): Promise<"ok" | "offline" | "refused">;
};
export type EventName = "opened" | "printed" | "shared" | "copied";

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
export const makeApi = (f: Fetch): Api => ({
  async save(v, seen) {
    let r: Response;
    try { r = await f("/api/visits", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ visit: v, seen }) }); } catch { return { kind: "offline" }; }
    if (r.ok) return { kind: "ok", rev: (await r.json()).rev };
    if (r.status === 401) return { kind: "signed_out" };
    if (r.status === 409) { const j = await r.json().catch(() => ({})); return { kind: "conflict", theirs: j.theirs ? { rev: j.theirs.rev, visit: j.theirs.visit, updatedAt: j.theirs.updatedAt } : null }; }
    if (r.status === 400 || r.status === 403 || r.status === 413) return { kind: "refused" };
    return { kind: "offline" }; // 5xx, 429: try again later
  },
  async search(q, page) { try { const r = await f(`/api/visits?q=${encodeURIComponent(q)}&page=${page}`, { cache: "no-store" }); return r.ok ? await r.json() : null; } catch { return null; } },
  async one(id) { try { const r = await f(`/api/visits?id=${encodeURIComponent(id)}`, { cache: "no-store" }); if (!r.ok) return null; const j = await r.json(); return { rev: j.rev, visit: j.visit, updatedAt: j.updatedAt }; } catch { return null; } },
  async consent(c) {
    try { const r = await f("/api/consent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(c) }); return r.ok ? "ok" : r.status === 400 || r.status === 403 ? "refused" : "offline"; } catch { return "offline"; }
  },
  async event(action, visit) {
    try { const r = await f("/api/events", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, visit }) }); return r.ok ? "ok" : r.status === 400 || r.status === 403 ? "refused" : "offline"; } catch { return "offline"; }
  },
  async have(ids) { try { const r = await f(`/api/visits?have=${ids.map(encodeURIComponent).join(",")}`, { cache: "no-store" }); return r.ok ? (await r.json()).have : null; } catch { return null; } },
});
export const httpApi: Api = makeApi((u, i) => fetch(u, i));

/** What is sent: the visit without this device's own markers. */
export const sendable = (v: Visit): Visit => { const { editing: _e, ...rest } = v; void _e; return rest; };
/** A draft is worth saving once something has been said or typed, and never while an approved slip is being edited. */
export const worthSaving = (v: Visit) => !v.approvedAt && !v.editing && !!(v.patient.name.trim() || v.transcript.trim() || v.lines.length || v.meds.length);
const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>, k = Object.keys(x);
  return Array.isArray(a) === Array.isArray(b) && k.length === Object.keys(y).length && k.every((key) => key in y && same(x[key], y[key]));
};
/** "Keep mine" can't undo an approval made elsewhere: only a newer approval can replace it. */
export const canKeepMine = (e: Entry) => !e.conflict?.visit.approvedAt || (!!e.visit.approvedAt && e.visit.approvedAt > e.conflict.visit.approvedAt);

export type Snapshot = { pending: number; saving: boolean; dirty: boolean; conflicts: Entry[]; offline: boolean; signedOut: boolean; refused: number; saved: boolean };
export class Sync {
  private snap: Snapshot = { pending: 0, saving: false, dirty: false, conflicts: [], offline: false, signedOut: false, refused: 0, saved: false };
  private subs = new Set<() => void>(); private replacedSubs = new Set<(v: Visit) => void>();
  private timer: ReturnType<typeof setTimeout> | undefined; private draft: Visit | null = null; private flushing: Promise<void> | null = null; private again = false;
  private beat: ReturnType<typeof setInterval> | undefined; private off: (() => void)[] = [];
  constructor(readonly local: Local, private api: Api = httpApi, private wait = 5000) {}

  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  snapshot = () => this.snap;
  onReplaced = (f: (v: Visit) => void) => { this.replacedSubs.add(f); return () => { this.replacedSubs.delete(f); }; };
  private set(p: Partial<Snapshot>) { this.snap = { ...this.snap, ...p }; this.subs.forEach((f) => f()); }
  private async refresh() {
    const all = await this.local.outbox();
    this.set({ pending: all.filter((e) => !e.conflict && !e.refused).length, conflicts: all.filter((e) => e.conflict), refused: all.filter((e) => e.refused).length });
  }

  /** Browser wiring: retry when the internet returns and every 30 seconds while something waits; save a draft when the page is hidden. */
  start() {
    if (typeof addEventListener === "undefined") return;
    const on = () => this.flush(), hide = () => { if (document.visibilityState === "hidden") this.commit(); };
    addEventListener("online", on); document.addEventListener("visibilitychange", hide); addEventListener("pagehide", on);
    this.off = [() => removeEventListener("online", on), () => document.removeEventListener("visibilitychange", hide), () => removeEventListener("pagehide", on)];
    this.beat = setInterval(() => { if (this.snap.pending || this.snap.offline) this.flush(); void this.flushConsents(); void this.flushEvents(); }, 30_000);
    this.flush(); void this.flushConsents(); void this.flushEvents();
  }
  stop() { this.off.forEach((f) => f()); clearInterval(this.beat); clearTimeout(this.timer); }

  /** The visit changed. A draft goes to the outbox 5 seconds after the last change. */
  touch(v: Visit) {
    if (!worthSaving(v)) return;
    this.draft = v; if (!this.snap.dirty) this.set({ dirty: true });
    clearTimeout(this.timer); this.timer = setTimeout(() => { void this.commit(); }, this.wait);
  }
  /** Put the waiting draft in the outbox now, and send. */
  async commit() {
    clearTimeout(this.timer);
    const d = this.draft; this.draft = null;
    if (d) { await this.local.queue(sendable(d)); this.set({ dirty: false }); await this.refresh(); }
    await this.flush();
  }
  /** Approve: saved on this device at once, then sent. */
  async save(v: Visit) {
    if (this.draft?.id === v.id) { this.draft = null; clearTimeout(this.timer); this.set({ dirty: false }); }
    await this.local.queue(sendable(v)); await this.refresh(); await this.flush();
  }

  flush(): Promise<void> {
    if (this.flushing) { this.again = true; return this.flushing; }
    this.flushing = (async () => { try { do { this.again = false; await this.pass(); } while (this.again); } finally { this.flushing = null; } })();
    return this.flushing;
  }
  private async pass() {
    for (;;) {
      await this.refresh();
      const e = (await this.local.outbox()).find((x) => !x.conflict && !x.refused);
      if (!e) { this.set({ saving: false, offline: false }); return; }
      this.set({ saving: true });
      const payload = sendable(e.visit);
      await this.local.patch(e.id, (x) => ({ ...x, sent: JSON.stringify(payload) })); // written down before sending, in case the reply is lost
      const r = await this.api.save(payload, e.seen);
      if (r.kind === "ok") { await this.local.confirm(e.id, e.seq, r.rev); this.set({ saved: true, offline: false, signedOut: false }); continue; }
      if (r.kind === "offline") { this.set({ saving: false, offline: true }); await this.refresh(); return; }
      if (r.kind === "signed_out") { this.set({ saving: false, signedOut: true }); await this.refresh(); return; }
      if (r.kind === "refused") { await this.local.patch(e.id, (x) => ({ ...x, refused: true })); continue; }
      // The server holds a different version. If it is exactly what we sent a moment ago, the reply was lost and nothing is wrong.
      const t = r.theirs ?? (await this.api.one(e.id));
      if (!t) { this.set({ saving: false, offline: true }); return; }
      const mine = e.sent ? (JSON.parse(e.sent) as Visit) : null;
      if (mine && same(t.visit, mine)) { await this.local.patch(e.id, (x) => ({ ...x, seen: t.rev })); continue; }
      await this.local.patch(e.id, (x) => ({ ...x, conflict: t }));
    }
  }

  /** The doctor chose. "mine" is sent on top of the server's rev; "theirs" replaces the local copy. Never merged. */
  async resolve(id: string, choice: "mine" | "theirs") {
    const e = (await this.local.outbox()).find((x) => x.id === id); if (!e?.conflict) return;
    if (choice === "theirs") {
      await this.local.putVisit(e.conflict.visit, e.conflict.rev); await this.local.remove(id); await this.refresh();
      this.replacedSubs.forEach((f) => f(e.conflict!.visit)); return;
    }
    if (!canKeepMine(e)) return;
    await this.local.patch(id, (x) => ({ ...x, seen: x.conflict!.rev, conflict: undefined })); await this.flush();
  }

  /** Record the patient's answer. If the internet is down it waits on this device and goes before the first AI call. */
  async consent(c: ConsentSend) {
    const q = (await this.local.getMeta<ConsentSend[]>("consents")) || [];
    await this.local.setMeta("consents", [...q, c]); await this.flushConsents();
  }
  async flushConsents(): Promise<boolean> {
    const q = (await this.local.getMeta<ConsentSend[]>("consents")) || [];
    for (let i = 0; i < q.length; i++) { const r = await this.api.consent(q[i]); if (r === "offline") { await this.local.setMeta("consents", q.slice(i)); return false; } }
    if (q.length) await this.local.setMeta("consents", []);
    return true;
  }

  /** opened, printed, shared, copied. Offline, they wait here and are recorded when they are sent. */
  async event(action: EventName, visit: string) {
    const q = (await this.local.getMeta<{ action: EventName; visit: string }[]>("events")) || [];
    await this.local.setMeta("events", [...q, { action, visit }].slice(-200)); await this.flushEvents();
  }
  async flushEvents() {
    const q = (await this.local.getMeta<{ action: EventName; visit: string }[]>("events")) || [];
    for (let i = 0; i < q.length; i++) { const r = await this.api.event(q[i].action, q[i].visit); if (r === "offline") { await this.local.setMeta("events", q.slice(i)); return; } }
    if (q.length) await this.local.setMeta("events", []);
  }

  /** Visits from the whole clinic. Results are kept on this device too, so they open offline. */
  async search(q: string, page = 0): Promise<Page | null> {
    const r = await this.api.search(q, page);
    if (r) { for (const x of r.visits) if (!(await this.local.outbox()).some((e) => e.id === x.visit.id)) await this.local.putVisit(x.visit, x.rev); await this.local.trim(); }
    return r;
  }
  async open(id: string): Promise<Visit | null> { const t = await this.api.one(id); if (t) { await this.local.putVisit(t.visit, t.rev); return t.visit; } return (await this.local.getVisit(id))?.visit ?? null; }

  /** Visits that were kept in this browser before sign-in. Safe to run again after a stop: ids are the same, so nothing doubles. The old copy is cleared only once the server lists every id. */
  async migrate(old: Visit[], progress: (done: number) => void = () => {}): Promise<{ moved: number; missing: number }> {
    let n = 0;
    for (const v of old) {
      const r = await this.api.save(sendable(v), 0);
      if (r.kind === "offline" || r.kind === "signed_out") return { moved: n, missing: old.length - n };
      if (r.kind === "ok") await this.local.putVisit(v, r.rev);
      n++; progress(n);
    }
    const have = new Set<string>();
    for (let i = 0; i < old.length; i += 100) { const h = await this.api.have(old.slice(i, i + 100).map((v) => v.id)); if (!h) return { moved: n, missing: old.length }; h.forEach((x) => have.add(x)); }
    return { moved: n, missing: old.filter((v) => !have.has(v.id)).length };
  }
}

export const label = (s: Snapshot) =>
  s.signedOut ? "Signed out. Sign in to send" : s.conflicts.length ? "A slip needs your decision" : s.refused ? "A slip was refused" : s.pending ? (s.saving && !s.offline ? "Saving…" : `${s.pending} slip${s.pending > 1 ? "s" : ""} waiting to send`) : s.dirty || s.saving ? "Saving…" : s.saved ? "Saved" : "";
