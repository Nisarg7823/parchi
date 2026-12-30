// A failed AI call must never put a patient's words into the logs or the reply.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { askJson, failFrom, transcribe } from "../lib/llm";

const SECRET = "Asha Patel 9876543210";
let seen: string[] = [];
const spies = () => (["log", "error", "warn", "info", "debug"] as const).map((k) => vi.spyOn(console, k).mockImplementation((...a) => { seen.push(a.map((x) => (x instanceof Error ? `${x.name} ${x.message} ${x.stack}` : typeof x === "string" ? x : JSON.stringify(x))).join(" ")); }));
const bodies: [string, number, string][] = [
  ["an error page that quotes the text", 500, `{"error":"Unexpected token in JSON at position 4: ${SECRET}"}`],
  ["a rate limit", 429, `quota exceeded for ${SECRET}`],
  ["a rejected request", 400, `bad request: ${SECRET}`],
  ["a good status with a broken body", 200, `{"candidates": [${SECRET}`],
];

beforeEach(() => {
  seen = []; spies();
  vi.stubEnv("GEMINI_API_KEY", "test"); vi.stubEnv("GROQ_API_KEY", "test"); vi.stubEnv("SARVAM_API_KEY", "test");
  vi.stubEnv("GEMINI_MODEL_ORDER", "m-one,m-two");
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("nothing a patient said reaches the logs", () => {
  for (const [what, status, body] of bodies) {
    it(`the draft, when every service answers with ${what}`, async () => {
      vi.stubGlobal("fetch", async () => new Response(body, { status }));
      let res: Response | undefined;
      try { await askJson("system", `patient ${SECRET}`, {}); } catch (e) { res = failFrom(e); }
      expect(res).toBeDefined();
      expect(seen.join("\n")).not.toContain("Asha"); expect(seen.join("\n")).not.toContain("9876543210");
      expect(JSON.stringify(await res!.json())).not.toContain("Asha");
    });
    it(`speech, when both listeners answer with ${what}`, async () => {
      vi.stubGlobal("fetch", async () => new Response(body, { status }));
      let res: Response | undefined;
      try { await transcribe(new ArrayBuffer(8), "prompt", ["x"], "hi-IN"); } catch (e) { res = failFrom(e); }
      expect(seen.join("\n")).not.toContain("Asha"); expect(seen.join("\n")).not.toContain("9876543210");
      if (res) expect(JSON.stringify(await res.json())).not.toContain("Asha");
    });
  }
  it("a surprise error in a route is logged without its message", async () => {
    failFrom(new SyntaxError(`Unexpected token ${SECRET}`));
    expect(seen.join("\n")).not.toContain("Asha"); expect(seen.join("\n")).not.toContain("9876543210");
  });
  it("the log line says who failed and how", async () => {
    vi.stubGlobal("fetch", async () => new Response(`x ${SECRET}`, { status: 500 }));
    await askJson("s", "u", {}).catch(() => {});
    const line = seen.find((l) => l.includes('"at":"ai"'));
    expect(line).toBeDefined();
    expect(Object.keys(JSON.parse(line!)).sort()).toEqual(["at", "code", "model", "ms", "service", "status"]);
  });
});
