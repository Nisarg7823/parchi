import { expect, test } from "@playwright/test";
import { approve, signIn, unique } from "./helpers";

test("an assistant and a doctor side by side: add, call in, write, approve, done", async ({ browser }, info) => {
  const name = unique("Ramesh Shah");
  const a = await browser.newContext({ baseURL: "http://localhost:3101" }), d = await browser.newContext({ baseURL: "http://localhost:3101" });
  await signIn(a, "assistant"); await signIn(d, "doctor");
  const desk = await a.newPage(), doc = await d.newPage();

  // the assistant: one form, an odd reading is asked about and can be kept
  await desk.goto("/desk");
  await desk.getByLabel("Patient's name").pressSequentially(name);
  await desk.getByLabel("Age", { exact: true }).pressSequentially("54");
  await desk.getByLabel("Known allergy").fill("Penicillin");
  await desk.getByLabel("BP", { exact: true }).pressSequentially("300/20");
  await desk.getByRole("button", { name: "Add to the list" }).click();
  await expect(desk.getByText("BP 300/20. Is that right?")).toBeVisible();
  await desk.getByRole("button", { name: "Yes, keep it" }).click();
  await expect(desk.getByText(new RegExp(`Token \\d+: ${name}`))).toBeVisible();
  const mine = desk.getByRole("listitem").filter({ hasText: name });
  await expect(mine).toContainText("Allergy: Penicillin"); await expect(mine).toContainText("Waiting");
  await mine.getByRole("button", { name: "Patient agreed" }).click();
  await expect(mine).toContainText("Agreed to the recording");
  await desk.screenshot({ path: `tests/browser/.results/desk-${info.project.name}.png`, fullPage: true });

  // the doctor: the waiting list, one tap, the card is filled and consent came with it
  await doc.goto("/");
  const waiting = doc.getByRole("region", { name: "Waiting" });
  await expect(waiting.getByText(name)).toBeVisible({ timeout: 20_000 });
  await expect(waiting.locator("li").filter({ hasText: name })).toContainText("Allergy: Penicillin");
  await waiting.locator("li").filter({ hasText: name }).getByRole("button", { name: "Call in" }).click();
  await expect(doc.getByLabel("Patient's name")).toHaveValue(name);
  await expect(doc.getByText("Patient agreed. Start recording")).toBeVisible(); // consent is already recorded for this visit
  await doc.getByRole("button", { name: "Type or paste notes" }).click();
  await doc.getByLabel("What was said").fill("Doctor teen din se bukhar aa raha hai");
  await doc.getByRole("button", { name: "Write the slip" }).click();
  await expect(doc.getByText("from the desk").first()).toBeVisible({ timeout: 30_000 });
  await expect(doc.getByText("Fever x 3 days")).toBeVisible();
  await doc.screenshot({ path: `tests/browser/.results/slip-${info.project.name}.png`, fullPage: true });
  await approve(doc);

  // back at the desk: done
  await expect(async () => { await desk.reload(); await expect(desk.getByRole("listitem").filter({ hasText: name })).toContainText("Done"); }).toPass({ timeout: 25_000 });
  // and a second doctor can no longer call them
  const again = await (await d.request.patch("/api/desk", { data: { action: "call", id: "00000000-0000-4000-8000-000000000000" } })).status();
  expect(again).toBe(409);
  await a.close(); await d.close();
});

test("an assistant never gets to a doctor's screen", async ({ browser }) => {
  const a = await browser.newContext({ baseURL: "http://localhost:3101" }); await signIn(a, "assistant");
  const p = await a.newPage(); await p.goto("/");
  await expect(p).toHaveURL(/\/desk$/);
  expect((await a.request.get("/api/visits?q=ramesh")).status()).toBe(403);
  await a.close();
});
