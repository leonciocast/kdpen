/**
 * Paid-only gate in front of every page and API route (server side).
 * Booktol creator tools are for paying Booktol users only; see docs/booktol-auth.md.
 */
import { NextResponse, type NextRequest } from "next/server";
import { authConfig, recheckCookieName, sessionCookieName } from "@/lib/auth/config";
import { apiDenied, decide } from "@/lib/auth/gate";
import { NO_STORE, gateScreen, startLogin } from "@/lib/auth/responses";

/** Reachable without a plan: the sign-in round trip, the gate screens and the build id. */
const PUBLIC = new Set(["/auth/start", "/auth/recheck", "/auth/callback", "/auth/signout", "/api/auth/session", "/api/version", "/upgrade", "/unavailable"]);

export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (PUBLIC.has(pathname)) return NextResponse.next();
  const api = pathname.startsWith("/api/");
  const cfg = authConfig();
  if (!cfg) return api ? apiDenied("unavailable") : gateScreen(req, "/unavailable", 503);

  const d = await decide(req.cookies.get(sessionCookieName(cfg))?.value, { cfg }, req.cookies.get(recheckCookieName(cfg))?.value ?? "");
  if (d.kind === "paid") {
    const res = NextResponse.next();
    res.headers.set("Cache-Control", NO_STORE);
    return res;
  }
  if (api) return apiDenied(d.kind);
  // In-app data requests (prefetches and client-side page changes) never start a sign-in or get a
  // gate screen of their own: an empty answer makes the router load the page normally, and that
  // full page request gets the sign-in redirect or the calm screen below.
  // (Next hides its own router headers from the proxy, so use the browser's Sec-Fetch-Dest instead.)
  const dest = req.headers.get("sec-fetch-dest");
  if ((dest && dest !== "document" && dest !== "iframe") || req.headers.get("purpose") === "prefetch") {
    return new NextResponse(null, { status: 204, headers: { "Cache-Control": NO_STORE } });
  }
  if (d.kind === "signed-out") return startLogin(cfg, pathname + search);
  return d.kind === "unpaid" ? gateScreen(req, "/upgrade", 403) : gateScreen(req, "/unavailable", 503);
}

export const config = {
  // Everything except build assets and static files the gate screens themselves need.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|favicon.svg|favicon-16x16.png|favicon-32x32.png|apple-touch-icon.png|icon-192.png|icon-512.png|site.webmanifest|pm/|fonts/|assets/|vendor/).*)"],
};
