import { fail } from "@/lib/llm";
import { asPerson } from "@/lib/server/db";
import { report, whereAmI } from "@/lib/report";
import { gate } from "@/lib/server/gate";
export const dynamic = "force-dynamic";

type Row = { rev: number; data: { id: string }; updated_at: string; approved_at: string | null };
const PAGE = 50, ID = /^[\w-]{1,64}$/;
const like = (s: string) => s.replace(/[\\%_]/g, "\\$&");

/**
 * ?id=x          one visit
 * ?have=a,b,c    which of these ids the server has (up to 100)
 * ?q=&page=0     search by name or phone, newest first, 50 a page
 */
export async function GET(req: Request) {
  const g = await gate(req); if (g instanceof Response) return g;
  const u = new URL(req.url), me = g.me!.id;
  try {
    const id = u.searchParams.get("id");
    if (id !== null) {
      if (!ID.test(id)) return fail(400, "invalid");
      const [r] = await asPerson(me, (run) => run<Row>("select rev, data, updated_at, approved_at from public.visits where id = $1", [id]));
      return r ? Response.json({ rev: r.rev, visit: r.data, updatedAt: r.updated_at }) : fail(404, "not_found");
    }
    const have = u.searchParams.get("have");
    if (have !== null) {
      const ids = have.split(",").filter((x) => ID.test(x)).slice(0, 100);
      const rows = await asPerson(me, (run) => run<{ id: string }>("select id from public.visits where id = any ($1::text[])", [ids]));
      return Response.json({ have: rows.map((r) => r.id) });
    }
    const q = (u.searchParams.get("q") || "").trim().slice(0, 60), page = Math.max(0, Math.min(1000, Number(u.searchParams.get("page")) || 0));
    const rows = await asPerson(me, (run) => run<Row>(
      `select rev, data, updated_at, approved_at from public.visits
       where ($1 = '' or patient_name ilike $2 or phone like $2) order by visit_at desc, id limit ${PAGE + 1} offset $3`, [q, `%${like(q)}%`, page * PAGE]));
    return Response.json({ visits: rows.slice(0, PAGE).map((r) => ({ rev: r.rev, visit: r.data })), more: rows.length > PAGE });
  } catch { return fail(503, "database"); }
}

/** { visit, seen }: `seen` is the rev this device last knew (0 for a new visit). Sending the same save twice is safe. */
export async function POST(req: Request) {
  const g = await gate(req); if (g instanceof Response) return g;
  const text = await req.text();
  if (text.length > 1_000_000) return fail(413, "size");
  let b: { visit?: { id?: unknown; at?: unknown }; seen?: unknown };
  try { b = JSON.parse(text); } catch { return fail(400, "invalid"); }
  const v = b.visit, seen = Number(b.seen);
  if (!v || typeof v.id !== "string" || !ID.test(v.id) || typeof v.at !== "string" || isNaN(Date.parse(v.at)) || !Number.isInteger(seen) || seen < 0) return fail(400, "invalid");
  const me = g.me!.id;
  try {
    const [r] = await asPerson(me, (run) => run<{ save_visit: number | null }>("select public.save_visit($1::jsonb, $2::int)", [JSON.stringify(v), seen]));
    if (r?.save_visit == null) return fail(403, "not_yours"); // someone else's visit: the database changed nothing
    return Response.json({ rev: r.save_visit });
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (/changed_elsewhere|approved_is_frozen/.test(m)) {
      const [t] = await asPerson(me, (run) => run<Row>("select rev, data, updated_at, approved_at from public.visits where id = $1", [v.id as string])).catch(() => []);
      return Response.json({ error: /frozen/.test(m) ? "approved_is_frozen" : "changed_elsewhere", theirs: t ? { rev: t.rev, visit: t.data, updatedAt: t.updated_at } : null }, { status: 409 });
    }
    const code = (e as { code?: string }).code || "", refused = /^(22|23)/.test(code) || code === "42501" || /row-level|permission denied/.test(m); // data the server won't take, not a database that is down
    if (refused) void report({ code: "save_refused", route: "visits", ...whereAmI() }); // a reason we don't know about: someone should look
    return fail(refused ? 400 : 503, refused ? "refused" : "database");
  }
}
