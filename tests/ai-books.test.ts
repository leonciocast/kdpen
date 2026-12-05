import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { AiError, bedrockLlm, type Llm } from "../src/lib/ai/bedrock";
import { aiRoute } from "../src/lib/ai/books/http";
import { bedrockImages, imagePrompt, imagesEnabled, stubImages, type InvokeSender } from "../src/lib/ai/books/images";
import { cleanWordList, crosswordCeiling, crosswordWords, planBook, planCeiling, sudokuFrontMatter, wordLists } from "../src/lib/ai/books/jobs";
import { CostMeter, FileLedger, MemoryLedger, limitsFromEnv, memberKey, type MeterLimits } from "../src/lib/ai/books/meter";
import { mockModels } from "../src/lib/ai/books/mock";
import { costOfTokens, DEFAULT_CHECK_MODEL, DEFAULT_TEXT_MODEL, tokenPrice } from "../src/lib/ai/books/pricing";
import { askJson, bedrockModels, Spend, type Job, type Models } from "../src/lib/ai/books/router";
import { clueContainsAnswer, tidyCrosswordAnswer, tidyWordSearchWord } from "../src/lib/ai/books/sanitize";
import { CrosswordWordsRequest, PlanRequest, SudokuFrontMatterRequest, WordListsRequest } from "../src/lib/ai/books/schemas";
import { checkPaidAccessDetailed } from "../src/lib/auth/access";
import { aiAvailable, aiBlocked, aiConfigured, clearAiBlock } from "../src/lib/ai/server";
import { z } from "zod";

const LIMITS: MeterLimits = { monthlyUsd: 4, trialMonthlyUsd: 1, dailyUsd: 1.5, dailyRequests: 150, dailyImages: 40, trialMonthlyImages: 10, concurrent: 2, monthlyCredits: 40, singleRegenerates: 50, runSteps: 40, runHours: 24 };
const T0 = Date.parse("2026-12-05T15:00:00Z");
const clock = (t = T0) => {
  const c = { t, now: () => c.t };
  return c;
};

/** Models whose every call is answered by `answer(job, toolName, prompt, n)`. */
function scripted(answer: (job: Job, tool: string, prompt: string, n: number) => unknown, usage = { inputTokens: 1000, outputTokens: 500 }): Models & { calls: { job: Job; tool: string; prompt: string }[] } {
  const calls: { job: Job; tool: string; prompt: string }[] = [];
  return {
    calls,
    id: (job) => (job === "check" ? DEFAULT_CHECK_MODEL : DEFAULT_TEXT_MODEL),
    llm: (job): Llm => async (r) => {
      calls.push({ job, tool: r.tool.name, prompt: r.prompt });
      return { input: answer(job, r.tool.name, r.prompt, calls.length), usage, ms: 1 };
    },
  };
}

describe("pricing and model routing", () => {
  test("text goes to Haiku 5.5 and checks to Sonnet 5.5 on the global profiles by default", () => {
    const m = bedrockModels({} as unknown as NodeJS.ProcessEnv);
    expect(m.id("text")).toBe("global.anthropic.claude-haiku-5-5");
    expect(m.id("check")).toBe("global.anthropic.claude-sonnet-5-5");
    expect(bedrockModels({ AI_TEXT_MODEL_ID: "us.anthropic.claude-haiku-5-5" } as unknown as NodeJS.ProcessEnv).id("text")).toBe("us.anthropic.claude-haiku-5-5");
  });
  test("list prices: global, +10% on US-only profiles, unknown models metered high", () => {
    expect(tokenPrice("global.anthropic.claude-haiku-5-5", {} as unknown as NodeJS.ProcessEnv)).toEqual({ input: 0.1, output: 0.5 });
    expect(tokenPrice("global.anthropic.claude-sonnet-5-5", {} as unknown as NodeJS.ProcessEnv)).toEqual({ input: 2, output: 10 });
    const us = tokenPrice("us.anthropic.claude-sonnet-5-5", {} as unknown as NodeJS.ProcessEnv);
    expect(us.input).toBeCloseTo(2.2);
    expect(us.output).toBeCloseTo(11);
    expect(tokenPrice("someone.new-model", {} as unknown as NodeJS.ProcessEnv)).toEqual({ input: 4, output: 20 });
    expect(costOfTokens("global.anthropic.claude-haiku-5-5", { inputTokens: 1_000_000, outputTokens: 1_000_000 }, {} as unknown as NodeJS.ProcessEnv)).toBeCloseTo(0.6);
  });
});

