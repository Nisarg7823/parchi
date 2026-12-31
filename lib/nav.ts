// Parchi's screens share one address, so each one gets its own step in the browser's history. Back then moves between screens and leaves the app only from the first.
// A step holds the kind of screen and the visit's random id. Never a name, a word or anything else about a patient.
export type Place = { n: number; screen?: "start" | "visit"; visit?: string; panel?: string };
export const here = (): Place | undefined => history.state?.parchi;
const put = (p: Place) => ({ ...history.state, parchi: p });
/** A new step on top of this one. */
export const push = (p: Omit<Place, "n">) => history.pushState(put({ ...p, n: (here()?.n ?? 0) + 1 }), "");
/** The same step, now showing something else. */
export const swap = (p: Omit<Place, "n">) => history.replaceState(put({ ...p, n: here()?.n ?? 0 }), "");
export const openPanel = (panel: string) => { const { n: _n, ...h } = here() || { n: 0 }; void _n; push({ ...h, panel }); };
/** Closed by hand: take its step away, so Back doesn't stop on something that is no longer there. */
export const closePanel = () => { if (here()?.panel) history.back(); };
/** A patient's data was removed: screens kept for Back must forget it too. */
export const ERASED = "parchi:erased";
