import { expect, test } from "@playwright/test";
import { DEMO, ready } from "./helpers";

// An imported name is known, but nobody has reviewed it: the app says what it thinks it is and asks.
test("a name from the imported list is offered with a question, never silently", async ({ page }, info) => {
  const list = page.waitForResponse((r) => r.url().endsWith("/medicines.json") && r.ok());
  await page.goto(DEMO + "/"); await list;
  await page.getByRole("button", { name: "Fill the slip by hand" }).click();
  await page.getByLabel("Add a medicine").last().fill("Fortwin"); await page.keyboard.press("Enter");
  await page.screenshot({ path: `tests/browser/.results/listed-${info.project.name}.png`, fullPage: true });
  await expect(page.getByText(/nobody has reviewed it: fortwin is pentazocine/i).first()).toBeVisible();
  await expect(page.getByText("I have no dose or allergy rules for this one.").first()).toBeVisible();
  await expect(ready(page)).toHaveCount(0);
  await page.screenshot({ path: `tests/browser/.results/listed-${info.project.name}.png`, fullPage: true });
});
