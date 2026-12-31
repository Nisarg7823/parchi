import { expect, test } from "@playwright/test";
import { DEMO } from "./helpers";

test("sign up makes a private clinic, with small limits, and can sign in again", async ({ browser }, info) => {
  const ctx = await browser.newContext({ baseURL: "http://localhost:3101", viewport: info.project.use.viewport }), page = await ctx.newPage(), email = `new-${info.project.name}-${Date.now()}@clinic.test`;
  await page.goto("/"); await page.getByRole("button", { name: "Create your own clinic" }).click();
  await page.getByLabel("Clinic's name").fill("Asha Clinic"); await page.getByLabel("Your name").fill("Dr. Asha"); await page.getByLabel("Email").fill(email);
  await page.getByLabel(/^Password/).fill("short"); await page.getByRole("button", { name: "Create clinic" }).click();
  await expect(page.getByText("Use a password of at least 10 characters.")).toBeVisible();
  await page.screenshot({ path: `tests/browser/.results/signup-${info.project.name}.png`, fullPage: true });
  await page.getByLabel(/^Password/).fill("a long enough one"); await page.getByRole("button", { name: "Create clinic" }).click();
  await expect(page.getByText("Trial copy. Only you and your staff can see this clinic.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Clinic", exact: true })).toBeVisible();
  const me = (await (await ctx.request.get("/api/me")).json()).me; expect(me).toMatchObject({ role: "owner", name: "Dr. Asha" }); expect(me.clinic).not.toBe("a0000000-0000-4000-8000-000000000001");
  // only themselves: nobody and nothing from the other clinic
  expect((await (await ctx.request.get("/api/staff")).json()).staff).toHaveLength(1);
  expect((await (await ctx.request.get("/api/desk")).json()).list ?? []).toHaveLength(0);
  // the limits can't be raised, and a fifth colleague is one too many
  expect((await ctx.request.put("/api/spend", { data: { dailyUsd: 50 } })).status()).toBe(403);
  expect((await (await ctx.request.get("/api/spend")).json()).limit).toBe(1);
  for (let i = 0; i < 5; i++) expect((await ctx.request.post("/api/staff", { data: { name: "S" + i, email: `s${i}-${email}`, role: "assistant" } })).status()).toBe(i < 4 ? 200 : 409);
  // the same email again is refused, and doesn't touch the first account
  const other = await browser.newContext({ baseURL: "http://localhost:3101" });
  expect((await other.request.post("/api/auth/sign-up", { data: { clinic: "X", name: "Y", email, password: "another long one" } })).status()).toBe(409);
  expect((await other.request.post("/api/auth/sign-in", { data: { email, password: "a long enough one" } })).status()).toBe(200);
  // their own password they may change, unlike the shared accounts
  expect((await other.request.post("/api/auth/password", { data: { password: "my new long password" } })).status()).toBe(200);
  await ctx.close(); await other.close();
});
test("Back from the sign-up form goes to the login screen", async ({ page }) => {
  await page.goto("about:blank"); await page.goto("/"); const open = page.getByRole("button", { name: "Create your own clinic" });
  await open.click(); await expect(page.getByLabel("Clinic's name")).toBeVisible();
  await page.goBack(); await expect(open).toBeVisible();
  await page.goForward(); await expect(page.getByLabel("Clinic's name")).toBeVisible();
  await page.goBack(); await expect(open).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL("about:blank");
});
test("sign-up is closed on a copy without the setting", async ({ request }) => {
  expect(await (await request.get(DEMO + "/api/auth/sign-up")).json()).toEqual({ open: false });
  expect((await request.post(DEMO + "/api/auth/sign-up", { data: { clinic: "X", name: "Y", email: "a@b.test", password: "another long one" } })).status()).toBe(404);
});
