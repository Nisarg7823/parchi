import type { NextConfig } from "next";

const config: NextConfig = {
  // The database certificate has to travel with every server function that talks to the database.
  outputFileTracingIncludes: { "/api/**": ["./supabase/ca.crt"] },
  async headers() {
    return [{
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