describe("cost meter", () => {
  test("holds the ceiling, settles the real cost, and enforces the $4 monthly cap", () => {
    const c = clock();
    const m = new CostMeter(new MemoryLedger(), { ...LIMITS, dailyUsd: 100 }, c.now);
    let spent = 0;
    for (let day = 0; day < 4; day++) {
      c.t = T0 - 4 * 86400_000 + day * 86400_000; // Dec 1..4
      const r = m.reserve("member-a", { usd: 1.0, op: "t" });
      expect(r.ok).toBe(true);
      if (r.ok) r.hold.settle({ usd: 0.95 });
      spent += 0.95;
    }
    c.t = T0;
    expect(m.summary("member-a").month.usedUsd).toBeCloseTo(spent);
    // 3.80 used; a request that could cost 0.30 would pass $4, so it is refused.
    const no = m.reserve("member-a", { usd: 0.3, op: "t" });
    expect(no).toMatchObject({ ok: false, reason: "month", resetsAt: "2027-01-01T00:00:00.000Z" });
    expect(m.reserve("member-a", { usd: 0.19, op: "t" }).ok).toBe(true);
    // Other members are untouched.
    expect(m.reserve("member-b", { usd: 1, op: "t" }).ok).toBe(true);
  });
  test("the monthly cap can't be raised above $4 by env; trials get $1 and 10 pictures", () => {
    expect(limitsFromEnv({ AI_MEMBER_MONTHLY_USD: "50" } as unknown as NodeJS.ProcessEnv).monthlyUsd).toBe(4);
    expect(limitsFromEnv({} as unknown as NodeJS.ProcessEnv)).toMatchObject({ monthlyUsd: 4, trialMonthlyUsd: 1, trialMonthlyImages: 10 });
    const m = new CostMeter(new MemoryLedger(), LIMITS, clock().now);
    expect(m.reserve("t", { usd: 1.01, op: "x", trial: true })).toMatchObject({ ok: false, reason: "month" });
    const r = m.reserve("t", { usd: 0.4, images: 10, op: "x", trial: true });
    expect(r.ok).toBe(true);
    if (r.ok) r.hold.settle({ usd: 0.4, images: 10 });
    expect(m.reserve("t", { usd: 0.04, images: 1, op: "x", trial: true })).toMatchObject({ ok: false, reason: "images" });
  });
  test("daily cap, daily pictures and two-at-a-time", () => {
    const c = clock();
    const m = new CostMeter(new MemoryLedger(), LIMITS, c.now);
    const a = m.reserve("d", { usd: 0.7, op: "x" });
    const b = m.reserve("d", { usd: 0.7, op: "x" });
    expect(a.ok && b.ok).toBe(true);
    expect(m.reserve("d", { usd: 0.01, op: "x" })).toMatchObject({ ok: false, reason: "busy" });
    if (a.ok) a.hold.settle({ usd: 0.7 });
    expect(m.reserve("d", { usd: 0.2, op: "x" })).toMatchObject({ ok: false, reason: "day", resetsAt: "2026-12-06T00:00:00.000Z" });
    if (b.ok) b.hold.settle({ usd: 0.1 });
    expect(m.reserve("d", { usd: 0.04 * 41, images: 41, op: "x" })).toMatchObject({ ok: false, reason: "images" });
    c.t += 86400_000; // next day
    expect(m.reserve("d", { usd: 0.2, op: "x" }).ok).toBe(true);
  });
  test("survives a restart: totals rebuild from the ledger, unsettled holds count in full, torn lines are skipped", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-meter-"));
    const c = clock();
    const m1 = new CostMeter(new FileLedger(dir), LIMITS, c.now);
    const r1 = m1.reserve("sub-123", { usd: 0.5, op: "a" });
    if (r1.ok) r1.hold.settle({ usd: 0.12, inputTokens: 900, outputTokens: 400, model: DEFAULT_TEXT_MODEL });
    m1.reserve("sub-123", { usd: 0.3, op: "b" }); // process "crashes" before settling
    const file = path.join(dir, "usage-2026-12.jsonl");
    fs.appendFileSync(file, '{"v":1,"t":17');
    const text = fs.readFileSync(file, "utf8");
    expect(text).not.toContain("sub-123"); // stored by hashed member key only
    expect(text).toContain(memberKey("sub-123"));
    const m2 = new CostMeter(new FileLedger(dir), LIMITS, c.now);
    expect(m2.summary("sub-123").month.usedUsd).toBeCloseTo(0.42);
    expect(m2.summary("sub-123").day.requests).toBe(2);
    // A new month starts from zero.
    c.t = Date.parse("2027-01-01T00:00:01Z");
    expect(m2.summary("sub-123").month.usedUsd).toBe(0);
  });
});

