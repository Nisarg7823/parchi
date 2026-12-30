import { describe, expect, it } from "vitest";
import { forgetAcks, openItems, runChecks } from "../lib/checks";
import { instruction } from "../lib/slip";
import { blankMed, blankVisit, type Line, type Med, type Visit } from "../lib/types";

const med = (o: Partial<Med>): Med => ({ ...blankMed(), source: "heard", quote: "", ...o });
const allergy: Line = { id: "al", section: "allergy", text: "Penicillin allergy", quote: "penicillin allergy", status: "present", source: "heard" };
const T = "penicillin allergy hai. Augmentin 625 BD 5 days";
const visit = (meds: Partial<Med>[], p: Partial<Visit["patient"]> = {}): Visit => ({ ...blankVisit(), transcript: T, patient: { ...blankVisit().patient, name: "A", age: "40", sex: "M", ...p }, lines: [allergy], meds: meds.map(med) });
const aug = { id: "m1", heard: "Augmentin", brand: "Augmentin", strength: "625 mg", freq: "BD", duration: "5 days", quote: "Augmentin 625 BD 5 days" };

describe("open items order", () => {
  it("puts allergy stops first, then other stops, blanks, checks", () => {
    const v = visit([aug, { id: "m2", heard: "Dolo", brand: "Dolo", strength: "650 mg", freq: "BD", quote: "Dolo" }], { name: "" });
    const o = openItems(runChecks(v), []);
    expect(o[0].id).toContain(":allergy:");
    const rank = (f: (typeof o)[number]) => (f.id.includes(":allergy:") ? 0 : f.level === "stop" && !/:no-|^patient/.test(f.id) ? 1 : /:no-|^patient/.test(f.id) ? 2 : 3);
    expect(o.map(rank)).toEqual([...o.map(rank)].sort((a, b) => a - b));
    expect(o.some((f) => f.level === "check")).toBe(true);
  });
  it("hides acknowledged items", () => {
    const f = runChecks(visit([aug])).find((x) => x.id.includes(":allergy:"))!;
    expect(openItems([f], [f.id])).toEqual([]);
  });
});

describe("a changed medicine is a new question", () => {
  it("drops confirmations and reasons for that row only", () => {
    const v = { ...visit([aug]), acked: ["m1:allergy:penicillin", "m1:no-duration", "m2:allergy:sulfa"], reasons: { "m1:allergy:penicillin": "Tolerated it since", "m2:allergy:sulfa": "x" } };
    const n = forgetAcks(v, "m1");
    expect(n.acked).toEqual(["m2:allergy:sulfa"]);
    expect(n.reasons).toEqual({ "m2:allergy:sulfa": "x" });
  });
  it("raises the allergy again for Mox", () => {
    const v = forgetAcks({ ...visit([aug]), acked: ["m1:allergy:penicillin"] }, "m1");
    v.meds[0] = { ...v.meds[0], brand: "Mox", generic: "amoxicillin", heard: "Mox", nameEdited: true };
    expect(openItems(runChecks(v), v.acked).some((f) => f.id === "m1:allergy:penicillin")).toBe(true);
  });
});

describe("phone", () => {
  it("an incomplete phone is a stop; empty or valid is fine", () => {
    expect(runChecks(visit([], { phone: "98765" })).some((f) => f.id === "patient:phone" && f.level === "stop")).toBe(true);
    expect(runChecks(visit([], { phone: "" })).some((f) => f.id === "patient:phone")).toBe(false);
    expect(runChecks(visit([], { phone: "9876543210" })).some((f) => f.id === "patient:phone")).toBe(false);
  });
});

describe("half a tablet", () => {
  it("reads ½ in Hindi, not 'half गोली'", () => {
    expect(instruction(med({ qty: "half tablet", freq: "BD" }), "hi")).toContain("½ गोली");
    expect(instruction(med({ qty: "half tablet", freq: "BD" }), "hi")).not.toContain("half");
  });
});
