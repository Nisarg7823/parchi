import pkg from "@/package.json";
import { asServer } from "@/lib/server/db";
import { clinicMode, missing, SETTINGS } from "@/lib/server/mode";
export const dynamic = "force-dynamic";
// Yes or no for each setting, never a value. ?deep=1 also asks the database: for an outside monitor, which gets a 503 when the answer is no.
export async function GET(req: Request) {
  const clinic = clinicMode(), deep = new URL(req.url).searchParams.get("deep") === "1";
  let db: boolean | undefined;
  if (deep && clinic && !missing().length) db = await Promise.race([asServer((run) => run("select 1")).then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 5000))]).catch(() => false);
  const body = {
    write: !!(process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY), listen: !!(process.env.SARVAM_API_KEY || process.env.GEMINI_API_KEY), sarvam: !!process.env.SARVAM_API_KEY, version: pkg.version,
    mode: clinic ? "clinic" : "demo",
    ...(clinic ? { settings: Object.fromEntries(SETTINGS.map((k) => [k, !!process.env[k]])) } : {}),
    ...(db === undefined ? {} : { db }),
  };
  return Response.json(body, { status: db === false || (clinic && deep && missing().length) ? 503 : 200 });
}
