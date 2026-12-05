import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { allowCheck, checkEnabled, checkTheme, cleanTheme, clearCheckState } from "@/lib/ai/opportunities/check";
import { readThemeCheck } from "@/components/ai/api";

const RATED = {
  type: "word-search",
  theme: "Christmas",
  status: "rated",
  matchedTheme: "Christmas",
  rating: { demand: "high", competition: "low", rising: false },
  tag: "High demand",
  evidence: { rankingBooks: 9, daysOnList: 7, windowDays: 7, confidence: "scan" },
  alternatives: [{ theme: "Murder mystery", tag: "High demand", score: 3 }],
};

describe("theme check (server)", () => {
  beforeEach(() => clearCheckState());
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it("is off unless switched on with a URL", () => {
    expect(checkEnabled()).toBe(false);
    vi.stubEnv("OPPORTUNITIES_CHECK_ENABLED", "1");
    expect(checkEnabled()).toBe(false);
    vi.stubEnv("OPPORTUNITIES_FEED_URL", "http://127.0.0.1:8020/api/v1/internal/opportunities");
    expect(checkEnabled()).toBe(true);
  });
  it("accepts plain themes only, up to 60 characters", () => {
    expect(cleanTheme("  Cozy   winter ")).toBe("Cozy winter");
    expect(cleanTheme("<script>")).toBeNull();
    expect(cleanTheme("x")).toBeNull();
    expect(cleanTheme("a".repeat(80))).toHaveLength(60);
  });
  it("limits each member to 30 checks an hour", () => {
    const t = 1_000_000;
    for (let i = 0; i < 30; i++) expect(allowCheck("u1", t + i)).toBe(true);
    expect(allowCheck("u1", t + 31)).toBe(false);
    expect(allowCheck("u2", t + 31)).toBe(true);
    expect(allowCheck("u1", t + 60 * 60 * 1000 + 1)).toBe(true);
  });
  it("calls the scanner's check with the service key, keeps only safe fields, and caches", async () => {
    vi.stubEnv("OPPORTUNITIES_FEED_URL", "http://127.0.0.1:8020/api/v1/internal/opportunities");
    vi.stubEnv("OPPORTUNITIES_SERVICE_KEY", "k-test");
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe("http://127.0.0.1:8020/api/v1/internal/opportunities/check?type=word-search&theme=Christmas");
      expect((init?.headers as Record<string, string>)["X-Booktol-Service-Key"]).toBe("k-test");
      return Response.json(RATED);
    });
    vi.stubGlobal("fetch", f);
    const a = await checkTheme("word-search", "Christmas");
    expect(a).toEqual({ status: "rated", theme: "Christmas", matchedTheme: "Christmas", rating: RATED.rating, tag: "High demand", books: 9, alternatives: RATED.alternatives });
    await checkTheme("word-search", "christmas");
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("stale, malformed or failing answers are 'unavailable', never an error", async () => {
    vi.stubEnv("OPPORTUNITIES_FEED_URL", "http://x/api/v1/internal/opportunities");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ status: "stale", rating: null, evidence: {}, alternatives: [] })));
    expect((await checkTheme("sudoku", "Cats")).status).toBe("unavailable");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ...RATED, alternatives: [{ theme: "<b>", tag: "x", score: 9 }] })));
    expect((await checkTheme("sudoku", "Dogs")).alternatives).toEqual([]);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    expect((await checkTheme("sudoku", "Birds")).status).toBe("unavailable");
  });
});

describe("theme check (browser)", () => {
  it("reads only well-formed answers", () => {
    expect(readThemeCheck({ ...RATED, books: 9 }, "Christmas")).toMatchObject({ status: "rated", rating: { demand: "high", competition: "low", rising: false }, books: 9 });
    expect(readThemeCheck({ status: "rated", rating: { demand: "huge" } }, "x").status).toBe("unavailable");
    expect(readThemeCheck({ status: "unknown", rating: null, alternatives: [{ theme: "Christmas", tag: "High demand" }] }, "Cats")).toMatchObject({ status: "unknown", alternatives: [{ theme: "Christmas" }] });
    expect(readThemeCheck(null, "x").status).toBe("unavailable");
  });
});

describe("GET /api/ai/opportunities/check", () => {
  afterEach(() => {
    vi.doUnmock("@/lib/auth/server");
    vi.resetModules();
    vi.unstubAllEnvs();
  });
  const load = async (denied: Response | null) => {
    vi.resetModules();
    vi.doMock("@/lib/auth/server", () => ({ requirePaid: async () => (denied ? { denied } : { user: { sub: "u1" } }) }));
    return (await import("../src/app/api/ai/opportunities/check/route")).GET;
  };
  it("is paid-only and answers 'unavailable' while switched off or for bad input", async () => {
    expect((await (await load(new Response("{}", { status: 403 })))(new Request("http://x/api/ai/opportunities/check?type=sudoku&theme=Cats"))).status).toBe(403);
    const GET = await load(null);
    expect((await (await GET(new Request("http://x/api/ai/opportunities/check?type=sudoku&theme=Cats"))).json()).status).toBe("unavailable");
    vi.stubEnv("OPPORTUNITIES_CHECK_ENABLED", "1");
    vi.stubEnv("OPPORTUNITIES_FEED_URL", "http://x/api/v1/internal/opportunities");
    expect((await (await GET(new Request("http://x/api/ai/opportunities/check?type=../etc&theme=Cats"))).json()).status).toBe("unavailable");
    expect((await (await GET(new Request("http://x/api/ai/opportunities/check?type=sudoku&theme=%3Cb%3E"))).json()).status).toBe("unavailable");
  });
});
