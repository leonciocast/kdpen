/** Shared NextResponse builders for the proxy and the /auth routes. */
import { NextResponse, type NextRequest } from "next/server";
import { STATE_MAX_AGE_S, newState, safeNext, ssoRedirectUrl, stateCookieValue } from "./login";
import { stateCookieName, type AuthConfig } from "./config";

export const NO_STORE = "private, no-store";

/** Send the visitor to Booktol sign-in; they come back to `next` afterwards. */
export function startLogin(cfg: AuthConfig, next: string): NextResponse {
  const state = newState();
  const res = NextResponse.redirect(ssoRedirectUrl(cfg, state), 303);
  res.cookies.set(stateCookieName(cfg), stateCookieValue(state, safeNext(next)), {
    httpOnly: true,
    secure: cfg.secureCookies,
    sameSite: "lax",
    path: "/",
    maxAge: STATE_MAX_AGE_S,
  });
  res.headers.set("Cache-Control", NO_STORE);
  return res;
}

/** Show one of the calm gate screens at the URL the visitor asked for. */
export function gateScreen(req: NextRequest, screen: "/upgrade" | "/unavailable", status: number): NextResponse {
  const url = req.nextUrl.clone();
  url.pathname = screen;
  url.search = "";
  const res = NextResponse.rewrite(url, { status });
  res.headers.set("Cache-Control", NO_STORE);
  return res;
}
