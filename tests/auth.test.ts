import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type JWK, type JWTVerifyGetKey } from "jose";
import { NextRequest, type NextResponse } from "next/server";
import { authConfig, pricingUrl, safeUrl, sessionCookieName, stateCookieName, type AuthConfig } from "../src/lib/auth/config";
import { checkPaidAccess } from "../src/lib/auth/access";
import { verifyIdToken } from "../src/lib/auth/token";
import { clearGateCache, decide } from "../src/lib/auth/gate";
import { parseStateCookie, safeNext, sameState, ssoRedirectUrl, stateCookieValue } from "../src/lib/auth/login";

const ISS = "http://127.0.0.1:4555";
const CLIENT = "test-client";
const ENV = { COGNITO_CLIENT_ID: CLIENT, BOOKTOL_AUTH_ISSUER: ISS, BOOKTOL_ACCESS_URL: `${ISS}/access`, BOOKTOL_SSO_URL: `${ISS}/sso`, PUZZLES_ORIGIN: "http://localhost:3100" };
let cfg: AuthConfig;
let privateKey: CryptoKey;
let otherKey: CryptoKey;
let jwk: JWK;
let keys: JWTVerifyGetKey;

async function token(claims: Record<string, unknown> = {}, opts: { key?: CryptoKey; exp?: number | string } = {}) {
  const { sub = "user-paid", token_use = "id", aud = CLIENT, iss = ISS, ...rest } = claims;
  return new SignJWT({ token_use, email: "a@example.com", ...rest })
    .setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setSubject(String(sub))
    .setIssuer(String(iss))
    .setAudience(aud as string)
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? "1h")
    .sign(opts.key ?? privateKey);
}

const json = (body: unknown, status = 200, type = "application/json") => new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": type } });
const access = (sub: string, status: string, active = status === "active" || status === "trialing") => json({ active, status, plan: "monthly", subject: sub });
const noSleep = { sleep: async () => {} };

beforeAll(async () => {
  const kp = await generateKeyPair("RS256", { extractable: true });
  privateKey = kp.privateKey;
  otherKey = (await generateKeyPair("RS256")).privateKey;
  jwk = { ...(await exportJWK(kp.publicKey)), kid: "k1", alg: "RS256", use: "sig" };
  keys = createLocalJWKSet({ keys: [jwk] });
  cfg = authConfig(ENV)!;
});
beforeEach(() => clearGateCache());
afterEach(() => vi.unstubAllGlobals());

describe("config", () => {
  test("fails closed when the app client or pool is missing or unsafe", () => {
    expect(authConfig({})).toBeNull();
    expect(authConfig({ COGNITO_CLIENT_ID: "x" })).toBeNull(); // no pool, no issuer
    expect(authConfig({ COGNITO_CLIENT_ID: "x", COGNITO_USER_POOL_ID: "not-a-pool" })).toBeNull();
    expect(authConfig({ ...ENV, BOOKTOL_ACCESS_URL: "http://evil.example/access" })).toBeNull(); // http only on loopback
    expect(authConfig({ ...ENV, BOOKTOL_AUTH_ISSUER: "http://10.0.0.1" })).toBeNull();
  });
  test("derives the Cognito issuer and uses Booktol defaults", () => {
    const c = authConfig({ COGNITO_CLIENT_ID: "abc", COGNITO_USER_POOL_ID: "us-east-1_AbC123" })!;
    expect(c.issuer).toBe("https://cognito-idp.us-east-1.amazonaws.com/us-east-1_AbC123");
    expect(c.jwksUri).toBe(`${c.issuer}/.well-known/jwks.json`);
    expect(c.accessUrl).toBe("https://booktol.com/api/subscription/keywords-access");
    expect(c.ssoUrl).toBe("https://booktol.com/auth/puzzles-sso");
    expect(c.origin).toBe("https://puzzles.booktol.com");
    expect(c.secureCookies).toBe(true);
    expect(sessionCookieName(c)).toBe("__Host-pz_session");
    expect(stateCookieName(c)).toBe("__Host-pz_state");
    expect(pricingUrl({})).toBe("https://booktol.com/frontend-pages/pricing");
  });
  test("safeUrl rejects credentials and odd schemes", () => {
    expect(safeUrl("https://u:p@booktol.com")).toBeNull();
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("http://localhost:1/x")?.host).toBe("localhost:1");
  });
});

