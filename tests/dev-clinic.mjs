// A whole clinic backend on this machine for trying the app and for browser tests: stand-in sign-in, a small Postgres, three people. Nothing is kept.
//   npm run clinic        starts this and the app together, on port 3000
import { spawn } from "node:child_process";
import { connect } from "node:net";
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
  return { auth, db, people, env: { PARCHI_MODE: "clinic", SUPABASE_URL: auth.url, SUPABASE_PUBLISHABLE_KEY: "test-publishable", SUPABASE_SECRET_KEY: "test-secret", DATABASE_URL: `postgres://postgres@127.0.0.1:${dbPort}/postgres`, SIGN_UP: "open", SHOWCASE_DOCTOR: `${people.doctor.email}:${PASSWORD}`, SHOWCASE_ASSISTANT: `${people.assistant.email}:${PASSWORD}` }, stop: async () => { await started.stop(); await auth.stop(); } };
}
// One command for the whole thing. AI and speech use the keys in .env.local, exactly as "npm run dev" does.
if (process.argv[1]?.endsWith("dev-clinic.mjs")) {
  const port = process.env.PORT || "3000";
  const busy = await new Promise((ok) => { const s = connect({ port: Number(port), host: "localhost" }, () => { s.destroy(); ok(true); }); s.on("error", () => ok(false)); });
  if (busy) { console.error(`Something is already running on port ${port}. Stop it first (Ctrl + C in its terminal), then run this again.`); process.exit(1); }
  const c = await devClinic();
  console.log(`\nTest clinic. Open http://localhost:${port} and tap a login button.\nPatients you add here are gone when you stop it.\n`);
  const app = spawn("node_modules/.bin/next", ["dev", "-p", port], { env: { ...process.env, ...c.env }, stdio: "inherit" });
  const stop = async () => { app.kill(); await c.stop().catch(() => {}); process.exit(0); };
  process.on("SIGINT", stop); process.on("SIGTERM", stop); app.on("exit", stop);
}
