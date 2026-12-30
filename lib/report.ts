// One short message to a Discord or Slack address when something breaks. No outside error service, because those gather far too much by default.
//
// Allow-list only. Whatever is passed in, only these fields can leave, each checked against a strict pattern:
//   our error code, route, service, model, status, milliseconds, app version, browser family, and a file and line from our own code.
// Never an error's message (it can quote what a patient said), a URL with a query, a visit id or a user id.
import pkg from "../package.json";

export type Alert = { code: string; route?: string; service?: string; model?: string; status?: number; ms?: number; browser?: string; file?: string; line?: number };
const WORD = (max: number) => new RegExp(`^[a-z0-9_]{1,${max}}$`);
const RULES: Record<string, (v: unknown) => string | number | undefined> = {
  code: (v) => (typeof v === "string" && WORD(40).test(v) ? v : undefined),
  route: (v) => (typeof v === "string" && /^[a-z0-9/_-]{1,30}$/.test(v) ? v : undefined),
  service: (v) => (typeof v === "string" && /^[a-z0-9_-]{1,20}$/.test(v) ? v : undefined),
  model: (v) => (typeof v === "string" && /^[A-Za-z0-9._:/-]{1,50}$/.test(v) ? v : undefined),
  status: (v) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 599 ? (v as number) : undefined),
  ms: (v) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 600_000 ? (v as number) : undefined),
  browser: (v) => (typeof v === "string" && ["Chrome", "Safari", "Firefox", "Edge", "Other"].includes(v) ? v : undefined),
  // a path inside our own build or source, no host, no query, no colon
  file: (v) => (typeof v === "string" && /^(?:_next\/static|\.next\/server|lib|app|components)\/[\w./@[\]-]{1,120}$/.test(v) && !v.includes("..") ? v : undefined),
  line: (v) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 10_000_000 ? (v as number) : undefined),
};
/** Keep only the allowed, well-formed fields. Returns null if there is no usable code. */
export function clean(input: unknown): Alert | null {
  if (!input || typeof input !== "object") return null;
  const out: Record<string, string | number> = {};
  for (const [k, rule] of Object.entries(RULES)) { const v = rule((input as Record<string, unknown>)[k]); if (v !== undefined) out[k] = v; }
  return typeof out.code === "string" ? (out as Alert) : null;
}
export const browserFamily = (ua: string) => (/Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Other");
/** "lib/llm.ts" and a line, from the first stack frame in our own code that isn't this file. */
export function whereAmI(): { file?: string; line?: number } {
  for (const l of (new Error().stack || "").split("\n").slice(1)) {
    const m = l.match(/(?:^|[\s(/])((?:_next\/static|\.next\/server|lib|app|components)\/[\w./@[\]-]+?):(\d+)(?::\d+)?\)?$/);
    if (m && !m[1].endsWith("report.ts") && !m[1].includes("node_modules")) return { file: m[1], line: Number(m[2]) };
  }
  return {};
}

const WINDOW = 15 * 60_000;
const groups = new Map<string, { at: number; hidden: number }>();
export const __reset = () => groups.clear();
const text = (a: Alert, n: number) => `Parchi ${pkg.version}: ${a.code}${n > 1 ? ` (${n} times in 15 minutes)` : ""}` + (["route", "service", "model", "status", "ms", "browser"] as const).filter((k) => a[k] !== undefined).map((k) => ` ${k}=${a[k]}`).join("") + (a.file ? ` at ${a.file}${a.line ? ":" + a.line : ""}` : "");

/** One message per code every 15 minutes, with a count of the ones held back. Never throws and never waits long. */
export async function report(input: unknown): Promise<void> {
  try {
    const a = clean(input); const url = process.env.ALERT_WEBHOOK_URL;
    if (!a || !url) return;
    const now = Date.now(), g = groups.get(a.code);
    if (g && now - g.at < WINDOW) { g.hidden++; return; }
    const n = (g?.hidden ?? 0) + 1; groups.set(a.code, { at: now, hidden: 0 });
    const msg = text(a, n);
    await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: msg, text: msg }), signal: AbortSignal.timeout(3000) }).catch(() => {});
  } catch { /* an alert must never break the thing it reports */ }
}
