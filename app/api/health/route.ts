import pkg from "@/package.json";
import { clinicMode, SETTINGS } from "@/lib/server/mode";
export const dynamic = "force-dynamic";
// Yes or no for each setting, never a value.
export const GET = () => Response.json({
  write: !!(process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY), listen: !!(process.env.SARVAM_API_KEY || process.env.GEMINI_API_KEY), sarvam: !!process.env.SARVAM_API_KEY, version: pkg.version,
  mode: clinicMode() ? "clinic" : "demo",
  ...(clinicMode() ? { settings: Object.fromEntries(SETTINGS.map((k) => [k, !!process.env[k]])) } : {}),
});
