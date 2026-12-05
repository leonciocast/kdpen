import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EVERGREEN_THEMES } from "@/lib/ai/opportunities/themes";
import { ageDays, clearFeedCache, loadFeed, parseFeed, pickChips } from "@/lib/ai/opportunities/feed";
import { clearOppCache, fetchOpportunities, readOpportunities, shortDay } from "@/components/ai/api";

const NAMES = ["Murder mystery", "Christmas", "Cozy winter", "Calm and mindful", "Bible and faith", "Classic movies", "Nostalgia", "Travel", "Halloween"];
/** The shape keywords-api GET /internal/opportunities answers with. */
const feedOf = (asOf: string | null, n: number, tag = "High demand") => ({
  version: 1,
  asOf,
  source: "booktol-opportunity-scanner",
  status: { "word-search": "ok", crossword: "stale", sudoku: "ok" },
  types: {
    "word-search": NAMES.slice(0, n).map((theme, i) => ({ theme, tag: i === 0 ? "Rising" : tag, score: 3, rising: i === 0, evidence: { rankingBooks: 8, bestRank: 1 } })),
    crossword: [],
    sudoku: [{ theme: "Travel", tag: "High demand", score: 3 }],
  },
});
const NOW = Date.parse("2026-12-05T19:00:00Z");

describe("which chips the prompt gets", () => {
  it("fresh scanner data with 6+ chips: Amazon chips (max 8, Rising kept) and evergreen without duplicates", () => {
    const a = pickChips(parseFeed(feedOf("2026-12-05", 9)), "word-search", NOW);
    expect(a.source).toBe("amazon");
    expect(a.updated).toBe("2026-12-05");
    expect(a.chips).toHaveLength(8);
    expect(a.chips[0]).toEqual({ theme: "Murder mystery", tag: "Rising", score: 3, reason: "Climbing the daily lists" });
    expect(a.evergreen).not.toContain("Travel");
  });
  it("1-5 fresh chips: trending first, then untagged evergreen up to 6, no duplicates", () => {
    const f = feedOf("2026-12-05", 4);
    f.types["word-search"][3] = { ...f.types["word-search"][3], theme: "Space" }; // also an evergreen theme
    const a = pickChips(parseFeed(f), "word-search", NOW);
    expect(a.source).toBe("amazon");
    expect(a.chips.map((c) => c.theme)).toEqual(["Murder mystery", "Christmas", "Cozy winter", "Space", "Ocean animals", "Farm animals"]);
    expect(a.chips.slice(0, 4).every((c) => c.tag)).toBe(true);
    expect(a.chips.slice(4)).toEqual([{ theme: "Ocean animals" }, { theme: "Farm animals" }]);
    expect(a.evergreen).toEqual(["Dinosaurs", "Sports", "Food", "Travel", "Holidays"]);
    const one = pickChips(parseFeed(feedOf("2026-12-05", 6)), "sudoku", NOW);
    expect(one.chips).toHaveLength(6);
    expect(one.chips[0]).toEqual({ theme: "Travel", tag: "High demand", score: 3, reason: "Many books selling well" });
    expect(one.chips.filter((c) => c.theme === "Travel")).toHaveLength(1);
    expect(one.evergreen).not.toContain("Travel");
  });
  it("stale, empty or no data: evergreen only", () => {
    expect(pickChips(parseFeed(feedOf("2026-12-02", 8)), "word-search", NOW).source).toBe("evergreen");
    expect(pickChips(parseFeed(feedOf("2026-12-04", 8)), "word-search", NOW).source).toBe("amazon");
    expect(pickChips(parseFeed(feedOf("2026-12-05", 8)), "crossword", NOW).source).toBe("evergreen");
    expect(parseFeed(feedOf(null, 8))).toBeNull(); // every type stale on the scanner
    expect(pickChips(null, "sudoku", NOW)).toEqual({ source: "evergreen", updated: null, chips: [], evergreen: EVERGREEN_THEMES });
    expect(ageDays("2026-12-05", NOW)).toBe(0);
  });
  it("rejects malformed feeds and unsafe theme text, and drops a bad type without losing the others", () => {
    expect(parseFeed({ version: 1, asOf: "today", types: {} })).toBeNull();
    const bad = feedOf("2026-12-05", 6);
    (bad.types.sudoku[0] as { theme: string }).theme = "<script>alert(1)</script>";
    const f = parseFeed(bad);
    expect(f?.types.sudoku).toEqual([]);
    expect(f?.types["word-search"]).toHaveLength(6);
  });
});

