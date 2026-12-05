import { describe, expect, it } from "vitest";
import { parseFeed, pickChips, reasonFor } from "@/lib/ai/opportunities/feed";
import { readOpportunities, readThemeCheck } from "@/components/ai/api";
import { IDEAS, initialGuided, themeChosen, verdictOf } from "@/components/ai/Guided";
import { CrosswordWordsRequest, PlanRequest, SudokuFrontMatterRequest, WordListsRequest } from "@/lib/ai/books/schemas";

const NOW = Date.parse("2026-12-05T15:00:00Z");
const ev = { rankingBooks: 12, bestRank: 1, medianReviews: 100, shareUnder300: 0.75, newReleases: 9, daysOnList: 7, suggestions: 4, monthlySearches: null, topSearchTermRank: null, confidence: "scan" };

describe("trending reasons (guided rows)", () => {
  it("are 3–5 words with no numbers, for every tag and evidence shape", () => {
    const shapes = [{}, ev, { shareUnder300: 0.2, suggestions: 9 }, { daysOnList: 7 }, { topSearchTermRank: 120 }, { newReleases: 5 }];
    for (const tag of ["High demand", "Low competition", "Rising"] as const)
      for (const e of shapes) {
        const r = reasonFor(tag, e);
        expect(r.split(/\s+/).length).toBeGreaterThanOrEqual(3);
        expect(r.split(/\s+/).length).toBeLessThanOrEqual(5);
        expect(r).not.toMatch(/\d/);
      }
  });
  it("follows the evidence", () => {
    expect(reasonFor("High demand", ev)).toBe("Top-selling, few reviews");
    expect(reasonFor("Rising", {})).toBe("Climbing the daily lists");
    expect(reasonFor("Low competition", { topSearchTermRank: 40 })).toBe("Steady searches, few books");
  });
  it("says 'Searched a lot right now' only when search volume was measured, not from autocomplete alone", () => {
    expect(reasonFor("High demand", { suggestions: 9 })).toBe("Many books selling well");
    expect(reasonFor("High demand", { monthlySearches: 1200 })).toBe("Searched a lot right now");
    expect(reasonFor("High demand", { topSearchTermRank: 80 })).toBe("Searched a lot right now");
  });
  it("comes through the feed and the browser reader; bad evidence is ignored", () => {
    const feed = { version: 1, asOf: "2026-12-05", types: { "word-search": [{ theme: "Christmas", tag: "High demand", score: 3, rising: false, evidence: ev }, { theme: "Birds", tag: "Rising", score: 2, evidence: "junk" }], crossword: [], sudoku: [] } };
    const a = pickChips(parseFeed(feed), "word-search", NOW);
    expect(a.chips[0]).toMatchObject({ theme: "Christmas", reason: "Top-selling, few reviews" });
    expect(a.chips[1]).toMatchObject({ theme: "Birds", reason: "Climbing the daily lists" });
    const o = readOpportunities({ ...a, chips: [...a.chips, { theme: "Long", reason: "x".repeat(41) }] });
    expect(o.chips[0].reason).toBe("Top-selling, few reviews");
    expect(o.chips.find((c) => c.theme === "Long")?.reason).toBeUndefined();
  });
});

describe("guided prompt state", () => {
  it("needs a chosen theme before Continue", () => {
    const g = initialGuided();
    expect(themeChosen(g)).toBe(false);
    expect(themeChosen({ ...g, theme: "Birds", from: "idea" })).toBe(true);
    expect(themeChosen({ ...g, theme: " ", from: "own" })).toBe(false);
  });
  it("has four idea groups of four", () => {
    expect(IDEAS.map((x) => x.items.length)).toEqual([4, 4, 4, 4]);
  });
});

describe("theme check verdicts (PM/AI/ThemeCheck)", () => {
  const rated = (demand: string, competition: string, alts = [{ theme: "Coral reef life" }]) => readThemeCheck({ status: "rated", theme: "Ocean animals", matchedTheme: "Ocean animals", rating: { demand, competition, rising: false }, alternatives: alts }, "Ocean animals");
  it("crowded and low demand offer one alternative; good offers none", () => {
    expect(verdictOf(rated("high", "high"))).toEqual({ kind: "crowded", text: "many similar books.", alternative: "Coral reef life" });
    expect(verdictOf(rated("low", "low"))).toEqual({ kind: "low", text: "few people search for this.", alternative: "Coral reef life" });
    expect(verdictOf(rated("medium", "medium"))).toEqual({ kind: "good", text: "steady demand, moderate competition", alternative: null });
  });
  it("says nothing when there is no rating", () => {
    expect(verdictOf(readThemeCheck({ status: "unknown", theme: "x", alternatives: [] }, "x"))).toBeNull();
    expect(verdictOf(readThemeCheck(null, "x"))).toBeNull();
    expect(verdictOf(null)).toBeNull();
  });
  it("never suggests the same theme", () => {
    expect(verdictOf(rated("high", "high", [{ theme: "ocean animals" }]))?.alternative).toBeNull();
  });
});

describe("requests carry step 2", () => {
  const base = { theme: "Birds", audience: "tweens", reader: "Grandparents who love birds", tone: "educational" };
  it("accepts Kids 9–12, a reader and the four tones", () => {
    expect(PlanRequest.parse({ ...base, tool: "word-search", puzzleCount: 5 })).toMatchObject(base);
    expect(WordListsRequest.parse({ ...base, titles: ["Garden birds"] })).toMatchObject(base);
    expect(CrosswordWordsRequest.parse({ ...base, titles: ["Garden birds"] })).toMatchObject(base);
    expect(SudokuFrontMatterRequest.parse({ ...base })).toMatchObject(base);
  });
  it("keeps old requests valid and caps the reader", () => {
    expect(PlanRequest.parse({ tool: "crossword", theme: "Birds", puzzleCount: 5 }).tone).toBeUndefined();
    expect(SudokuFrontMatterRequest.parse({ theme: "Birds" }).tone).toBe("warm");
    expect(() => PlanRequest.parse({ tool: "crossword", theme: "Birds", puzzleCount: 5, reader: "x".repeat(81) })).toThrow();
    expect(() => PlanRequest.parse({ tool: "crossword", theme: "Birds", puzzleCount: 5, tone: "spooky" })).toThrow();
  });
});
