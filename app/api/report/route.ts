import { fail, sameOrigin } from "@/lib/llm";
import { browserFamily, clean, report } from "@/lib/report";

/** The browser reports a crash here. Anything that isn't on the allow-list is dropped, and only a crash can be reported from a browser. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, "origin");
  const text = await req.text();
  if (text.length > 2000) return fail(413, "size");
  let b: unknown; try { b = JSON.parse(text); } catch { return fail(400, "invalid"); }
  const a = clean({ ...(b as object), code: "browser_crash", route: undefined, service: undefined, model: undefined, status: undefined, ms: undefined, browser: browserFamily(req.headers.get("user-agent") || "") });
  if (!a) return fail(400, "invalid");
  void report(a);
  return Response.json({ ok: true });
}
