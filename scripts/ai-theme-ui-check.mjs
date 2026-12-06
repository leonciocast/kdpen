// Create with AI in the browser for Faith & calm themes and a typed "religion" theme, in Spanish and English, for word search,
// crossword and sudoku, while the server's first answers fail (502 / busy): the member must land on the review, never the error.
//   BASE_URL=http://localhost:3010 node scripts/ai-theme-ui-check.mjs
// Needs the app on the test sign-in (scripts/mock-booktol.mjs) with BEDROCK_MOCK=1 BEDROCK_DISABLED=0.
import { chromium } from "playwright";
import { signIn } from "./lib/e2e-signin.mjs";
import { listedTheme, pickLanguage, pickReader, typeTheme } from "./lib/calm-flow.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3010";
const PATH = { "word-search": "/word-search", crossword: "/cross-word", sudoku: "/sudoku" };
const API = { "word-search": "**/api/ai/word-search/words", crossword: "**/api/ai/crossword/words", sudoku: "**/api/ai/sudoku/front-matter" };
const tid = (id) => `[data-testid="${id}"]`;
const fails = [];
const browser = await chromium.launch();

async function run(tool, lang, theme) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await signIn(ctx, BASE);
  // The first two answers of the main AI call fail the way production did (a 502, then busy); the third works.
  let n = 0;
  await ctx.route(API[tool], async (route) => {
    if (route.request().method() === "POST" && n++ < 2) return route.fulfill({ status: n === 1 ? 502 : 429, json: n === 1 ? { error: "The AI answer didn't come out right. Please try again.", code: "ai-bad-output" } : { error: "busy", code: "limit-busy" } });
    return route.continue();
  });
  const page = await ctx.newPage();
  await page.addInitScript(() => localStorage.clear());
  await page.goto(BASE + PATH[tool]);
  if (tool === "sudoku") {
    await page.click(tid("quick-1"));
    await page.waitForSelector('[data-question="counts"]');
    await page.click(tid("wizard-back"));
  }
  await page.click(tid("choose-ai"));
  await page.waitForSelector(tid("ai-guided"));
  await pickLanguage(page, lang);
  if (theme === "typed") await typeTheme(page, lang === "es" ? "religión" : "religion");
  else await listedTheme(page, "Faith & calm", theme);
  await pickReader(page, "seniors", "calm");
  await page.click(tid("ai-create"));
  await page.waitForSelector(tid("ai-generating"));
  await page.waitForSelector(tid("ai-generating"), { state: "detached", timeout: 60000 });
  const label = `${tool} ${lang} ${theme === "typed" ? "typed religion" : `Faith & calm #${theme}`}`;
  if (await page.$(tid("ai-error"))) fails.push(`${label}: showed the error`);
  else if (n < 3) fails.push(`${label}: the failing answers were never retried (${n} calls)`);
  else console.log(`ok ${label} (${n} calls, no error)`);
  await ctx.close();
}

for (const tool of ["word-search", "crossword", "sudoku"])
  for (const lang of ["es", "en"])
    for (const theme of [0, 1, 2, 3, "typed"]) await run(tool, lang, theme);
await browser.close();
if (fails.length) {
  console.log(fails.join("\n"));
  process.exit(1);
}
console.log("all good");
