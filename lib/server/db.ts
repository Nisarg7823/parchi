import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { report, whereAmI } from "../report";
import { Pool, type PoolClient, type QueryResultRow } from "pg";

// The only door to the database. There is no plain "query" on purpose: every call runs either as one signed-in person,
// so the database's own rules apply, or as the server, for the few jobs that nobody may do from a browser.
let pool: Pool | null = null;
function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("no_database");
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  return (pool ||= new Pool({ connectionString: url, max: local ? 1 : 3, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 8_000, ssl: local ? false : { ca: readFileSync(join(process.cwd(), "supabase/ca.crt"), "utf8") } }));
}
export type Run = <T extends QueryResultRow>(sql: string, args?: unknown[]) => Promise<T[]>;
async function inside<R>(role: "authenticated" | "service_role", user: string, work: (run: Run) => Promise<R>): Promise<R> {
  let c: PoolClient;
  try { c = await connect().connect(); } catch (e) { void report({ code: "db_unreachable", ...whereAmI() }); throw e; } // only the fact that it failed is reported, never the error's words
  let broken: Error | undefined;
  try {
    await c.query("begin");
    await c.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)", [user, JSON.stringify(user ? { sub: user, role } : { role })]);
    await c.query(`set local role ${role}`); // "local": both end with this transaction, so they can't leak to the next person
    const out = await work(async (sql, args = []) => (await c.query(sql, args)).rows as never);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback").catch((x) => { broken = x; });
    throw e;
  } finally { c.release(broken); }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Work as one signed-in person. Take the id from the verified session, never from the request. */
export function asPerson<R>(user: string, work: (run: Run) => Promise<R>): Promise<R> {
  if (!UUID.test(user)) return Promise.reject(new Error("signed_out"));
  return inside("authenticated", user, work);
}
/** Spending, sign-in limits and staff accounts. Check the person's role first. */
export const asServer = <R>(work: (run: Run) => Promise<R>): Promise<R> => inside("service_role", "", work);
export const closeDb = async () => { await pool?.end(); pool = null; };
