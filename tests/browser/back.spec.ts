import { expect, test, type Page } from "@playwright/test";
import { approve, DEMO, signIn, unique } from "./helpers";

// The browser's Back button moves between Parchi's own screens. It leaves the app only from the first one.
const atStart = (page: Page) => expect(page.getByRole("button", { name: "Fill the slip by hand" })).toBeVisible();
const complaint = async (page: Page, text: string) => {
  await page.getByRole("button", { name: "+ Complaints" }).click();
  await page.getByLabel("Add to Complaints").fill(text); await page.keyboard.press("Enter");
  await expect(page.getByText(text)).toBeVisible();
};
const byHand = async (page: Page, name: string, text: string) => {
  await page.getByLabel("Patient's name").fill(name); await page.getByLabel("Age", { exact: true }).fill("40");
  await page.getByRole("button", { name: "Fill the slip by hand" }).click(); await complaint(page, text);
};

test("Back from a slip goes to the start, keeps the slip, and Continue or Forward brings it back", async ({ page }, info) => {
  await page.goto("about:blank"); await page.goto(DEMO + "/"); await atStart(page);
  await byHand(page, "Asha Test", "Fever since Monday");
  await page.goBack(); await atStart(page);
  await expect(page.getByLabel("Patient's name")).toHaveValue("");                       // a clean start, not half of the last patient
  await expect(page.getByRole("button", { name: /Continue/ })).toBeInViewport();
  await page.waitForTimeout(200); await expect(page.getByRole("button", { name: /Continue/ })).toBeInViewport();
  await page.screenshot({ path: `tests/browser/.results/back-${info.project.name}.png` });
  await page.goForward(); await expect(page.getByText("Fever since Monday")).toBeVisible();
  await page.goBack(); await atStart(page);
  await page.reload(); await atStart(page);                                               // still there after a reload
  await page.getByRole("button", { name: /Continue/ }).click(); await expect(page.getByText("Fever since Monday")).toBeVisible();
  await page.goBack(); await atStart(page);
  await page.goBack(); expect(page.url()).toBe("about:blank");                            // nothing of Parchi's left to go back to
});

test("Back closes a panel, and closing it by hand leaves nothing behind", async ({ page }) => {
  await page.goto("about:blank"); await page.goto(DEMO + "/"); await atStart(page);
  await page.getByRole("button", { name: "Letterhead" }).click(); await expect(page.getByRole("dialog")).toBeVisible();
  await page.goBack(); await expect(page.getByRole("dialog")).toHaveCount(0); await atStart(page);
  await page.getByRole("button", { name: "Past visits" }).click(); await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click(); await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.waitForTimeout(300);
  await page.goBack(); expect(page.url()).toBe("about:blank");
});

test("a finished slip stays finished, and a past visit goes back to where it was opened", async ({ page }) => {
  await page.goto(DEMO + "/"); await atStart(page);
  await byHand(page, "Bela Test", "Cough at night"); await approve(page);
  await expect(page.getByRole("button", { name: "Next patient" })).toBeVisible();
  await page.goBack(); await atStart(page); await expect(page.getByRole("button", { name: /Continue/ })).toHaveCount(0);
  await page.goForward(); await expect(page.getByRole("button", { name: "Next patient" })).toBeVisible();   // still approved
  await page.getByRole("button", { name: "Next patient" }).click(); await atStart(page);
  await byHand(page, "Chetan Test", "Knee pain");
  await page.getByRole("button", { name: "Past visits" }).click(); await page.getByRole("dialog").getByRole("button", { name: /Bela Test/ }).click();
  await expect(page.getByRole("button", { name: "Next patient" })).toBeVisible();
  await page.goBack(); await expect(page.getByText("Knee pain")).toBeVisible(); await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("Back while the slip is being written is held, and nothing is lost", async ({ page }) => {
  let go = () => {}; const gate = new Promise<void>((r) => { go = r; });
  await page.route("**/api/draft", async (r) => { await gate; await r.continue(); });
  await page.goto(DEMO + "/"); await atStart(page);
  await page.getByRole("button", { name: "Fever, Hinglish" }).click(); await expect(page.locator('[aria-busy="true"]')).toBeVisible();
  await page.evaluate(() => history.back());
  await expect(page.getByText(/finish/i).first()).toBeVisible(); await expect(page.locator('[aria-busy="true"]')).toBeVisible();
  go(); await expect(page.getByText("Fever x 3 days")).toBeVisible({ timeout: 30_000 });
  await page.goBack(); await atStart(page);
});

test("clinic: an unfinished slip left with Back is on the server, and the front desk link goes back too", async ({ page, context }) => {
  await signIn(context, "doctor"); await page.goto("/"); await atStart(page);
  const name = unique("Back Patient"); await byHand(page, name, "Sore throat");
  await page.goBack(); await atStart(page); await expect(page.getByText(name)).toBeVisible();
  await expect(async () => expect(JSON.stringify(await (await context.request.get(`/api/visits?q=${encodeURIComponent(name)}`)).json())).toContain("Sore throat")).toPass({ timeout: 4_000 });
  await page.getByRole("link", { name: "Front desk" }).click(); await expect(page).toHaveURL(/\/desk$/);
  await page.goBack(); await expect(page).toHaveURL(/3101\/$/); await atStart(page);
  await page.getByRole("button", { name: /Continue/ }).click(); await expect(page.getByText("Sore throat")).toBeVisible();
});

test("Back while recording is held, with a clear message", async ({ page }) => {
  await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { const c = new AudioContext(), o = c.createOscillator(), g = c.createGain(), d = c.createMediaStreamDestination(); g.gain.value = 0; o.connect(g).connect(d); o.start(); return d.stream; }; }); // a silent pretend microphone
  await page.goto(DEMO + "/"); await page.getByRole("button", { name: "Start recording" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  await page.evaluate(() => history.back());
  await expect(page.getByText(/Still recording/)).toBeVisible(); await expect(page.getByRole("timer")).toBeVisible();
});
