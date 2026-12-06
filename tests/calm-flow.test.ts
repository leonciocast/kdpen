import { afterEach, describe, expect, test, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { clearOppCache, fetchOpportunities } from "@/components/ai/api";
import { IDEAS, TRENDING_CAT, backPatch, canContinueFrom, guidedSteps, initialGuided, nextPatch, themeChosen, viewOf, GuidedPrompt, type FlowCtx, type GuidedState } from "@/components/ai/Guided";
import { THEME_WORDS, THEME_WORDS_SHOWN, themeDescription } from "@/lib/ai/themeWords";
import { displayWord, type WordsLang } from "@/lib/wordsLang";
import { gridForm } from "@/lib/wordsearch/engine";
import { wordIsBlocked } from "@/lib/wordsearch/blocklist";

const ctx = (trending = 0): FlowCtx => ({ steps: guidedSteps(true), langChosen: true, trending });
const at = (g: Partial<GuidedState>): GuidedState => ({ ...initialGuided("kids"), ...g });
const apply = (g: GuidedState, p: Partial<GuidedState>): GuidedState => ({ ...g, ...p });

describe("theme descriptions come from real word lists in the book language", () => {
  const themes = IDEAS.flatMap((x) => x.items);
  test("every one of the sixteen themes has a real list in English and Spanish", () => {
    expect(themes).toHaveLength(16);
    for (const t of themes) for (const lang of ["en", "es"] as WordsLang[]) expect(THEME_WORDS[t]?.[lang]?.length, `${t} ${lang}`).toBeGreaterThanOrEqual(6);
    expect(Object.keys(THEME_WORDS).sort()).toEqual([...themes].sort());
  });
  test("every word goes through the same word rules as typed and AI words, fits a grid, and is not blocked", () => {
    for (const t of themes)
      for (const lang of ["en", "es"] as WordsLang[])
        for (const w of THEME_WORDS[t][lang]) {
          const shown = displayWord(w, lang);
          expect(shown, `${t} ${lang} ${w}`).not.toBe("");
          const letters = gridForm(shown);
          expect(letters.length, `${t} ${lang} ${w}`).toBeGreaterThanOrEqual(2);
          expect(letters.length, `${t} ${lang} ${w}`).toBeLessThanOrEqual(15);
          expect(wordIsBlocked(shown, lang), `${t} ${lang} ${w}`).toBe(false);
        }
  });
  test("Spanish words are Spanish, with their accents; English lists carry no accents", () => {
    expect(themeDescription("Ocean animals", "en")).toBe("Whales, dolphins, sea turtles, octopus");
    expect(themeDescription("Ocean animals", "es")).toBe("Ballenas, delfines, tortugas marinas, pulpo");
    expect(themeDescription("Birds", "es")).toBe("Petirrojos, búhos, águilas, colibríes");
    expect(themeDescription("Sports", "es")).toContain("Fútbol");
    for (const t of themes) expect(THEME_WORDS[t].en.join(" ")).not.toMatch(/[ÁÉÍÓÚÑáéíóúñ]/);
    for (const t of themes) {
      const en = THEME_WORDS[t].en.slice(0, THEME_WORDS_SHOWN).join("|").toLowerCase();
      const es = THEME_WORDS[t].es.slice(0, THEME_WORDS_SHOWN).join("|").toLowerCase();
      expect(en, t).not.toBe(es);
    }
  });
  test("a theme without a list has no description (nothing is made up)", () => {
    expect(themeDescription("Garden birds for seniors", "en")).toBe("");
    expect(themeDescription("Christmas", "en").split(", ")).toHaveLength(THEME_WORDS_SHOWN);
  });
});

describe("calm flow: select, then Continue", () => {
  test("Continue is off until something is chosen on every view", () => {
    let g = at({ step: 1 });
    expect(canContinueFrom(g, { ...ctx(), langChosen: false })).toBe(false);
    expect(canContinueFrom(g, ctx())).toBe(true);
    g = at({ step: 2 });
    expect(canContinueFrom(g, ctx())).toBe(false);
    expect(canContinueFrom({ ...g, cat: "Animals & nature" }, ctx())).toBe(true);
    g = at({ step: 2, sub: 1, cat: "Animals & nature" });
    expect(viewOf(g, ctx()).themes).toBe(true);
    expect(canContinueFrom(g, ctx())).toBe(false);
    expect(canContinueFrom({ ...g, theme: "Birds", from: "idea" }, ctx())).toBe(true);
    expect(canContinueFrom(at({ step: 3 }), ctx())).toBe(false);
    expect(canContinueFrom(at({ step: 3, audienceSet: true }), ctx())).toBe(true);
    expect(canContinueFrom(at({ step: 3, sub: 1, audienceSet: true }), ctx())).toBe(false);
    expect(canContinueFrom(at({ step: 3, sub: 1, audienceSet: true, toneSet: true }), ctx())).toBe(true);
  });
  test("a category plus Continue opens its themes; a theme plus Continue goes to the reader", () => {
    let g = at({ step: 2, cat: "Animals & nature" });
    g = apply(g, nextPatch(g, ctx()));
    expect(g).toMatchObject({ step: 2, sub: 1 });
    g = apply(g, { theme: "Ocean animals", from: "idea" });
    g = apply(g, nextPatch(g, ctx()));
    expect(g).toMatchObject({ step: 3, sub: 0 });
  });
  test("a typed theme goes straight on, and the latest choice wins", () => {
    let g = at({ step: 2, cat: "Hobbies" });
    g = apply(g, { theme: "Garden birds for seniors", from: "own", cat: null });
    expect(themeChosen(g)).toBe(true);
    expect(canContinueFrom(g, ctx())).toBe(true);
    g = apply(g, nextPatch(g, ctx()));
    expect(g).toMatchObject({ step: 3, sub: 0 });
  });
  test("typing a theme on a category's themes keeps that view; Back to the categories drops the category", () => {
    let g = at({ step: 2, sub: 1, cat: "Hobbies" });
    g = apply(g, { theme: "Garden birds", from: "own" }); // what the field sends while on the themes view
    expect(viewOf(g, ctx()).themes).toBe(true);
    expect(canContinueFrom(g, ctx())).toBe(true);
    expect(apply(g, nextPatch(g, ctx()))).toMatchObject({ step: 3, sub: 0 });
    g = apply(g, backPatch(g, ctx()) as Partial<GuidedState>);
    expect(g).toMatchObject({ step: 2, sub: 0, cat: null, theme: "Garden birds", from: "own" });
  });
  test("reader then tone are two views of step 3, then step 4", () => {
    let g = at({ step: 3, audienceSet: true, audience: "seniors" });
    g = apply(g, nextPatch(g, ctx()));
    expect(g).toMatchObject({ step: 3, sub: 1 });
    g = apply(g, { tone: "calm", toneSet: true });
    g = apply(g, nextPatch(g, ctx()));
    expect(g).toMatchObject({ step: 4, sub: 0 });
  });
  test("Back goes one view up and leaves on the first step", () => {
    expect(backPatch(at({ step: 1 }), ctx())).toBe("out");
    expect(backPatch(at({ step: 2 }), ctx())).toEqual({ step: 1, sub: 0 });
    expect(backPatch(at({ step: 2, sub: 1, cat: "Hobbies" }), ctx())).toEqual({ sub: 0 });
    expect(backPatch(at({ step: 3, sub: 1 }), ctx())).toEqual({ sub: 0 });
    expect(backPatch(at({ step: 4 }), ctx())).toEqual({ step: 3, sub: 1 });
    // From the reader, Back returns to the view of step 2 the theme came from.
    expect(backPatch(at({ step: 3, cat: "Hobbies", theme: "Cooking", from: "idea" }), ctx())).toEqual({ step: 2, sub: 1 });
    expect(backPatch(at({ step: 3, theme: "My own", from: "own" }), ctx())).toEqual({ step: 2, sub: 0 });
  });
  test("Trending that is gone does not leave step 2 stuck", () => {
    const g = at({ step: 2, sub: 1, cat: TRENDING_CAT });
    expect(viewOf(g, ctx(0)).themes).toBe(false);
    expect(canContinueFrom(g, ctx(0))).toBe(false);
    expect(viewOf(g, ctx(2)).themes).toBe(true);
  });
  test("nothing is chosen at the start: no reader, no tone", () => {
    expect(initialGuided("adults")).toMatchObject({ step: 1, sub: 0, cat: null, audienceSet: false, toneSet: false, theme: "", from: null });
  });
});

describe("calm flow screens", () => {
  const base = { tool: "word-search" as const, name: "Word search", set: () => {}, writes: [], mix: null, mixSummary: "Medium · 10 puzzles", usage: null, canCreate: true, onCreate: () => {}, onBackOut: () => {} };
  const lang = (value: WordsLang = "en") => ({ value, explicit: true, set: () => {} });
  const render = (props: Record<string, unknown>) => renderToStaticMarkup(React.createElement(GuidedPrompt, { ...base, wordsLang: lang(), ...props } as never));
  afterEach(() => {
    clearOppCache();
    vi.unstubAllGlobals();
  });
  const stubFeed = (chips: unknown[]) => {
    vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => ({ source: chips.length ? "amazon" : "evergreen", updated: "2026-12-05", chips, evergreen: ["Birds"] }) }));
    return fetchOpportunities("word-search");
  };

  test("the column is one centred 600px page: eyebrow, progress, title, helper, no card, no intro", () => {
    const html = render({ g: at({ step: 1 }) });
    expect(html).toContain("ai-g-column");
    expect(html).toContain("Word search · Create with AI");
    expect(html).not.toContain("ai-g-card");
    expect(html).not.toContain("Plan your word search book");
    expect(html).not.toContain("short questions");
    expect(html.match(/<span class="ai-g-segs"[^>]*>(.*?)<\/span><span class="ai-g-count"/s)![1].match(/<span/g)).toHaveLength(4);
  });
  test("step 2 shows four categories; Trending only when the daily scan has data, and never an unavailable message", async () => {
    await stubFeed([]);
    const none = render({ g: at({ step: 2 }) });
    for (const x of IDEAS) expect(none).toContain(x.title.replace("&", "&amp;"));
    expect(none).toContain("Christmas, Halloween, Summer, Thanksgiving");
    expect(none).not.toContain("Trending now");
    expect(none).not.toContain("ai-trending-card");
    expect(none).not.toMatch(/aren(&#x27;|')t available|unavailable/i);
    expect(none).toContain("Type a theme");
    expect(none).toMatch(/<button[^>]*disabled=""[^>]*data-testid="ai-g-continue"/);
    clearOppCache();
    await stubFeed([{ theme: "Birds", tag: "Rising", reason: "Climbing the daily lists" }]);
    const some = render({ g: at({ step: 2 }) });
    expect(some).toContain("Trending now");
    expect(some).toContain("Rising in Booktol&#x27;s daily scan · Dec 5");
    expect(some).toContain('data-testid="ai-trending-card"');
    expect(some).not.toContain("Sample data");
  });
  test("a loading scan shows a quiet placeholder, not a message", () => {
    clearOppCache();
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    const html = render({ g: at({ step: 2 }) });
    expect(html).toContain("ai-trending-skeleton");
    expect(html).not.toMatch(/available/i);
  });
  test("the chosen category's themes show real words in the book language, with All categories and Type a theme", async () => {
    await stubFeed([]);
    const g = at({ step: 2, sub: 1, cat: "Animals & nature", theme: "Ocean animals", from: "idea" });
    const en = render({ g });
    expect(en).toContain("Animals &amp; nature");
    expect(en).toContain("Pick one theme for your book.");
    expect(en).toContain("Whales, dolphins, sea turtles, octopus");
    expect(en).toContain("All categories");
    expect(en).toContain("Type a theme");
    expect(en).toMatch(/aria-checked="true"[^>]*data-testid="ai-idea"[^>]*>.*?Ocean animals/s);
    const es = render({ g, wordsLang: lang("es") });
    expect(es).toContain("Ballenas, delfines, tortugas marinas, pulpo");
    expect(es).not.toContain("Whales, dolphins");
    expect(es).toContain("Ocean animals");
  });
  test("the Trending themes view lists the real rows with their reason and tag", async () => {
    await stubFeed([
      { theme: "Autumn leaves", tag: "Rising", reason: "Climbing the daily lists" },
      { theme: "Cozy cats", tag: "High demand", reason: "Top-selling, few reviews" },
    ]);
    const html = render({ g: at({ step: 2, sub: 1, cat: TRENDING_CAT }) });
    expect(html).toContain("Themes rising in Booktol&#x27;s daily scan of Amazon bestseller lists and search suggestions.");
    expect(html).toContain("Autumn leaves");
    expect(html).toContain("Climbing the daily lists");
    expect(html).toContain("Cozy cats");
    expect(html.match(/data-testid="ai-trending-row"/g)).toHaveLength(2);
    expect(html).toContain("Updated Dec 5");
  });
  test("the reader has five described choices and no free-text field; tone has four", () => {
    const r = render({ g: at({ step: 3, theme: "Ocean animals", from: "idea", cat: "Animals & nature" }) });
    expect(r).toContain("Who is it for?");
    expect(r).toContain("Booktol matches the words to your reader.");
    for (const v of ["kids", "tweens", "teens", "adults", "seniors"]) expect(r).toContain(`data-testid="ai-reader-${v}"`);
    expect(r).toContain("Short, simple words");
    expect(r).toContain("Large print, familiar words");
    expect(r).not.toContain("<input");
    expect(r).not.toContain("ai-reader-input");
    expect(r).not.toContain("describe your reader");
    expect(r).toMatch(/<button[^>]*disabled=""[^>]*data-testid="ai-g-continue"/);
    const t = render({ g: at({ step: 3, sub: 1, audienceSet: true, audience: "seniors", theme: "Ocean animals", from: "idea" }) });
    expect(t).toContain("Step 3 of 4 · Tone");
    expect(t).toContain("What tone should it have?");
    for (const v of ["warm", "playful", "calm", "educational"]) expect(t).toContain(`data-testid="ai-tone-${v}"`);
    expect(t).toMatch(/Reader<\/span><span class="ai-g-summary-value">Seniors \(large print\)<\/span>/);
  });
  test("step 4 keeps one quiet Puzzle mix line with Change, and credits come from live values only", () => {
    const writes = [
      { key: "words", label: "Word list for each puzzle", description: "One list per puzzle, in your book language", checked: true, locked: true, onChange: () => {} },
      { key: "title", label: "Book title", description: "A title idea you can edit", checked: false, onChange: () => {} },
    ];
    const g = at({ step: 4, theme: "Ocean animals", from: "idea", audienceSet: true, toneSet: true, audience: "seniors", tone: "calm" });
    const off = render({ g, writes });
    expect(off).toContain("What should Booktol write?");
    expect(off).toContain("You check every word before it goes into your book.");
    expect(off).toContain("Puzzle mix");
    expect(off).toContain("Medium · 10 puzzles");
    expect(off).toContain("Change");
    expect(off).toContain("From your puzzle settings.");
    expect(off).toContain("1 credit per book draft");
    expect(off).not.toContain("credits left");
    expect(off).not.toMatch(/– of|\[credits left\]/);
    expect(off).toContain("Please review AI-made content before you publish.");
    expect(off).toContain("Seniors (large print) · Calm and relaxing");
    expect(off).not.toContain("ai-g-mix-controls");
    const live = render({ g, writes, usage: { creditsLeft: 37, monthlyCredits: 40, resetDate: "2027-01-01", singleRegeneratesLeft: 5, enabled: true, pictures: false } });
    expect(live).toContain("37 of 40 credits left");
    expect(live).toContain("1 credit per book draft · ");
    expect(live).toMatch(/type="checkbox"[^>]*checked=""[^>]*disabled=""|disabled=""[^>]*checked=""/);
    expect(live).toContain("Create with AI");
  });
  test("Sudoku starts with Book language and its step 4 keeps only the title, theme line and intro", () => {
    const writes = [
      { key: "title", label: "Book title", description: "A title idea you can edit", checked: true, onChange: () => {} },
      { key: "subtitle", label: "Theme line", description: "A short line about your theme", checked: true, onChange: () => {} },
      { key: "intro", label: "Intro (welcome note)", description: "A short note for the first page", checked: false, onChange: () => {} },
    ];
    const s1 = render({ tool: "sudoku", name: "Sudoku", g: at({ step: 1 }) });
    expect(s1).toContain("Sudoku · Create with AI");
    expect(s1).toContain("Step 1 of 4 · Book language");
    const s4 = render({ tool: "sudoku", name: "Sudoku", g: at({ step: 4, theme: "Birds", from: "idea" }), writes, mixSummary: "Easy · 12 puzzles", onChangeMix: () => {} });
    expect(s4).toContain("Theme line");
    expect(s4).toContain("Easy · 12 puzzles");
    expect(s4).not.toMatch(/Word list|Words and clues/);
  });
});
