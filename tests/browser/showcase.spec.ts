import { expect, test } from "@playwright/test";
import { DEMO } from "./helpers";

test("one tap signs in, as the right person, and nobody can lock out the next visitor", async ({ browser }, info) => {
  for (const [button, url] of [["Log in as doctor", /3101\/$/], ["Log in as front desk assistant", /\/desk$/]] as const) {
    const ctx = await browser.newContext({ baseURL: "http://localhost:3101", viewport: info.project.use.viewport }), page = await ctx.newPage();
    await page.goto("/");
    await expect(page.getByRole("button", { name: button })).toBeVisible();
    if (button === "Log in as doctor") await page.screenshot({ path: `tests/browser/.results/login-${info.project.name}.png`, fullPage: true });
    await page.getByRole("button", { name: button }).click();
    await expect(page.getByText("Demo clinic, open to anyone.")).toBeVisible();
    await expect(page).toHaveURL(url);
    expect((await ctx.request.post("/api/auth/password", { data: { password: "a new long password" } })).status()).toBe(403);
    expect((await ctx.request.get("/api/staff")).status()).toBe(403);
    await ctx.close();
  }
});
test("no owner button, no password in any answer, and nothing on a copy without the settings", async ({ request }) => {
  expect((await request.post("http://localhost:3101/api/auth/showcase", { data: { role: "owner" } })).status()).toBe(404);
  expect(await (await request.get("http://localhost:3101/api/auth/showcase")).json()).toEqual({ roles: ["doctor", "assistant"] });
  expect(await (await request.get(DEMO + "/api/auth/showcase")).json()).toEqual({ roles: [] });
  expect((await request.post(DEMO + "/api/auth/showcase", { data: { role: "doctor" } })).status()).toBe(404);
});

test("whoever logs in gets their own screen, also after signing out at the front desk", async ({ browser }, info) => {
  const ctx = await browser.newContext({ baseURL: "http://localhost:3101", viewport: info.project.use.viewport }), page = await ctx.newPage();
  const doctorScreen = async () => { await expect(page).toHaveURL(/3101\/$/); await expect(page.getByText("Dr. Mehta")).toBeVisible(); await expect(page.getByRole("button", { name: "Type or paste notes" })).toBeVisible(); };
  await page.goto("/"); await page.getByRole("button", { name: "Log in as front desk assistant" }).click(); await expect(page).toHaveURL(/\/desk$/);
  await page.getByRole("button", { name: "Sign out" }).click(); await page.getByRole("button", { name: "Log in as doctor" }).click(); await doctorScreen();
  await page.getByRole("button", { name: "Switch to assistant" }).click(); await expect(page).toHaveURL(/\/desk$/); await expect(page.getByText("Front Desk (assistant)")).toBeVisible();
  await page.screenshot({ path: `tests/browser/.results/switch-${info.project.name}.png` });
  await page.getByRole("button", { name: "Switch to doctor" }).click(); await doctorScreen();
  await page.getByRole("link", { name: "Front desk" }).click(); await expect(page).toHaveURL(/\/desk$/);
  await page.getByRole("link", { name: "Doctor's screen" }).click(); await doctorScreen();
  await ctx.close();
});
