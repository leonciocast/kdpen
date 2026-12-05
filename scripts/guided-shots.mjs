// Guided Create with AI prompt screenshots (Figma 417-10447) for each tool at 1440 and 390, against the
// real /api/ai/opportunities answer, plus word search's step 1 states (nothing chosen, more ideas, loading,
// fallback, theme check good / crowded / low demand) with the check answers stubbed.
//   BASE_URL=http://localhost:3000 OUT=review/guided node scripts/guided-shots.mjs
// Needs the app on the test sign-in (scripts/mock-booktol.mjs), BEDROCK_MOCK=1 BEDROCK_DISABLED=0 and
// OPPORTUNITIES_CHECK_ENABLED=1 for the check states.
import { chromium } from "playwright";
import { signIn } from "./lib/e2e-signin.mjs";
import fs from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.env.OUT ?? "review/guided";
fs.mkdirSync(OUT, { recursive: true });
const errors = [];
const fail = (m) => errors.push(m);
const browser = await chromium.launch();
const PATH = { "word-search": "/word-search", crossword: "/cross-word", sudoku: "/sudoku" };
const READER = { "word-search": ["kids", "warm"], crossword: ["adults", "playful"], sudoku: ["adults", "calm"] };
const EVERGREEN = { source: "evergreen", updated: null, chips: [], evergreen: ["Ocean animals", "Farm animals"], check: true };
const CHECK = {
  good: { status: "rated", theme: "Garden birds for seniors", matchedTheme: "Birds", rating: { demand: "medium", competition: "medium", rising: false }, books: 6, alternatives: [] },
  crowded: { status: "rated", theme: "Ocean animals", matchedTheme: "Ocean animals", rating: { demand: "high", competition: "high", rising: false }, books: 14, alternatives: [{ theme: "Coral reef life", tag: "Low competition" }] },
  low: { status: "rated", theme: "Lighthouses", matchedTheme: null, rating: { demand: "low", competition: "low", rising: false }, books: 2, alternatives: [{ theme: "Coral reef life", tag: "Low competition" }] },
};

async function open(w, tool, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w > 500 ? 900 : 844 }, deviceScaleFactor: 1 });
  await signIn(ctx, BASE);
  await ctx.route("**/api/ai/usage", (r) => r.fulfill({ json: { enabled: true, pictures: false, creditsLeft: 31, monthlyCredits: 40, resetDate: "2027-01-01", singleRegeneratesLeft: 44 } }));
  if (opts.opp) await ctx.route(/\/api\/ai\/opportunities\?/, opts.opp);
  if (opts.check) await ctx.route("**/api/ai/opportunities/check**", (r) => r.fulfill({ json: opts.check }));
  const page = await ctx.newPage();
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && fail(`${page.url()}: ${m.text()}`));
  page.on("pageerror", (e) => fail(`${page.url()}: ${e}`));
  await page.addInitScript(() => localStorage.clear());
  await page.goto(BASE + PATH[tool]);
  if (tool === "sudoku") {
    await page.click('[data-testid="quick-1"]');
    await page.waitForSelector('[data-question="counts"]');
    await page.click('[data-testid="wizard-back"]');
  }
  await page.waitForSelector('[data-testid="choose-ai"]');
  await page.click('[data-testid="choose-ai"]');
  await page.waitForSelector('[data-testid="ai-guided"]');
  if (!opts.loading) await page.waitForSelector('[data-testid="ai-trending-row"], [data-testid="ai-trending-fallback"]');
  return { page, ctx };
}
async function shot(page, name) {
  await page.evaluate(() => document.activeElement?.blur());
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.addStyleTag({ content: ".Toastify{display:none!important} *{caret-color:transparent!important}" });
  await page.waitForTimeout(250);
  const raw = await page.evaluate(() => document.body.innerText);
  if (/Exception|Authentication required|\b5\d\d\b/i.test(raw)) fail(`${name}: raw server text visible`);
  const chrome = await page.evaluate(() => [".bt-tool-header", ".pg-progress-nav", ".ai-side"].filter((s) => { const e = document.querySelector(s); return e && e.getBoundingClientRect().height > 0; }));
  if (chrome.length) fail(`${name}: should be hidden: ${chrome}`);
  const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  if (over) fail(`${name}: horizontal overflow`);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  console.log("shot", name);
}
const disabled = (page) => page.$eval('[data-testid="ai-g-continue"]', (b) => b.disabled);
const colWidth = (page) => page.$eval('[data-testid="ai-guided"]', (e) => Math.round(e.getBoundingClientRect().width));

