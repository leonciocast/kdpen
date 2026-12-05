// Create with AI screenshots with mocked /api/ai/* answers (no AWS, no credits):
//   BASE_URL=http://localhost:3000 OUT=review/ai node scripts/ai-ui-shots.mjs
// Needs the app running with the test sign-in (scripts/mock-booktol.mjs). Shoots each key state at
// 1440 and 390 wide, and fails on console errors or any raw server text on screen.
import { chromium } from "playwright";
import { signIn } from "./lib/e2e-signin.mjs";
import fs from "node:fs";

/** Guided prompt (Figma 417-10447): type a theme, then Continue through Reader to "What should Booktol write?". */
async function guided(page, theme) {
  await page.fill("#ai-theme", theme);
  await page.click('[data-testid="ai-g-continue"]');
  await page.click('[data-testid="ai-g-continue"]');
  await page.waitForSelector('[data-testid="ai-create"]');
}
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.env.OUT ?? "review/ai";
fs.mkdirSync(OUT, { recursive: true });
const RUN = "6c3f0f5e-8f1e-4c47-9b0e-2a51b1a0c001";
const credits = (o = {}) => ({ creditsLeft: 31, monthlyCredits: 40, resetDate: "2027-01-01", singleRegeneratesLeft: 44, ...o });
const WS = {
  "Ocean animals": ["OCTOPUS", "DOLPHIN", "SEA TURTLE", "JELLYFISH", "STARFISH", "WHALE"],
  "Coral reef": ["CORAL", "CLOWNFISH", "SEA SPONGE", "ANEMONE", "REEF", "SEAHORSE"],
};
const CW = {
  "Ocean animals": [["OCTOPUS", "Sea animal with eight arms"], ["DOLPHIN", "Smart sea mammal that clicks and whistles"], ["JELLYFISH", "See-through sea creature that can sting"], ["STARFISH", "Sea star with five arms"], ["WHALE", "Largest animal in the ocean"], ["SEAHORSE", "Small fish that swims upright"]],
  "Coral reef": [["CORAL", "Reef builder that looks like a rock"], ["CLOWNFISH", "Orange fish that lives in an anemone"], ["ANEMONE", "Stinging home for a clownfish"], ["REEF", "Underwater ridge full of life"]],
};
const SU = { title: "Calm Sudoku for Travel", subtitle: "Relaxing puzzles for trips, waiting rooms and quiet evenings", intro: "Welcome! These puzzles start gentle and grow more challenging as you go. Take your time, keep a pencil handy, and enjoy a quiet moment wherever you are.", howTo: "Fill every row, column and box with 1 to 9 once each. Start with the rows that have the most numbers.", description: "100 calm sudoku puzzles." };

const S = { usage: credits(), enabled: true, fail: null, hold: false, singleFail: false, spare: 0 };
let release = () => {};
const errors = [];
const browser = await chromium.launch();

async function route(r) {
  const url = new URL(r.request().url());
  const p = url.pathname;
  if (p === "/api/ai/usage") return r.fulfill({ json: { enabled: S.enabled, pictures: false, ...S.usage } });
  const body = r.request().postDataJSON() ?? {};
  const single = body.regenerate === true;
  if (S.hold && !single && p !== "/api/ai/plan") await new Promise((res) => (release = res));
  if (single && S.singleHold) await new Promise((res) => (release = res));
  if (S.fail && !single) return r.fulfill({ status: S.fail === "credits" ? 429 : 502, json: S.fail === "credits" ? { error: "x", code: "limit-credits" } : { error: "ThrottlingException: raw AWS text that must never show", code: "ai-unavailable" } });
  if (single && S.singleFail) return r.fulfill({ status: 502, json: { error: "ServiceUnavailableException raw", code: "ai-unavailable" } });
  const c = credits({ ...S.usage, singleRegeneratesLeft: S.usage.singleRegeneratesLeft - (single ? 1 : 0), creditsLeft: S.usage.creditsLeft - (single || body.runId ? 0 : 1) });
  if (p === "/api/ai/plan") return r.fulfill({ json: { title: "Under the Sea", subtitle: "", intro: "x".repeat(30), description: "x".repeat(30), puzzleTitles: Object.keys(body.tool === "crossword" ? CW : WS).slice(0, body.puzzleCount), runId: RUN, credits: c } });
  if (p === "/api/ai/word-search/words") {
    S.spare++;
    return r.fulfill({ json: { puzzles: body.titles.map((t) => ({ title: t, words: single ? [...WS[t], `KELP`, "SQUID", "SHARK"].slice(-3 + (S.spare % 3)) : WS[t] })), notes: [], runId: RUN, credits: c } });
  }
  if (p === "/api/ai/crossword/words") return r.fulfill({ json: { puzzles: body.titles.map((t) => ({ title: t, entries: (single ? [...CW[t], ["SQUID", "Ten-armed sea animal"], ["SHARK", "Fish with rows of sharp teeth"]] : CW[t]).map(([answer, clue]) => ({ answer, clue, revised: false })) })), notes: [], checkedBy: "test", runId: RUN, credits: c } });
  if (p === "/api/ai/sudoku/front-matter") return r.fulfill({ json: { ...SU, title: single ? "Peaceful Sudoku for the Road" : SU.title, notes: [], runId: RUN, credits: c } });
  return r.fulfill({ status: 404, json: { error: "x" } });
}

