/**
 * Every theme (the 16 guided themes in 4 categories, plus typed ones such as "religion"), in English and
 * Spanish, for word search, crossword and sudoku, through the real Create-with-AI jobs and the real Bedrock
 * wrapper, against a stand-in Converse API that cuts replies off at maxTokens the way Bedrock does.
 * Regression for the live "That didn't work this time" on a Faith & calm word search (Dec 6, 2026).
 */
import { afterEach, describe, expect, test, vi } from "vitest";
import { aiPostRetry } from "@/components/ai/api";
import { aiRoute } from "@/lib/ai/books/http";
import { crosswordCeiling, planCeiling, sudokuCeiling, wordListsCeiling } from "@/lib/ai/books/jobs";
import { CostMeter, MemoryLedger, type MeterLimits } from "@/lib/ai/books/meter";
import { IDEAS } from "@/components/ai/Guided";
import { crosswordWords, planBook, sudokuFrontMatter, wordLists } from "@/lib/ai/books/jobs";
import { attemptBudgets, bedrockModels } from "@/lib/ai/books/router";
import { AiError } from "@/lib/ai/bedrock";
import { Spend } from "@/lib/ai/books/router";
import { CrosswordWordsRequest, PlanRequest, SudokuFrontMatterRequest, WordListsRequest } from "@/lib/ai/books/schemas";
import { fakeConverse, fakeModels, type FakeOpts } from "./helpers/fakeBedrock";

const PRESETS = IDEAS.flatMap((c) => c.items);
const TYPED = ["religion", "Religión", "Jesus and his disciples", "Salmos y oraciones para dormir", "Bible heroes for kids", "Oración de la mañana", "Gratitude journal", "Meditación guiada", "Garden birds for seniors", "Cocina mexicana", "Ñandú y pingüinos", "Halloween monsters"];
const THEMES = [...PRESETS, ...TYPED];
const LANGS = ["en", "es"] as const;

/** What the browser does (ListAi): plan 10 titles, then word lists in batches of 20 (20 words, up to 15 letters). */
async function wordSearchBook(theme: string, lang: "en" | "es", opts: FakeOpts = {}) {
  const models = fakeModels(fakeConverse(opts));
  const spend = new Spend();
  const plan = await planBook(models, spend, PlanRequest.parse({ tool: "word-search", theme, audience: "seniors", tone: "calm", puzzleCount: 10, bookLanguage: lang }));
  const r = await wordLists(models, spend, WordListsRequest.parse({ theme, audience: "seniors", tone: "calm", titles: plan.puzzleTitles.slice(0, 20), wordsPerPuzzle: 20, maxLetters: 15, level: "medium", bookLanguage: lang }));
  return { plan, r };
}
/** Crossword: plan 10 titles, then batches of 5 (12 clues per puzzle + 6 spare). */
async function crosswordBook(theme: string, lang: "en" | "es", opts: FakeOpts = {}) {
  const models = fakeModels(fakeConverse(opts));
  const spend = new Spend();
  const plan = await planBook(models, spend, PlanRequest.parse({ tool: "crossword", theme, audience: "adults", tone: "warm", puzzleCount: 10, bookLanguage: lang }));
  const puzzles = [];
  for (let i = 0; i < plan.puzzleTitles.length; i += 5) {
    const r = await crosswordWords(models, spend, CrosswordWordsRequest.parse({ theme, audience: "adults", tone: "warm", titles: plan.puzzleTitles.slice(i, i + 5), wordsPerPuzzle: 18, level: "medium", bookLanguage: lang }));
    puzzles.push(...r.puzzles);
  }
  return { plan, puzzles };
}

