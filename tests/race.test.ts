import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { race } = await import("../lib/llm");
const wait = (ms: number, v: string, fail = false) => (c: AbortSignal) => new Promise<string>((ok, bad) => { const t = setTimeout(() => (fail ? bad(new Error(v)) : ok(v)), ms); c.addEventListener("abort", () => { clearTimeout(t); bad(new Error("cancelled")); }); });
it("a quick first answer never starts a second model", async () => { const b = vi.fn(wait(5, "b")); expect((await race([{ name: "q1", run: wait(5, "a") }, { name: "q2", run: b }], 50)).by).toBe("q1"); expect(b).not.toHaveBeenCalled(); });
it("a hung model doesn't hold up the doctor, and goes last next time", async () => {
  const t = Date.now(), r = await race([{ name: "hung", run: wait(5000, "a") }, { name: "ok", run: wait(10, "b") }], 40);
  expect(r.by).toBe("ok"); expect(Date.now() - t).toBeLessThan(500);
  expect((await race([{ name: "hung", run: wait(1, "a") }, { name: "ok", run: wait(1, "b") }], 40)).by).toBe("ok");
});
it("a failure starts the next at once", async () => { const t = Date.now(); expect((await race([{ name: "f1", run: wait(1, "x", true) }, { name: "g1", run: wait(5, "b") }], 5000)).by).toBe("g1"); expect(Date.now() - t).toBeLessThan(500); });
it("all failing is an error", async () => { await expect(race([{ name: "f2", run: wait(1, "x", true) }, { name: "f3", run: wait(1, "y", true) }], 20)).rejects.toThrow(); });
