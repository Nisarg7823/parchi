import { expect, test } from "@playwright/test";
import { DEMO } from "./helpers";

// The demo copy has no sign-in, no database and no settings at all. It must work exactly as before.
test("demo mode needs nothing", async ({ page, request }) => {
  const h = await (await request.get(DEMO + "/api/health")).json();
  expect(h).toMatchObject({ mode: "demo" }); expect(h.settings).toBeUndefined();
  expect((await (await request.get(DEMO + "/api/me")).json()).mode).toBe("demo");
  await page.goto(DEMO + "/");
  await expect(page.getByText("Demo. Don't enter real patients.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start recording" })).toBeVisible();      // no consent question in the demo
  await page.getByRole("button", { name: "Fever, Hinglish" }).click();
  await expect(page.getByText("Fever x 3 days")).toBeVisible({ timeout: 30_000 });
  await page.goto(DEMO + "/desk");
  await expect(page.getByText(/works in a clinic setup/)).toBeVisible();
});
