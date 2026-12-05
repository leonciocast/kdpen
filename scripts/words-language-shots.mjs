// Book language screenshots at 1440 and 390: guided "Book language" step (word search, crossword, Sudoku),
// the "Book language: English | Spanish" toggle, and a Spanish word search built in the app.
// PDF puzzle + solution pages are produced by scripts/words-language-review.ts.
//   BASE_URL=http://localhost:3010 OUT=review/words-language node scripts/words-language-shots.mjs
// Needs the app on the test sign-in (scripts/mock-booktol.mjs) with BEDROCK_MOCK=1 BEDROCK_DISABLED=0.
import { chromium } from "playwright";
import { signIn } from "./lib/e2e-signin.mjs";
import fs from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3010";
const OUT = process.env.OUT ?? "review/words-language";
fs.mkdirSync(OUT, { recursive: true });
const errors = [];
const fail = (m) => {
  errors.push(m);
  console.log("FAIL", m);
};
const browser = await chromium.launch();

async function open(w, path) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w > 500 ? 900 : 844 }, deviceScaleFactor: 1 });
  await signIn(ctx, BASE);
  await ctx.route("**/api/ai/usage", (r) => r.fulfill({ json: { enabled: true, pictures: false, creditsLeft: 31, monthlyCredits: 40, resetDate: "2027-01-01", singleRegeneratesLeft: 44 } }));
  const page = await ctx.newPage();
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && fail(`${page.url()}: ${m.text()}`));
  page.on("pageerror", (e) => fail(`${page.url()}: ${e}`));
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("wl-init")) {
      localStorage.clear();
      sessionStorage.setItem("wl-init", "1");
    }
  });
  await page.goto(BASE + path);
  return { page, ctx };
}
// The "Check your list" panel header is a few px wider than a phone from 10 words on, with English words too (not part of this work).
const KNOWN_WIDE = /^list-/;
async function shot(page, name) {
  await page.evaluate(() => document.activeElement?.blur());
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.addStyleTag({ content: ".Toastify{display:none!important} *{caret-color:transparent!important}" });
  await page.waitForTimeout(300);
  const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  if (over && !(KNOWN_WIDE.test(name) && name.endsWith("-390"))) fail(`${name}: horizontal overflow`);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  console.log("shot", name);
}
const checked = (page, id) => page.$eval(`[data-testid="${id}"]`, (b) => b.getAttribute("aria-checked"));

