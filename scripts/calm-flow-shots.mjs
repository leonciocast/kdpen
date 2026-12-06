// Calm creation flow v1 (Figma LHUbPjgNVPe7tL3VkNUERx, section 455:7007): screenshots of every state at 1440 and 390, named like
// the Figma frames, with checks on the way (Continue off until a choice, 600px column, 20px gutters, no overflow, no card).
//   BASE_URL=http://localhost:3010 OUT=review/calm-flow node scripts/calm-flow-shots.mjs
// Needs the app on the test sign-in (scripts/mock-booktol.mjs) with BEDROCK_MOCK=1 BEDROCK_DISABLED=0.
import { chromium } from "playwright";
import { signIn } from "./lib/e2e-signin.mjs";
import { cont, listedTheme, pickLanguage, pickReader, typeTheme, walkGuided } from "./lib/calm-flow.mjs";
import fs from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3010";
const OUT = process.env.OUT ?? "review/calm-flow";
fs.mkdirSync(OUT, { recursive: true });
const errors = [];
const fail = (m) => {
  errors.push(m);
  console.log("FAIL", m);
};
const tid = (id) => `[data-testid="${id}"]`;
const PATH = { "word-search": "/word-search", crossword: "/cross-word", sudoku: "/sudoku" };
const USAGE = { enabled: true, pictures: false, creditsLeft: 40, monthlyCredits: 40, resetDate: "2027-01-01", singleRegeneratesLeft: 44 };
const TRENDING = { source: "amazon", updated: "2026-12-05", evergreen: ["Ocean animals"], chips: [
  { theme: "Autumn leaves", tag: "Rising", reason: "Climbing the daily lists" },
  { theme: "Cozy cats", tag: "Rising", reason: "Steady searches, few books" },
  { theme: "Lighthouses", tag: "Rising", reason: "Top-selling, few reviews" },
] };
const NO_TRENDING = { source: "evergreen", updated: null, chips: [], evergreen: ["Ocean animals", "Farm animals"] };
const browser = await chromium.launch();

async function open(w, tool, opp) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w > 500 ? 900 : 844 }, deviceScaleFactor: 1 });
  await signIn(ctx, BASE);
  await ctx.route("**/api/ai/usage", (r) => r.fulfill({ json: USAGE }));
  await ctx.route(/\/api\/ai\/opportunities\?/, (r) => r.fulfill({ json: opp }));
  const page = await ctx.newPage();
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && fail(`${page.url()}: ${m.text()}`));
  page.on("pageerror", (e) => fail(`${page.url()}: ${e}`));
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("calm-init")) {
      localStorage.clear();
      sessionStorage.setItem("calm-init", "1");
    }
  });
  await page.goto(BASE + PATH[tool]);
  if (tool === "sudoku") {
    await page.click(tid("quick-1"));
    await page.waitForSelector('[data-question="counts"]');
    await page.click(tid("wizard-back"));
  }
  await page.waitForSelector(tid("choose-ai"));
  await page.click(tid("choose-ai"));
  await page.waitForSelector(tid("ai-guided"));
  return { page, ctx };
}
async function shot(page, name, w, { continueOn }) {
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.activeElement?.blur());
  await page.addStyleTag({ content: ".Toastify{display:none!important} *{caret-color:transparent!important}" });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(250);
  const off = await page.$eval(tid(await page.$(tid("ai-create")) ? "ai-create" : "ai-g-continue"), (b) => b.disabled);
  if (off === continueOn) fail(`${name}-${w}: Continue ${off ? "off" : "on"}, expected ${continueOn ? "on" : "off"}`);
  const col = await page.$eval(".ai-g-column", (e) => Math.round(e.getBoundingClientRect().width));
  if (w === 1440 && col !== 600) fail(`${name}-${w}: column ${col}px, want 600`);
  if (w === 390 && col !== 350) fail(`${name}-${w}: column ${col}px, want 350 (20px gutters)`);
  if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) fail(`${name}-${w}: horizontal overflow`);
  const chrome = await page.evaluate(() => [".bt-tool-header", ".pg-progress-nav", ".ai-side", ".ai-g-card"].filter((s) => { const e = document.querySelector(s); return e && e.getBoundingClientRect().height > 0; }));
  if (chrome.length) fail(`${name}-${w}: should not be on screen: ${chrome}`);
  const text = await page.evaluate(() => document.body.innerText);
  if (/aren.t available|unavailable|Exception|\[date\]|\[credits left\]|Sample data/i.test(text)) fail(`${name}-${w}: unwanted text`);
  await page.screenshot({ path: `${OUT}/${name}-${w}.png`, fullPage: true });
  console.log("shot", `${name}-${w}`);
}
const isOn = (page, id) => page.$eval(tid(id), (b) => b.getAttribute("aria-checked") === "true");

