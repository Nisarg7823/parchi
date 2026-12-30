// A small Postgres for tests, with the pieces of Supabase the database file expects. Nothing is kept.
//   node tests/local-db.mjs      then use DATABASE_URL=postgres://postgres@localhost:5499/postgres
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
export const BASE = `create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;`;
export async function localDb(port = 5499, seed = "") {
  const db = new PGlite();
  await db.exec(BASE); await db.exec(readFileSync(new URL("../supabase/migrations/001_clinic.sql", import.meta.url), "utf8")); if (seed) await db.exec(seed);
  const server = new PGLiteSocketServer({ db, port, host: "127.0.0.1" }); await server.start();
  return { db, stop: async () => { await server.stop(); await db.close(); } };
}
if (process.argv[1]?.endsWith("local-db.mjs")) { await localDb(5499, process.env.SEED ? readFileSync(process.env.SEED, "utf8") : ""); console.log("database on 5499"); }