describe("askJson: schema validation and re-ask", () => {
  const S = z.object({ words: z.array(z.string()).min(3) });
  test("re-asks with the schema problems, then with the code check's problems", async () => {
    const models = scripted((_j, _t, _p, n) => (n === 1 ? { words: "nope" } : n === 2 ? { words: ["A", "B", "C"] } : { words: ["CAT", "DOG", "OWL"] }));
    const spend = new Spend();
    const out = await askJson(models, spend, { job: "text", system: "s", prompt: "p", tool: { name: "t", description: "d" }, schema: S, maxTokens: 100, check: (v) => (v.words.some((w) => w.length < 3) ? ["words too short"] : []) });
    expect(out.value.words).toEqual(["CAT", "DOG", "OWL"]);
    expect(models.calls.map((c) => c.prompt)).toEqual([expect.not.stringContaining("previous"), expect.stringContaining("didn't match the schema"), expect.stringContaining("words too short")]);
    expect(spend.calls).toBe(3);
    expect(spend.usd).toBeCloseTo(3 * costOfTokens(DEFAULT_TEXT_MODEL, { inputTokens: 1000, outputTokens: 500 }));
  });
  test("never fits the schema -> a calm bad-output error", async () => {
    const models = scripted(() => ({}));
    await expect(askJson(models, new Spend(), { job: "text", system: "s", prompt: "p", tool: { name: "t", description: "d" }, schema: S, maxTokens: 100, reasks: 1 })).rejects.toMatchObject({ kind: "bad-output" });
    expect(models.calls).toHaveLength(2);
  });
});

