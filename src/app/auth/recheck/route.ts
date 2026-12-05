import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { authConfig, recheckCookieName } from "@/lib/auth/config";
import { safeNext } from "@/lib/auth/login";

export const dynamic = "force-dynamic";

/**
 * "I already have a plan": go back to the page with a fresh recheck cookie, so the gate asks
 * booktol.com again instead of reusing the answer it remembered a moment ago.
 */
export function GET(req: NextRequest) {
  const cfg = authConfig();
  const next = safeNext(req.nextUrl.searchParams.get("next"));
  const res = NextResponse.redirect(new URL(next, cfg?.origin ?? req.url), 303);
  if (cfg) res.cookies.set(recheckCookieName(cfg), randomBytes(12).toString("base64url"), { httpOnly: true, secure: cfg.secureCookies, sameSite: "lax", path: "/", maxAge: 300 });
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}
