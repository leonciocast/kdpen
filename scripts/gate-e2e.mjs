// Paid-only gate e2e in a real browser: node scripts/gate-e2e.mjs
// Needs scripts/mock-booktol.mjs on :4555 and the app on BASE_URL (default :3000) pointed at it.
// Signed out -> Booktol sign-in -> back to the tool; unpaid -> upgrade screen; check outage -> calm screen.
import { chromium } from "playwright";
import fs from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.env.OUT ?? "review/gate";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
const check = (ok, msg) => {
  console.log(`${ok ? "✓" : "✗"} ${msg}`);
  if (!ok) failures++;
};

async function session(name, user, path) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && !/status of (403|503)/.test(m.text()) && errors.push(m.text()));
  const first = await page.goto(BASE + path);
  check(page.url().startsWith("http://127.0.0.1:4555/sso?"), `${name}: signed out ${path} goes to Booktol sign-in`);
  check(new URL(page.url()).searchParams.get("source") === "booktol-puzzles", `${name}: handoff source is booktol-puzzles`);
  if (name === "paid") await page.screenshot({ path: `${OUT}/01_signed_out_to_booktol_signin.png` });
  void first;
  const [resp] = await Promise.all([page.waitForNavigation({ url: (u) => !u.pathname.startsWith("/auth/") && u.origin === BASE, waitUntil: "load" }), page.click(`[data-user="${user}"]`)]);
  check(page.url() === BASE + path, `${name}: came back to ${path} (no token left in the address)`);
  const cookies = await ctx.cookies(BASE);
  const s = cookies.find((c) => c.name === "pz_session");
  check(!!s && s.httpOnly && s.sameSite === "Lax", `${name}: session cookie is HttpOnly + SameSite=Lax`);
  check(!(await page.evaluate(() => document.cookie)).includes("pz_session"), `${name}: page scripts can't read the session`);
  return { ctx, page, errors, status: resp?.status() };
}

// ---- paid
{
  const { ctx, page, errors, status } = await session("paid", "paid", "/sudoku");
  check(status === 200, "paid: tool page loads (200)");
  check(await page.locator('[data-testid="generate-sudoku"], [data-testid="quick-custom"]').first().isVisible(), "paid: the Sudoku tool is on screen");
  await page.screenshot({ path: `${OUT}/02_paid_sudoku_tool.png` });
  const ws = await page.goto(BASE + "/word-search?type=classic", { waitUntil: "networkidle" });
  check(ws.status() === 200 && (await page.locator('[data-testid="choose-type"]').isVisible()), "paid: Word search opens too");
  await page.click('a[href="/cross-word"]');
  await page.waitForURL(BASE + "/cross-word");
  await page.waitForLoadState("networkidle");
  check(await page.locator("text=Crossword").first().isVisible(), "paid: moving between tools in the app keeps working");
  check((await page.textContent('[data-testid="crumb-current"]')) === "Crossword", "paid: the breadcrumb follows the tool switcher");
  const api = await page.evaluate(async () => (await fetch("/api/mystery/status")).json());
  check(api.configured === false, "paid: AI mysteries stay off by default (BEDROCK_DISABLED)");
  check(errors.length === 0, `paid: no console errors ${errors.join(" | ")}`);
  await ctx.close();
}
// ---- subscribed just now: "I already have a plan" asks booktol.com again (no stale answer)
{
  await fetch("http://127.0.0.1:4555/__test/subscribe?user=late&status=none", { method: "POST" }); // fresh start on reruns
  const { ctx, page, errors, status } = await session("late", "late", "/word-search");
  check(status === 403 && (await page.getByTestId("gate-upgrade").isVisible()), "late: upgrade screen before subscribing");
  await page.reload();
  check(await page.getByTestId("gate-upgrade").isVisible(), "late: still the upgrade screen (answer remembered briefly)");
  await fetch("http://127.0.0.1:4555/__test/subscribe?user=late", { method: "POST" });
  await Promise.all([page.waitForURL(BASE + "/word-search"), page.getByTestId("gate-retry").click()]);
  await page.waitForLoadState("load");
  check(!(await page.getByTestId("gate-upgrade").count()), "late: 'I already have a plan' opens the tool right after subscribing");
  check(new URL(page.url()).pathname === "/word-search", `late: back on the same page (${page.url()})`);
  check(errors.length === 0, `late: no console errors ${errors.join(" | ")}`);
  await ctx.close();
}

