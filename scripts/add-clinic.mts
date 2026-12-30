// npm run add-clinic -- "Clinic name" "Dr. Name" email
// Makes the clinic and its owner. Prints a one-time password; the first sign-in asks for a new one.
import { createClient } from "@supabase/supabase-js";
import { asServer, closeDb } from "../lib/server/db";
import { EMAIL, newPassword } from "../lib/server/people";

const [clinic, name, rawEmail] = process.argv.slice(2), email = (rawEmail || "").trim().toLowerCase();
for (const k of ["SUPABASE_URL", "SUPABASE_SECRET_KEY", "DATABASE_URL"]) if (!process.env[k]) { console.error(`${k} is not set. Put it in .env.local and run: node --env-file=.env.local ...`); process.exit(1); }
if (!clinic || !name || !EMAIL.test(email)) { console.error('Use: npm run add-clinic -- "Clinic name" "Dr. Name" email'); process.exit(1); }
const password = newPassword();
const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { must_change: true } });
if (error || !data.user) { console.error("Could not create the sign-in:", error?.message ?? "unknown"); process.exit(1); }
try {
  await asServer(async (run) => {
    const [c] = await run<{ id: string }>("insert into public.clinics (name) values ($1) returning id", [clinic]);
    await run("insert into public.staff (user_id, clinic_id, role, name) values ($1, $2, 'owner', $3)", [data.user.id, c.id, name]);
  });
} catch { await admin.auth.admin.deleteUser(data.user.id).catch(() => {}); console.error("The database refused. Nothing was kept."); process.exit(1); } finally { await closeDb(); }
console.log(`Clinic "${clinic}" is ready.\nSign in as ${email} with this one-time password (shown once):\n\n  ${password}\n`);