describe("book jobs (mocked Bedrock)", () => {
  test("plan: titles, intro and exactly the requested number of puzzle titles", async () => {
    const spend = new Spend();
    const r = PlanRequest.parse({ tool: "word-search", theme: "cozy autumn", puzzleCount: 12 });
    const plan = await planBook(mockModels(), spend, r);
    expect(plan.title).toMatch(/Autumn/);
    expect(plan.puzzleTitles).toHaveLength(12);
    expect(spend.usd).toBeLessThan(planCeiling(mockModels(), r));
  });
  test("word lists: letters only, blocklist, no repeats, re-asks when a list is too short", async () => {
    expect(cleanWordList(["Apple", "apple", "ice cream", "a", "B4", "SHIT", "Disney", "MAPLE"], 12)).toEqual({ words: ["APPLE", "ICECREAM", "MAPLE"], dropped: 5 });
    const models = scripted((_j, _t, _p, n) => ({
      puzzles: [{ title: "Leaves", words: n === 1 ? ["OAK", "ELM"] : ["OAK", "ELM", "ASH", "MAPLE", "BIRCH", "WILLOW", "ALDER", "BEECH", "CEDAR", "LARCH", "ASPEN", "HAZEL"] }],
    }));
    const r = WordListsRequest.parse({ theme: "trees", titles: ["Leaves"], wordsPerPuzzle: 10 });
    const out = await wordLists(models, new Spend(), r);
    expect(models.calls).toHaveLength(2);
    expect(out.puzzles[0].words).toHaveLength(10);
    expect(out.puzzles[0].words.every((w) => /^[A-Z]+$/.test(w))).toBe(true);
  });
  test("crossword: Haiku drafts, Sonnet checks every clue; bad clues are rewritten or removed, give-aways dropped", async () => {
    const entries = [
      { answer: "MAPLE", clue: "Tree whose sap becomes syrup" },
      { answer: "ACORN", clue: "An acorn is this" }, // gives the answer away -> dropped by code
      { answer: "CIDER", clue: "Pressed apple drink" },
      { answer: "HAYRIDE", clue: "Something orange" }, // checker says no, rewrites
      { answer: "QUILT", clue: "Warm bedcover" }, // checker says no, rewrite contains answer -> removed
      ...["BONFIRE", "SCARF", "PUMPKIN", "HARVEST", "ORCHARD", "SQUASH", "MITTENS"].map((a) => ({ answer: a, clue: `Fall thing number ${a.length}` })),
    ];
    const models = scripted((job, tool, prompt) => {
      if (tool === "write_crossword_entries") return { puzzles: [{ title: "Fall", entries }] };
      const pairs = [...prompt.matchAll(/^(\d+)\. ANSWER: (.+?) \| CLUE: (.+)$/gm)];
      return {
        results: pairs.map((p) => (p[2] === "HAYRIDE" ? { n: Number(p[1]), ok: false, rewrite: "Wagon trip through the fields" } : p[2] === "QUILT" ? { n: Number(p[1]), ok: false, rewrite: "A quilt" } : { n: Number(p[1]), ok: true })),
      };
    });
    const r = CrosswordWordsRequest.parse({ theme: "fall", titles: ["Fall"], wordsPerPuzzle: 10 });
    const out = await crosswordWords(models, new Spend(), r);
    expect(models.calls.map((c) => c.job)).toEqual(["text", "check"]);
    expect(out.checkedBy).toBe(DEFAULT_CHECK_MODEL);
    const got = Object.fromEntries(out.puzzles[0].entries.map((e) => [e.answer, e]));
    expect(got.ACORN).toBeUndefined();
    expect(got.QUILT).toBeUndefined();
    expect(got.HAYRIDE).toEqual({ answer: "HAYRIDE", clue: "Wagon trip through the fields", revised: true });
    expect(got.MAPLE.revised).toBe(false);
    expect(out.notes.join(" ")).toMatch(/rewrote 1 clue/);
    expect(out.notes.join(" ")).toMatch(/Removed 1 clue/);
  });
  test("crossword: a clue the checker skipped is never shipped", async () => {
    const models = scripted((_j, tool) =>
      tool === "write_crossword_entries"
        ? { puzzles: [{ title: "TT", entries: ["MAPLE", "CIDER", "SCARF", "PUMPKIN", "HARVEST", "ORCHARD", "SQUASH", "MITTENS"].map((a) => ({ answer: a, clue: `Clue for ${a.length}` })) }] }
        : { results: [{ n: 1, ok: true }] },
    );
    const out = await crosswordWords(models, new Spend(), CrosswordWordsRequest.parse({ theme: "tt", titles: ["TT"], wordsPerPuzzle: 10 }));
    expect(out.puzzles[0].entries.map((e) => e.answer)).toEqual(["MAPLE"]);
    expect(out.notes.join(" ")).toMatch(/didn't get to/);
  });
  test("crossword ceiling covers the check model and stays far below the daily cap", () => {
    const r = CrosswordWordsRequest.parse({ theme: "tt", titles: ["aa", "bb", "cc", "dd", "ee"], wordsPerPuzzle: 30 });
    const c = crosswordCeiling(bedrockModels({} as unknown as NodeJS.ProcessEnv), r);
    expect(c).toBeGreaterThan(0.05);
    expect(c).toBeLessThan(0.6);
  });
  test("sudoku: front matter only", async () => {
    const out = await sudokuFrontMatter(mockModels(), new Spend(), SudokuFrontMatterRequest.parse({ theme: "calm evenings" }));
    expect(out.howTo.length).toBeGreaterThan(40);
  });
  test("sanitizers", () => {
    expect(tidyWordSearchWord("Pumpkin!")).toEqual({ word: "PUMPKIN" });
    expect(tidyWordSearchWord("pokemon")).toEqual({ drop: "borrowed" });
    expect(tidyCrosswordAnswer("ice cream")).toEqual({ answer: "ICE CREAM", letters: "ICECREAM" });
    expect(clueContainsAnswer("The maple tree", "MAPLE")).toBe(true);
    expect(clueContainsAnswer("Syrup tree", "MAPLE")).toBe(false);
  });
});

describe("API wrapper: paid gate, caps and calm errors", () => {
  const user = { sub: "member-1", email: "m@example.com", exp: 9e9 };
  const gateOk = async () => ({ user });
  const S = z.object({ n: z.number().int().max(5) });
  const post = (body: unknown) => new Request("http://x/api/ai/test", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
  const memMeter = (limits = LIMITS) => {
    const m = new CostMeter(new MemoryLedger(), limits, clock().now);
    return () => m;
  };

  test("signed-out / unpaid callers get the gate's answer, nothing else runs", async () => {
    let ran = false;
    const route = aiRoute({ single: () => true, op: "t", schema: S, ceiling: () => 0.01, run: async () => ((ran = true), {}), deps: { gate: async () => ({ denied: Response.json({ error: "Please sign in" }, { status: 401 }) }), configured: () => true } });
    expect((await route(post({ n: 1 }))).status).toBe(401);
    expect(ran).toBe(false);
  });
  test("AI off (the default) -> 503 'not turned on yet'", async () => {
    const route = aiRoute({ single: () => true, op: "t", schema: S, ceiling: () => 0.01, run: async () => ({}), deps: { gate: gateOk, configured: () => false } });
    const res = await route(post({ n: 1 }));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "Create with AI isn't turned on yet.", code: "not-configured" });
  });
  test("bad input -> 400 with a calm message", async () => {
    const route = aiRoute({ single: () => true, op: "t", schema: S, ceiling: () => 0.01, run: async () => ({}), deps: { gate: gateOk, configured: () => true, meter: memMeter() } });
    const res = await route(post({ n: 99 }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/out of range/);
  });
  test("success settles the real cost and returns the meter percentage", async () => {
    const get = memMeter();
    const route = aiRoute({
      single: () => true,
      op: "t",
      schema: S,
      ceiling: () => 0.5,
      run: async ({ spend }) => {
        spend.add(DEFAULT_TEXT_MODEL, { inputTokens: 2_000_000, outputTokens: 2_000_000 }); // $1.20
        return { ok: true };
      },
      deps: { gate: gateOk, configured: () => true, meter: get },
    });
    const res = await route(post({ n: 1 }));
    expect(res.status).toBe(200);
    const out = await res.json();
    expect(out).toMatchObject({ ok: true, runId: expect.any(String), credits: { creditsLeft: 39, monthlyCredits: 40, resetDate: "2027-01-01T00:00:00.000Z", singleRegeneratesLeft: 50 } });
    expect(JSON.stringify(out.credits)).not.toMatch(/usd|\$/i);
    expect(get().summary("member-1").month.usedUsd).toBeCloseTo(1.2);
  });
  test("over the cap -> 429 with a friendly message and reset time", async () => {
    const route = aiRoute({ single: () => true, op: "t", schema: S, ceiling: () => 5, run: async () => ({}), deps: { gate: gateOk, configured: () => true, meter: memMeter() } });
    const res = await route(post({ n: 1 }));
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ error: "You've used this month's AI allowance. It renews on the 1st.", code: "limit-month" });
  });
  test("AWS errors never reach the member; partial spend is still metered", async () => {
    const get = memMeter();
    const route = aiRoute({
      single: () => true,
      op: "t",
      schema: S,
      ceiling: () => 0.1,
      run: async ({ spend }) => {
        spend.add(DEFAULT_TEXT_MODEL, { inputTokens: 100_000, outputTokens: 0 });
        throw Object.assign(new Error("AccessDeniedException: User arn:aws:iam::123:role/x is not authorized"), { name: "AccessDeniedException" });
      },
      deps: { gate: gateOk, configured: () => true, meter: get },
    });
    const res = await route(post({ n: 1 }));
    const body = await res.json();
    expect(res.status).toBe(502);
    expect(JSON.stringify(body)).not.toMatch(/arn:|AccessDenied|iam/);
    expect(get().summary("member-1").month.usedUsd).toBeCloseTo(0.01);
    const route2 = aiRoute({ single: () => true, op: "t", schema: S, ceiling: () => 0.1, run: async () => { throw new AiError("internal detail", "throttled"); }, deps: { gate: gateOk, configured: () => true, meter: get } });
    expect(await (await route2(post({ n: 1 }))).json()).toEqual({ error: "The AI service is busy. Please try again in a minute.", code: "ai-throttled" });
  });
});

