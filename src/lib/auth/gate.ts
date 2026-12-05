/**
 * The paid-only gate: one decision per request from the session cookie.
 *   paid        -> let the request through
 *   signed-out  -> Booktol sign-in (pages) / 401 (API)
 *   unpaid      -> calm upgrade screen (pages) / 403 (API)
 *   unavailable -> calm "try again" screen (pages) / 503 (API). Never fails open.
 */
import { createHash } from "node:crypto";
import type { JWTVerifyGetKey } from "jose";
import { authConfig, type AuthConfig } from "./config";
import { checkPaidAccessDetailed, type AccessOptions } from "./access";
import { verifyIdToken, type BooktolUser } from "./token";

export type Decision = { kind: "paid"; user: BooktolUser } | { kind: "signed-out" } | { kind: "unpaid"; user: BooktolUser } | { kind: "unavailable" };

export interface GateDeps {
  cfg: AuthConfig | null;
  keys?: JWTVerifyGetKey;
  access?: AccessOptions;
  now?: () => number;
}

// Short-lived memory of answers so each page view doesn't call booktol.com. Keyed by a hash of the
// token (never the token itself). Paid answers are kept 60 s, unpaid 20 s; "unavailable" is never kept.
const PAID_MS = 60_000;
const UNPAID_MS = 20_000;
const MAX_ENTRIES = 5000;
const memo = new Map<string, { d: Decision; until: number }>();
export const clearGateCache = () => memo.clear();

const tokenKey = (t: string) => createHash("sha256").update(t).digest("base64url");

/**
 * `recheck` is the value of the short-lived recheck cookie set by /auth/recheck ("I already have a plan").
 * It is part of the memo key, so a recheck always asks booktol.com again instead of reusing an answer.
 */
export async function decide(token: string | undefined, deps: GateDeps = { cfg: authConfig() }, recheck = ""): Promise<Decision> {
  const cfg = deps.cfg;
  if (!cfg) return { kind: "unavailable" }; // misconfigured: closed, quietly
  const t = String(token ?? "").trim();
  if (!t) return { kind: "signed-out" };
  const now = (deps.now ?? Date.now)();
  const key = tokenKey(recheck ? `${t}\u0000${recheck}` : t);
  const hit = memo.get(key);
  if (hit && hit.until > now) return hit.d; // `until` never passes the token expiry

  const v = await verifyIdToken(t, cfg, deps.keys);
  if (!v.ok) return v.reason === "invalid" ? { kind: "signed-out" } : { kind: "unavailable" };
  const { result: r, trialing } = await checkPaidAccessDetailed(cfg.accessUrl, t, v.user.sub, deps.access);
  const d: Decision = r === "paid" ? { kind: "paid", user: trialing ? { ...v.user, trial: true } : v.user } : r === "unpaid" ? { kind: "unpaid", user: v.user } : r === "signed-out" ? { kind: "signed-out" } : { kind: "unavailable" };
  if (d.kind === "paid" || d.kind === "unpaid") {
    if (memo.size >= MAX_ENTRIES) memo.delete(memo.keys().next().value as string);
    memo.set(key, { d, until: Math.min(now + (d.kind === "paid" ? PAID_MS : UNPAID_MS), v.user.exp * 1000) });
  }
  return d;
}

/** Calm, user-facing words for API callers. No raw errors, no internals. */
export const API_MESSAGES = {
  "signed-out": { status: 401, code: "signed-out", error: "Please sign in to Booktol to use the creator tools." },
  unpaid: { status: 403, code: "plan-required", error: "The creator tools are part of a Booktol plan." },
  unavailable: { status: 503, code: "check-unavailable", error: "We couldn't confirm your Booktol plan just now. Please try again in a moment." },
} as const;

export function apiDenied(kind: "signed-out" | "unpaid" | "unavailable"): Response {
  const m = API_MESSAGES[kind];
  const headers: Record<string, string> = { "Cache-Control": "private, no-store" };
  if (kind === "unavailable") headers["Retry-After"] = "5";
  return Response.json({ error: m.error, code: m.code }, { status: m.status, headers });
}
