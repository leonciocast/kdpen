// Drives the Calm creation flow v1 (guided Create with AI) in a browser: select, then Continue, on every view.
const tid = (id) => `[data-testid="${id}"]`;

/** Click Continue (waits until it is on, which is how "off until something is chosen" is checked by callers). */
export async function cont(page) {
  await page.waitForSelector(`${tid("ai-g-continue")}:not([disabled])`, { timeout: 8000 });
  await page.click(tid("ai-g-continue"));
}

/** Step 1: pick the book language and Continue. */
export async function pickLanguage(page, lang = "en") {
  await page.click(tid(`ai-words-${lang}`));
  await cont(page);
}

/** Step 2 with a typed theme ("Type a theme"), then Continue to the reader. */
export async function typeTheme(page, theme) {
  await page.waitForSelector(`${tid("ai-own-open")}, ${tid("ai-theme-input")}`);
  if (await page.$(tid("ai-own-open"))) await page.click(tid("ai-own-open"));
  await page.fill(tid("ai-theme-input"), theme);
  await cont(page);
}

/** Step 2 with a listed theme: a category, Continue, a theme, Continue. */
export async function listedTheme(page, category = "Animals & nature", index = 0) {
  await page.click(`${tid("ai-category")}:has-text("${category}")`);
  await cont(page);
  await page.click(`${tid("ai-idea")} >> nth=${index}`);
  await cont(page);
}

/** Step 3: the reader, Continue, the tone, Continue. */
export async function pickReader(page, reader = "kids", tone = "warm") {
  await page.click(tid(`ai-reader-${reader}`));
  await cont(page);
  await page.click(tid(`ai-tone-${tone}`));
  await cont(page);
}

/** From the start of the flow to "What should Booktol write?" (a typed theme unless `listed` is given). */
export async function walkGuided(page, { lang = "en", theme = "Ocean animals for kids", listed = null, reader = "kids", tone = "warm" } = {}) {
  await page.waitForSelector(tid("ai-guided"));
  await pickLanguage(page, lang);
  if (listed) await listedTheme(page, listed.category, listed.index ?? 0);
  else await typeTheme(page, theme);
  await pickReader(page, reader, tone);
  await page.waitForSelector(tid("ai-create"));
}