describe("credits: 40 a month, 1 per full run, 50 free single regenerates", () => {
  const user = { sub: "member-c", email: "c@example.com", exp: 9e9 };
  const S = z.object({ titles: z.array(z.string()).min(1), runId: z.string().uuid().optional(), regenerate: z.boolean().optional() });
  const post = (body: unknown) => new Request("http://x/api/ai/test", { method: "POST", body: JSON.stringify(body) });
  const setup = (limits: Partial<MeterLimits> = {}, run: () => Promise<object> = async () => ({ ok: true })) => {
    const m = new CostMeter(new MemoryLedger(), { ...LIMITS, ...limits }, clock().now);
    const route = aiRoute({ op: "t", schema: S, single: (b) => b.titles.length === 1, ceiling: () => 0.01, run, deps: { gate: async () => ({ user }), configured: () => true, meter: () => m } });
    return { m, route };
  };

  test("a run costs 1 credit once; its later batches are free", async () => {
    const { m, route } = setup();
    const first = await (await route(post({ titles: ["a", "b"] }))).json();
    expect(first.credits.creditsLeft).toBe(39);
    for (let i = 0; i < 3; i++) expect((await (await route(post({ titles: ["c", "d"], runId: first.runId }))).json()).credits.creditsLeft).toBe(39);
    expect((await (await route(post({ titles: ["a", "b"] }))).json()).credits.creditsLeft).toBe(38); // regenerate all = new run
    expect(m.summary(user.sub).credits.used).toBe(2);
  });
  test("failed runs never charge a credit", async () => {
    const { m, route } = setup({}, async () => {
      throw new AiError("x", "upstream");
    });
    expect((await route(post({ titles: ["a", "b"] }))).status).toBe(502);
    expect(m.summary(user.sub).credits.left).toBe(40);
  });
  test("out of credits -> friendly block, even with dollars left", async () => {
    const { route } = setup({ monthlyCredits: 1 });
    expect((await route(post({ titles: ["a", "b"] }))).status).toBe(200);
    const res = await route(post({ titles: ["a", "b"] }));
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ code: "limit-credits", error: "You've used all of this month's AI credits. They renew on the 1st." });
  });
  test("single regenerates are free up to 50, then blocked; only single items qualify", async () => {
    const { m, route } = setup({ singleRegenerates: 2 });
    expect((await route(post({ titles: ["a", "b"], regenerate: true }))).status).toBe(400);
    for (let i = 0; i < 2; i++) expect((await route(post({ titles: ["a"], regenerate: true }))).status).toBe(200);
    const res = await route(post({ titles: ["a"], regenerate: true }));
    expect(res.status).toBe(429);
    expect((await res.json()).code).toBe("limit-regenerates");
    expect(m.summary(user.sub).credits).toMatchObject({ left: 40, singleRegeneratesLeft: 0 });
  });
  test("an unknown or expired run is refused calmly", async () => {
    const { route } = setup();
    const res = await route(post({ titles: ["a", "b"], runId: "00000000-0000-4000-8000-000000000000" }));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("limit-run");
  });
  test("the $4 cap still applies underneath: whichever hits first blocks", () => {
    const m = new CostMeter(new MemoryLedger(), { ...LIMITS, dailyUsd: 100 }, clock().now);
    const r = m.reserve(user.sub, { usd: 3.97, op: "x" });
    if (r.ok) r.hold.settle({ usd: 3.97 });
    expect(m.summary(user.sub).credits).toMatchObject({ left: 0, singleRegeneratesLeft: 0 });
  });
  test("credits and regenerates survive a restart", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-credits-"));
    const m1 = new CostMeter(new FileLedger(dir), LIMITS, clock().now);
    const run = m1.openRun(user.sub);
    if (run.ok) m1.runSucceeded(user.sub, run.runId, "plan");
    m1.regenerated(user.sub, "words");
    const m2 = new CostMeter(new FileLedger(dir), LIMITS, clock().now);
    expect(m2.summary(user.sub).credits).toMatchObject({ left: 39, used: 1, singleRegeneratesLeft: 49, period: "calendar-month" });
    if (run.ok) expect(m2.useRun(user.sub, run.runId).ok).toBe(true); // the charged run keeps going after a restart
  });
});

