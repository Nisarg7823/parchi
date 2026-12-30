/** When to write a draft in the background, while the visit is still going on. Each one costs an AI call, so not too often. */
export const EARLY = { words: 35, gapMs: 30_000, most: 5 };
export const words = (t: string) => t.split(/\s+/).filter(Boolean).length;
export function timeForDraft(now: { words: number; at: number }, last: { words: number; at: number; count: number }): boolean {
  return last.count < EARLY.most && now.words - last.words >= EARLY.words && (last.count === 0 || now.at - last.at >= EARLY.gapMs);
}
