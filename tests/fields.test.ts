import { describe, expect, it } from "vitest";
import { cleanClinicPhone, cleanNumber, cleanPhone, joinQty, joinSpan, parseQty, parseSpan, phoneOk, phoneProblem, qtyWords } from "../lib/fields";

describe("phone", () => {
  it.each([["98765abc43210", "9876543210"], ["98765432109999", "9876543210"], ["+91 98765 43210", "9876543210"], ["00919876543210", "9876543210"], ["09876543210", "9876543210"], ["9198765432", "9198765432"], ["९८७६५४३२१०", "9876543210"], ["૯૮૭૬૫૪૩૨૧૦", "9876543210"], ["abc", ""]])("%s", (a, b) => expect(cleanPhone(a)).toBe(b));
  it("says what is really wrong", () => {
    for (const ok of ["", "9876543210", "6000000000", "9123456780"]) expect(phoneProblem(ok)).toBe("");
    expect(phoneProblem("98765")).toMatch(/isn't complete/); expect(phoneProblem("1234567890")).toMatch(/start with 6, 7, 8 or 9/); expect(phoneProblem("1234567890")).not.toMatch(/complete/);
  });
  it("must be a full mobile number, or empty", () => { expect(phoneOk("")).toBe(true); expect(phoneOk("9876543210")).toBe(true); expect(phoneOk("98765")).toBe(false); expect(phoneOk("1234567890")).toBe(false); });
  it("clinic landline", () => expect(cleanClinicPhone("079-2654 x1234")).toBe("079-2654 1234"));
});
describe("amount", () => {
  it("only numbers get in", () => { expect(cleanNumber("1 tablet")).toBe("1"); expect(cleanNumber("abc")).toBe(""); expect(cleanNumber("-2")).toBe("2"); expect(cleanNumber("1.5", 3, 0)).toBe("1"); expect(cleanNumber("0.5", 3, 2)).toBe("0.5"); expect(cleanNumber("1.", 3, 2)).toBe("1."); expect(cleanNumber(".5", 3, 2)).toBe("0.5"); expect(cleanNumber("1.2.3", 3, 2)).toBe("1.23"); expect(cleanNumber("12345")).toBe("123"); });
  it.each([["1 tablet", "tablet", "1", "tablet"], ["half tablet", "tablet", "0.5", "tablet"], ["2 puffs", "inhaler", "2", "puff"], ["4 ml", "syrup", "4", "ml"], ["2", "capsule", "2", "capsule"], ["1½ tab", "tablet", "1.5", "tablet"], ["", "syrup", "", "ml"]])("%s (%s)", (q, f, n, unit) => expect(parseQty(q, f)).toEqual({ n, unit }));
  it.each(["1-2 tablets", "thin layer", "1 tsp"])("keeps %s whole", (q) => expect(parseQty(q, "tablet")).toEqual({ text: q }));
  it("joins", () => { expect(joinQty("1", "tablet")).toBe("1 tablet"); expect(joinQty("2", "puff")).toBe("2 puffs"); expect(joinQty("2.5", "ml")).toBe("2.5 ml"); expect(joinQty("0", "tablet")).toBe(""); expect(joinQty("", "tablet")).toBe(""); expect(joinQty("0.5", "tablet")).toBe("0.5 tablet"); });
  it("prints halves", () => { expect(qtyWords("0.5 tablet")).toBe("½ tablet"); expect(qtyWords("half tablet")).toBe("½ tablet"); expect(qtyWords("1.5 tablets")).toBe("1½ tablets"); expect(qtyWords("2.5 ml")).toBe("2.5 ml"); expect(qtyWords("10.5 ml")).toBe("10.5 ml"); });
});
describe("how long", () => it("splits and joins", () => { expect(parseSpan("5 days")).toEqual({ n: "5", unit: "days" }); expect(parseSpan("1 month")).toEqual({ n: "1", unit: "months" }); expect(parseSpan("till fever goes")).toEqual({ text: "till fever goes" }); expect(joinSpan("1", "months")).toBe("1 month"); expect(joinSpan("5", "days")).toBe("5 days"); }));
