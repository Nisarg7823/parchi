import { expect, it } from "vitest";
import { changes, measure } from "../lib/measure";
import { blankMed, blankVisit, type Visit } from "../lib/types";
const v = (sec: number, edit: boolean): Visit => ({ ...blankVisit(), ai: "x", draftMs: 4000, readyAt: "2026-12-30T10:00:00Z", approvedAt: new Date(Date.parse("2026-12-30T10:00:00Z") + sec * 1000).toISOString(), meds: [{ ...blankMed(), source: "heard", edited: edit ? ["strength", "freq"] : [] }], dropped: edit ? ["complaint:cough", "missed:x"] : [] });
it("counts what the doctor changed", () => { expect(changes(v(1, true))).toBe(3); expect(changes(v(1, false))).toBe(0); });
it("summarises", () => { expect(measure([v(30, false), v(50, true), v(90, false), blankVisit()])).toEqual({ slips: 3, ready: 4, review: 50, changes: 0, untouched: 2 }); expect(measure([]).ready).toBeNull(); });
