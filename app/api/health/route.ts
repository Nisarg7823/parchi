import pkg from "@/package.json";
export const dynamic = "force-dynamic";
export const GET = () => Response.json({ write: !!(process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY), listen: !!(process.env.SARVAM_API_KEY || process.env.GEMINI_API_KEY), sarvam: !!process.env.SARVAM_API_KEY, version: pkg.version });
