/**
 * Booktol sign-in + paid-plan gate: configuration from the environment (names only, see .env.example).
 * Every creator tool is for paying Booktol users. If anything here is missing or unsafe the gate
 * fails closed (the calm "we're checking your plan" screen), never open.
 */

export interface AuthConfig {
  /** Token issuer: the Booktol Cognito user pool. */
  issuer: string;
  jwksUri: string;
  /** Cognito app client the Booktol ID token was issued for (the `aud` claim). */
  clientId: string;
  /** Booktol's subject-bound paid-access check (GET with the ID token as Bearer). */
  accessUrl: string;
  /** Booktol sign-in handoff page on booktol.com (silent when already signed in). */
  ssoUrl: string;
  pricingUrl: string;
  /** This site's public origin, e.g. https://puzzles.booktol.com */
  origin: string;
  secureCookies: boolean;
}

export const DEFAULTS = {
  accessUrl: "https://booktol.com/api/subscription/keywords-access",
  ssoUrl: "https://booktol.com/auth/puzzles-sso",
  pricingUrl: "https://booktol.com/frontend-pages/pricing",
  origin: "https://puzzles.booktol.com",
} as const;

/** Source name booktol.com uses to recognise this site's sign-in handoff. */
export const HANDOFF_SOURCE = "booktol-puzzles";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** https only; plain http is accepted for loopback hosts so tests can run a local mock. */
export function safeUrl(value: string | undefined): URL | null {
  try {
    const u = new URL(String(value ?? "").trim());
    if (u.username || u.password) return null;
    if (u.protocol === "https:") return u;
    if (u.protocol === "http:" && LOOPBACK.has(u.hostname)) return u;
    return null;
  } catch {
    return null;
  }
}

const POOL_ID = /^([a-z]{2}(?:-[a-z]+)+-\d)_[A-Za-z0-9]+$/;

let cached: { key: string; cfg: AuthConfig | null } | null = null;

export function authConfig(env: Record<string, string | undefined> = process.env): AuthConfig | null {
  const key = [env.COGNITO_USER_POOL_ID, env.COGNITO_CLIENT_ID, env.BOOKTOL_AUTH_ISSUER, env.BOOKTOL_ACCESS_URL, env.BOOKTOL_SSO_URL, env.BOOKTOL_PRICING_URL, env.PUZZLES_ORIGIN].join("\u0001");
  if (cached?.key === key) return cached.cfg;
  const cfg = build(env);
  cached = { key, cfg };
  return cfg;
}

function build(env: Record<string, string | undefined>): AuthConfig | null {
  const clientId = String(env.COGNITO_CLIENT_ID ?? "").trim();
  if (!clientId) return null;
  let issuer: URL | null;
  if (String(env.BOOKTOL_AUTH_ISSUER ?? "").trim()) {
    issuer = safeUrl(env.BOOKTOL_AUTH_ISSUER);
  } else {
    const pool = String(env.COGNITO_USER_POOL_ID ?? "").trim();
    const m = POOL_ID.exec(pool);
    issuer = m ? new URL(`https://cognito-idp.${m[1]}.amazonaws.com/${pool}`) : null;
  }
  const access = safeUrl(env.BOOKTOL_ACCESS_URL || DEFAULTS.accessUrl);
  const sso = safeUrl(env.BOOKTOL_SSO_URL || DEFAULTS.ssoUrl);
  const pricing = safeUrl(env.BOOKTOL_PRICING_URL || DEFAULTS.pricingUrl);
  const origin = safeUrl(env.PUZZLES_ORIGIN || DEFAULTS.origin);
  if (!issuer || !access || !sso || !pricing || !origin) return null;
  const iss = issuer.toString().replace(/\/$/, "");
  return {
    issuer: iss,
    jwksUri: `${iss}/.well-known/jwks.json`,
    clientId,
    accessUrl: access.toString(),
    ssoUrl: sso.toString(),
    pricingUrl: pricing.toString(),
    origin: origin.origin,
    secureCookies: origin.protocol === "https:",
  };
}

/** Pricing link for the upgrade screen, even when the rest of the config is missing. */
export function pricingUrl(env: Record<string, string | undefined> = process.env): string {
  return (safeUrl(env.BOOKTOL_PRICING_URL) ?? new URL(DEFAULTS.pricingUrl)).toString();
}

/** `__Host-` cookies need https; local http testing uses plain names. */
export const sessionCookieName = (cfg: Pick<AuthConfig, "secureCookies">) => (cfg.secureCookies ? "__Host-pz_session" : "pz_session");
export const stateCookieName = (cfg: Pick<AuthConfig, "secureCookies">) => (cfg.secureCookies ? "__Host-pz_state" : "pz_state");
export const recheckCookieName = (cfg: Pick<AuthConfig, "secureCookies">) => (cfg.secureCookies ? "__Host-pz_recheck" : "pz_recheck");
