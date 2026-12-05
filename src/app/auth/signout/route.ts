import { NextResponse, type NextRequest } from "next/server";
import { authConfig, sessionCookieName, stateCookieName } from "@/lib/auth/config";

export const dynamic = "force-dynamic";

/** Forget this site's session and go back to booktol.com. */
export function GET(req: NextRequest) {
  const cfg = authConfig();
  const res = NextResponse.redirect(cfg ? new URL("/", new URL(cfg.ssoUrl)).toString() : new URL("/", req.url), 303);
  const secure = cfg?.secureCookies ?? true;
  for (const name of [sessionCookieName({ secureCookies: secure }), stateCookieName({ secureCookies: secure })]) {
    res.cookies.set(name, "", { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 0 });
  }
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}
