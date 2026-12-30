// Everything the browser tests need, started together and stopped together: the clinic backend, the AI stand-in, and two copies of the app.
// No real key is passed to any copy: the empty values below also override anything in .env.local.
import { spawn } from "node:child_process";
import { devClinic } from "../dev-clinic.mjs";
import "../mock-ai.mjs"; // listens on 4010

const clinic = await devClinic({ authPort: 4021, dbPort: 5498 });
const noKeys = { GEMINI_API_KEY: "test", GEMINI_BASE_URL: "http://127.0.0.1:4010", GROQ_API_KEY: "", SARVAM_API_KEY: "", ALERT_WEBHOOK_URL: "" };
const start = (port, env) => spawn("node_modules/.bin/next", ["start", "-p", String(port)], { env: { ...process.env, ...noKeys, ...env }, stdio: "inherit" });
const kids = [
  start(3101, clinic.env),
  start(3102, { PARCHI_MODE: "demo", SUPABASE_URL: "", SUPABASE_PUBLISHABLE_KEY: "", SUPABASE_SECRET_KEY: "", DATABASE_URL: "" }),
];
const stop = async () => { kids.forEach((k) => k.kill()); await clinic.stop(); process.exit(0); };
process.on("SIGTERM", stop); process.on("SIGINT", stop);
console.log("browser-test stack up");
