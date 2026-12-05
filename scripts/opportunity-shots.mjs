// Trending on Amazon screenshots: the Create with AI prompt for each tool at 1440 and 390, with the
// real /api/ai/opportunities answer (from OPPORTUNITIES_FEED_URL), plus selected, tooltip, loading and fallback.
//   BASE_URL=http://localhost:3000 OUT=review/opportunity-chips node scripts/opportunity-shots.mjs
// Needs the app running with the test sign-in (scripts/mock-booktol.mjs) and BEDROCK_MOCK=1 BEDROCK_DISABLED=0.
import { chromium } from "playwright";
import { signIn } from "./lib/e2e-signin.mjs";
import fs from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.env.OUT ?? "review/opportunity-chips";
fs.mkdirSync(OUT, { recursive: true });
const errors = [];
const browser = await chromium.launch();
const PATH = { "word-search": "/word-search", crossword: "/cross-word", sudoku: "/sudoku" };
const PLACE = { "word-search": "Ocean animals for kids", crossword: "Ocean animals for kids", sudoku: "Calm puzzles for travel" };

async function prompt(w, tool, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w > 500 ? 900 : 844 }, deviceScaleFactor: 1 });
  await signIn(ctx, BASE);
  await ctx.route("**/api/ai/usage", (r) => r.fulfill({ json: { enabled: true, pictures: false, creditsLeft: 31, monthlyCredits: 40, resetDate: "2027-01-01", singleRegeneratesLeft: 44 } }));
  if (opts.opp) await ctx.route("**/api/ai/opportunities**", opts.opp);
  const page = await ctx.newPage();
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errors.push(`${page.url()}: ${m.text()}`));
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e}`));
  await page.addInitScript(() => localStorage.clear());
  await page.goto(BASE + PATH[tool]);
  if (tool === "sudoku") {
    await page.click('[data-testid="quick-1"]');
    await page.waitForSelector('[data-question="counts"]');
    await page.click('[data-testid="wizard-back"]');
  }
  await page.waitForSelector('[data-testid="choose-ai"]');
  await page.click('[data-testid="choose-ai"]');
  await page.waitForSelector("#ai-theme");
  if (!opts.loading) await page.waitForSelector('[data-testid="ai-trending-chip"], [data-testid="ai-trending-fallback"]');
  await page.evaluate(() => document.activeElement?.blur());
  return { page, ctx, place: PLACE[tool] };
}
async function shot(page, name) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.addStyleTag({ content: ".Toastify{display:none!important} *{caret-color:transparent!important}" });
  await page.waitForTimeout(250);
  const raw = await page.evaluate(() => document.body.innerText);
  if (/Exception|Authentication required|\b5\d\d\b/i.test(raw)) errors.push(`${name}: raw server text visible`);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  console.log("shot", name);
}

const summary = {};
for (const w of [1440, 390]) {
  for (const tool of ["word-search", "crossword", "sudoku"]) {
    const { page, ctx } = await prompt(w, tool);
    summary[tool] = await page.$$eval('[data-testid="ai-trending-chip"]', (els) => els.map((e) => e.textContent));
    // Order check: label, trending, suggested, input.
    const order = await page.evaluate(() => {
      const y = (s) => document.querySelector(s)?.getBoundingClientRect().top ?? -1;
      return [y('label[for="ai-theme"]'), y('[data-testid="ai-trending"]'), y('[data-testid="ai-theme-chip"]'), y("#ai-theme")];
    });
    if (!(order[0] < order[1] && order[1] < order[2] && order[2] < order[3])) errors.push(`${tool}-${w}: chip order wrong ${order}`);
    await shot(page, `${tool}-prompt-${w}`);
    if (tool === "word-search" && (await page.$('[data-testid="ai-trending-chip"]'))) {
      await page.click('[data-testid="ai-trending-chip"] >> nth=0');
      const v = await page.inputValue("#ai-theme");
      if (!v || v !== summary[tool][0].replace(/(High demand|Low competition)$/, "")) errors.push(`chip click did not fill the theme: ${v}`);
      await page.evaluate(() => document.activeElement?.blur());
      await shot(page, `word-search-selected-${w}`);
      await page.hover(".ai-trend-info");
      await page.waitForTimeout(200);
      const tip = await page.$eval(".ai-trend-tip", (el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, width: r.width, height: r.height, vw: document.documentElement.clientWidth };
      });
      if (tip.width > 280 || tip.left < 16 || tip.right > tip.vw - 16 || tip.height > 52) errors.push(`tooltip outside the viewport or too wide at ${w}: ${JSON.stringify(tip)}`);
      console.log("tooltip", w, JSON.stringify(tip));
      await page.screenshot({ path: `${OUT}/word-search-tooltip-${w}.png`, fullPage: false });
      console.log("shot", `word-search-tooltip-${w}`);
    }
    await ctx.close();
  }
  {
    let release;
    const held = new Promise((r) => (release = r));
    const { page, ctx } = await prompt(w, "word-search", { loading: true, opp: async (r) => { await held; r.fulfill({ json: { source: "evergreen", updated: null, chips: [], evergreen: [] } }); } });
    await page.waitForSelector('[data-testid="ai-trending-skeleton"]');
    await shot(page, `word-search-loading-${w}`);
    release();
    await ctx.close();
  }
  {
    const { page, ctx } = await prompt(w, "word-search", { opp: (r) => r.fulfill({ status: 502, body: "<html>Bad gateway</html>" }) });
    await shot(page, `word-search-fallback-${w}`);
    await ctx.close();
  }
}
await browser.close();
console.log(JSON.stringify(summary));
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
