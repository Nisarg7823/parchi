import type { NextConfig } from "next";

// A new build gets a new worker address, so browsers notice the change. Vercel gives the commit; elsewhere it is the build time.
const build = (process.env.VERCEL_GIT_COMMIT_SHA || "").slice(0, 8) || String(Date.now());
const config: NextConfig = {
  env: { NEXT_PUBLIC_BUILD: build },
  // The database certificate has to travel with every server function that talks to the database.
  outputFileTracingIncludes: { "/api/**": ["./supabase/ca.crt"], "/api/medicines": ["./public/medicines.json"] },
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Content-Type", value: "text/javascript; charset=utf-8" }] }, {
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Permissions-Policy", value: "microphone=(self), camera=(self)" },
      ],
    }];
  },
};
export default config;
