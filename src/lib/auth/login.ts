/** Starting Booktol sign-in and coming back afterwards (state + return path in a short-lived cookie). */
import { randomBytes, timingSafeEqual } from "node:crypto";
import { HANDOFF_SOURCE, type AuthConfig } from "./config";

export const STATE_MAX_AGE_S = 10 * 60;

/** Only same-site relative paths, never "//host" or "/\host" or auth pages (avoids loops and open redirects). */
export function safeNext(next: string | null | undefined): string {
  const n = String(next ?? "");
  if (!n.startsWith("/") || n.startsWith("//") || n.startsWith("/\\") || n.length > 2000 || /[\u0000-\u001f]/.test(n)) return "/";
  if (n.startsWith("/auth/") || n.startsWith("/api/")) return "/";
  return n;
}

export const newState = () => randomBytes(24).toString("base64url"); // 32 chars, matches booktol.com's state pattern

export function stateCookieValue(state: string, next: string): string {
  return `${state}.${Buffer.from(safeNext(next)).toString("base64url")}`;
}

export function parseStateCookie(value: string | undefined): { state: string; next: string } | null {
  const [state, nextB64] = String(value ?? "").split(".");
  if (!state || !/^[A-Za-z0-9_-]{16,128}$/.test(state)) return null;
  let next = "/";
  try {
    next = safeNext(Buffer.from(nextB64 ?? "", "base64url").toString("utf8"));
  } catch {
    next = "/";
  }
  return { state, next };
}

export function sameState(a: string, b: string): boolean {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

/** booktol.com sign-in URL that hands an ID token back to our /auth/callback with this state. */
export function ssoRedirectUrl(cfg: AuthConfig, state: string): string {
  const back = new URL("/auth/callback", cfg.origin);
  back.searchParams.set("state", state);
  const u = new URL(cfg.ssoUrl);
  u.searchParams.set("returnUrl", back.toString());
  u.searchParams.set("source", HANDOFF_SOURCE);
  return u.toString();
}
