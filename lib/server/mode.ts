// Two modes. Unset is the demo: browser only, no login. "clinic" needs every setting below, and never falls back to demo.
export const SETTINGS = ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "DATABASE_URL"] as const;
export const clinicMode = () => process.env.PARCHI_MODE === "clinic";
export const missing = () => SETTINGS.filter((k) => !process.env[k]);
