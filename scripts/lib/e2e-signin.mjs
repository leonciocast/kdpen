// Every browser context the e2e scripts open signs in first, because the tools are paid-only.
// Works against scripts/mock-booktol.mjs (picks the "paid" test user). If the server has no gate
// configured, the sign-in step simply finds nothing to click and the script carries on.
export function signInEveryContext(browser, bases) {
  const list = (Array.isArray(bases) ? bases : [bases]).filter(Boolean);
  const orig = browser.newContext.bind(browser);
  browser.newContext = async (...args) => {
    const ctx = await orig(...args);
    for (const base of list) await signIn(ctx, base);
    return ctx;
  };
  return browser;
}

export async function signIn(ctx, base, user = process.env.E2E_USER ?? "paid") {
  const page = await ctx.newPage();
  try {
    await page.goto(`${base}/auth/start?next=/`, { waitUntil: "domcontentloaded" });
    if (page.url().includes("/sso?")) {
      await Promise.all([page.waitForURL((u) => u.origin === new URL(base).origin && !u.pathname.startsWith("/auth/"), { timeout: 20000 }), page.click(`[data-user="${user}"]`)]);
    }
  } finally {
    await page.close();
  }
}
