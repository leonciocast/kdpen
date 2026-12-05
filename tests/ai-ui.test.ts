import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiFail, aiPost, asFail, batches, failKindOf, PRICING_URL, THEME_CHIPS } from "@/components/ai/api";
import { saveBookText } from "@/components/ai/bookText";
import { tidyWsWord } from "@/components/ai/ListAi";
import { CrosswordWordsRequest, SudokuFrontMatterRequest, WordListsRequest } from "@/lib/ai/books/schemas";
import { EXTRAS_STORAGE_KEY, FRONT_MATTER_STORAGE_KEY } from "@/lib/print/frontMatter";

describe("Create with AI: failure mapping", () => {
  it("maps server codes to calm kinds", () => {
    expect(failKindOf(429, "limit-credits")).toBe("credits");
    expect(failKindOf(429, "limit-month")).toBe("credits");
    expect(failKindOf(429, "limit-regenerates")).toBe("regenerates");
    expect(failKindOf(503, "not-configured")).toBe("off");
    expect(failKindOf(502, "ai-unavailable")).toBe("error");
    expect(failKindOf(500)).toBe("error");
  });
  it("asFail keeps AiFail, turns aborts into cancelled and anything else into error", () => {
    const f = new AiFail("credits");
    expect(asFail(f)).toBe(f);
    expect(asFail(Object.assign(new Error("x"), { name: "AbortError" })).kind).toBe("cancelled");
    expect(asFail(new Error("ThrottlingException: raw")).kind).toBe("error");
  });
});

describe("aiPost never passes server text through", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });
  const answer = (status: number, body: unknown) => (globalThis.fetch = vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status })) as typeof fetch);

  it("returns the JSON on success", async () => {
    answer(200, { title: "T", runId: "r1" });
    await expect(aiPost<{ title: string }>("/api/ai/plan", {})).resolves.toMatchObject({ title: "T", runId: "r1" });
  });
  it("throws an AiFail whose message is not the server's error", async () => {
    answer(502, { error: "ThrottlingException: Rate exceeded for arn:aws:bedrock...", code: "ai-unavailable" });
    const e = await aiPost("/api/ai/plan", {}).catch((x) => x);
    expect(e).toBeInstanceOf(AiFail);
    expect(e.kind).toBe("error");
    expect(String(e.message)).not.toMatch(/Throttling|arn:aws/);
  });
  it("treats a non-JSON page (a proxy error) as a calm error", async () => {
    answer(504, "<html>Gateway Timeout</html>");
    const e = await aiPost("/api/ai/plan", {}).catch((x) => x);
    expect(e.kind).toBe("error");
  });
  it("maps a used-up month to the credits state", async () => {
    answer(429, { error: "x", code: "limit-credits" });
    expect((await aiPost("/api/ai/plan", {}).catch((x) => x)).kind).toBe("credits");
  });
  it("a network failure is an error, an abort is cancelled", async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    expect((await aiPost("/api/ai/plan", {}).catch((x) => x)).kind).toBe("error");
    const c = new AbortController();
    c.abort();
    globalThis.fetch = vi.fn(async () => {
      throw Object.assign(new Error("aborted"), { name: "AbortError" });
    }) as typeof fetch;
    expect((await aiPost("/api/ai/plan", {}, c.signal).catch((x) => x)).kind).toBe("cancelled");
  });
});

describe("helpers", () => {
  it("batches split lists for the per-call limits", () => {
    expect(batches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(batches([], 20)).toEqual([]);
    expect(batches(Array.from({ length: 45 }, (_, i) => i), 20).map((b) => b.length)).toEqual([20, 20, 5]);
  });
  it("tidyWsWord keeps grid-ready words only", () => {
    expect(tidyWsWord("  sea   turtle ")).toBe("SEA TURTLE");
    expect(tidyWsWord("x-ray")).toBe("X-RAY");
    expect(tidyWsWord("A")).toBe("");
    expect(tidyWsWord("caf3")).toBe("");
    expect(tidyWsWord("hippopotamuses", 12)).toBe("");
    expect(tidyWsWord("hippopotamuses", 15)).toBe("HIPPOPOTAMUSES");
  });
  it("theme chips and the pricing link match the brief", () => {
    expect(THEME_CHIPS).toEqual(["Ocean animals", "Farm animals", "Space", "Dinosaurs", "Sports", "Food", "Travel", "Holidays"]);
    expect(PRICING_URL).toBe("https://booktol.com/frontend-pages/pricing");
  });
});

describe("saveBookText hands kept text to Export", () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("merges title and subtitle into front matter and the intro into extras", () => {
    store.set(`${FRONT_MATTER_STORAGE_KEY}.sudoku`, JSON.stringify({ author: "Ana", title: "Old" }));
    store.set(`${EXTRAS_STORAGE_KEY}.sudoku`, JSON.stringify({ toc: true, intro: "" }));
    saveBookText("sudoku", { title: " Calm Sudoku ", subtitle: "For travel", intro: "Welcome!" });
    expect(JSON.parse(store.get(`${FRONT_MATTER_STORAGE_KEY}.sudoku`)!)).toEqual({ author: "Ana", title: "Calm Sudoku", subtitle: "For travel" });
    expect(JSON.parse(store.get(`${EXTRAS_STORAGE_KEY}.sudoku`)!)).toEqual({ toc: true, intro: "Welcome!" });
  });
  it("leaves storage alone for removed (empty) items", () => {
    saveBookText("sudoku", { title: "", intro: "  " });
    expect(store.size).toBe(0);
  });
  it("survives storage that throws", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    });
    expect(() => saveBookText("sudoku", { title: "T" })).not.toThrow();
  });
});

describe("request schemas take the new UI fields", () => {
  const run = { runId: "6c3f0f5e-8f1e-4c47-9b0e-2a51b1a0c001" };
  it("word lists and crossword words accept an optional level", () => {
    expect(WordListsRequest.parse({ ...run, theme: "Space", audience: "kids", titles: ["Planets"], level: "easy" }).level).toBe("easy");
    expect(WordListsRequest.parse({ ...run, theme: "Space", audience: "kids", titles: ["Planets"] }).level).toBeUndefined();
    expect(CrosswordWordsRequest.safeParse({ ...run, theme: "Space", audience: "kids", titles: ["Planets"], level: "expert" }).success).toBe(false);
  });
  it("sudoku front matter defaults the tone to warm and rejects unknown tones", () => {
    expect(SudokuFrontMatterRequest.parse({ theme: "Travel", audience: "adults" }).tone).toBe("warm");
    expect(SudokuFrontMatterRequest.parse({ theme: "Travel", audience: "adults", tone: "calm" }).tone).toBe("calm");
    expect(SudokuFrontMatterRequest.safeParse({ theme: "Travel", audience: "adults", tone: "spooky" }).success).toBe(false);
  });
});
