import { expect, type BrowserContext, type Page } from "@playwright/test";

export const DEMO = "http://localhost:3102";
/** Sign in through the real sign-in route. The cookie lands in this context, as it would in a browser. */
export async function signIn(ctx: BrowserContext, who: "owner" | "doctor" | "assistant") {
  const r = await ctx.request.post("/api/auth/sign-in", { data: { email: `${who}@clinic.test`, password: "correct horse" } });
  expect(r.ok(), `sign in as ${who}`).toBe(true);
}
/** Count prints instead of opening the print dialog. */
export const stubPrint = (page: Page) => page.addInitScript(() => { (window as unknown as { __printed: number }).__printed = 0; window.print = () => { (window as unknown as { __printed: number }).__printed++; }; });
export const printed = (page: Page) => page.evaluate(() => (window as unknown as { __printed: number }).__printed);
/** The Approve button when it can be pressed. While something is open it is greyed out on a wide screen, and on a phone the same place says "Settle the stop". */
export const ready = (page: Page) => page.getByRole("button", { name: "Approve", exact: true, disabled: false });
/** Settle whatever is still open the way a doctor would (every open item here is one to confirm), then approve. */
export async function approve(page: Page) {
  for (let i = 0; i < 14 && !(await ready(page).count()); i++) {
    const next = page.locator(".flag .acts button[data-main]").first();
    if (!(await next.count())) break;
    await next.click();
  }
  await ready(page).click();
}
export const unique = (p: string) => `${p} ${Date.now().toString().slice(-6)}`;
