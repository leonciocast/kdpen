// Booktol design check: node scripts/design-shots.mjs (app + scripts/mock-booktol.mjs running).
// Screenshots each tool in the states drawn in Figma (LHUbPjgNVPe7tL3VkNUERx, "Puzzle maker"), the upgrade
// screen and the account menu, at 1440 and 390 wide. Writes OUT/<width>/<name>.png. Fails on console errors.
import { chromium } from "playwright";
import { signIn } from "./lib/e2e-signin.mjs";
import fs from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.env.OUT ?? "review/design";
const browser = await chromium.launch();
const errors = [];
const check = (ok, what) => (console.log(`${ok ? "✓" : "✗"} ${what}`), ok || errors.push(`check failed: ${what}`));

async function run(width, height) {
  const dir = `${OUT}/${width}`;
  fs.mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width, height }, acceptDownloads: true });
  await signIn(ctx, BASE, "paid");
  const page = await ctx.newPage();
  page.on("console", (m) => m.type() === "error" && errors.push(`${width} ${page.url()}: ${m.text()}`));
  page.on("pageerror", (e) => errors.push(`${width} ${page.url()}: ${e}`));
  page.on("dialog", (d) => d.accept());
  await page.addInitScript(() => {
    const s = document.createElement("style");
    s.textContent = ".Toastify{display:none!important}";
    document.addEventListener("DOMContentLoaded", () => document.head.appendChild(s));
  });
  const pause = (ms = 350) => page.waitForTimeout(ms);
  const next = async () => {
    await page.click('[data-testid="wizard-next"]');
    await pause();
  };
  const shot = async (name) => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await pause(300);
    await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
    console.log(`${width}/${name}`);
  };

  // Word search: opens straight at "Add words" (no type step).
  await page.goto(BASE + "/word-search", { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle" });
  await shot("ws_1_add_words");
  if (width === 1440) {
    const crumbs = await page.$$eval(".bt-crumbs a", (as) => as.map((a) => [a.textContent, a.href]));
    check(JSON.stringify(crumbs) === JSON.stringify([["KDP Create", "https://booktol.com/kdp-create"], ["Low content", "https://booktol.com/kdp-create/low-content"], ["Activity books", "https://booktol.com/kdp-create/low-content/activity-books"]]), "breadcrumb links to KDP Create › Low content › Activity books");
    check((await page.textContent('[data-testid="crumb-current"]')) === "Word search", "breadcrumb ends at the open tool");
    check(!(await page.$('[data-testid="ws-type-mystery"], [data-testid="ws-change-type"]')) && !!(await page.$('[data-testid="choose-paste"]')), "word search opens at Add words, no type step");
    const body = await page.locator("body").innerText();
    check(!/Puzzle Generator|Murder Mystery|Hidden picture|Secret code|Sign in\b/i.test(body), "no 'Puzzle Generator', mystery, hidden types or Sign in button on screen");
    check((await page.title()).includes("Booktol") && !(await page.title()).includes("Puzzle Generator"), `tab title says Booktol (${await page.title()})`);
    const icons = await page.$$eval('link[rel="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]', (ls) => ls.map((l) => l.getAttribute("href")));
    check(["/favicon.svg", "/favicon-32x32.png", "/favicon-16x16.png", "/favicon.ico", "/apple-touch-icon.png", "/site.webmanifest"].every((h) => icons.includes(h)), `favicon links: ${icons.join(", ")}`);
    for (const h of icons) check((await page.request.get(BASE + h)).ok(), `${h} is served`);
    await page.click('[data-testid="account-button"]');
    const menu = await page.$$eval('[data-testid="account-menu"] a', (as) => as.map((a) => [a.textContent.trim(), a.getAttribute("href")]));
    check(JSON.stringify(menu) === JSON.stringify([["Account", "https://booktol.com/apps/user-profile/profile"], ["Billing", "https://booktol.com/api/billing/login"], ["Sign out", "/auth/signout"]]), `account menu: ${JSON.stringify(menu)}`);
    check((await page.textContent('[data-testid="account-menu"]')).includes("paid@example.test"), "menu shows who is signed in");
    await page.keyboard.press("Escape");
  }
  await page.click('[data-testid="choose-type"]');
  await page.fill("#wordInput", "ICE CREAM\nSunshine\nBeach Ball\nSandcastle\nSeashell\nSurf\nWaves\nPicnic\nSunglasses\nSwim\nLemonade");
  await next();
  await page.fill("#themeInput", "Summer");
  await next();
  await next();
  await page.click('[data-testid="difficulty-medium"]');
  await next();
  await next();
  await page.click('[data-testid="placement-advanced"] > summary');
  await shot("ws_3_place_how_advanced_open");
  await page.click('[data-testid="mode-auto"]');
  await page.waitForSelector('[data-testid="puzzle-pager"], #active-grid', { timeout: 60000 });
  await pause(500);
  await next();
  await shot("ws_4_review");
  // Account menu open (signed-in header).
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.click('[data-testid="account-button"]');
  await pause(200);
  await page.screenshot({ path: `${dir}/header_account_menu.png`, clip: { x: 0, y: 0, width, height: 340 } });

  // Sudoku: Design step, first question.
  await page.goto(BASE + "/sudoku", { waitUntil: "networkidle" });
  await shot("sd_1_choose");
  await page.click('[data-testid="quick-1"]');
  await page.click('[data-testid="generate-sudoku"]');
  await page.waitForSelector("#sudoku-grid", { timeout: 120000 });
  await pause(400);
  await next();
  await page.waitForFunction(() => document.querySelector('[data-testid="design-preview"]')?.width > 50, null, { timeout: 30000 });
  await pause(700);
  await shot("sd_3_design");

  // Crossword: Build & review, "Your crosswords are ready".
  await page.goto(BASE + "/cross-word", { waitUntil: "networkidle" });
  await shot("cw_1_words");
  await page.click('[data-testid="choose-type"]');
  await page.fill("#clueInput", "MANGO - Tropical stone fruit with orange flesh\nBANANA - Long yellow fruit monkeys love\nPINEAPPLE - Spiky fruit with a leafy crown\nPEACH - Fuzzy summer fruit\nCHERRY - Small red fruit with a pit\nGRAPES - Grows in bunches on a vine\nKIWI - Brown and fuzzy outside, green inside\nAPPLE - Keeps the doctor away\nMELON - Big juicy fruit, like cantaloupe\nPLUM - Purple fruit that dries into a prune\nPEAR - Fruit shaped like a bell");
  await page.click('[data-testid="add-clues"]');
  await pause();
  await next();
  await page.click('[data-testid="build-crosswords"]');
  await page.waitForSelector("#cw-grid", { timeout: 60000 });
  await pause(400);
  await shot("cw_2_ready");
  await ctx.close();

  // Upgrade screen: a signed-in Booktol user without a plan.
  const free = await browser.newContext({ viewport: { width, height } });
  await signIn(free, BASE, "free");
  const fp = await free.newPage();
  fp.on("pageerror", (e) => errors.push(`${width} upgrade: ${e}`));
  await fp.goto(BASE + "/word-search", { waitUntil: "networkidle" });
  await fp.screenshot({ path: `${dir}/upgrade.png`, fullPage: true });
  if (width === 1440) {
    const t = await fp.locator("main").innerText();
    check(!/[$€£]\s?\d|\/mo\b|per month/i.test(t), "upgrade screen shows no price");
    check((await fp.getAttribute('[data-testid="gate-pricing"]', "href")) === "https://booktol.com/frontend-pages/pricing" && (await fp.textContent('[data-testid="gate-pricing"]')).trim() === "See plans", "See plans goes to booktol.com pricing");
    check((await fp.getAttribute('[data-testid="gate-back"]', "href")) === "https://booktol.com/kdp-create/low-content/activity-books", "Back to Activity books");
    check((await fp.textContent('[data-testid="crumb-current"]')) === "Word search", "upgrade breadcrumb names the tool asked for");
  }
  console.log(`${width}/upgrade`);
  await free.close();
}

for (const [w, h] of [[1440, 1000], [390, 844]]) await run(w, h);
await browser.close();
console.log(errors.length ? `ERRORS (${errors.length}):\n${errors.join("\n")}` : "No console errors.");
process.exit(errors.length ? 1 : 0);
