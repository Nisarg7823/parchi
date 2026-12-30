import { expect, it } from "vitest";
import { EARLY, timeForDraft } from "../lib/early";
const at = (words: number, s: number) => ({ words, at: s * 1000 });
it("drafts early, but not too often", () => {
  expect(timeForDraft(at(20, 10), { ...at(0, 0), count: 0 })).toBe(false);
  expect(timeForDraft(at(40, 10), { ...at(0, 0), count: 0 })).toBe(true);
  expect(timeForDraft(at(90, 25), { ...at(40, 10), count: 1 })).toBe(false);
  expect(timeForDraft(at(90, 45), { ...at(40, 10), count: 1 })).toBe(true);
  expect(timeForDraft(at(900, 900), { ...at(40, 10), count: EARLY.most })).toBe(false);
});