describe("ID token", () => {
  test("accepts a valid Booktol ID token", async () => {
    const r = await verifyIdToken(await token(), cfg, keys);
    expect(r).toMatchObject({ ok: true, user: { sub: "user-paid" } });
  });
  test.each([
    ["expired", { }, { exp: Math.floor(Date.now() / 1000) - 120 }],
    ["wrong audience", { aud: "other-client" }, {}],
    ["wrong issuer", { iss: "http://127.0.0.1:9999" }, {}],
    ["access token instead of ID token", { token_use: "access" }, {}],
  ])("rejects %s as signed out", async (_n, claims, opts) => {
    expect(await verifyIdToken(await token(claims, opts as { exp?: number }), cfg, keys)).toEqual({ ok: false, reason: "invalid" });
  });
  test("rejects a token signed by another key", async () => {
    expect(await verifyIdToken(await token({}, { key: otherKey }), cfg, keys)).toEqual({ ok: false, reason: "invalid" });
  });
  test("rejects garbage and oversized tokens without calling anything", async () => {
    expect(await verifyIdToken("abc", cfg, keys)).toEqual({ ok: false, reason: "invalid" });
    expect(await verifyIdToken("a.b." + "c".repeat(9000), cfg, keys)).toEqual({ ok: false, reason: "invalid" });
  });
  test("an unreachable key server is 'unavailable', not 'signed out'", async () => {
    const down: JWTVerifyGetKey = async () => {
      throw Object.assign(new Error("timeout"), { code: "ERR_JWKS_TIMEOUT" });
    };
    expect(await verifyIdToken(await token(), cfg, down)).toEqual({ ok: false, reason: "unavailable" });
  });
});

describe("paid access check", () => {
  const url = `${ISS}/access`;
  test.each([
    ["active", "paid"],
    ["trialing", "paid"],
    ["canceled", "unpaid"],
    ["past_due", "unpaid"],
    ["none", "unpaid"],
  ])("status %s -> %s", async (status, want) => {
    expect(await checkPaidAccess(url, "t", "s1", { fetchImpl: async () => access("s1", status), ...noSleep })).toBe(want);
  });
  test("active:true with a non-paying status still fails closed", async () => {
    expect(await checkPaidAccess(url, "t", "s1", { fetchImpl: async () => access("s1", "past_due", true), ...noSleep })).toBe("unpaid");
  });
  test("an answer about another subject is never trusted", async () => {
    expect(await checkPaidAccess(url, "t", "s1", { fetchImpl: async () => access("someone-else", "active"), ...noSleep })).toBe("unavailable");
  });
  test("401 means signed out; 403 means no plan", async () => {
    expect(await checkPaidAccess(url, "t", "s1", { fetchImpl: async () => json({}, 401), ...noSleep })).toBe("signed-out");
    expect(await checkPaidAccess(url, "t", "s1", { fetchImpl: async () => json({}, 403), ...noSleep })).toBe("unpaid");
  });
  test("retries quietly through brief outages", async () => {
    let n = 0;
    const fetchImpl = async () => (++n < 3 ? (n === 1 ? Promise.reject(new TypeError("fetch failed")) : json({ error: "x" }, 503)) : access("s1", "active"));
    expect(await checkPaidAccess(url, "t", "s1", { fetchImpl: fetchImpl as typeof fetch, ...noSleep })).toBe("paid");
    expect(n).toBe(3);
  });
  test("never fails open when the service stays down or answers oddly", async () => {
    let n = 0;
    expect(await checkPaidAccess(url, "t", "s1", { fetchImpl: async () => (n++, json({}, 502)), ...noSleep })).toBe("unavailable");
    expect(n).toBe(3);
    expect(await checkPaidAccess(url, "t", "s1", { fetchImpl: async () => json("<html>", 200, "text/html"), ...noSleep })).toBe("unavailable");
    expect(await checkPaidAccess(url, "t", "s1", { fetchImpl: async () => json({ active: "yes", status: "active", subject: "s1" }), ...noSleep })).toBe("unavailable");
    expect(await checkPaidAccess(url, "t", "s1", { fetchImpl: async () => json({ active: true, status: "active", subject: "s1", pad: "x".repeat(9000) }), ...noSleep })).toBe("unavailable");
    expect(await checkPaidAccess(url, "t", "s1", { fetchImpl: async () => new Response(null, { status: 302, headers: { location: "https://evil.example" } }), ...noSleep })).toBe("unavailable");
  });
  test("sends the token only as a Bearer header to the configured URL", async () => {
    const seen: { url: string; auth: string | null }[] = [];
    await checkPaidAccess(url, "tok", "s1", { fetchImpl: (async (u: string, init: RequestInit) => (seen.push({ url: u, auth: new Headers(init.headers).get("authorization") }), access("s1", "active"))) as unknown as typeof fetch, ...noSleep });
    expect(seen).toEqual([{ url, auth: "Bearer tok" }]);
  });
});