for (const w of [1440, 390]) {
  // ---- word search, with Trending data
  {
    const { page, ctx } = await open(w, "word-search", TRENDING);
    await shot(page, "s1-book-language-nothing-chosen", w, { continueOn: false });
    await page.click(tid("ai-words-es"));
    if (!(await isOn(page, "ai-words-es"))) fail(`s1-${w}: Spanish not selected`);
    await page.waitForSelector(tid("ai-words-accent-tip"));
    await shot(page, "s1-book-language-spanish-chosen", w, { continueOn: true });
    await cont(page);
    await page.waitForSelector(tid("ai-trending-card"));
    await shot(page, "s2a-categories-trending-nothing-chosen", w, { continueOn: false });
    await page.click(`${tid("ai-category")}:has-text("Animals & nature")`);
    await shot(page, "s2a-categories-trending-animals-chosen", w, { continueOn: true });
    await cont(page);
    await page.waitForSelector(`${tid("ai-idea")}`);
    await shot(page, "s2b-themes-animals-nothing-chosen", w, { continueOn: false });
    const desc = await page.$$eval(`${tid("ai-idea")} .ai-g-opt-desc`, (els) => els.map((e) => e.textContent));
    if (desc[0] !== "Ballenas, delfines, tortugas marinas, pulpo") fail(`s2b-${w}: Spanish book should describe Ocean animals in Spanish: ${desc[0]}`);
    await page.click(`${tid("ai-idea")} >> nth=0`);
    await shot(page, "s2b-themes-animals-ocean-chosen", w, { continueOn: true });
    // All categories goes back, the category is still picked.
    await page.click(tid("ai-g-all"));
    await page.waitForSelector(tid("ai-category"));
    if ((await page.$eval(`${tid("ai-category")}:has-text("Animals & nature")`, (b) => b.getAttribute("aria-checked"))) !== "true") fail(`s2b-${w}: All categories lost the category`);
    await cont(page);
    // Typing a theme on a category's themes keeps that view and the focus in the field (no jump to the categories).
    await page.click(tid("ai-own-open"));
    await page.keyboard.type("Garden birds");
    if (!(await page.$(tid("ai-idea"))) || (await page.$eval(tid("ai-theme-input"), (e) => document.activeElement === e && e.value)) !== "Garden birds") fail(`s2b-${w}: typing a theme left the themes view or lost focus`);
    // Continue takes the typed theme; going back lands on the categories with none selected and the text still there.
    await cont(page);
    await page.waitForSelector(tid("ai-reader-kids"));
    await page.click(`${tid("ai-summary-theme")} button`);
    await page.waitForSelector(tid("ai-category"));
    if ((await page.$$(`${tid("ai-category")}[aria-checked="true"]`)).length || (await page.inputValue(tid("ai-theme-input"))) !== "Garden birds") fail(`s2-${w}: typed theme and a selected category side by side`);
    await page.click(`${tid("ai-category")}:has-text("Animals & nature")`);
    await cont(page);
    await page.click(`${tid("ai-idea")} >> nth=0`);
    await cont(page);
    await page.waitForSelector(tid("ai-reader-kids"));
    await shot(page, "s3a-reader-nothing-chosen", w, { continueOn: false });
    if (await page.$("input:not([type=checkbox]), textarea")) fail(`s3a-${w}: there should be no reader text field`);
    await page.click(tid("ai-reader-seniors"));
    await shot(page, "s3a-reader-seniors-chosen", w, { continueOn: true });
    await cont(page);
    await page.waitForSelector(tid("ai-tone-calm"));
    await shot(page, "s3b-tone-nothing-chosen", w, { continueOn: false });
    await page.click(tid("ai-tone-calm"));
    await shot(page, "s3b-tone-calm-chosen", w, { continueOn: true });
    await cont(page);
    await page.waitForSelector(tid("ai-create"));
    const s4 = await page.textContent(tid("ai-guided"));
    if (!/1 credit per book draft · 40 of 40 credits left/.test(s4)) fail(`s4-${w}: credits line: ${s4.slice(-300)}`);
    await shot(page, "s4-what-to-write-default", w, { continueOn: true });
    await page.check("#ai-want-themes");
    await shot(page, "s4-what-to-write-chosen", w, { continueOn: true });
    // Change opens the puzzle mix controls; Edit goes back and keeps later answers.
    await page.click(tid("ai-mix-change"));
    await page.waitForSelector("#ai-count");
    await shot(page, "s4-what-to-write-mix-open", w, { continueOn: true });
    await page.click(`${tid("ai-summary-reader")} button`);
    if (!(await isOn(page, "ai-reader-seniors"))) fail(`edit-${w}: reader lost after Edit`);
    await page.click(`${tid("ai-summary-theme")} button`);
    if (!(await isOn(page, "ai-category") .catch(() => false)) && (await page.$$(`${tid("ai-category")}[aria-checked="true"]`)).length !== 1) fail(`edit-${w}: category lost after Edit`);
    await ctx.close();
  }
  // ---- Trending themes view
  {
    const { page, ctx } = await open(w, "word-search", TRENDING);
    await pickLanguage(page, "es");
    await page.click(tid("ai-trending-card"));
    await cont(page);
    await page.waitForSelector(tid("ai-trending-row"));
    await shot(page, "s2b-trending-themes", w, { continueOn: false });
    await page.click(`${tid("ai-trending-row")} >> nth=1`);
    await cont(page);
    await page.waitForSelector(tid("ai-reader-kids"));
    if (!(await page.textContent(tid("ai-summary-theme"))).includes("Cozy cats")) fail(`trending-${w}: theme summary`);
    await ctx.close();
  }
  // ---- No Trending data: the card is hidden and nothing says why; type your own
  {
    const { page, ctx } = await open(w, "word-search", NO_TRENDING);
    await pickLanguage(page, "es");
    await page.waitForSelector(tid("ai-category"));
    if (await page.$(tid("ai-trending-card"))) fail(`no-trending-${w}: Trending card shown without data`);
    await shot(page, "s2a-categories-no-trending-nothing-chosen", w, { continueOn: false });
    await page.click(tid("ai-own-open"));
    await page.fill(tid("ai-theme-input"), "Garden birds for seniors");
    await shot(page, "s2a-categories-type-your-own-open", w, { continueOn: true });
    // A category closes and clears the typed theme (latest wins).
    await page.click(`${tid("ai-category")}:has-text("Hobbies")`);
    if (await page.$(tid("ai-theme-input"))) fail(`own-${w}: field should close when a category is picked`);
    await ctx.close();
  }
  // ---- crossword and sudoku: the same four steps, Spanish
  for (const tool of ["crossword", "sudoku"]) {
    const { page, ctx } = await open(w, tool, NO_TRENDING);
    const t0 = await page.textContent(tid("ai-guided"));
    if (!/Step 1 of 4 · Book language/.test(t0) || !t0.includes("Which language is your book in?")) fail(`${tool}-${w}: step 1`);
    await pickLanguage(page, "es");
    await typeTheme(page, "Jardín de otoño");
    await pickReader(page, "adults", "calm");
    await page.waitForSelector(tid("ai-create"));
    const t4 = await page.textContent(tid("ai-guided"));
    if (tool === "sudoku") {
      if (!/Book title/.test(t4) || !/Theme line/.test(t4) || !/Intro \(welcome note\)/.test(t4) || /Word list|Words and clues|A theme for each puzzle/.test(t4)) fail(`sudoku-${w}: step 4 should keep only the title, theme line and intro`);
      if (await page.$("#ai-count")) fail(`sudoku-${w}: sudoku has no mix controls here`);
    } else if (!/Words and clues for each puzzle/.test(t4)) fail(`crossword-${w}: step 4 words option`);
    if (tool === "crossword") await shot(page, "x-crossword-s4", w, { continueOn: true });
    else await shot(page, "x-sudoku-s4", w, { continueOn: true });
    await ctx.close();
  }
}
await browser.close();
if (errors.length) {
  console.error(`${errors.length} problem(s)`);
  process.exit(1);
}
console.log("all good");
