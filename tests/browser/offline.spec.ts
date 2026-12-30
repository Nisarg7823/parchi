import { expect, test } from "@playwright/test";
import { approve, printed, signIn, stubPrint, unique } from "./helpers";

test("no internet: reopen, write by hand, approve, print, reconnect, and it is on the server", async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: "http://localhost:3101" }); await signIn(ctx, "doctor");
  const page = await ctx.newPage(); await stubPrint(page);
  await page.goto("/");
  // wait until the worker has saved the app, then until it controls the page
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect(async () => { await page.reload(); expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true); }).toPass({ timeout: 30_000 });
  await expect(page.getByLabel("Patient's name")).toBeVisible();

  await ctx.setOffline(true);
  await page.reload();                                               // opens from the saved copy, with nobody to talk to
  await expect(page.getByLabel("Patient's name")).toBeVisible();
  await expect(page.getByText(/No internet\. Write by hand and print as usual/)).toBeVisible();
  const name = unique("Offline Patient");
  await page.getByLabel("Patient's name").fill(name); await page.getByLabel("Age", { exact: true }).fill("40");
  await page.getByRole("button", { name: "Fill the slip by hand" }).click();
  await page.getByRole("button", { name: "+ Complaints" }).click();
  await page.getByLabel("Add to Complaints").fill("Fever"); await page.keyboard.press("Enter");
  await approve(page);
  await page.getByRole("button", { name: "Print" }).click();
  expect(await printed(page)).toBe(1);
  await expect(page.getByText(/not sent|waiting to send|Not saved/i).first()).toBeVisible();  // it says so: never "Saved" before the server has said so

  await ctx.setOffline(false);
  await expect(page.getByText("Saved", { exact: true }).first()).toBeVisible({ timeout: 40_000 });
  const found = await (await ctx.request.get(`/api/visits?q=${encodeURIComponent(name)}`)).json();
  expect(JSON.stringify(found)).toContain(name);
  await ctx.close();
});

test("nothing from /api is ever in the browser's saved files", async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: "http://localhost:3101" }); await signIn(ctx, "doctor");
  const page = await ctx.newPage(); await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect(async () => { await page.reload(); expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true); }).toPass({ timeout: 30_000 });
  await page.evaluate(async () => { await fetch("/api/me"); await fetch("/api/visits?q=abc"); await fetch("/api/desk"); await fetch("/api/health"); });
  const saved = await page.evaluate(async () => { const out: string[] = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname); return out; });
  expect(saved.length).toBeGreaterThan(5);
  expect(saved.filter((p) => p.startsWith("/api"))).toEqual([]);
  expect(saved).toContain("/"); expect(saved.some((p) => p.startsWith("/_next/static/"))).toBe(true);
  await ctx.close();
});
