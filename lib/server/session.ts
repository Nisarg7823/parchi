import "server-only";
import { createClient } from "@supabase/supabase-js";
import { createServerClient, parseCookieHeader, serializeCookieHeader } from "@supabase/ssr";
import { asPerson } from "./db";
import { fail } from "../llm";
import { isShared } from "./mode";

export type Role = "owner" | "doctor" | "assistant";
export type Me = { id: string; clinic: string; role: Role; name: string; mustChange: boolean; shared?: boolean };

const local = (req: Request) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.get("x-forwarded-host") || req.headers.get("host") || "");

/** Supabase checks passwords and holds the database, nothing more. Its cookies are kept on the server side: the browser never reads them. */
export function authClient(req: Request) {
  const out: { name: string; value: string; options: Record<string, unknown> }[] = [];
  const secure = !local(req);
  const client = createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    cookieOptions: { httpOnly: true, secure, sameSite: "lax", path: "/" },
    cookies: {
      getAll: () => parseCookieHeader(req.headers.get("cookie") || "").map((c) => ({ name: c.name, value: c.value ?? "" })),
      setAll: (list) => { out.push(...list.map((c) => ({ name: c.name, value: c.value, options: c.options as Record<string, unknown> }))); },
    },
  });
  /** Put any cookies the client wanted to write onto the answer. */
  const apply = <R extends Response>(res: R): R => {
    for (const c of out) res.headers.append("set-cookie", serializeCookieHeader(c.name, c.value, { ...c.options, httpOnly: true, secure, sameSite: "lax", path: "/" }));
    if (out.length) res.headers.set("cache-control", "private, no-store");
    return res;
  };
  return { client, apply };
}

/** The server's own key, for creating people and resetting passwords. Never sent to a browser. */
export const adminClient = () => createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });

/** Who is asking: the person from the signed cookie, then their row in the staff table. A removed person has no row, so they are out at once. */
export async function whoAmI(req: Request): Promise<Me | Response> {
  const { client } = authClient(req);
  const { data } = await client.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return fail(401, "signed_out");
  let row: { clinic_id: string; role: Role; name: string } | undefined;
  try {
    row = (await asPerson(claims.sub, (run) => run<{ clinic_id: string; role: Role; name: string }>("select clinic_id, role, name from public.staff where user_id = auth.uid() and active")))[0];
  } catch { return fail(503, "database"); }
  if (!row) return fail(401, "signed_out");
  const meta = (claims as { user_metadata?: { must_change?: boolean } }).user_metadata;
  return { id: claims.sub, clinic: row.clinic_id, role: row.role, name: row.name, mustChange: meta?.must_change === true, ...(isShared(claims.email) ? { shared: true } : {}) };
}
