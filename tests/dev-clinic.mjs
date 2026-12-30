// A whole clinic backend on this machine for trying the app and for browser tests: stand-in sign-in, a small Postgres, three people. Nothing is kept.
//   node tests/dev-clinic.mjs        then start the app with the settings it prints
import { localDb } from "./local-db.mjs";
import { mockAuth } from "./mock-auth.mjs";

export const CLINIC = "a0000000-0000-4000-8000-000000000001", PASSWORD = "correct horse";
export async function devClinic({ authPort = 4020, dbPort = 5499 } = {}) {
  let db;
  const auth = await mockAuth(authPort, async (id) => { await db.exec(`insert into auth.users values ('${id}') on conflict do nothing`); });
  const started = await localDb(dbPort, `insert into public.clinics (id, name) values ('${CLINIC}', 'Test Clinic');`); db = started.db;
  const people = {};
  for (const [key, role, name] of [["owner", "owner", "Dr. Owner"], ["doctor", "doctor", "Dr. Mehta"], ["assistant", "assistant", "Front Desk"]]) {
    const id = auth.add(`${key}@clinic.test`, PASSWORD); people[key] = { id, email: `${key}@clinic.test`, password: PASSWORD };
    await db.exec(`insert into auth.users values ('${id}') on conflict do nothing; insert into public.staff (user_id, clinic_id, role, name) values ('${id}', '${CLINIC}', '${role}', '${name}');`);
  }
  return { auth, db, people, env: { PARCHI_MODE: "clinic", SUPABASE_URL: auth.url, SUPABASE_PUBLISHABLE_KEY: "test-publishable", SUPABASE_SECRET_KEY: "test-secret", DATABASE_URL: `postgres://postgres@127.0.0.1:${dbPort}/postgres` }, stop: async () => { await started.stop(); await auth.stop(); } };
}
if (process.argv[1]?.endsWith("dev-clinic.mjs")) {
  const c = await devClinic();
  console.log("Clinic backend is up. Start the app with:\n");
  console.log(Object.entries(c.env).map(([k, v]) => `${k}=${v}`).join(" ") + " GEMINI_API_KEY=test GEMINI_BASE_URL=http://127.0.0.1:4010 npx next dev -p 3100\n");
  console.log("People (password for all: " + PASSWORD + "):", Object.values(c.people).map((p) => p.email).join(", "));
}
