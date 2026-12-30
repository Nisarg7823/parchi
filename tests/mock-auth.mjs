// A stand-in for Supabase sign-in. It answers the few addresses the app uses and signs its tokens with a key made here, which it publishes the way Supabase does.
// No door is added to the real sign-in code: the app talks to this exactly as it would to Supabase.
import { createServer } from "node:http";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";

const b64 = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
export async function mockAuth(port = 0, onCreate = async (_id) => {}) {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const kid = "test-key-1", jwk = { ...publicKey.export({ format: "jwk" }), kid, alg: "ES256", use: "sig", key_ops: ["verify"] };
  const users = new Map(); // id -> { id, email, password, meta }
  const refresh = new Map(); // refresh token -> user id
  const view = (u) => ({ id: u.id, aud: "authenticated", role: "authenticated", email: u.email, email_confirmed_at: "2027-01-01T00:00:00Z", app_metadata: { provider: "email", providers: ["email"] }, user_metadata: u.meta, created_at: "2027-01-01T00:00:00Z", updated_at: new Date().toISOString() });
  const token = (u) => {
    const now = Math.floor(Date.now() / 1000), head = b64({ alg: "ES256", typ: "JWT", kid }), body = b64({ iss: "mock", aud: "authenticated", sub: u.id, role: "authenticated", email: u.email, exp: now + 3600, iat: now, session_id: randomUUID(), aal: "aal1", amr: [{ method: "password", timestamp: now }], app_metadata: { provider: "email" }, user_metadata: u.meta, is_anonymous: false });
    return `${head}.${body}.${sign("sha256", Buffer.from(`${head}.${body}`), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
  };
  const session = (u) => { const r = randomUUID(); refresh.set(r, u.id); return { access_token: token(u), token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: r, user: view(u) }; };
  const whoIs = (req) => { const t = (req.headers.authorization || "").replace(/^Bearer /, ""); try { const id = JSON.parse(Buffer.from(t.split(".")[1], "base64url")).sub; return users.get(id) || null; } catch { return null; } };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x"), chunks = []; for await (const c of req) chunks.push(c);
    let body = {}; try { body = JSON.parse(Buffer.concat(chunks).toString() || "{}"); } catch { /* no body */ }
    const send = (code, o) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
    const p = url.pathname.replace(/^\/auth\/v1/, "");
    if (p === "/.well-known/jwks.json") return send(200, { keys: [jwk] });
    if (p === "/token" && url.searchParams.get("grant_type") === "password") {
      const u = [...users.values()].find((x) => x.email === String(body.email).toLowerCase());
      return u && u.password === body.password ? send(200, session(u)) : send(400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
    }
    if (p === "/token" && url.searchParams.get("grant_type") === "refresh_token") { const u = users.get(refresh.get(body.refresh_token)); return u ? send(200, session(u)) : send(400, { error_code: "refresh_token_not_found", msg: "no" }); }
    if (p === "/user" && req.method === "GET") { const u = whoIs(req); return u ? send(200, view(u)) : send(401, { msg: "no" }); }
    if (p === "/user" && req.method === "PUT") { const u = whoIs(req); if (!u) return send(401, { msg: "no" }); if (body.password) u.password = body.password; if (body.data) u.meta = { ...u.meta, ...body.data }; return send(200, view(u)); }
    if (p === "/logout") return send(204, {});
    if (p === "/admin/users" && req.method === "POST") {
      const email = String(body.email).toLowerCase(); if ([...users.values()].some((x) => x.email === email)) return send(422, { error_code: "email_exists", msg: "exists" });
      const u = { id: randomUUID(), email, password: body.password, meta: body.user_metadata || {} }; users.set(u.id, u); await onCreate(u.id); return send(200, view(u));
    }
    const m = p.match(/^\/admin\/users\/([0-9a-f-]{36})$/);
    if (m && req.method === "PUT") { const u = users.get(m[1]); if (!u) return send(404, { msg: "no" }); if (body.password) u.password = body.password; if (body.user_metadata) u.meta = { ...u.meta, ...body.user_metadata }; return send(200, view(u)); }
    if (m && req.method === "DELETE") { users.delete(m[1]); return send(200, {}); }
    send(404, { msg: `mock-auth does not answer ${req.method} ${p}` });
  });
  await new Promise((ok) => server.listen(port, "127.0.0.1", ok));
  return {
    url: `http://127.0.0.1:${server.address().port}`, users,
    add: (email, password, meta = {}) => { const u = { id: randomUUID(), email: email.toLowerCase(), password, meta }; users.set(u.id, u); return u.id; },
    stop: () => new Promise((ok) => server.close(ok)),
  };
}
if (process.argv[1]?.endsWith("mock-auth.mjs")) { const m = await mockAuth(Number(process.env.PORT) || 4020); console.log(`sign-in stand-in on ${m.url}`); }
