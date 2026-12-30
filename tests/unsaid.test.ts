import { expect, it } from "vitest";
import { fromSlots, slots } from "../lib/slip";
import { needs } from "../lib/unsaid";
const open = (t: string) => needs(t).filter((n) => !n.done).map((n) => n.label);
it("starts with the basics", () => expect(open("")).toEqual(["Allergies", "When to come back"]));
it("asks for what a medicine still needs", () => {
  expect(open("koi allergy nahi. Dolo de do")).toEqual(["dolo: how often", "Number of days", "When to come back"]);
  expect(open("koi allergy nahi. Dolo din mein teen baar")).toContain("dolo: strength");
  expect(open("koi allergy nahi. Dolo 650 din mein teen baar paanch din. Paanch din baad dikhana")).toEqual([]);
  expect(open("no allergy. Combiflam jab dard ho tab, 3 din. 5 din baad aana")).toEqual([]);
});
it("dial round-trips", () => {
  for (const f of ["1-0-1", "1-1-1", "0-0-1", "1-1-1-1", "0-0-1-0", "2-0-1"]) expect(fromSlots(slots(f)!)).toBe(f);
  expect(fromSlots(slots("BD")!)).toBe("1-0-1"); expect(slots("SOS")).toBeNull(); expect(slots("OD")).toBeNull(); expect(fromSlots([0, 0, 0, 0])).toBe("");
});
