/** Verifies a Booktol (Cognito) ID token: signature, issuer, audience, expiry and token_use=id. */
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { AuthConfig } from "./config";

export interface BooktolUser {
  sub: string;
  email: string;
  /** Seconds since epoch. */
  exp: number;
  /** Set by the paid gate when booktol.com reports a free trial ("trialing"). */
  trial?: boolean;
}

export type TokenResult = { ok: true; user: BooktolUser } | { ok: false; reason: "invalid" | "unavailable" };

/** Errors that mean "this token is not good" (sign in again) rather than "we couldn't check". */
const INVALID_CODES = new Set([
  "ERR_JWT_EXPIRED",
  "ERR_JWT_CLAIM_VALIDATION_FAILED",
  "ERR_JWT_INVALID",
  "ERR_JWS_INVALID",
  "ERR_JWS_SIGNATURE_VERIFICATION_FAILED",
  "ERR_JWKS_NO_MATCHING_KEY",
  "ERR_JWKS_MULTIPLE_MATCHING_KEYS",
  "ERR_JOSE_ALG_NOT_ALLOWED",
  "ERR_JOSE_NOT_SUPPORTED",
]);

const keySets = new Map<string, JWTVerifyGetKey>();
export function remoteKeys(jwksUri: string): JWTVerifyGetKey {
  let ks = keySets.get(jwksUri);
  if (!ks) {
    ks = createRemoteJWKSet(new URL(jwksUri), { timeoutDuration: 2500, cooldownDuration: 30_000, cacheMaxAge: 6 * 60 * 60 * 1000 });
    keySets.set(jwksUri, ks);
  }
  return ks;
}

export const MAX_TOKEN_CHARS = 8192;

export async function verifyIdToken(token: string, cfg: Pick<AuthConfig, "issuer" | "clientId" | "jwksUri">, keys: JWTVerifyGetKey = remoteKeys(cfg.jwksUri)): Promise<TokenResult> {
  const t = String(token ?? "").trim();
  if (!t || t.length > MAX_TOKEN_CHARS || t.split(".").length !== 3) return { ok: false, reason: "invalid" };
  try {
    const { payload } = await jwtVerify(t, keys, { issuer: cfg.issuer, audience: cfg.clientId, algorithms: ["RS256"], clockTolerance: 30 });
    const sub = typeof payload.sub === "string" ? payload.sub.trim() : "";
    if (payload.token_use !== "id" || !sub || typeof payload.exp !== "number") return { ok: false, reason: "invalid" };
    return { ok: true, user: { sub, email: typeof payload.email === "string" ? payload.email : "", exp: payload.exp } };
  } catch (e) {
    const code = (e as { code?: string })?.code ?? "";
    return { ok: false, reason: INVALID_CODES.has(code) ? "invalid" : "unavailable" };
  }
}
