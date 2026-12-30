// Unsent audio, kept on this device until it has been turned into words. Deleted straight after.
export type Kept = { id: string; visit: string; at: number; pcm: Float32Array };
const DAY = 864e5;
let open: Promise<IDBDatabase> | null = null;
const db = () => (open ||= new Promise((ok, bad) => { const r = indexedDB.open("parchi-audio", 1); r.onupgradeneeded = () => r.result.createObjectStore("clips", { keyPath: "id" }); r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); open = null; }; ok(d); }; r.onerror = () => bad(r.error); }));
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try { const d = await db(); return await new Promise((ok, bad) => { const r = f(d.transaction("clips", mode).objectStore("clips")); r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); }); } catch { return undefined; } // private windows may refuse storage; recording still works
}
export const keep = (c: Kept) => tx("readwrite", (s) => s.put(c));
export const forget = (id: string) => tx("readwrite", (s) => s.delete(id));
export async function kept(visit: string): Promise<Kept[]> {
  const all = ((await tx("readonly", (s) => s.getAll())) || []) as Kept[];
  for (const c of all) if (c.visit !== visit && Date.now() - c.at > DAY / 24) forget(c.id); // anything left behind goes after an hour
  return all.filter((c) => c.visit === visit).sort((a, b) => a.at - b.at);
}
export const forgetVisit = async (visit: string) => { for (const c of await kept(visit)) await forget(c.id); };
export const forgetAll = () => tx("readwrite", (s) => s.clear());
