// DRAFT on-demand theme check screenshots (needs a Designer frame before shipping): word search prompt
// at 1440 and 390, a rated theme and an unknown one, against the real /api/ai/opportunities/check.
//   BASE_URL=http://localhost:3000 OUT=review/theme-check node scripts/theme-check-shots.mjs
// Needs the app on the test sign-in (scripts/mock-booktol.mjs) with OPPORTUNITIES_CHECK_ENABLED=1.
import fs from "node:fs";
import { chromium } from "playwright";
import { signIn } from "./lib/e2e-signin.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.env.OUT ?? "review/theme-check";
const THEMES = (process.env.THEMES ?? "Christmas puzzles for seniors|Underwater basket weaving").split("|");
fs.mkdirSync(OUT, { recursive: true });
const errors = [];
const browser = await chromium.launch();
for (const w of [1440, 390]) {
  for (const [i, theme] of THEMES.entries()) {
    const ctx = await browser.newContext({ viewport: { width: w, height: w > 500 ? 900 : 844 }, deviceScaleFactor: 1 });
    await signIn(ctx, BASE);
    await ctx.route("**/api/ai/usage", (r) => r.fulfill({ json: { enabled: true, pictures: false, creditsLeft: 31, monthlyCredits: 40, resetDate: "2027-01-01", singleRegeneratesLeft: 44 } }));
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(`${w} ${theme}: ${e}`));
    await page.addInitScript(() => localStorage.clear());
    await page.goto(`${BASE}/word-search`);
    await page.click('[data-testid="choose-ai"]');
    await page.waitForSelector('[data-testid="ai-trending-chip"], [data-testid="ai-trending-fallback"]');
    await page.fill("#ai-theme", theme);
    await page.click('[data-testid="ai-theme-check-run"]');
    await page.waitForSelector('[data-testid="ai-theme-check-rating"], .ai-themecheck-note', { timeout: 10000 });
    const text = await page.$eval('[data-testid="ai-theme-check"]', (e) => e.innerText.replace(/\s+/g, " "));
    console.log("check", w, JSON.stringify(theme), "→", text);
    await page.addStyleTag({ content: ".Toastify{display:none!important} *{caret-color:transparent!important}" });
    await page.evaluate(() => document.activeElement?.blur());
    const box = await page.$eval('[data-testid="ai-theme-check"]', (e) => { const r = e.getBoundingClientRect(); return { right: r.right, vw: document.documentElement.clientWidth }; });
    if (box.right > box.vw) errors.push(`${w} ${theme}: check row overflows the viewport`);
    await page.evaluate(() => document.querySelector('[data-testid="ai-theme-check"]').scrollIntoView({ block: "center" }));
    await page.screenshot({ path: `${OUT}/word-search-check-${i === 0 ? "rated" : "unknown"}-${w}.png` });
    await ctx.close();
  }
}
await browser.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