describe("gate decision", () => {
  test("misconfigured -> unavailable; no cookie -> signed out", async () => {
    expect(await decide("x", { cfg: null })).toEqual({ kind: "unavailable" });
    expect(await decide(undefined, { cfg, keys })).toEqual({ kind: "signed-out" });
  });
  test("paid, unpaid and unavailable", async () => {
    const t = await token();
    expect((await decide(t, { cfg, keys, access: { fetchImpl: async () => access("user-paid", "active"), ...noSleep } })).kind).toBe("paid");
    clearGateCache();
    expect((await decide(t, { cfg, keys, access: { fetchImpl: async () => access("user-paid", "canceled"), ...noSleep } })).kind).toBe("unpaid");
    clearGateCache();
    expect((await decide(t, { cfg, keys, access: { fetchImpl: async () => json({}, 503), ...noSleep } })).kind).toBe("unavailable");
  });
  test("an expired session is sent to sign-in without asking booktol.com", async () => {
    const fetchImpl = vi.fn(async () => access("user-paid", "active"));
    const t = await token({}, { exp: Math.floor(Date.now() / 1000) - 600 });
    expect(await decide(t, { cfg, keys, access: { fetchImpl, ...noSleep } })).toEqual({ kind: "signed-out" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  test("paid answers are remembered briefly; outages are not", async () => {
    const t = await token();
    const ok = vi.fn(async () => access("user-paid", "active"));
    let now = Date.now();
    const deps = { cfg, keys, access: { fetchImpl: ok, ...noSleep }, now: () => now };
    await decide(t, deps);
    await decide(t, deps);
    expect(ok).toHaveBeenCalledTimes(1);
    now += 61_000;
    await decide(t, deps);
    expect(ok).toHaveBeenCalledTimes(2);

    const t2 = await token({ sub: "user-2" });
    const down = vi.fn(async () => json({}, 503));
    await decide(t2, { cfg, keys, access: { fetchImpl: down, ...noSleep } });
    await decide(t2, { cfg, keys, access: { fetchImpl: down, ...noSleep } });
    expect(down).toHaveBeenCalledTimes(6); // 3 tries each, nothing cached
  });
});

describe("sign-in round trip", () => {
  test("safeNext only allows same-site paths outside /auth and /api", () => {
    expect(safeNext("/sudoku?x=1")).toBe("/sudoku?x=1");
    for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example", "/auth/callback", "/api/mystery/status", "", null, "/a\nb"]) expect(safeNext(bad as string)).toBe("/");
  });
  test("state cookie round trip and comparison", () => {
    const v = stateCookieValue("abcdefghijklmnopqrstuvwxyzABCDEF", "/cross-word");
    expect(parseStateCookie(v)).toEqual({ state: "abcdefghijklmnopqrstuvwxyzABCDEF", next: "/cross-word" });
    expect(parseStateCookie("short.x")).toBeNull();
    expect(sameState("abc", "abc")).toBe(true);
    expect(sameState("abc", "abd")).toBe(false);
    expect(sameState("", "")).toBe(false);
  });
  test("sends people to booktol.com with our callback, state and source", () => {
    const u = new URL(ssoRedirectUrl(cfg, "S".repeat(32)));
    expect(u.origin + u.pathname).toBe(`${ISS}/sso`);
    expect(u.searchParams.get("source")).toBe("booktol-puzzles");
    expect(u.searchParams.get("returnUrl")).toBe(`http://localhost:3100/auth/callback?state=${"S".repeat(32)}`);
  });
});

/** The proxy, session route and an API route, wired to a stubbed booktol.com (JWKS + access check). */
describe("proxy and routes", () => {
  let plan: Record<string, string> = {};
  let accessDown = false;
  beforeEach(() => {
    for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
    vi.stubEnv("BEDROCK_DISABLED", "");
    vi.stubEnv("BEDROCK_MOCK", "");
    plan = { "user-paid": "active", "user-free": "none" };
    accessDown = false;
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url === `${ISS}/.well-known/jwks.json`) return json({ keys: [jwk] });
      if (url === `${ISS}/access`) {
        if (accessDown) return json({}, 503);
        const auth = new Headers(init?.headers).get("authorization") ?? "";
        const sub = JSON.parse(Buffer.from(auth.split(".")[1] ?? "", "base64url").toString() || "{}").sub;
        return access(sub, plan[sub] ?? "none");
      }
      return json({}, 404);
    });
  });
  afterEach(() => vi.unstubAllEnvs());

  const req = (path: string, init: { cookie?: string; headers?: Record<string, string>; method?: string; body?: string } = {}) =>
    new NextRequest(new URL(path, "http://localhost:3100"), { method: init.method ?? "GET", body: init.body, headers: { ...(init.cookie ? { cookie: init.cookie } : {}), ...init.headers } });

  test("signed out: pages go to Booktol sign-in and remember where to come back", async () => {
    const { proxy } = await import("../src/proxy");
    const res = await proxy(req("/sudoku?x=1"));
    expect(res.status).toBe(303);
    const loc = new URL(res.headers.get("location")!);
    expect(loc.origin + loc.pathname).toBe(`${ISS}/sso`);
    const back = new URL(loc.searchParams.get("returnUrl")!);
    const cookie = (res as NextResponse).cookies.get("pz_state")!;
    expect(cookie.httpOnly).toBe(true);
    expect(parseStateCookie(cookie.value)).toEqual({ state: back.searchParams.get("state"), next: "/sudoku?x=1" });
  });
  test("signed out: API answers 401 calmly", async () => {
    const { proxy } = await import("../src/proxy");
    const res = await proxy(req("/api/mystery/status"));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ code: "signed-out", error: "Please sign in to Booktol to use the creator tools." });
  });
  test("paid users get through; unpaid see the upgrade screen; outages the calm screen", async () => {
    const { proxy } = await import("../src/proxy");
    const paid = `pz_session=${await token({ sub: "user-paid" })}`;
    const free = `pz_session=${await token({ sub: "user-free" })}`;
    const ok = await proxy(req("/word-search", { cookie: paid }));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("x-middleware-next")).toBe("1");
    const up = await proxy(req("/cross-word", { cookie: free }));
    expect(up.status).toBe(403);
    expect(up.headers.get("x-middleware-rewrite")).toContain("/upgrade");
    clearGateCache();
    accessDown = true;
    const wait = await proxy(req("/sudoku", { cookie: paid }));
    expect(wait.status).toBe(503);
    expect(wait.headers.get("x-middleware-rewrite")).toContain("/unavailable");
    expect((await proxy(req("/api/mystery/generate", { cookie: paid, method: "POST", body: "{}" }))).status).toBe(503);
  });
  test("the sign-in pages themselves stay reachable", async () => {
    const { proxy } = await import("../src/proxy");
    for (const p of ["/auth/callback", "/auth/start", "/api/auth/session", "/upgrade", "/unavailable", "/api/version"]) expect((await proxy(req(p))).headers.get("x-middleware-next")).toBe("1");
  });
  test("missing configuration never opens the tools", async () => {
    vi.stubEnv("COGNITO_CLIENT_ID", "");
    const { proxy } = await import("../src/proxy");
    expect((await proxy(req("/word-search"))).status).toBe(503);
  });

  test("session route: checks origin and state, then sets an HttpOnly cookie", async () => {
    const { POST } = await import("../src/app/api/auth/session/route");
    const t = await token({ sub: "user-paid" });
    const state = "s".repeat(32);
    const stateCookie = `pz_state=${stateCookieValue(state, "/sudoku")}`;
    const post = (body: unknown, headers: Record<string, string>) => POST(req("/api/auth/session", { method: "POST", body: JSON.stringify(body), headers }));
    expect((await post({ token: t, state }, { origin: "https://evil.example", cookie: stateCookie })).status).toBe(403);
    expect((await post({ token: t, state: "x".repeat(32) }, { origin: "http://localhost:3100", cookie: stateCookie })).status).toBe(400);
    expect((await post({ token: "nope", state }, { origin: "http://localhost:3100", cookie: stateCookie })).status).toBe(401);
    const ok = await post({ token: t, state }, { origin: "http://localhost:3100", cookie: stateCookie });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ next: "/sudoku" });
    const c = ok.cookies.get("pz_session")!;
    expect(c.value).toBe(t);
    expect(c.httpOnly).toBe(true);
    expect(c.sameSite).toBe("lax");
    expect(ok.cookies.get("pz_state")?.maxAge).toBe(0);
  });

  test("API routes check the plan themselves too (defense in depth) and AI stays off by default", async () => {
    const status = await import("../src/app/api/mystery/status/route");
    const gen = await import("../src/app/api/mystery/generate/route");
    const job = await import("../src/app/api/mystery/generate/[id]/route");
    const free = `pz_session=${await token({ sub: "user-free" })}`;
    const paid = `pz_session=${await token({ sub: "user-paid" })}`;
    expect((await status.GET(req("/api/mystery/status"))).status).toBe(401);
    expect((await status.GET(req("/api/mystery/status", { cookie: free }))).status).toBe(403);
    const s = await status.GET(req("/api/mystery/status", { cookie: paid }));
    expect(s.status).toBe(200);
    expect((await s.json()).configured).toBe(false); // BEDROCK_DISABLED unset = off
    expect((await gen.POST(req("/api/mystery/generate", { cookie: free, method: "POST", body: "{}" }))).status).toBe(403);
    const g = await gen.POST(req("/api/mystery/generate", { cookie: paid, method: "POST", body: "{}" }));
    expect(g.status).toBe(503);
    expect((await g.json()).code).toBe("not-configured");
    expect((await job.GET(req("/api/mystery/generate/abc"), { params: Promise.resolve({ id: "abc" }) })).status).toBe(401);
  });

  test("a mystery job is only visible to the account that started it", async () => {
    vi.stubEnv("BEDROCK_MOCK", "1");
    vi.stubEnv("BEDROCK_MOCK_DELAY", "0");
    const gen = await import("../src/app/api/mystery/generate/route");
    const job = await import("../src/app/api/mystery/generate/[id]/route");
    plan["user-b"] = "active";
    const a = `pz_session=${await token({ sub: "user-paid" })}`;
    const b = `pz_session=${await token({ sub: "user-b" })}`;
    const r = await gen.POST(req("/api/mystery/generate", { cookie: a, method: "POST", body: JSON.stringify({ caseCount: 3, setting: "surprise", tone: "family", difficulty: "medium" }) }));
    expect(r.status).toBe(202);
    const { id } = await r.json();
    const ctx = { params: Promise.resolve({ id }) };
    expect((await job.GET(req(`/api/mystery/generate/${id}`, { cookie: a }), ctx)).status).toBe(200);
    expect((await job.GET(req(`/api/mystery/generate/${id}`, { cookie: b }), { params: Promise.resolve({ id }) })).status).toBe(404);
    expect(await (await job.DELETE(req(`/api/mystery/generate/${id}`, { cookie: b, method: "DELETE" }), { params: Promise.resolve({ id }) })).json()).toEqual({ cancelled: false });
    await job.DELETE(req(`/api/mystery/generate/${id}`, { cookie: a, method: "DELETE" }), { params: Promise.resolve({ id }) });
  });
});

describe("recheck after subscribing", () => {
  test("a recheck asks booktol.com again instead of reusing the remembered 'unpaid'", async () => {
    const t = await token({ sub: "user-late" });
    let status = "none";
    const fetchImpl = vi.fn(async () => access("user-late", status));
    const deps = { cfg, keys, access: { fetchImpl, ...noSleep } };
    expect((await decide(t, deps)).kind).toBe("unpaid");
    status = "active"; // they just subscribed
    expect((await decide(t, deps)).kind).toBe("unpaid"); // remembered for a few seconds
    expect((await decide(t, deps, "recheck-1")).kind).toBe("paid");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
  test("/auth/recheck sets a fresh recheck cookie and returns to the page", async () => {
    for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
    const { GET } = await import("../src/app/auth/recheck/route");
    const res = await GET(new NextRequest("http://localhost:3100/auth/recheck?next=%2Fsudoku"));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("http://localhost:3100/sudoku");
    expect(res.cookies.get("pz_recheck")?.httpOnly).toBe(true);
    const evil = await GET(new NextRequest("http://localhost:3100/auth/recheck?next=%2F%2Fevil.example"));
    expect(evil.headers.get("location")).toBe("http://localhost:3100/");
    vi.unstubAllEnvs();
  });
});
