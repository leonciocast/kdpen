import { NextResponse, type NextRequest } from "next/server";
import { authConfig, sessionCookieName, stateCookieName } from "@/lib/auth/config";
import { parseStateCookie, sameState } from "@/lib/auth/login";
import { MAX_TOKEN_CHARS, verifyIdToken } from "@/lib/auth/token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };
const calm = (status: number, code: string) =>
  NextResponse.json({ code, error: status === 503 ? "We couldn't finish signing you in just now. Please try again." : "That sign-in link has expired. Please sign in again." }, { status, headers: NO_STORE });

/**
 * The callback page posts the Booktol ID token it got from booktol.com (in the URL fragment) plus the
 * state we sent. We check the state, verify the token, and keep it in an HttpOnly cookie for this site.
 */
export async function POST(req: NextRequest) {
  const cfg = authConfig();
  if (!cfg) return calm(503, "check-unavailable");
  if (req.headers.get("origin") !== cfg.origin) return calm(403, "bad-origin");
  let body: { token?: unknown; state?: unknown };
  try {
    const text = await req.text();
    if (text.length > MAX_TOKEN_CHARS + 512) return calm(400, "bad-request");
    body = JSON.parse(text);
  } catch {
    return calm(400, "bad-request");
  }
  const saved = parseStateCookie(req.cookies.get(stateCookieName(cfg))?.value);
  if (!saved || typeof body.state !== "string" || !sameState(saved.state, body.state)) return calm(400, "bad-state");
  if (typeof body.token !== "string") return calm(400, "bad-request");

  const v = await verifyIdToken(body.token, cfg);
  if (!v.ok) return v.reason === "invalid" ? calm(401, "signed-out") : calm(503, "check-unavailable");

  const maxAge = Math.max(0, Math.floor(v.user.exp - Date.now() / 1000));
  const res = NextResponse.json({ next: saved.next }, { headers: NO_STORE });
  res.cookies.set(sessionCookieName(cfg), body.token.trim(), { httpOnly: true, secure: cfg.secureCookies, sameSite: "lax", path: "/", maxAge });
  res.cookies.set(stateCookieName(cfg), "", { httpOnly: true, secure: cfg.secureCookies, sameSite: "lax", path: "/", maxAge: 0 });
  return res;
}