describe("Create with AI never errors for a valid theme", () => {
  for (const lang of LANGS)
    for (const theme of THEMES) {
      test(`word search · ${lang} · ${theme}`, async () => {
        const { plan, r } = await wordSearchBook(theme, lang);
        expect(plan.puzzleTitles).toHaveLength(10);
        expect(plan.puzzleTitles.every((t) => t.length >= 2 && t.length <= 60)).toBe(true);
        expect(r.puzzles).toHaveLength(10);
        for (const p of r.puzzles) expect(p.words.length).toBeGreaterThanOrEqual(16);
      });
      test(`crossword · ${lang} · ${theme}`, async () => {
        const { puzzles } = await crosswordBook(theme, lang);
        expect(puzzles).toHaveLength(10);
        for (const p of puzzles) expect(p.entries.length).toBeGreaterThanOrEqual(8);
      });
      test(`sudoku · ${lang} · ${theme}`, async () => {
        const models = fakeModels(fakeConverse());
        const r = await sudokuFrontMatter(models, new Spend(), SudokuFrontMatterRequest.parse({ theme, audience: "seniors", tone: "calm", puzzleCount: 100, difficulty: "mixed", bookLanguage: lang }));
        expect(r.title.length).toBeGreaterThan(2);
        expect(r.howTo.length).toBeGreaterThan(40);
      });
    }
});