describe("images (Stability, behind a flag)", () => {
  test("off unless AI_IMAGES_ENABLED=1 and Bedrock is on", () => {
    expect(imagesEnabled({} as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(imagesEnabled({ AI_IMAGES_ENABLED: "1" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(imagesEnabled({ AI_IMAGES_ENABLED: "1", BEDROCK_DISABLED: "0" } as unknown as NodeJS.ProcessEnv)).toBe(true);
  });
  test("stub bills the list price without calling AWS", async () => {
    const r = await stubImages({} as unknown as NodeJS.ProcessEnv).generate({ kind: "coloring-page", prompt: "p" });
    expect(r).toMatchObject({ stub: true, costUsd: 0.04, modelId: "stability.stable-image-core-v1:1", pngBase64: "" });
  });
  test("Bedrock client sends a Stability body and maps errors calmly", async () => {
    let sent: { modelId?: string; body?: string } = {};
    const ok: InvokeSender = { send: async (cmd) => ((sent = cmd.input as never), { body: new TextEncoder().encode(JSON.stringify({ images: ["iVBORw0"], finish_reasons: [null] })) }) };
    const p = imagePrompt("cover", "autumn forest", "adults");
    const out = await bedrockImages({} as NodeJS.ProcessEnv, ok).generate({ kind: "cover", prompt: p.prompt, aspect: p.aspect });
    expect(out).toMatchObject({ pngBase64: "iVBORw0", modelId: "stability.sd3-5-large-v1:0", costUsd: 0.08, stub: false });
    expect(JSON.parse(sent.body!)).toMatchObject({ aspect_ratio: "2:3", output_format: "png" });
    const filtered: InvokeSender = { send: async () => ({ body: new TextEncoder().encode(JSON.stringify({ images: [], finish_reasons: ["Filter reason: prompt"] })) }) };
    await expect(bedrockImages({} as NodeJS.ProcessEnv, filtered).generate({ kind: "cover", prompt: "x" })).rejects.toMatchObject({ kind: "bad-output" });
    const denied: InvokeSender = { send: async () => { throw Object.assign(new Error("not authorized to perform bedrock:InvokeModel"), { name: "AccessDeniedException" }); } };
    await expect(bedrockImages({} as NodeJS.ProcessEnv, denied).generate({ kind: "cover", prompt: "x" })).rejects.toMatchObject({ kind: "config", message: expect.not.stringMatching(/bedrock:/) });
  });
});

describe("safe defaults", () => {
  // Every name aiConfigured() reads (src/lib/ai/server.ts). Do not assign `process.env = { ... }`:
  // that replaces Node's env object, so later process.env.HOME changes never reach os.homedir(),
  // and a leftover ~/.aws/credentials file (or a shell AWS_* var the previous afterEach detached)
  // makes the function return true.
  const CONFIG_VARS = [
    "BEDROCK_MOCK",
    "BEDROCK_DISABLED",
    "AWS_ACCESS_KEY_ID",
    "AWS_SECRET_ACCESS_KEY",
    "BEDROCK_USE_INSTANCE_ROLE",
    "AWS_BEARER_TOKEN_BEDROCK",
    "AWS_PROFILE",
    "AWS_WEB_IDENTITY_TOKEN_FILE",
    "AWS_CONTAINER_CREDENTIALS_RELATIVE_URI",
    "AWS_CONTAINER_CREDENTIALS_FULL_URI",
  ] as const;
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });
  /** Clear those names and point os.homedir() at an empty temp home (no ~/.aws/credentials). */
  function isolateAiConfig() {
    for (const k of CONFIG_VARS) vi.stubEnv(k, "");
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "kdpen-ai-config-"));
    vi.spyOn(os, "homedir").mockReturnValue(home);
    return home;
  }
  test("Bedrock stays off unless BEDROCK_DISABLED=0 is set on purpose", () => {
    isolateAiConfig();
    vi.stubEnv("AWS_PROFILE", "x");
    expect(aiConfigured()).toBe(false);
    const unit = fs.readFileSync(path.join(import.meta.dirname, "../deploy/puzzles/puzzles-web.service"), "utf8");
    // Switched on for launch with the instance role; pictures stay off; the ledger lives outside releases.
    expect(unit).toMatch(/^Environment=BEDROCK_DISABLED=0$/m);
    expect(unit).toMatch(/^Environment=BEDROCK_USE_INSTANCE_ROLE=1$/m);
    expect(unit).toMatch(/^Environment=AI_TEXT_REGION=us-east-1$/m);
    expect(unit).toMatch(/^Environment=AI_IMAGE_REGION=us-west-2$/m);
    expect(unit).toMatch(/^Environment=AI_IMAGES_ENABLED=0$/m);
    expect(unit).toMatch(/^Environment=AI_USAGE_DIR=\/var\/www\/puzzles-web\/shared\/ai-usage$/m);
    expect(unit).not.toMatch(/^Environment=(AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY|AWS_PROFILE|BEDROCK_MOCK|BOOKTOL_ALLOW_\w*|BOOKTOL_RELEASE_APPROVED)=/m);
  });
  test("an EC2 instance role counts only when opted in, and never while Bedrock is off", () => {
    const home = isolateAiConfig();
    vi.stubEnv("BEDROCK_USE_INSTANCE_ROLE", "1");
    vi.stubEnv("BEDROCK_DISABLED", "1");
    expect(aiConfigured()).toBe(false);
    vi.stubEnv("BEDROCK_DISABLED", "0");
    expect(aiConfigured()).toBe(true);
    vi.stubEnv("BEDROCK_USE_INSTANCE_ROLE", "");
    expect(aiConfigured()).toBe(false);
    // Each other source aiConfigured() consults, considered one at a time on the isolated env.
    vi.stubEnv("AWS_PROFILE", "ergo-pilot");
    expect(aiConfigured()).toBe(true);
    vi.stubEnv("AWS_PROFILE", "");
    vi.stubEnv("AWS_BEARER_TOKEN_BEDROCK", "leak");
    expect(aiConfigured()).toBe(true);
    vi.stubEnv("AWS_BEARER_TOKEN_BEDROCK", "");
    vi.stubEnv("AWS_ACCESS_KEY_ID", "leak");
    vi.stubEnv("AWS_SECRET_ACCESS_KEY", "leak");
    expect(aiConfigured()).toBe(true);
    vi.stubEnv("AWS_ACCESS_KEY_ID", "");
    vi.stubEnv("AWS_SECRET_ACCESS_KEY", "");
    fs.mkdirSync(path.join(home, ".aws"));
    fs.writeFileSync(path.join(home, ".aws", "credentials"), "# test fixture, not a secret\n");
    expect(aiConfigured()).toBe(true);
  });
  test("an AWS refusal pauses Create with AI: calm 503, no credit, card hidden, no more AWS calls", async () => {
    clearAiBlock();
    const m = new CostMeter(new MemoryLedger(), LIMITS, clock().now);
    let calls = 0;
    const denied = bedrockLlm({ client: { send: async () => { calls++; throw Object.assign(new Error("AccessDeniedException: User arn:aws:sts::123:assumed-role/x is not authorized to perform bedrock:InvokeModel"), { name: "AccessDeniedException" }); } } as never, retries: 3, backoffMs: 1 });
    const S = z.object({ titles: z.array(z.string()).min(1) });
    const user = { sub: "member-deny", email: "d@example.com", exp: 9e9 };
    const route = aiRoute({ op: "t", schema: S, single: () => false, ceiling: () => 0.01, run: async () => (await denied({ system: "s", prompt: "p", maxTokens: 10, tool: { name: "t", description: "d", schema: { type: "object" } } }), {}), deps: { gate: async () => ({ user }), configured: () => true, meter: () => m } });
    const post = () => new Request("http://x/api/ai/test", { method: "POST", body: JSON.stringify({ titles: ["a", "b"] }) });
    const first = await route(post());
    expect(first.status).toBe(503);
    const j = await first.json();
    expect(j.code).toBe("ai-config");
    expect(JSON.stringify(j)).not.toMatch(/AccessDenied|arn:aws|bedrock:/);
    expect(calls).toBe(1); // a refusal is not retried
    expect(m.summary(user.sub).credits.used).toBe(0);
    expect(aiBlocked()).toBe(true);
    const second = await route(post());
    expect((await second.json()).code).toBe("not-configured");
    expect(calls).toBe(1);
    vi.stubEnv("BEDROCK_MOCK", "1");
    expect(aiAvailable()).toBe(false); // /api/ai/usage reports enabled: false, so the card hides
    clearAiBlock();
    expect(aiAvailable()).toBe(true);
  });
  test("the plan check tells trials apart from paid members", async () => {
    const reply = (status: string) => (async () => new Response(JSON.stringify({ active: true, status, plan: "monthly", subject: "s1" }), { status: 200, headers: { "content-type": "application/json" } })) as unknown as typeof fetch;
    expect(await checkPaidAccessDetailed("https://booktol.example/a", "tok", "s1", { fetchImpl: reply("trialing") })).toEqual({ result: "paid", trialing: true });
    expect(await checkPaidAccessDetailed("https://booktol.example/a", "tok", "s1", { fetchImpl: reply("active") })).toEqual({ result: "paid", trialing: false });
  });
});
