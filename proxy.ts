import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { clinicMode, missing } from "@/lib/server/mode";

// Only keeps the sign-in cookie fresh. It never redirects: the page has to open with no internet, and holds no patient data by itself.
export async function proxy(req: NextRequest) {
  const res = NextResponse.next({ request: req });
  if (!clinicMode() || missing().length) return res;
  const secure = !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.get("host") || "");
  const supabase = createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    cookieOptions: { httpOnly: true, secure, sameSite: "lax", path: "/" },
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list, headers) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, { ...options, httpOnly: true, secure, sameSite: "lax", path: "/" }));
        Object.entries(headers).forEach(([k, v]) => res.headers.set(k, v));
      },
    },
  });
  await supabase.auth.getClaims().catch(() => {});
  return res;
}
export const config = { matcher: ["/((?!_next/static|_next/image|icon.svg|favicon.ico|.*\\.(?:png|jpg|svg|json|js|woff2?)$).*)"] };
