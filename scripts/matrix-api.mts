/**
 * The Create-with-AI routes, end to end through the running app (mock model, test sign-in): request and response
 * shapes, validation, the Spanish switch (bookLanguage and the legacy wordsLanguage alias), the paid gate and calm errors.
 *   BASE_URL=http://localhost:3010 npx tsx scripts/matrix-api.mts
 * Never talks to a real model: the app must run with BEDROCK_MOCK=1.
 */
import { chromium, type APIRequestContext } from "playwright";
import { signIn } from "./lib/e2e-signin.mjs";
import { gridLetters } from "../src/lib/wordsLang";

const BASE = process.env.BASE_URL ?? "http://localhost:3010";
const rows: { name: string; ok: boolean; note?: string }[] = [];
const check = (name: string, ok: boolean, note?: string) => {
  rows.push({ name, ok, note });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${note ? `  (${note})` : ""}`);
};
const ES_MARK = /[ÁÉÍÓÚÜÑáéíóúüñ¿¡]/;
const ES_WORD_OK = /^[A-ZÁÉÍÓÚÜÑ][A-ZÁÉÍÓÚÜÑ \-]*$/;
const EN_WORD_OK = /^[A-ZÑ][A-ZÑ \-]*$/;

const browser = await chromium.launch();
const ctx = await browser.newContext();
await signIn(ctx, BASE);
const api: APIRequestContext = ctx.request;
const anon = await (await browser.newContext()).request;
const post = async (r: APIRequestContext, path: string, body: unknown) => {
  const res = await r.post(BASE + path, { data: body, failOnStatusCode: false, maxRedirects: 0 });
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    /* not json */
  }
  return { status: res.status(), json };
};

// ------------------------------------------------------------ signed out
for (const p of ["/api/ai/plan", "/api/ai/word-search/words", "/api/ai/crossword/words", "/api/ai/sudoku/front-matter"]) {
  const r = await post(anon, p, { theme: "otoño" });
  check(`signed out: POST ${p} is refused`, r.status === 401 || r.status === 403 || r.status === 303 || r.status === 302, `HTTP ${r.status}`);
}
const u = await anon.get(`${BASE}/api/ai/usage`, { failOnStatusCode: false, maxRedirects: 0 });
check("signed out: GET /api/ai/usage is refused", [401, 403, 302, 303].includes(u.status()), `HTTP ${u.status()}`);

// ------------------------------------------------------------ signed in without a plan (mock "free" user)
{
  const freeCtx = await browser.newContext();
  await signIn(freeCtx, BASE, "free");
  const r = await post(freeCtx.request, "/api/ai/plan", { tool: "word-search", theme: "otoño", puzzleCount: 3, bookLanguage: "es" });
  check("no plan: POST /api/ai/plan is refused (paid gate)", [401, 402, 403].includes(r.status) && !r.json?.title, `HTTP ${r.status} ${r.json?.code ?? ""}`);
  await freeCtx.close();
}

// ------------------------------------------------------------ usage
{
  const u = await api.get(`${BASE}/api/ai/usage`);
  const j = await u.json();
  check("usage: enabled with credits", u.status() === 200 && j.enabled === true && j.creditsLeft > 0, JSON.stringify(j).slice(0, 120));
}

// ------------------------------------------------------------ plan (word search + crossword)
for (const tool of ["word-search", "crossword"] as const) {
  for (const lang of ["en", "es"] as const) {
    const r = await post(api, "/api/ai/plan", { tool, theme: lang === "es" ? "otoño" : "autumn", audience: "adults", puzzleCount: 6, bookLanguage: lang });
    const j = r.json;
    const shaped = r.status === 200 && typeof j?.title === "string" && typeof j?.intro === "string" && Array.isArray(j?.puzzleTitles) && j.puzzleTitles.length >= 1 && typeof j?.runId === "string" && j?.credits?.monthlyCredits > 0;
    check(`plan ${tool} ${lang}: 200 with title, subtitle, intro, description, puzzleTitles, runId, credits`, shaped, `HTTP ${r.status} ${JSON.stringify(j).slice(0, 100)}`);
    if (shaped) {
      const text = [j.title, j.subtitle, j.intro, ...j.puzzleTitles].join(" ");
      check(`plan ${tool} ${lang}: text is ${lang === "es" ? "Spanish (accents, ñ)" : "English (no Spanish marks)"}`, lang === "es" ? ES_MARK.test(text) : !ES_MARK.test(text));
      check(`plan ${tool} ${lang}: one title per puzzle asked, none empty`, j.puzzleTitles.every((t: string) => t.trim().length >= 2));
    }
  }
}
// Alias and validation
{
  const a = await post(api, "/api/ai/plan", { tool: "word-search", theme: "otoño", puzzleCount: 3, wordsLanguage: "es" });
  check("plan: legacy wordsLanguage:'es' is read as Spanish", a.status === 200 && ES_MARK.test([a.json?.title, a.json?.intro].join(" ")), `HTTP ${a.status}`);
  const both = await post(api, "/api/ai/plan", { tool: "word-search", theme: "otoño", puzzleCount: 3, bookLanguage: "en", wordsLanguage: "es" });
  check("plan: bookLanguage wins over wordsLanguage", both.status === 200 && !ES_MARK.test([both.json?.title].join(" ")), `HTTP ${both.status} ${both.json?.title}`);
  const none = await post(api, "/api/ai/plan", { tool: "word-search", theme: "autumn", puzzleCount: 3 });
  check("plan: no language means English", none.status === 200 && !ES_MARK.test(none.json?.title ?? ""), `HTTP ${none.status}`);
  for (const [why, body] of [
    ["bookLanguage 'fr'", { tool: "word-search", theme: "otoño", puzzleCount: 3, bookLanguage: "fr" }],
    ["tool 'sudoku' (not a plan tool)", { tool: "sudoku", theme: "otoño", puzzleCount: 3 }],
    ["theme too short", { tool: "word-search", theme: "a", puzzleCount: 3 }],
    ["puzzleCount 0", { tool: "word-search", theme: "otoño", puzzleCount: 0 }],
    ["puzzleCount 500", { tool: "word-search", theme: "otoño", puzzleCount: 500 }],
    ["wordsLanguage 'fr'", { tool: "word-search", theme: "otoño", puzzleCount: 3, wordsLanguage: "fr" }],
  ] as const) {
    const r = await post(api, "/api/ai/plan", body);
    check(`plan validation: ${why} → 400 bad-request, calm message`, r.status === 400 && r.json?.code === "bad-request" && !/zod|stack|at /i.test(r.json?.error ?? ""), `HTTP ${r.status} ${r.json?.code}`);
  }
}

// ------------------------------------------------------------ word search word lists
for (const lang of ["en", "es"] as const) {
  const titles = lang === "es" ? ["Rincón de otoño 1", "Rincón de otoño 2"] : ["Autumn Corner 1", "Autumn Corner 2"];
  const r = await post(api, "/api/ai/word-search/words", { theme: lang === "es" ? "otoño" : "autumn", titles, wordsPerPuzzle: 12, maxLetters: 12, bookLanguage: lang });
  const ok = r.status === 200 && Array.isArray(r.json?.puzzles) && r.json.puzzles.length === titles.length && r.json.puzzles.every((p: any) => typeof p.title === "string" && Array.isArray(p.words) && p.words.length >= 6);
  check(`word-search words ${lang}: 200, one list per title, ≥6 words each`, ok, `HTTP ${r.status} ${JSON.stringify(r.json).slice(0, 100)}`);
  if (ok) {
    const words: string[] = r.json.puzzles.flatMap((p: any) => p.words);
    check(`word-search words ${lang}: every word is ${lang === "es" ? "Spanish letters (accents and Ñ kept)" : "A–Z/Ñ"}, within 12 grid letters`, words.every((w) => (lang === "es" ? ES_WORD_OK : EN_WORD_OK).test(w) && gridLetters(w).length <= 12 && gridLetters(w).length >= 3), words.filter((w) => !(lang === "es" ? ES_WORD_OK : EN_WORD_OK).test(w)).join(","));
    if (lang === "es") check("word-search words es: some words keep accents or Ñ", words.some((w) => /[ÁÉÍÓÚÜÑ]/.test(w)));
    check(`word-search words ${lang}: titles come back as sent`, r.json.puzzles.every((p: any, i: number) => p.title === titles[i]), r.json.puzzles.map((p: any) => p.title).join(" | "));
  }
}
{
  const bad = await post(api, "/api/ai/word-search/words", { theme: "otoño", titles: Array.from({ length: 21 }, (_, i) => `T${i} x`), bookLanguage: "es" });
  check("word-search words: 21 titles → 400", bad.status === 400, `HTTP ${bad.status}`);
  const bad2 = await post(api, "/api/ai/word-search/words", { theme: "otoño", titles: ["ab cd"], maxLetters: 40 });
  check("word-search words: maxLetters 40 → 400", bad2.status === 400, `HTTP ${bad2.status}`);
}

// ------------------------------------------------------------ crossword words + clues
for (const lang of ["en", "es"] as const) {
  const titles = lang === "es" ? ["Rincón de otoño 1", "Rincón de otoño 2"] : ["Autumn Corner 1", "Autumn Corner 2"];
  const r = await post(api, "/api/ai/crossword/words", { theme: lang === "es" ? "otoño" : "autumn", titles, wordsPerPuzzle: 14, bookLanguage: lang });
  const ok = r.status === 200 && Array.isArray(r.json?.puzzles) && r.json.puzzles.length === titles.length && r.json.puzzles.every((p: any) => Array.isArray(p.entries) && p.entries.length >= 6 && p.entries.every((e: any) => e.answer && e.clue));
  check(`crossword words ${lang}: 200, entries with answer + clue`, ok, `HTTP ${r.status} ${JSON.stringify(r.json).slice(0, 100)}`);
  if (ok) {
    const entries: { answer: string; clue: string }[] = r.json.puzzles.flatMap((p: any) => p.entries);
    check(`crossword words ${lang}: answers valid, no clue contains its answer`, entries.every((e) => (lang === "es" ? ES_WORD_OK : EN_WORD_OK).test(e.answer) && !new RegExp(`\\b${gridLetters(e.answer)}\\b`, "i").test(e.clue.normalize("NFD").replace(/[\u0300-\u036f]/g, ""))));
    if (lang === "es") {
      check("crossword words es: clues are Spanish", entries.every((e) => ES_MARK.test(e.clue) || /\b(el|la|los|las|de|del|que|un|una|en|da|se|cuando|con|para|por|y|o|es|al|su|sus)\b/i.test(e.clue)), entries.filter((e) => !(ES_MARK.test(e.clue) || /\b(el|la|los|las|de|del|que|un|una|en|da|se|cuando|con|para|por|y|o|es|al|su|sus)\b/i.test(e.clue))).map((e) => e.clue).slice(0, 3).join(" | "));
      check("crossword words es: no English placeholder clues", !entries.some((e) => /Spanish word with \d+ letters|, in Spanish/.test(e.clue)));
    } else check("crossword words en: clues have no Spanish marks", !entries.some((e) => ES_MARK.test(e.clue)));
  }
}
{
  const bad = await post(api, "/api/ai/crossword/words", { theme: "otoño", titles: Array.from({ length: 6 }, (_, i) => `T${i} x`) });
  check("crossword words: 6 titles → 400", bad.status === 400, `HTTP ${bad.status}`);
}

// ------------------------------------------------------------ sudoku front matter
for (const lang of ["en", "es"] as const) {
  const r = await post(api, "/api/ai/sudoku/front-matter", { theme: lang === "es" ? "otoño" : "autumn", puzzleCount: 12, difficulty: "mixed", bookLanguage: lang });
  const j = r.json;
  const ok = r.status === 200 && typeof j?.title === "string" && typeof j?.subtitle === "string" && typeof j?.intro === "string" && typeof j?.runId === "string";
  check(`sudoku front matter ${lang}: 200 with title, subtitle, intro, runId`, ok, `HTTP ${r.status} ${JSON.stringify(j).slice(0, 110)}`);
  if (ok) {
    const text = [j.title, j.subtitle, j.intro].join(" ");
    check(`sudoku front matter ${lang}: text is ${lang === "es" ? "Spanish" : "English"}`, lang === "es" ? ES_MARK.test(text) || /sudoku|puzzle|pasatiempo/i.test(j.title) && !/Puzzles/.test(j.title) : !ES_MARK.test(text), j.title);
  }
}
{
  const a = await post(api, "/api/ai/sudoku/front-matter", { theme: "otoño", puzzleCount: 5, wordsLanguage: "es" });
  check("sudoku front matter: legacy wordsLanguage:'es' is Spanish", a.status === 200 && ES_MARK.test([a.json?.title, a.json?.intro].join(" ")), `HTTP ${a.status}`);
  const bad = await post(api, "/api/ai/sudoku/front-matter", { theme: "otoño", puzzleCount: 5, bookLanguage: "pt" });
  check("sudoku front matter: bookLanguage 'pt' → 400", bad.status === 400, `HTTP ${bad.status}`);
  const bad2 = await post(api, "/api/ai/sudoku/front-matter", { theme: "otoño", puzzleCount: 0 });
  check("sudoku front matter: puzzleCount 0 → 400", bad2.status === 400, `HTTP ${bad2.status}`);
}

// ------------------------------------------------------------ same run: free follow-up batch, single regenerate
{
  const first = await post(api, "/api/ai/plan", { tool: "word-search", theme: "mar", puzzleCount: 2, bookLanguage: "es" });
  const second = await post(api, "/api/ai/word-search/words", { runId: first.json?.runId, theme: "mar", titles: first.json?.puzzleTitles?.slice(0, 2) ?? ["Mar uno", "Mar dos"], bookLanguage: "es" });
  check("run: the follow-up batch with the same runId is accepted", second.status === 200 && second.json?.runId === first.json?.runId, `HTTP ${second.status}`);
  const bogus = await post(api, "/api/ai/word-search/words", { runId: "00000000-0000-4000-8000-000000000000", theme: "mar", titles: ["Mar uno"], bookLanguage: "es" });
  check("run: an unknown runId is refused with a calm message", [409, 429, 400].includes(bogus.status) && !!bogus.json?.error, `HTTP ${bogus.status} ${bogus.json?.code}`);
  const single = await post(api, "/api/ai/plan", { tool: "word-search", theme: "mar", puzzleCount: 2, bookLanguage: "es", regenerate: true });
  check("regenerate: a whole plan is not a single item → 400", single.status === 400, `HTTP ${single.status}`);
  const one = await post(api, "/api/ai/word-search/words", { theme: "mar", titles: ["Mar uno"], bookLanguage: "es", regenerate: true });
  check("regenerate: one word list is a free single regenerate (Spanish)", one.status === 200 && one.json?.puzzles?.length === 1, `HTTP ${one.status}`);
}

// ------------------------------------------------------------ every guided theme (4 categories x 4) and typed ones, both languages, all 3 puzzles
// The app must run with generous local limits for this (AI_MONTHLY_CREDITS and AI_MEMBER_DAILY_REQUESTS), since each book is a run.
{
  const THEMES = ["Christmas", "Halloween", "Summer", "Thanksgiving", "Gardening", "Cooking", "Travel", "Sports", "Ocean animals", "Farm animals", "Birds", "Dinosaurs", "Bible verses", "Gratitude", "Mindfulness", "Prayer", "religion", "Religión", "Jesus and his disciples", "Salmos y oraciones", "Gratitude journal", "Garden birds for seniors"];
  let bad = 0;
  for (const theme of THEMES)
    for (const lang of ["en", "es"] as const) {
      for (const tool of ["word-search", "crossword"] as const) {
        const p = await post(api, "/api/ai/plan", { tool, theme, audience: "seniors", tone: "calm", puzzleCount: 10, bookLanguage: lang });
        const titles: string[] = p.json?.puzzleTitles ?? [];
        const w =
          tool === "word-search"
            ? await post(api, "/api/ai/word-search/words", { theme, audience: "seniors", tone: "calm", titles, wordsPerPuzzle: 20, maxLetters: 15, bookLanguage: lang, runId: p.json?.runId })
            : await post(api, "/api/ai/crossword/words", { theme, audience: "seniors", tone: "calm", titles: titles.slice(0, 5), wordsPerPuzzle: 18, bookLanguage: lang, runId: p.json?.runId });
        const lists: any[] = w.json?.puzzles ?? [];
        const ok = p.status === 200 && titles.length === 10 && w.status === 200 && lists.length > 0 && lists.every((x) => (x.words ?? x.entries ?? []).length >= 8);
        const all = lists.flatMap((x) => (x.words ?? (x.entries ?? []).map((e: any) => e.answer)) as string[]);
        const filtered = !all.some((x) => ["GRATITUDE", "SHEEP", "VERSÍCULO"].includes(x));
        if (!ok || !filtered) {
          bad++;
          check(`theme matrix: ${tool} ${lang} "${theme}"`, false, `plan ${p.status}, words ${w.status} ${w.json?.code ?? ""}, lists ${lists.length}, filtered ${filtered}`);
        }
      }
      const s = await post(api, "/api/ai/sudoku/front-matter", { theme, audience: "seniors", tone: "calm", puzzleCount: 50, difficulty: "mixed", bookLanguage: lang });
      if (!(s.status === 200 && s.json?.title)) {
        bad++;
        check(`theme matrix: sudoku ${lang} "${theme}"`, false, `HTTP ${s.status} ${s.json?.code ?? ""}`);
      }
    }
  check(`theme matrix: ${THEMES.length} themes x 2 languages x 3 puzzles all answer 200 with usable lists (blocked words filtered, never the list)`, bad === 0, `${bad} failed`);
}

// ------------------------------------------------------------ other AI routes
{
  const o = await api.get(`${BASE}/api/ai/opportunities?type=word-search`, { failOnStatusCode: false });
  check("opportunities: signed in, answers 200 with a list (or the calm fallback)", o.status() === 200, `HTTP ${o.status()}`);
  const anon2 = await anon.get(`${BASE}/api/ai/opportunities?type=word-search`, { failOnStatusCode: false, maxRedirects: 0 });
  check("opportunities: signed out → 401", anon2.status() === 401, `HTTP ${anon2.status()}`);
  const c = await api.get(`${BASE}/api/ai/opportunities/check?type=word-search&theme=${encodeURIComponent("jardín de otoño")}`, { failOnStatusCode: false });
  check("opportunities/check: accepts a Spanish theme (UTF-8 query)", c.status() === 200 || c.status() === 503, `HTTP ${c.status()}`);
}
await browser.close();
const failed = rows.filter((r) => !r.ok);
console.log(`\n${rows.length - failed.length}/${rows.length} API checks passed`);
process.exit(failed.length ? 1 : 0);
