// Two modes. Unset is the demo: browser only, no login. "clinic" needs every setting below, and never falls back to demo.
export const SETTINGS = ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "DATABASE_URL"] as const;
export const clinicMode = () => process.env.PARCHI_MODE === "clinic";
/**
 * One-tap sign-in for a showcase copy, where anyone with the link may look around. Off unless these are set, as "email:password":
 * SHOWCASE_DOCTOR and SHOWCASE_ASSISTANT. Never set them on a copy that holds real patients. There is no owner button: an owner can erase data and reset passwords.
 */
export type ShowcaseRole = "doctor" | "assistant";
export function showcase(role: ShowcaseRole): { email: string; password: string } | null {
  const v = (role === "doctor" ? process.env.SHOWCASE_DOCTOR : process.env.SHOWCASE_ASSISTANT) || "", i = v.indexOf(":");
  return clinicMode() && i > 0 && i < v.length - 1 ? { email: v.slice(0, i).trim().toLowerCase(), password: v.slice(i + 1) } : null;
}
export const showcaseRoles = () => (["doctor", "assistant"] as const).filter((r) => showcase(r));
/** SIGN_UP=open lets anyone make their own clinic. Off otherwise. Nobody checks who they are, so what they can spend and add is kept small. */
export const signUpOpen = () => clinicMode() && process.env.SIGN_UP === "open";
export const TRIAL = { dailyUsd: 1, people: 5, clinicsPerDay: 20 };
/** One of the shared one-tap accounts, by its email. */
export const isShared = (email: unknown) => typeof email === "string" && (["doctor", "assistant"] as const).some((r) => showcase(r)?.email === email.toLowerCase());
export const missing = () => SETTINGS.filter((k) => !process.env[k]);
