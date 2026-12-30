import { expect, it } from "vitest";
import { runChecks } from "../lib/checks";
import { readPaper, sameName } from "../lib/papers";
import { mergeDraft } from "../lib/store";
import { sameFile, trends } from "../lib/trends";
import { blankMed, blankVisit, type Line, type Visit } from "../lib/types";
const line = (section: Line["section"], text: string, source: Line["source"] = "typed"): Line => ({ id: text, section, text, quote: "", status: "present", source });
const visit = (at: string, lines: Line[], p: Partial<Visit["patient"]> = {}): Visit => ({ ...blankVisit(), at, lines, patient: { ...blankVisit().patient, name: "Ramesh Solanki", age: "56", ...p } });
it("reads a paper without trusting it", () => {
  const r = readPaper({ readable: true, date: "2026-11-20", patient_name: "x", meds: [{ name: "Ecosprin 75", strength: "75 mg", freq: "hs", clear: true }, { name: "Telma 14", strength: "14 mg", freq: "OD", clear: true }, { name: "Xyzomab", strength: "", freq: "", clear: true }, { name: "" }], results: [{ test: "HbA1c", value: "8.2", unit: "%", abnormal: true, clear: true }] });
  expect(r.items.map((i) => i.text)).toEqual(["Ecosprin 75 mg HS (20 Nov 2026)", "Telma 14 mg OD (20 Nov 2026)", "Xyzomab (20 Nov 2026)", "HbA1c 8.2 %, abnormal (20 Nov 2026)"]);
  expect(r.items.map((i) => i.sure)).toEqual([true, false, false, true]);
});
it("says so when it can't read", () => { expect(readPaper({ readable: false }).note).toContain("couldn't read"); expect(readPaper({ readable: true }).note).toContain("didn't find"); expect(readPaper({ readable: true, date: "9999-99-99", meds: "junk" } as never).items).toEqual([]); });
it("names on papers", () => { expect(sameName("Mr. R. Solanki", "Ramesh Solanki")).toBe(true); expect(sameName("Smt Kavita Shah", "Ramesh Solanki")).toBe(false); expect(sameName("", "Ramesh")).toBe(true); });
it("paper facts feed the safety checks and survive a new draft", () => {
  let v = visit("2026-12-30", [line("history", "CKD stage 3 (20 Nov 2026)", "paper"), line("allergy", "Sulfa", "paper")]);
  v = mergeDraft(v, { lines: [], meds: [] }); expect(v.lines).toHaveLength(2);
  v.meds = [{ ...blankMed(), brand: "Brufen", heard: "Brufen", strength: "400 mg", freq: "BD" }, { ...blankMed(), brand: "Septran", heard: "Septran", strength: "960 mg", freq: "BD" }];
  const f = runChecks(v).map((x) => x.id).join(" "); expect(f).toContain("ckd"); expect(f).toContain("allergy:sulfa");
});
it("trends keep dates apart", () => {
  const a = visit("2026-10-01", [line("vital", "BP 152/94"), line("history", "HbA1c 7.4")]), b = visit("2026-11-01", [line("vital", "BP 146/90")]), now = visit("2026-12-30", [line("vital", "BP 138/84"), line("history", "HbA1c 8.2, was 7.4"), line("history", "Creatinine 1.9 (20 Nov 2026)", "paper")]);
  const t = trends(now, [b, a]);
  expect(t.find((x) => x.name === "BP")!.readings.map((r) => r.value)).toEqual(["152/94", "146/90", "138/84"]);
  expect(t.find((x) => x.name === "HbA1c")!.readings.map((r) => r.value)).toEqual(["7.4", "8.2"]); expect(t.some((x) => x.name === "Creatinine")).toBe(false);
  expect(sameFile(a, visit("x", [], { phone: "9876543210" }))).toBe(true); expect(sameFile(visit("x", [], { phone: "9000000000" }), visit("x", [], { phone: "9876543210" }))).toBe(false);
});
