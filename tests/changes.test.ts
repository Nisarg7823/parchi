import { describe, expect, it } from "vitest";
import { changes, passedWarnings } from "../lib/changes";
import { blankMed, blankVisit, type Med, type Visit } from "../lib/types";

const med = (x: Partial<Med>): Med => ({ ...blankMed(), source: "heard", ...x });
const visit = (meds: Med[], x: Partial<Visit> = {}): Visit => ({ ...blankVisit(), patient: { ...blankVisit().patient, name: "Asha", age: "30", sex: "F" }, meds, ...x });
const aug = (x: Partial<Med> = {}) => med({ brand: "Augmentin", generic: "amoxicillin+clavulanic acid", heard: "augmentin", strength: "625 mg", freq: "BD", duration: "5", ...x });

describe("what changed between two approved versions", () => {
  it("a longer course reads like a doctor would say it", () => {
    expect(changes(visit([aug()]), visit([aug({ duration: "7" })]))).toEqual(["Augmentin 625 mg, 5 days → 7 days"]);
  });
  it("another field names the field", () => { expect(changes(visit([aug()]), visit([aug({ freq: "TDS" })]))).toEqual(["Augmentin 625 mg: how often BD → TDS"]); });
  it("a renamed brand of the same medicine is one match, not a removal and an addition", () => {
    const a = visit([med({ brand: "Dolo", generic: "paracetamol", heard: "dolo", strength: "650 mg", duration: "3" })]);
    const b = visit([med({ brand: "Calpol", generic: "paracetamol", heard: "calpol", strength: "650 mg", duration: "5" })]);
    expect(changes(a, b)).toEqual(["Calpol 650 mg, 3 days → 5 days"]);
  });
  it("added and removed medicines", () => {
    const pan = med({ brand: "Pantop", generic: "pantoprazole", heard: "pantop", strength: "40 mg", freq: "OD" });
    expect(changes(visit([aug()]), visit([aug(), pan]))).toEqual(["Added Pantop 40 mg OD"]);
    expect(changes(visit([aug(), pan]), visit([aug()]))).toEqual(["Removed Pantop 40 mg"]);
  });
  it("patient details and findings", () => {
    const a = visit([]), b = { ...visit([]), patient: { ...a.patient, weight: "62" }, lines: [{ id: "l1", section: "diagnosis" as const, text: "Viral fever", quote: "", status: "present" as const, source: "typed" as const }] };
    expect(changes(a, b)).toEqual(["Patient weight: none → 62", "Added diagnosis: Viral fever"]);
  });
  it("nothing changed means nothing listed", () => { const v = visit([aug()]); expect(changes(v, { ...v })).toEqual([]); });
});

describe("warnings the doctor passed", () => {
  it("shows the warning's words and the reason given", () => {
    const m = med({ brand: "Augmentin", generic: "amoxicillin+clavulanic acid", heard: "augmentin", strength: "625 mg", freq: "BD", duration: "5" });
    const v = visit([m], { lines: [{ id: "a", section: "allergy", text: "Penicillin allergy", quote: "", status: "present", source: "typed" }] });
    const id = `${m.id}:allergy:penicillin`; const w = passedWarnings({ ...v, acked: [id], reasons: { [id]: "Tolerated it last year" } });
    expect(w).toHaveLength(1); expect(w[0].reason).toBe("Tolerated it last year"); expect(w[0].text.toLowerCase()).toContain("penicillin");
  });
  it("a warning that no longer applies is said plainly", () => { expect(passedWarnings({ ...visit([]), acked: ["gone:x"] })[0].text).toMatch(/no longer applies/); });
});