async function newPage(w) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w > 500 ? 900 : 844 }, deviceScaleFactor: 1 });
  await signIn(ctx, BASE);
  await ctx.route("**/api/ai/**", route);
  const page = await ctx.newPage();
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errors.push(`${page.url()}: ${m.text()}`));
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e}`));
  page.on("dialog", (d) => d.accept());
  await page.addInitScript(() => localStorage.clear());
  return page;
}
const pause = (page, ms = 300) => page.waitForTimeout(ms);
async function shot(page, name) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.addStyleTag({ content: ".Toastify{display:none!important} *{caret-color:transparent!important}" });
  await pause(page, 250);
  const raw = await page.evaluate(() => document.body.innerText);
  if (/Exception|ThrottlingException|raw AWS|\b5\d\d\b error/i.test(raw)) errors.push(`${name}: raw server text visible`);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  console.log("shot", name);
}
const reset = (o = {}) => Object.assign(S, { usage: credits(), enabled: true, fail: null, hold: false, singleFail: false, singleHold: false, ...o });

async function listTool(w, tool) {
  const tag = `${tool === "word-search" ? "ws" : "cw"}-${w}`;
  const path = tool === "word-search" ? "/word-search" : "/cross-word";
  reset();
  const page = await newPage(w);
  await page.goto(BASE + path);
  await page.waitForSelector('[data-testid="choose-ai"]');
  await page.click('[data-testid="choose-ai"]');
  await page.waitForSelector("#ai-theme");
  await guided(page, "Ocean animals for kids");
  await page.fill("#ai-count", "2");
  await page.evaluate(() => document.activeElement?.blur());
  await shot(page, `${tag}-2-prompt`);
  S.hold = true;
  await page.click('[data-testid="ai-create"]');
  await page.waitForSelector('[data-testid="ai-generating"]');
  await pause(page, tool === "crossword" ? 4300 : 500);
  await shot(page, `${tag}-3-generating`);
  S.hold = false;
  release();
  await page.waitForSelector('[data-testid="ai-theme-panel"]');
  await shot(page, `${tag}-4-preview`);
  // Editing one row, regenerating another (Figma preview frame shows both).
  const firstEdit = page.locator('[data-testid="ai-theme-panel"]').first().locator('button[aria-label^="Edit"]').nth(tool === "crossword" ? 2 : 2);
  await firstEdit.click();
  S.singleHold = true;
  await page.locator('[data-testid="ai-theme-panel"]').nth(1).locator('button[aria-label^="Regenerate "]').nth(tool === "crossword" ? 2 : 2).click();
  await pause(page, 300);
  await shot(page, `${tag}-5-edit-and-regenerating`);
  S.singleHold = false;
  release();
  await pause(page, 400);
  await page.locator('button[aria-label="Cancel"]').first().click().catch(() => {});
  // One regenerate fails: the row keeps the old word with Try again.
  S.singleFail = true;
  await page.locator('[data-testid="ai-theme-panel"]').first().locator('button[aria-label^="Regenerate "]').nth(1).click();
  await pause(page, 500);
  await shot(page, `${tag}-6-item-failed`);
  S.singleFail = false;
  // Free regenerates used up.
  S.usage = credits({ singleRegeneratesLeft: 1 });
  
  await page.locator('[data-testid="ai-theme-panel"]').first().locator('button[aria-label^="Regenerate "]').first().click({ trial: false }).catch(() => {});
  await pause(page, 300);
  await shot(page, `${tag}-7-regenerate-limit`);
  // Continue → Check your list.
  await page.click('[data-testid="ai-continue"]');
  await page.waitForSelector('[data-question="list"]');
  await shot(page, `${tag}-8-check-your-list`);
  await page.close();

  // Error and used-up states.
  for (const [fail, name] of [["error", "9-error"], ["credits", "10-credits-used"]]) {
    reset({ fail });
    const p2 = await newPage(w);
    await p2.goto(BASE + path);
    await p2.click('[data-testid="choose-ai"]');
    await guided(p2, "Space");
    await p2.click('[data-testid="ai-create"]');
    await p2.waitForSelector(fail === "error" ? '[data-testid="ai-error"]' : '[data-testid="ai-used-up"]');
    await shot(p2, `${tag}-${name}`);
    await p2.close();
  }
}

async function step1(w, tool) {
  const tag = { "word-search": "ws", crossword: "cw", sudoku: "su" }[tool] + `-${w}`;
  const path = { "word-search": "/word-search", crossword: "/cross-word", sudoku: "/sudoku" }[tool];
  for (const [o, name] of [[{}, "1-step1"], [{ usage: credits({ creditsLeft: 0 }) }, "1b-step1-credits-used"], [{ enabled: false }, "1c-step1-ai-off"]]) {
    reset(o);
    const page = await newPage(w);
    await page.goto(BASE + path);
    await page.waitForSelector('[data-question]');
    await pause(page, 600);
    if (name === "1-step1" || name === "1b-step1-credits-used") await page.waitForSelector('[data-testid="choose-ai"]');
    if (name === "1c-step1-ai-off" && (await page.$('[data-testid="choose-ai"]'))) errors.push(`${tag}: AI card shown while off`);
    await shot(page, `${tag}-${name}`);
    await page.close();
  }
}

async function sudoku(w) {
  const tag = `su-${w}`;
  reset();
  const page = await newPage(w);
  await page.goto(BASE + "/sudoku");
  await page.click('[data-testid="quick-1"]');
  await page.waitForSelector('[data-question="counts"]');
  await page.click('[data-testid="wizard-back"]');
  await page.click('[data-testid="choose-ai"]');
  await page.waitForSelector("#ai-theme");
  await guided(page, "Calm puzzles for travel");
  await page.evaluate(() => document.activeElement?.blur());
  await shot(page, `${tag}-2-prompt`);
  S.hold = true;
  await page.click('[data-testid="ai-create"]');
  await page.waitForSelector('[data-testid="ai-generating"]');
  await pause(page, 1800);
  await shot(page, `${tag}-3-generating`);
  S.hold = false;
  release();
  await page.waitForSelector('[data-testid="ai-item-title"]');
  await shot(page, `${tag}-4-preview`);
  await page.click('[data-testid="ai-item-intro"] button[aria-label^="Edit"]');
  S.singleHold = true;
  await page.click('[data-testid="ai-item-title"] button[aria-label^="Regenerate"]');
  await pause(page, 300);
  await shot(page, `${tag}-5-edit-and-regenerating`);
  S.singleHold = false;
  release();
  await pause(page, 400);
  await page.click('[data-testid="ai-item-intro"] button[aria-label^="Save"]');
  await page.click('[data-testid="ai-continue"]');
  await page.waitForSelector('[data-question="counts"]');
  const meta = await page.textContent('[data-testid="question-meta"]');
  if (!/Question 2 of 2/.test(meta ?? "")) errors.push(`${tag}: Continue went to "${meta}", expected Question 2 of 2`);
  const fm = await page.evaluate(() => [localStorage.getItem("puzzle-generator.front-matter.v1.sudoku"), localStorage.getItem("puzzle-generator.extras.v1.sudoku")]);
  if (!fm[0]?.includes("Peaceful Sudoku") || !fm[1]?.includes("Welcome!")) errors.push(`${tag}: title/intro not saved for Export (${fm})`);
  await shot(page, `${tag}-6-continue-counts`);
  await page.close();
  for (const [fail, name] of [["error", "9-error"], ["credits", "10-credits-used"]]) {
    reset({ fail });
    const p2 = await newPage(w);
    await p2.goto(BASE + "/sudoku");
    await p2.click('[data-testid="choose-ai"]');
    await guided(p2, "Travel");
    await p2.click('[data-testid="ai-create"]');
    await p2.waitForSelector(fail === "error" ? '[data-testid="ai-error"]' : '[data-testid="ai-used-up"]');
    await shot(p2, `${tag}-${name}`);
    await p2.close();
  }
}

for (const w of [1440, 390]) {
  for (const t of ["word-search", "crossword", "sudoku"]) await step1(w, t);
  await listTool(w, "word-search");
  await listTool(w, "crossword");
  await sudoku(w);
}
await browser.close();
if (errors.length) {
  console.error("PROBLEMS:\n" + errors.join("\n"));
  process.exit(1);
}
console.log("ok: no console errors, no raw server text");