describe("a bad answer is retried quietly, then filled in by Booktol", () => {
  test("lots of thinking: a cut-off reply is asked again with a bigger budget (Spanish Bible verses)", async () => {
    const sender = fakeConverse({ thinking: 9000 });
    const models = fakeModels(sender);
    const r = await wordLists(models, new Spend(), WordListsRequest.parse({ theme: "Bible verses", audience: "seniors", titles: ["Salmos", "Parábolas", "Profetas", "Milagros", "Oraciones", "Pastores"], wordsPerPuzzle: 20, maxLetters: 15, bookLanguage: "es" }));
    expect(r.puzzles.every((p) => p.words.length >= 16)).toBe(true);
    expect(sender.calls.some((c) => c.cut)).toBe(true);
    expect(Math.max(...sender.calls.map((c) => c.maxTokens))).toBeLessThanOrEqual(32000);
  });
  test("blocked words are filtered out of the list, never the whole list", async () => {
    const { r } = await wordSearchBook("Gratitude", "en");
    const all = r.puzzles.flatMap((p) => p.words);
    expect(all).not.toContain("GRATITUDE");
    expect(all).not.toContain("SHEEP");
    const es = await wordSearchBook("Bible verses", "es");
    expect(es.r.puzzles.flatMap((p) => p.words)).not.toContain("VERSÍCULO");
    expect(es.r.puzzles.every((p) => p.words.length >= 16)).toBe(true);
  });
  test("a refusal (chat text, no tool call) is asked again", async () => {
    const sender = fakeConverse({ refuse: { write_word_lists: 4, write_crossword_entries: 4 } });
    const models = fakeModels(sender);
    const ws = await wordLists(models, new Spend(), WordListsRequest.parse({ theme: "religion", titles: ["Prayer", "Hymns", "Angels"], wordsPerPuzzle: 16, bookLanguage: "en" }));
    expect(ws.puzzles.every((p) => p.words.length >= 12)).toBe(true);
    const cw = await crosswordWords(models, new Spend(), CrosswordWordsRequest.parse({ theme: "religión", titles: ["Oración", "Ángeles"], wordsPerPuzzle: 14, bookLanguage: "es" }));
    expect(cw.puzzles.every((p) => p.entries.length >= 8)).toBe(true);
  });
  test("a plan that never comes out right becomes Booktol's own plan, in the book language", async () => {
    const models = fakeModels(fakeConverse({ refuse: { write_book_plan: 99 } }));
    const p = await planBook(models, new Spend(), PlanRequest.parse({ tool: "word-search", theme: "Bible verses", puzzleCount: 10, bookLanguage: "es" }));
    expect(p.puzzleTitles).toHaveLength(10);
    expect(p.puzzleTitles[0]).toBe("Versículos bíblicos 1");
    expect(p.title).toBe("Sopa de letras: Versículos bíblicos");
    const en = await planBook(models, new Spend(), PlanRequest.parse({ tool: "crossword", theme: "religion", puzzleCount: 12, bookLanguage: "en" }));
    expect(en.puzzleTitles).toHaveLength(12);
    expect(en.intro).toMatch(/religion/);
  });
  test("over-long titles and subtitle are shortened, not refused", async () => {
    for (const lang of LANGS) {
      const { plan } = await wordSearchBook("Prayer", lang, { longPlan: true });
      expect(plan.puzzleTitles).toHaveLength(10);
      expect(plan.puzzleTitles.every((t) => t.length <= 60 && t.length >= 2)).toBe(true);
      expect(plan.subtitle.length).toBeLessThanOrEqual(120);
      expect(new Set(plan.puzzleTitles.map((t) => t.toLowerCase())).size).toBe(10);
    }
  });
  test("sudoku front matter that never comes out right is written by Booktol", async () => {
    const models = fakeModels(fakeConverse({ refuse: { write_sudoku_front_matter: 99 } }));
    const es = await sudokuFrontMatter(models, new Spend(), SudokuFrontMatterRequest.parse({ theme: "Prayer", puzzleCount: 50, bookLanguage: "es" }));
    expect(es.title).toBe("Sudoku: Oración");
    expect(es.howTo).toMatch(/del 1 al 9/);
    const en = await sudokuFrontMatter(models, new Spend(), SudokuFrontMatterRequest.parse({ theme: "my grandma's church", puzzleCount: 50 }));
    expect(en.intro).toMatch(/my grandma's church/);
  });
  test("AWS trouble is still reported (not hidden), and a brand theme is still refused", async () => {
    const busy = { send: async () => { throw Object.assign(new Error("Too many requests"), { name: "ThrottlingException" }); } };
    await expect(wordLists(fakeModels(busy), new Spend(), WordListsRequest.parse({ theme: "Prayer", titles: ["Hymns"] }))).rejects.toMatchObject({ kind: "throttled" });
    await expect(planBook(fakeModels(fakeConverse()), new Spend(), PlanRequest.parse({ tool: "word-search", theme: "Disney princesses", puzzleCount: 3 }))).rejects.toMatchObject({ kind: "bad-output" });
  });
});

describe("the routes answer 200 for every faith theme, and the browser asks again quietly", () => {
  const LIMITS: MeterLimits = { monthlyUsd: 4, trialMonthlyUsd: 1, dailyUsd: 1.5, dailyRequests: 150, dailyImages: 40, trialMonthlyImages: 10, concurrent: 2, monthlyCredits: 40, singleRegenerates: 50, runSteps: 40, runHours: 24 };
  const user = { sub: "member-1", email: "m@example.com", exp: 9e9 };
  const post = (body: unknown) => new Request("http://x/api/ai/word-search/words", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
  test("plan then word lists, Spanish, every Faith & calm theme and typed religion themes, with long thinking", async () => {
    const meter = new CostMeter(new MemoryLedger(), LIMITS);
    const deps = { gate: async () => ({ user }), configured: () => true, meter: () => meter, models: () => fakeModels(fakeConverse({ thinking: 4000 })) };
    const plan = aiRoute({ single: () => false, op: "plan", schema: PlanRequest, ceiling: planCeiling, run: ({ models, spend, body, signal }) => planBook(models, spend, body, signal), deps });
    const words = aiRoute({ single: (b) => b.titles.length === 1, op: "word-search-words", schema: WordListsRequest, ceiling: wordListsCeiling, run: ({ models, spend, body, signal }) => wordLists(models, spend, body, signal), deps });
    for (const theme of ["Bible verses", "Gratitude", "Mindfulness", "Prayer", "religion", "Religión"]) {
      const p = await plan(post({ tool: "word-search", theme, audience: "seniors", tone: "calm", puzzleCount: 10, bookLanguage: "es" }));
      expect(p.status).toBe(200);
      const pj = await p.json();
      const w = await words(post({ theme, audience: "seniors", tone: "calm", titles: pj.puzzleTitles, wordsPerPuzzle: 20, maxLetters: 15, bookLanguage: "es", runId: pj.runId }));
      expect(w.status).toBe(200);
      expect((await w.json()).puzzles).toHaveLength(10);
    }
  });
  test("holds stay far below the daily cap, in both languages", () => {
    const m = bedrockModels({} as NodeJS.ProcessEnv);
    for (const bookLanguage of LANGS) {
      expect(crosswordCeiling(m, CrosswordWordsRequest.parse({ theme: "tt", titles: ["a1", "b1", "c1", "d1", "e1"], wordsPerPuzzle: 30, bookLanguage }))).toBeLessThan(0.5);
      expect(wordListsCeiling(m, WordListsRequest.parse({ theme: "tt", titles: Array.from({ length: 20 }, (_, i) => `t${i}`), wordsPerPuzzle: 30, bookLanguage }))).toBeLessThan(0.15);
      expect(planCeiling(m, PlanRequest.parse({ tool: "word-search", theme: "tt", puzzleCount: 200, bookLanguage }))).toBeLessThan(0.05);
      expect(sudokuCeiling(m, SudokuFrontMatterRequest.parse({ theme: "tt", bookLanguage }))).toBeLessThan(0.05);
    }
  });

  afterEach(() => vi.unstubAllGlobals());
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  test("a passing failure (502, busy) is asked again quietly and then works", async () => {
    const answers = [reply(502, { error: "x", code: "ai-bad-output" }), reply(429, { error: "busy", code: "limit-busy" }), reply(200, { puzzles: [] })];
    const fetchMock = vi.fn(async () => answers.shift()!);
    vi.stubGlobal("fetch", fetchMock);
    // A plan without a run yet: a server error never charged it, so it is asked again.
    await expect(aiPostRetry("/api/ai/plan", {}, undefined, [1, 1])).resolves.toEqual({ puzzles: [] });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
  test("a dropped connection is not repeated without a run (it may have worked and charged), but is inside a run", async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError("network");
    });
    vi.stubGlobal("fetch", fetchMock);
    await expect(aiPostRetry("/api/ai/plan", { theme: "x" }, undefined, [1, 1])).rejects.toMatchObject({ kind: "error" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockClear();
    await expect(aiPostRetry("/api/ai/word-search/words", { runId: "r" }, undefined, [1, 1])).rejects.toMatchObject({ kind: "error" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
  test("a cut-off clue check is asked again with a whole-number budget", () => {
    expect(attemptBudgets(3101, 1, [1, 1.5])).toEqual([3101, 4652]);
  });
  test("a chunk that fails for AWS reasons waits for the calls still running before the error reaches the route", async () => {
    let running = 0;
    let maxSeenAfterThrow = -1;
    let thrown = false;
    const models = {
      id: () => "global.anthropic.claude-haiku-5-5",
      llm: () => async () => {
        running++;
        const first = running === 1;
        await new Promise((r) => setTimeout(r, first ? 5 : 40));
        running--;
        if (first) {
          thrown = true;
          throw new AiError("AWS credentials are missing or not allowed to use this model.", "config");
        }
        if (thrown) maxSeenAfterThrow = Math.max(maxSeenAfterThrow, running);
        return { input: { puzzles: [] }, usage: { inputTokens: 1, outputTokens: 1 }, ms: 1 };
      },
    } as never;
    const spend = new Spend();
    await expect(wordLists(models, spend, WordListsRequest.parse({ theme: "Prayer", titles: Array.from({ length: 20 }, (_, i) => `Title ${i}`) }))).rejects.toMatchObject({ kind: "config" });
    expect(running).toBe(0);
    expect(spend.calls).toBeGreaterThanOrEqual(3);
  });
  test("credits used up and AI switched off are final (no quiet retry)", async () => {
    for (const [status, code, kind] of [[429, "limit-credits", "credits"], [503, "not-configured", "off"]] as const) {
      const fetchMock = vi.fn(async () => reply(status, { error: "x", code }));
      vi.stubGlobal("fetch", fetchMock);
      await expect(aiPostRetry("/api/ai/plan", {}, undefined, [1, 1])).rejects.toMatchObject({ kind });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
  });
});
