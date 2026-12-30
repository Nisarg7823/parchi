// Getting the bigger medicine list into the page: the imported file (kept for offline use by the service worker), and the names this clinic confirmed.
import { cleanName, genericFor, GENERICS, setConfirmed, setListed } from "./formulary";
import { load, save } from "./store";
import type { Built } from "./medicine-build";

/** Install the imported names. Until this finishes, an unlisted name is stopped as it always was. Returns how many names were installed. */
export async function loadMedicines(): Promise<number> {
  try {
    const r = await fetch("/medicines.json"); if (!r.ok) return 0;
    const f = (await r.json()) as Built; if (f.v !== 1 || !f.brands || !f.comps) return 0;
    const brands: Record<string, string> = {}; for (const [n, i] of Object.entries(f.brands)) brands[n] = f.comps[i];
    setListed(brands, f.ingredients || []);
    return Object.keys(brands).length;
  } catch { return 0; }
}
type Item = { name: string; generic: string };
/** Names a doctor confirmed. In a clinic the server's list is read as well; the copy on this device lets it work with no internet. */
export async function loadConfirmed(clinic: boolean): Promise<void> {
  setConfirmed(load<Item[]>("confirmed", []));
  if (!clinic) return;
  try { const r = await fetch("/api/medicines", { cache: "no-store" }); if (r.ok) { const j = (await r.json()) as { items: Item[] }; setConfirmed(j.items); save("confirmed", j.items); } } catch { /* offline: this device's copy stands */ }
}
/** "Rantac is ranitidine", said once by a doctor. Used by every doctor in the clinic from then on. */
export async function confirmName(name: string, generic: string, clinic: boolean): Promise<void> {
  const item = { name: cleanName(name), generic: generic.toLowerCase().trim() };
  if (!item.name || !item.generic) return;
  setConfirmed([item]); save("confirmed", [...load<Item[]>("confirmed", []).filter((x) => x.name !== item.name), item]);
  if (clinic) await fetch("/api/medicines", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(item) }).catch(() => {});
}
export const knownGeneric = (g: string) => genericFor(g).id.split(" + ").every((i) => GENERICS.has(i));