for (const w of [1440, 390]) {
  // ---- guided Create with AI, word search
  {
    const { page, ctx } = await open(w, "/word-search");
    await page.waitForSelector('[data-testid="choose-ai"]');
    await page.click('[data-testid="choose-ai"]');
    await page.waitForSelector('[data-testid="ai-guided"]');
    const text = await page.textContent('[data-testid="ai-guided"]');
    if (!text.includes("Four short questions")) fail(`${w}: lead is not Four short questions`);
    if (!text.includes("Book language")) fail(`${w}: guided step is not titled Book language`);
    if (!(await page.$eval('[data-testid="ai-g-continue"]', (b) => b.disabled))) fail(`${w}: Continue should be off with nothing chosen`);
    if (await page.$('[data-testid="ai-words-accent-tip"]')) fail(`${w}: accent tip shown with nothing chosen`);
    await shot(page, `guided-step1-nothing-chosen-${w}`);
    await page.click('[data-testid="ai-words-es"]');
    if ((await checked(page, "ai-words-es")) !== "true") fail(`${w}: Spanish card not selected`);
    await page.waitForSelector('[data-testid="ai-words-accent-tip"]');
    await shot(page, `guided-step1-spanish-${w}`);
    await page.click('[data-testid="ai-g-continue"]');
    await page.waitForSelector('[data-testid="ai-summary-words"]');
    await page.waitForSelector('[data-testid="ai-trending-row"], [data-testid="ai-trending-fallback"]');
    const s2 = await page.textContent('[data-testid="ai-guided"]');
    if (!/2 of 4/.test(s2) || !/Book language\s*·\s*Spanish/.test(s2) || !s2.includes("Trending now")) fail(`${w}: step 2 copy ${s2.slice(0, 160)}`);
    await shot(page, `guided-step2-theme-${w}`);
    await page.click('[data-testid="ai-idea"] >> nth=0').catch(async () => {
      await page.click('[data-testid="ai-more-toggle"]');
      await page.click('[data-testid="ai-idea"] >> nth=0');
    });
    await page.click('[data-testid="ai-g-continue"]');
    await page.waitForSelector('[data-testid="ai-reader-kids"]');
    await shot(page, `guided-step3-reader-${w}`);
    await page.click('[data-testid="ai-g-continue"]');
    await page.waitForSelector('[data-testid="ai-create"]');
    await shot(page, `guided-step4-write-${w}`);
    // Edit on the words summary goes back to step 1, still Spanish.
    await page.click('[data-testid="ai-summary-words"] button');
    await page.waitForSelector('[data-testid="ai-words-es"]');
    if ((await checked(page, "ai-words-es")) !== "true") fail(`${w}: Edit lost the Spanish choice`);
    // Create with AI (mock) in Spanish: the check screen lists Spanish words with accents.
    await page.click('[data-testid="ai-g-continue"]');
    await page.waitForSelector('[data-testid="ai-g-continue"]');
    for (let i = 0; i < 2; i++) await page.click('[data-testid="ai-g-continue"]');
    await page.click('[data-testid="ai-create"]');
    await page.waitForSelector('[data-testid="ai-continue"]', { timeout: 60000 });
    const body = await page.textContent("body");
    if (!/CORAZÓN|NIÑO|CAFÉ/.test(body)) fail(`${w}: AI check screen has no Spanish words with accents`);
    await shot(page, `ai-check-spanish-${w}`);
    await page.click('[data-testid="ai-continue"]');
    await page.waitForSelector('[data-testid="word-list"]');
    const list = await page.textContent('[data-testid="word-list"]');
    if (!/CORAZÓN/.test(list) || !/grid: CORAZON/.test(list)) fail(`${w}: kept list should show CORAZÓN with grid: CORAZON`);
    await shot(page, `list-spanish-${w}`);
    await ctx.close();
  }

  // ---- manual word search: toggle on Add words and on Puzzle settings, in sync
  {
    const { page, ctx } = await open(w, "/word-search");
    await page.waitForSelector('[data-testid="choose-type"]');
    await page.click('[data-testid="choose-type"]');
    await page.waitForSelector('[data-testid="words-language-toggle"]');
    if ((await checked(page, "words-lang-en")) !== "true") fail(`${w}: English is not the default`);
    await shot(page, `manual-add-words-english-${w}`);
    await page.click('[data-testid="words-lang-es"]');
    if ((await checked(page, "words-lang-es")) !== "true") fail(`${w}: toggle did not switch to Spanish`);
    await page.fill("#wordInput", "corazón\nniño\ncafé\njardín\npingüino\nabuela\nárbol\ncanción\nmañana\nsol");
    await shot(page, `manual-add-words-spanish-${w}`);
    await page.click('[data-testid="wizard-next"]');
    await page.waitForSelector('[data-question="theme"]');
    await page.click('[data-testid="wizard-skip"]');
    await page.waitForSelector('[data-testid="word-list"]');
    const list = await page.textContent('[data-testid="word-list"]');
    if (!/CORAZÓN/.test(list) || !/PINGÜINO/.test(list) || !/NIÑO/.test(list)) fail(`${w}: typed Spanish words lost accents: ${list.slice(0, 120)}`);
    await shot(page, `list-typed-spanish-${w}`);
    await page.click('[data-testid="wizard-next"]');
    await page.waitForSelector('[data-question="difficulty"]');
    if ((await checked(page, "words-lang-es")) !== "true") fail(`${w}: settings toggle out of sync (want Spanish)`);
    await shot(page, `manual-word-search-spanish-${w}`);
    await page.click('[data-testid="words-lang-en"]');
    await shot(page, `manual-word-search-english-${w}`);
    await page.click('[data-testid="words-lang-es"]');
    // Build the grids with the real worker: Spanish words placed from their grid form, Ñ in the filler, no accents in cells.
    await page.click('[data-testid="wizard-next"]'); // size
    await page.click('[data-testid="wizard-next"]'); // rules
    await page.click('[data-testid="wizard-next"]'); // place words
    await page.click('[data-testid="mode-auto"]');
    await page.waitForSelector('[data-question="puzzles"] svg text', { timeout: 120000 });
    const cells = await page.$$eval('[data-question="puzzles"] svg text', (els) => els.map((e) => e.textContent ?? ""));
    const letters = cells.filter((c) => c.length === 1);
    if (letters.length < 100) fail(`${w}: grid cells not found (${letters.length})`);
    if (letters.some((c) => !/^[A-ZÑ]$/.test(c))) fail(`${w}: grid has a letter outside A–Z and Ñ: ${[...new Set(letters.filter((c) => !/^[A-ZÑ]$/.test(c)))]}`);
    if (!letters.includes("Ñ")) fail(`${w}: no Ñ in the grid`);
    await shot(page, `grid-spanish-${w}`);
    await ctx.close();
  }

  // ---- crossword: toggle on the first questions and on the build question
  {
    const { page, ctx } = await open(w, "/cross-word");
    await page.waitForSelector('[data-testid="words-language-toggle"]');
    if ((await checked(page, "words-lang-en")) !== "true") fail(`${w}: crossword English is not the default`);
    await shot(page, `manual-crossword-english-${w}`);
    await page.click('[data-testid="words-lang-es"]');
    await shot(page, `manual-crossword-spanish-${w}`);
    // Create with AI for crosswords: step 1 is the same book language (already Spanish via the toggle).
    await page.click('[data-testid="choose-ai"]');
    await page.waitForSelector('[data-testid="ai-guided"]');
    if ((await checked(page, "ai-words-es")) !== "true") fail(`${w}: crossword guided step is not in sync with the toggle`);
    await page.click('[data-testid="ai-g-continue"]');
    await page.waitForSelector('[data-testid="ai-trending-row"], [data-testid="ai-trending-fallback"]');
    await page.click('[data-testid="ai-theme-input"]');
    await page.fill('[data-testid="ai-theme-input"]', "Autumn garden");
    await page.click('[data-testid="ai-g-continue"]');
    await page.click('[data-testid="ai-g-continue"]');
    await page.click('[data-testid="ai-create"]');
    await page.waitForSelector('[data-testid="ai-continue"]', { timeout: 60000 });
    const cwBody = await page.textContent("body");
    if (!/CORAZÓN|NIÑO|CAFÉ/.test(cwBody)) fail(`${w}: crossword AI answers are not Spanish with accents`);
    if (!/Órgano que bombea|Chico joven|Bebida caliente|¿Ave del hielo/.test(cwBody)) fail(`${w}: crossword AI clues should be Spanish`);
    if (/Spanish word with \d+ letters/.test(cwBody) || /Heart, in Spanish/.test(cwBody)) fail(`${w}: crossword AI clues came back in English`);
    await shot(page, `ai-check-crossword-spanish-${w}`);
    await ctx.close();
  }

  // ---- Sudoku: Book language guided step (grids stay numbers; book text will be Spanish)
  {
    const { page, ctx } = await open(w, "/sudoku");
    await page.waitForSelector('[data-testid="words-language-toggle"], [data-testid="choose-ai"]');
    const toggle = await page.$('[data-testid="words-language-toggle"]');
    if (!toggle) fail(`${w}: sudoku is missing the Book language toggle`);
    else if ((await checked(page, "words-lang-en")) !== "true") fail(`${w}: sudoku English is not the default`);
    await shot(page, `manual-sudoku-english-${w}`);
    await page.click('[data-testid="words-lang-es"]');
    await shot(page, `manual-sudoku-spanish-${w}`);
    const ai = await page.$('[data-testid="choose-ai"]');
    if (ai) {
      await page.click('[data-testid="choose-ai"]');
      await page.waitForSelector('[data-testid="ai-guided"]');
      const t = await page.textContent('[data-testid="ai-guided"]');
      if (!t.includes("Book language") || !/1 of 4/.test(t)) fail(`${w}: sudoku guided is not the 4-step Book language flow`);
      if ((await checked(page, "ai-words-es")) !== "true") fail(`${w}: sudoku guided step is not in sync with the toggle`);
      if (!t.includes("The puzzles stay numbers")) fail(`${w}: sudoku cards should say the puzzles stay numbers`);
      await shot(page, `guided-sudoku-spanish-${w}`);
    } else fail(`${w}: sudoku Create with AI is missing`);
    await ctx.close();
  }
}

await browser.close();
console.log(errors.length ? `${errors.length} problem(s)` : "all good");
process.exit(errors.length ? 1 : 0);
