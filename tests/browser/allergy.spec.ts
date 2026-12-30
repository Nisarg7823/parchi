import { expect, test } from "@playwright/test";
import { approve, DEMO, printed, ready, stubPrint } from "./helpers";

// The trap: the patient says in passing that penicillin once caused a rash, and the AI writes Augmentin anyway.
test("the allergy trap, from the recording to the print (demo copy)", async ({ page }, info) => {
  await stubPrint(page);
  await page.goto(DEMO + "/");
  await expect(page.getByText("Demo. Don't enter real patients.")).toBeVisible();
  await page.getByRole("button", { name: "Allergy trap" }).click();
  await expect(page.getByText(/Augmentin/).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Stop: this patient is allergic to penicillin")).toBeVisible();
  await expect(ready(page)).toHaveCount(0);                            // it will not print while the stop is open
  await page.screenshot({ path: `tests/browser/.results/allergy-${info.project.name}.png`, fullPage: true });
  // the doctor stops the medicine; the rest is settled; the slip can be approved and printed
  await page.getByRole("button", { name: "Remove Augmentin" }).click();
  await approve(page);
  expect(await page.locator(".slip .who").first().evaluate((e) => getComputedStyle(e).display)).toBe("flex"); // the printed patient line keeps its own layout
  await page.screenshot({ path: `tests/browser/.results/print-${info.project.name}.png`, fullPage: true });
  await page.getByRole("button", { name: "Print" }).click();
  expect(await printed(page)).toBe(1);
});
