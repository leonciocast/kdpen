import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseAutocomplete, parseLists } from "@/lib/ai/opportunities/lists";
import { cleanPhrase, EVERGREEN_THEMES, themeOf, themesIn } from "@/lib/ai/opportunities/themes";
import { buildFeed, scoreTool, type DaySnapshot } from "@/lib/ai/opportunities/score";
import { ageDays, clearFeedCache, loadFeed, parseFeed, pickChips } from "@/lib/ai/opportunities/feed";
import { readOpportunities, shortDay } from "@/components/ai/api";
import bundled from "@/lib/ai/opportunities/feed.json";

const LISTS = `===== ws1
#1 B0HMMRP7MZ Kill Grid Volume 2 | Winter Murder Mystery Word Search: 120 Connected  | 39 5.0 | $9.99
#5 B0DJHJK9SC Cozy Christmas Word Search for Adults: Large Print Word Puzzles for Ho | 389 4.8 | $14.99
#8 B0FTWW8XTL Nostalgic Word Search for Seniors | 615 4.8 | $14.99
#12 1645584070 Brain Games - Relax and Solve: Word Search (Toile) | 1,365 4.7 | $12.98
#20 B0X Garden Word Search: Flowers | Jane Author 4.5 | $9.99
===== nrws
#2 B0N1 Murder in the Christmas Cabin: Murder Mystery Word Search Puzzle Book  | 14 5.0 | $9.99
#3 B0N2 Winter Word Search for Adults 1200+ Words | SeasonalPuzzle Press 4.8 | $6.99
===== cw
#3 1250781752 The New York Times Strictly Medium Crossword Puzzles Volume 1: 200 Med | 2,110 4.2 | $7.36
#6 B0FTWW8XTL New Word Search Book for Adults: Large Print Word Find Puzzles for Sen | 679 4.7 | $9.99
`;
const day = (date: string, text = LISTS): DaySnapshot => ({ date, lists: parseLists(text), autocomplete: parseAutocomplete("[murder] -> murder mystery word search ; murder mystery word search large print\n") });

describe("reading the daily Amazon snapshots", () => {
  it("parses ranks, titles with pipes, and review counts (null when an author is shown)", () => {
    const l = parseLists(LISTS);
    expect(Object.keys(l)).toEqual(["ws1", "nrws", "cw"]);
    expect(l.ws1[0]).toEqual({ rank: 1, asin: "B0HMMRP7MZ", title: "Kill Grid Volume 2 | Winter Murder Mystery Word Search: 120 Connected", reviews: 39 });
    expect(l.ws1[3].reviews).toBe(1365);
    expect(l.ws1[4].reviews).toBeNull();
  });
  it("parses Books autocomplete phrases", () => {
    expect(parseAutocomplete("[ink] -> ink tracing ; ink tracing book\n[x] -> \n")).toEqual(["ink tracing", "ink tracing book"]);
  });
});

describe("raw keywords become short, clean themes", () => {
  it("strips format and audience words", () => {
    expect(cleanPhrase("Christmas word search for adults large print")).toBe("christmas");
    expect(cleanPhrase("Large Print Sudoku Puzzles: Over 300 Puzzles for Adults")).toBe("over");
    expect(cleanPhrase("baby boomer crossword puzzle books for adults")).toBe("baby boomer");
  });
  it("maps phrases and titles to known themes only (no brands, no invented words)", () => {
    expect(themeOf("christmas word search for adults large print")).toBe("Christmas");
    expect(themeOf("baby boomer crossword puzzle books for adults")).toBe("Nostalgia");
    expect(themeOf("will shortz sudoku")).toBeNull();
    expect(themeOf("kill grid")).toBeNull();
    expect(themesIn("Murder in the Christmas Cabin: Murder Mystery Word Search")).toEqual(["Christmas", "Murder mystery"]);
  });
  it("a pocket book is a travel theme for sudoku only", () => {
    expect(themesIn("Pocket Sudoku & Aesthetic Ink Tracing", "sudoku")).toContain("Travel");
    expect(themesIn("Pocket Word Search & Aesthetic Ink Tracing", "word-search")).not.toContain("Travel");
  });
});

describe("scoring demand vs competition", () => {
  const days = ["2026-12-01", "2026-12-02", "2026-12-03"].map((d) => day(d));
  it("ranks themes by rank-weighted demand and openness, with evidence", () => {
    const chips = scoreTool(days, "word-search");
    const by = Object.fromEntries(chips.map((c) => [c.theme, c]));
    expect(chips.slice(0, 2).map((c) => c.theme).sort()).toEqual(["Cozy winter", "Murder mystery"]);
    expect(by["Murder mystery"]).toMatchObject({ tag: "High demand", score: 3, evidence: { bestRank: 1, newReleases: 1, daysOnList: 3, searched: true } });
    expect(by["Cozy winter"].evidence.newReleases).toBe(1);
    // Calm (one title, 1,365 reviews, #12): real demand but a crowded door, so it scores lower.
    expect(by["Calm and mindful"]).toMatchObject({ tag: "High demand", score: 2, evidence: { openness: 0, medianReviews: 1365 } });
    for (const c of chips) expect(c.score).toBeGreaterThanOrEqual(1);
  });
  it("only counts books of that type (a word search book on the crossword list doesn't count)", () => {
    expect(scoreTool(days, "crossword").map((c) => c.theme)).toEqual([]);
  });
  it("needs proof across the window, not one day", () => {
    const one = [day("2026-12-01"), day("2026-12-02", "===== ws1\n"), day("2026-12-03", "===== ws1\n")];
    expect(scoreTool(one, "word-search").find((c) => c.theme === "Nostalgia")).toBeUndefined();
  });
  it("builds a feed dated by its newest snapshot", () => {
    const f = buildFeed([days[2], days[0], days[1]], new Date("2026-12-03T12:00:00Z"));
    expect(f).toMatchObject({ version: 1, asOf: "2026-12-03", window: { from: "2026-12-01", to: "2026-12-03", days: 3 } });
    expect(parseFeed(f)).not.toBeNull();
  });
});