// ---- unpaid
{
  const { ctx, page, errors, status } = await session("unpaid", "free", "/cross-word");
  await page.waitForTimeout(500);
  check(status === 403, `unpaid: answered 403 (${status})`);
  check(await page.getByTestId("gate-upgrade").isVisible(), "unpaid: calm upgrade screen");
  check((await page.getByTestId("gate-pricing").getAttribute("href")) === "https://booktol.com/frontend-pages/pricing", "unpaid: links to Booktol pricing");
  check(!(await page.locator("body").innerText()).match(/error|exception|stack/i), "unpaid: no raw errors on screen");
  await page.screenshot({ path: `${OUT}/03_unpaid_upgrade.png` });
  const api = await page.evaluate(async () => {
    const r = await fetch("/api/mystery/generate", { method: "POST", body: "{}" });
    return { status: r.status, body: await r.json() };
  });
  check(api.status === 403 && api.body.code === "plan-required", "unpaid: API refuses with 403 plan-required");
  // The gate screens have no tool links (Booktol design); opening another tool's address is gated the same way.
  await page.goto(BASE + "/sudoku", { waitUntil: "load" });
  check(await page.getByTestId("gate-upgrade").isVisible(), "unpaid: other tool addresses also land on the upgrade screen");
  check(!(await page.locator('[data-testid="quick-custom"], [data-testid="generate-sudoku"]').count()), "unpaid: the tool never renders");
  check(errors.length === 0, `unpaid: no console errors ${errors.join(" | ")}`);
  await ctx.close();
}
// ---- plan check down
{
  const { ctx, page, errors, status } = await session("outage", "flaky", "/word-search");
  await page.waitForTimeout(500);
  check(status === 503, `outage: answered 503 (${status})`);
  check(await page.getByTestId("gate-unavailable").isVisible(), "outage: calm 'one moment' screen, tools stay closed");
  check(!(await page.locator('[data-testid="choose-type"], #wordInput').count()), "outage: never fails open");
  await page.goto(BASE + "/sudoku", { waitUntil: "load" });
  const calm = await page.getByTestId("gate-unavailable").waitFor({ timeout: 10000 }).then(() => true, () => false);
  check(calm && !(await page.locator('[data-testid="quick-custom"]').count()), "outage: other tool addresses also land on the calm screen");
  await page.screenshot({ path: `${OUT}/04_check_unavailable.png` });
  check(errors.length === 0, `outage: no console errors ${errors.join(" | ")}`);
  await ctx.close();
}
// ---- signed-out API, tampered cookie
{
  const ctx = await browser.newContext();
  const r = await ctx.request.get(BASE + "/api/mystery/status");
  check(r.status() === 401 && (await r.json()).code === "signed-out", "signed out: API answers 401");
  await ctx.addCookies([{ name: "pz_session", value: "eyJhbGciOiJub25lIn0.eyJzdWIiOiJwYWlkIn0.", url: BASE }]);
  const page = await ctx.newPage();
  await page.goto(BASE + "/sudoku");
  check(page.url().startsWith("http://127.0.0.1:4555/sso?"), "forged cookie: treated as signed out");
  const cb = await ctx.newPage();
  await cb.goto(BASE + "/auth/callback");
  await cb.getByTestId("gate-signin-again").waitFor();
  await cb.screenshot({ path: `${OUT}/05_callback_without_token.png` });
  check(true, "callback without a token: calm 'sign in again' screen");
  await ctx.close();
}
await browser.close();
console.log(failures ? `${failures} FAILED` : "All gate checks passed.");
process.exit(failures ? 1 : 0);