const summary = {};
for (const w of [1440, 390]) {
  for (const tool of ["word-search", "crossword", "sudoku"]) {
    const { page, ctx } = await open(w, tool);
    const cw = await colWidth(page);
    if (w === 1440 && cw !== 720) fail(`${tool}-${w}: column ${cw}px, want 720`);
    if (w === 390 && cw !== 358) fail(`${tool}-${w}: column ${cw}px, want 358 (16px sides)`);
    if (!(await disabled(page))) fail(`${tool}-${w}: Continue enabled with nothing chosen`);
    if (tool === "word-search") await shot(page, `${tool}-step1-nothing-chosen-${w}`);
    const rows = await page.$$eval('[data-testid="ai-trending-row"]', (els) => els.map((e) => e.innerText.replace(/\s+/g, " ")));
    summary[`${tool}-${w}`] = rows;
    if (rows.length > 3) fail(`${tool}: ${rows.length} trending rows`);
    for (const r of await page.$$eval(".ai-g-row-reason", (els) => els.map((e) => e.textContent))) {
      const n = r.split(/\s+/).length;
      if (n < 3 || n > 5 || /\d/.test(r)) fail(`${tool}: reason "${r}"`);
    }
    await page.click('[data-testid="ai-trending-row"] >> nth=0');
    if (await disabled(page)) fail(`${tool}-${w}: Continue still disabled after a pick`);
    await shot(page, `${tool}-step1-${w}`);
    // Latest wins: typing clears the row, an idea clears the typed theme.
    await page.fill("#ai-theme", "Garden birds");
    if (await page.$('[data-testid="ai-trending-row"][aria-checked="true"]')) fail(`${tool}: typed theme did not clear the row`);
    await page.click('[data-testid="ai-more-toggle"]');
    await page.click('[data-testid="ai-idea"] >> nth=0');
    if ((await page.inputValue("#ai-theme")) !== "") fail(`${tool}: idea did not clear the typed theme`);
    await page.click('[data-testid="ai-more-toggle"]');
    await page.click('[data-testid="ai-trending-row"] >> nth=0');
    const theme = await page.$eval('[data-testid="ai-trending-row"] .ai-g-row-name', (e) => e.textContent);
    await page.click('[data-testid="ai-g-continue"]');
    const [aud, tone] = READER[tool];
    await page.click(`[data-testid="ai-reader-${aud}"]`);
    await page.click(`[data-testid="ai-tone-${tone}"]`);
    const sum = await page.$eval('[data-testid="ai-summary-theme"]', (e) => e.innerText.replace(/\s+/g, " "));
    if (!sum.includes(theme)) fail(`${tool}: theme summary "${sum}"`);
    await shot(page, `${tool}-step2-${w}`);
    await page.click('[data-testid="ai-g-continue"]');
    await page.waitForSelector('[data-testid="ai-create"]');
    if (!(await page.textContent('[data-testid="ai-mix-source"]')).includes("From your puzzle settings")) fail(`${tool}: mix source line missing`);
    await shot(page, `${tool}-step3-${w}`);
    // Edit reopens step 1 and keeps later answers.
    await page.click('[data-testid="ai-summary-theme"] button');
    await page.click('[data-testid="ai-g-continue"]');
    if ((await page.getAttribute(`[data-testid="ai-reader-${aud}"]`, "aria-pressed")) !== "true") fail(`${tool}: reader lost after Edit`);
    await ctx.close();
  }
  // Word search step 1 states.
  {
    const { page, ctx } = await open(w, "word-search");
    await page.hover(".ai-trend-info");
    await page.waitForTimeout(300);
    const tip = await page.$eval(".ai-trend-tip", (e) => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), l: Math.round(r.left), r: Math.round(r.right) }; });
    console.log("tooltip", w, JSON.stringify(tip));
    if (tip.w > 280 || tip.l < 16 || tip.r > w - 16 || tip.h > 52) fail(`tooltip-${w}: ${JSON.stringify(tip)}`);
    await page.screenshot({ path: `${OUT}/word-search-step1-tooltip-${w}.png` });
    await ctx.close();
  }
  {
    const { page, ctx } = await open(w, "word-search");
    await page.click('[data-testid="ai-more-toggle"]');
    if (!(await disabled(page))) fail(`more-ideas-${w}: Continue enabled`);
    await shot(page, `word-search-step1-more-ideas-${w}`);
    await ctx.close();
  }
  {
    const { page, ctx } = await open(w, "word-search", { loading: true, opp: () => new Promise(() => {}) });
    await page.waitForSelector('[data-testid="ai-trending-skeleton"]');
    if (!(await disabled(page))) fail(`loading-${w}: Continue enabled`);
    await shot(page, `word-search-step1-loading-${w}`);
    await ctx.close();
  }
  {
    const { page, ctx } = await open(w, "word-search", { opp: (r) => r.fulfill({ json: EVERGREEN }) });
    if (!(await page.$('[data-testid="ai-idea"]'))) fail(`fallback-${w}: More ideas not open`);
    if (!(await disabled(page))) fail(`fallback-${w}: Continue enabled`);
    await shot(page, `word-search-step1-fallback-${w}`);
    await ctx.close();
  }
  for (const [kind, ans] of Object.entries(CHECK)) {
    const { page, ctx } = await open(w, "word-search", { check: ans });
    await page.fill("#ai-theme", ans.theme);
    await page.waitForSelector(`[data-testid="ai-theme-check"][data-verdict="${kind}"]`, { timeout: 5000 });
    if (await disabled(page)) fail(`check-${kind}-${w}: Continue disabled (the check is advice only)`);
    await shot(page, `word-search-step1-check-${kind === "low" ? "low-demand" : kind}-${w}`);
    if (kind === "crowded") {
      await page.click('[data-testid="ai-theme-check-alt"]');
      if ((await page.inputValue("#ai-theme")) !== "Coral reef life") fail("Try … did not fill the field");
    }
    await ctx.close();
  }
}
await browser.close();
console.log(JSON.stringify(summary, null, 1));
if (errors.length) {
  console.error("FAIL\n" + errors.join("\n"));
  process.exit(1);
}
console.log("ok");
