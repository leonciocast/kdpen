// A stand-in for booktol.com's sign-in and plan check, for local testing of the paid-only gate.
// It never talks to the real Booktol. Run: node scripts/mock-booktol.mjs  (listens on 127.0.0.1:4555)
// Then start the app with:
//   COGNITO_CLIENT_ID=test-client BOOKTOL_AUTH_ISSUER=http://127.0.0.1:4555 \
//   BOOKTOL_ACCESS_URL=http://127.0.0.1:4555/access BOOKTOL_SSO_URL=http://127.0.0.1:4555/sso \
//   PUZZLES_ORIGIN=http://localhost:3000 npm run start
// Test users: "paid" (active plan), "free" (no plan), "flaky" (plan check always fails),
// "late" (no plan until POST /__test/subscribe?user=late, to test "I already have a plan").
import http from "node:http";
import { SignJWT, exportJWK, generateKeyPair } from "jose";

const PORT = Number(process.env.MOCK_PORT ?? 4555);
const ISS = `http://127.0.0.1:${PORT}`;
const CLIENT = process.env.MOCK_CLIENT_ID ?? "test-client";
const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
// A new key id every start: the app caches signing keys, and a reused id with a new key would make
// every token after a mock restart look forged (the "couldn't finish signing you in" screen).
const KID = `mock-${Date.now().toString(36)}`;
const jwk = { ...(await exportJWK(publicKey)), kid: KID, alg: "RS256", use: "sig" };
const PLANS = { paid: "active", free: "none", flaky: "error", late: "none" };

const send = (res, status, body, type = "application/json") => {
  res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, ISS);
    if (url.pathname === "/.well-known/jwks.json") return send(res, 200, { keys: [jwk] });
    if (url.pathname === "/__test/subscribe" && req.method === "POST") {
      const u = url.searchParams.get("user") ?? "";
      if (!(u in PLANS)) return send(res, 404, { error: "no such test user" });
      PLANS[u] = url.searchParams.get("status") ?? "active";
      return send(res, 200, { ok: true });
    }
    if (url.pathname === "/access") {
      const token = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
      let sub = "";
      try {
        sub = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).sub;
      } catch {
        return send(res, 401, { error: "Authentication required" });
      }
      const plan = PLANS[sub];
      if (plan === "error") return send(res, 503, { error: "Subscription access temporarily unavailable" });
      return send(res, 200, { active: plan === "active", status: plan ?? "none", plan: plan === "active" ? "monthly" : null, subject: sub });
    }
    if (url.pathname === "/") {
      // Where /auth/signout lands: a friendly page instead of an error.
      return send(res, 200, `<!doctype html><meta charset="utf-8"><title>Signed out</title><body style="font:16px system-ui;padding:3rem"><h1>You're signed out (mock Booktol)</h1><p><a href="${esc(process.env.PUZZLES_ORIGIN ?? "http://localhost:3000")}/word-search">Open the puzzle tools again</a> to sign in as a different test user.</p></body>`, "text/html");
    }
    const back = url.searchParams.get("returnUrl") ?? "";
    // Like booktol.com, only hand tokens to an allowed callback (here: any loopback app's /auth/callback).
    let ok = false;
    try {
      const b = new URL(back);
      ok = ["localhost", "127.0.0.1"].includes(b.hostname) && b.pathname === "/auth/callback" && /^[A-Za-z0-9_-]{16,128}$/.test(b.searchParams.get("state") ?? "");
    } catch {}
    if (!ok) return send(res, 400, "bad returnUrl", "text/plain");
    if (url.pathname === "/sso") {
      const links = Object.keys(PLANS).map((u) => `<a data-user="${u}" href="/sso/issue?as=${u}&returnUrl=${encodeURIComponent(back)}">Sign in as “${u}”</a>`).join("<br>");
      return send(res, 200, `<!doctype html><meta charset="utf-8"><title>Mock Booktol sign-in</title><body style="font:16px system-ui;padding:3rem"><h1>Mock Booktol sign-in (test only)</h1><p>source=${esc(url.searchParams.get("source"))}</p>${links}</body>`, "text/html");
    }
    if (url.pathname === "/sso/issue") {
      const sub = url.searchParams.get("as") ?? "paid";
      const token = await new SignJWT({ token_use: "id", email: `${sub}@example.test`, email_verified: true })
        .setProtectedHeader({ alg: "RS256", kid: KID }).setSubject(sub).setIssuer(ISS).setAudience(CLIENT).setIssuedAt().setExpirationTime("1h").sign(privateKey);
      const to = new URL(back);
      to.hash = new URLSearchParams({ token, email: `${sub}@example.test` }).toString();
      res.writeHead(302, { location: to.toString() });
      return res.end();
    }
    send(res, 404, { error: "not found" });
  })
  .listen(PORT, "127.0.0.1", () => console.log(`mock booktol on ${ISS}`));
