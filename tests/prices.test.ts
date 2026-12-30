import { afterEach, describe, expect, it, vi } from "vitest";
import { holdSpeech, holdText, istDay, rateFor, sarvamMicros, spendMicros, tokenMicros, totalMicros, wavSeconds } from "../lib/prices";

afterEach(() => vi.unstubAllEnvs());
describe("prices, as read from the providers' pages on 30 December 2026", () => {
  it("the Flash models: $0.75 and $3.75 until the end of December, then $1.50 and $7.50", () => {
    for (const m of ["gemini-3.6-flash", "gemini-3.8-flash"]) {
      expect(rateFor(m, new Date("2026-12-30T00:00:00Z"))).toEqual({ in: 0.75, out: 3.75 });
      expect(rateFor(m, new Date("2026-12-31T18:29:59Z"))).toEqual({ in: 0.75, out: 3.75 }); // 23:59:59 in India
      expect(rateFor(m, new Date("2026-12-31T18:30:00Z"))).toEqual({ in: 1.5, out: 7.5 }); // midnight in India
    }
  });
  it("Flash-Lite doesn't change", () => { for (const d of ["2026-12-30", "2027-06-01"]) expect(rateFor("gemini-3.5-flash-lite", new Date(d))).toEqual({ in: 0.3, out: 2.5 }); });
  it("a model that isn't listed is charged at the dearest price in the file, now and later", () => {
    expect(rateFor("gemini-9-ultra", new Date("2026-12-30"))).toEqual({ in: 0.75, out: 3.75 });
    expect(rateFor("openai/gpt-oss-120b", new Date("2027-02-01"))).toEqual({ in: 1.5, out: 7.5 });
  });
  it("tokens turn into millionths of a dollar, rounded up; thinking counts as output", () => {
    expect(tokenMicros("gemini-3.5-flash-lite", 1_000_000, 0)).toBe(300_000); expect(tokenMicros("gemini-3.5-flash-lite", 0, 1_000_000)).toBe(2_500_000);
    expect(tokenMicros("gemini-3.5-flash-lite", 1, 1)).toBe(3); // 0.3 + 2.5, up
    expect(spendMicros({ service: "gemini", model: "gemini-3.6-flash", prompt: 2000, output: 1000 + 500, estimated: false }, new Date("2026-12-30"))).toBe(1500 + 5625);
  });
  it("speech is ₹30 an hour by the second, in dollars at INR_PER_USD (85 unless set)", () => {
    expect(sarvamMicros(3600)).toBe(Math.ceil((30 / 85) * 1e6)); expect(sarvamMicros(1800)).toBe(Math.ceil((15 / 85) * 1e6));
    vi.stubEnv("INR_PER_USD", "90"); expect(sarvamMicros(3600)).toBe(Math.ceil((30 / 90) * 1e6));
  });
  it("two models that raced are both counted", () => {
    const at = new Date("2026-12-30");
    expect(totalMicros([{ service: "gemini", model: "gemini-3.6-flash", prompt: 1000, output: 100, estimated: false }, { service: "gemini", model: "gemini-3.5-flash-lite", prompt: 1000, output: 500, estimated: true }], at)).toBe(750 + 375 + 300 + 1250);
  });
  it("holds are generous enough for a long visit and speech by the clip", () => {
    expect(holdText("draft", 6000, 0, new Date("2026-12-30"))).toBeGreaterThan(30_000); expect(holdText("draft", 6000, 0, new Date("2026-12-30"))).toBeLessThan(100_000); // a few cents
    expect(holdSpeech(30)).toBeGreaterThan(sarvamMicros(30)); expect(wavSeconds(44 + 32000 * 10)).toBe(10);
  });
});
describe("the day is the day in India", () => {
  it("rolls over at 18:30 UTC", () => {
    expect(istDay(new Date("2026-12-30T18:29:59Z"))).toBe("2026-12-30"); expect(istDay(new Date("2026-12-30T18:30:00Z"))).toBe("2026-12-31");
    expect(istDay(new Date("2026-12-31T18:30:00Z"))).toBe("2027-01-01");
  });
});
