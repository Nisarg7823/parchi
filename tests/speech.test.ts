import { describe, expect, it } from "vitest";
import { drugsInText } from "../lib/formulary";
import { CASES, score, summary } from "../lib/speech-cases";
describe("speech scoring", () => {
  it.each(CASES.map((c) => [c.id, c] as const))("%s: words heard perfectly score full marks", (_, c) => expect(score(c.say, c).wrong).toEqual([]));
  it("a wrong strength, a lost medicine and a wrong number of days are each counted", () => {
    const c = CASES.find((x) => x.id === "gu1")!;
    expect(score(c.say.replace("છસો પચાસ", "પાંચસો"), c).wrong).toEqual(["dolo: strength 650"]);
    expect(score(c.say.replace("પાંચ દિવસ", "દસ દિવસ"), c).wrong).toEqual(["dolo: 5 days"]);
    expect(score("ત્રણ દિવસથી તાવ આવે છે.", c).right).toEqual([]);
  });
  it("a number said for one medicine doesn't count for the next", () => { const c = CASES.find((x) => x.id === "mix1")!; expect(score("Augmentin 625 subah shaam paanch din, aur Pantop subah paanch din", c).wrong).toEqual(["pantop: strength 40"]); });
  it("two-word names in Hindi script aren't cut down to a different medicine", () => {
    for (const [t, n] of [["मॉन्टेयर एलसी रात को", "montair lc"], ["मेफ्टाल स्पास दो दिन", "meftal spas"], ["मॉन्टेयर रात को", "montair"], ["मेफ्टाल दो दिन", "meftal"]]) expect(drugsInText(t).map((d) => d.hit.name)).toEqual([n]);
  });
  it("the summary is short", () => { const s = summary(CASES.map((c) => ({ id: c.id, text: c.say }))); expect(s.split("\n")).toHaveLength(3); expect(s).toContain("Gujarati: "); expect(s).toContain("(100%)"); });
});