describe("loading the scanner feed (cached, never failing)", () => {
  beforeEach(() => clearFeedCache());
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it("no URL configured: no feed (evergreen), and no request", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    expect(await loadFeed(NOW)).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
  it("sends the service key, refreshes at most every 3 hours, keeps the last good feed on failure", async () => {
    vi.stubEnv("OPPORTUNITIES_FEED_URL", "http://127.0.0.1:8020/api/v1/internal/opportunities");
    vi.stubEnv("OPPORTUNITIES_SERVICE_KEY", "k-test");
    const f = vi.fn(async (_u: string, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>)["X-Booktol-Service-Key"]).toBe("k-test");
      return Response.json(feedOf("2026-12-05", 6));
    });
    vi.stubGlobal("fetch", f);
    expect((await loadFeed(NOW))?.asOf).toBe("2026-12-05");
    await loadFeed(NOW + 60 * 60_000);
    expect(f).toHaveBeenCalledTimes(1);
    f.mockImplementation(async () => new Response("<html>502</html>", { status: 502 }));
    expect((await loadFeed(NOW + 4 * 3600_000))?.asOf).toBe("2026-12-05");
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("an unreachable scanner on first read means evergreen", async () => {
    vi.stubEnv("OPPORTUNITIES_FEED_URL", "http://127.0.0.1:8020/api/v1/internal/opportunities");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    expect(await loadFeed(NOW)).toBeNull();
  });
  it("concurrent reads share one in-flight request", async () => {
    vi.stubEnv("OPPORTUNITIES_FEED_URL", "http://127.0.0.1:8020/api/v1/internal/opportunities");
    const f = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 30));
      return Response.json(feedOf("2026-12-05", 6));
    });
    vi.stubGlobal("fetch", f);
    const [a, b] = await Promise.all([loadFeed(NOW), loadFeed(NOW)]);
    expect(a?.asOf).toBe("2026-12-05");
    expect(b?.asOf).toBe("2026-12-05");
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("the browser side", () => {
  afterEach(() => {
    clearOppCache();
    vi.unstubAllGlobals();
  });
  it("keeps only well-formed answers", () => {
    expect(readOpportunities({ source: "amazon", updated: "2026-12-05", chips: [{ theme: "Christmas", tag: "Rising" }], evergreen: ["Space"] })).toMatchObject({ source: "amazon", chips: [{ theme: "Christmas", tag: "Rising" }] });
    expect(readOpportunities({ error: "x" })).toEqual({ source: "evergreen", updated: null, chips: [], evergreen: EVERGREEN_THEMES });
    expect(readOpportunities(null).source).toBe("evergreen");
  });
  it("formats the snapshot day without a time zone shift", () => {
    expect(shortDay("2026-12-05")).toBe("Dec 5");
    expect(shortDay("bad")).toBeNull();
  });
  it("does not cache a failed feed, shares in-flight reads, and retries", async () => {
    const amazon = { source: "amazon", updated: "2026-12-05", chips: [{ theme: "Christmas", tag: "Rising" }], evergreen: ["Space"] };
    const f = vi
      .fn()
      .mockResolvedValueOnce(new Response("no", { status: 502 }))
      .mockResolvedValueOnce(Response.json(amazon))
      .mockResolvedValueOnce(Response.json(amazon));
    vi.stubGlobal("fetch", f);
    expect((await fetchOpportunities("word-search")).source).toBe("evergreen");
    expect(f).toHaveBeenCalledTimes(1);
    expect((await fetchOpportunities("word-search")).source).toBe("amazon"); // failure was not cached
    expect((await fetchOpportunities("word-search")).source).toBe("amazon");
    expect(f).toHaveBeenCalledTimes(2); // the successful answer is cached
    const g = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 30));
      return Response.json(amazon);
    });
    clearOppCache();
    vi.stubGlobal("fetch", g);
    const [a, b] = await Promise.all([fetchOpportunities("crossword"), fetchOpportunities("crossword")]);
    expect(a.source).toBe("amazon");
    expect(b.source).toBe("amazon");
    expect(g).toHaveBeenCalledTimes(1);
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
  it("answers members with evergreen when no scanner is configured, and for an unknown type", async () => {
    const GET = await load(null);
    const j = await (await GET(new Request("http://x/api/ai/opportunities?type=word-search"))).json();
    expect(j.source).toBe("evergreen");
    const u = await (await GET(new Request("http://x/api/ai/opportunities?type=../etc"))).json();
    expect(u.source).toBe("evergreen");
  });
});
