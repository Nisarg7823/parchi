// npm run add-showcase
// Makes a separate "Demo Clinic" with one doctor and one assistant, and prints the two settings that turn on the one-tap login buttons.
import { createClient } from "@supabase/supabase-js";
import { asServer, closeDb } from "../lib/server/db";
import { newPassword } from "../lib/server/people";

for (const k of ["SUPABASE_URL", "SUPABASE_SECRET_KEY", "DATABASE_URL"]) if (!process.env[k]) { console.error(`${k} is not set. Put it in .env.local.`); process.exit(1); }
const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const people = [{ role: "doctor", name: "Dr. Demo" }, { role: "assistant", name: "Demo Desk" }].map((p) => ({ ...p, email: `${p.role}@showcase.example.com`, password: newPassword(), id: "" }));
const undo = () => Promise.all(people.filter((p) => p.id).map((p) => admin.auth.admin.deleteUser(p.id).catch(() => {})));
try {
  for (const p of people) {
    const { data, error } = await admin.auth.admin.createUser({ email: p.email, password: p.password, email_confirm: true });
    if (error || !data.user) throw new Error(`Could not create the ${p.role}: ${error?.message ?? "unknown"}`);
    p.id = data.user.id;
  }
  await asServer(async (run) => {
    const [c] = await run<{ id: string }>("insert into public.clinics (name) values ('Demo Clinic') returning id");
    for (const p of people) await run("insert into public.staff (user_id, clinic_id, role, name) values ($1, $2, $3, $4)", [p.id, c.id, p.role, p.name]);
  });
} catch (e) { await undo(); console.error((e as Error).message, "Nothing was kept."); process.exit(1); } finally { await closeDb(); }
console.log("Demo Clinic is ready. Add these two settings to the showcase project on Vercel, then deploy:\n");
for (const p of people) console.log(`SHOWCASE_${p.role.toUpperCase()}=${p.email}:${p.password}`);