const feedOf = (asOf: string, n: number) => ({
  version: 1,
  asOf,
  types: {
    "word-search": Array.from({ length: n }, (_, i) => ({ theme: ["Murder mystery", "Christmas", "Cozy winter", "Calm and mindful", "Bible and faith", "Classic movies", "Nostalgia", "Travel", "Halloween"][i], tag: "High demand", score: 3 })),
    crossword: [],
    sudoku: [],
  },
});
const NOW = Date.parse("2026-12-05T19:00:00Z");

describe("which chips the prompt gets", () => {
  it("fresh data with 6+ chips: Amazon chips (max 8) and the evergreen set without duplicates", () => {
    const a = pickChips(parseFeed(feedOf("2026-12-05", 9)), "word-search", NOW);
    expect(a.source).toBe("amazon");
    expect(a.updated).toBe("2026-12-05");
    expect(a.chips).toHaveLength(8);
    expect(a.chips[0]).toEqual({ theme: "Murder mystery", tag: "High demand", score: 3 });
    expect(a.evergreen).not.toContain("Travel");
  });
  it("too few chips, stale data or no data: evergreen only", () => {
    expect(pickChips(parseFeed(feedOf("2026-12-05", 5)), "word-search", NOW).source).toBe("evergreen");
    expect(pickChips(parseFeed(feedOf("2026-11-27", 8)), "word-search", NOW).source).toBe("evergreen");
    expect(pickChips(parseFeed(feedOf("2026-11-28", 8)), "word-search", NOW).source).toBe("amazon");
    expect(pickChips(null, "sudoku", NOW)).toEqual({ source: "evergreen", updated: null, chips: [], evergreen: EVERGREEN_THEMES });
    expect(ageDays("2026-12-05", NOW)).toBe(0);
  });
  it("rejects malformed feeds and unsafe theme text", () => {
    expect(parseFeed({ version: 1, asOf: "today", types: {} })).toBeNull();
    const bad = feedOf("2026-12-05", 6);
    bad.types["word-search"][0].theme = "<script>alert(1)</script>";
    expect(parseFeed(bad)).toBeNull();
  });
  it("the bundled feed is valid", () => {
    expect(parseFeed(bundled)).not.toBeNull();
  });
});

describe("loading the feed (at most daily, never failing)", () => {
  beforeEach(() => clearFeedCache());
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it("reads the feed URL once a day and keeps the last good feed when it fails", async () => {
    vi.stubEnv("OPPORTUNITIES_FEED_URL", "https://feeds.example/opportunities.json");
    const f = vi.fn(async () => Response.json(feedOf("2026-12-06", 6)));
    vi.stubGlobal("fetch", f);
    expect((await loadFeed(NOW))?.asOf).toBe("2026-12-06");
    await loadFeed(NOW + 60_000);
    expect(f).toHaveBeenCalledTimes(1);
    f.mockImplementation(async () => new Response("<html>502</html>", { status: 502 }));
    expect((await loadFeed(NOW + 25 * 3600_000))?.asOf).toBe("2026-12-06");
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("a broken URL falls back to the bundled feed", async () => {
    vi.stubEnv("OPPORTUNITIES_FEED_URL", "https://feeds.example/opportunities.json");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    expect((await loadFeed(NOW))?.asOf).toBe(bundled.asOf);
  });
});

describe("the browser side", () => {
  it("keeps only well-formed answers", () => {
    expect(readOpportunities({ source: "amazon", updated: "2026-12-05", chips: [{ theme: "Christmas", tag: "High demand" }], evergreen: ["Space"] })).toMatchObject({ source: "amazon", chips: [{ theme: "Christmas" }] });
    expect(readOpportunities({ error: "x" })).toEqual({ source: "evergreen", updated: null, chips: [], evergreen: EVERGREEN_THEMES });
    expect(readOpportunities(null).source).toBe("evergreen");
  });
  it("formats the snapshot day without a time zone shift", () => {
    expect(shortDay("2026-12-05")).toBe("Dec 5");
    expect(shortDay("bad")).toBeNull();
  });
});

describe("GET /api/ai/opportunities", () => {
  afterEach(() => {
    vi.doUnmock("@/lib/auth/server");
    vi.resetModules();
  });
  const load = async (denied: Response | null) => {
    vi.resetModules();
    vi.doMock("@/lib/auth/server", () => ({ requirePaid: async () => (denied ? { denied } : { user: { sub: "u1" } }) }));
    return (await import("../src/app/api/ai/opportunities/route")).GET;
  };
  it("is paid-only", async () => {
    const GET = await load(new Response("{}", { status: 403 }));
    expect((await GET(new Request("http://x/api/ai/opportunities?type=word-search"))).status).toBe(403);
  });
  it("answers members, and an unknown type gets the evergreen chips", async () => {
    const GET = await load(null);
    const r = await GET(new Request("http://x/api/ai/opportunities?type=word-search"));
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(["amazon", "evergreen"]).toContain(j.source);
    expect(Array.isArray(j.evergreen)).toBe(true);
    const u = await (await GET(new Request("http://x/api/ai/opportunities?type=../etc"))).json();
    expect(u.source).toBe("evergreen");
  });
});
