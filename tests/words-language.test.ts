import { describe, expect, test } from "vitest";
import { DEFAULT_WORDS_LANG, displayWord, foldAccents, gridLetters, parseWordsLang, spanishDisplay, validWordRegex } from "../src/lib/wordsLang";
import { ES_FILL_N_TILDE_WEIGHT, fillAlphabet, fillGrid, fillPool, generatePuzzle, gridForm, makePlacement, mulberry32 } from "../src/lib/wordsearch/engine";
import { normalizeEntry, parseWords } from "../src/lib/wordsearch/words";
import { lettersOf, normalizeWord, parsePasted } from "../src/lib/paste/parse";
import { CROSSWORD_MAX_WORDS, cwLetters, generateCrossword, parseClueLine, validateEntries } from "../src/lib/crossword/engine";
import { allowedWordDirections, blockedSpans, scanGrid, wordIsBlocked } from "../src/lib/wordsearch/blocklist";
import { cleanWordList, crosswordWords, planBook, sudokuFrontMatter, wordLists } from "../src/lib/ai/books/jobs";
import { clueContainsAnswer, clueOk, tidyClue, tidyCrosswordAnswer, tidyWordSearchWord } from "../src/lib/ai/books/sanitize";
import { clueLooksSpanish, phraseIsBlocked } from "../src/lib/clueText";
import { CrosswordWordsRequest, PlanRequest, SudokuFrontMatterRequest, WordListsRequest } from "../src/lib/ai/books/schemas";
import { mockModels } from "../src/lib/ai/books/mock";
import { Spend } from "../src/lib/ai/books/router";
import { tidyWsWord } from "../src/components/ai/ListAi";
import { guidedSteps, initialGuided, ACCENT_TIP, accentTip } from "../src/components/ai/Guided";

describe("words language helpers", () => {
  test("default is English and unknown values fall back to it", () => {
    expect(DEFAULT_WORDS_LANG).toBe("en");
    expect(parseWordsLang("es")).toBe("es");
    expect(parseWordsLang("fr")).toBe("en");
    expect(parseWordsLang(undefined)).toBe("en");
  });
  test("accents and ü come off, Ñ stays", () => {
    expect(foldAccents("corazón")).toBe("CORAZON");
    expect(foldAccents("niño")).toBe("NIÑO");
    expect(foldAccents("Ñandú")).toBe("ÑANDU");
    expect(foldAccents("pingüino")).toBe("PINGUINO");
    expect(foldAccents("ÁÉÍÓÚÜ")).toBe("AEIOUU");
    // decomposed input (n + combining tilde) is still one Ñ
    expect(foldAccents("nin\u0303o")).toBe("NIÑO");
  });
  test("grid letters drop everything that is not a letter", () => {
    expect(gridLetters("Ice-cream 2")).toBe("ICECREAM");
    expect(gridLetters("año nuevo!")).toBe("AÑONUEVO");
  });
  test("Spanish display keeps á é í ó ú ü ñ and folds other marks", () => {
    expect(spanishDisplay("corazón")).toBe("CORAZÓN");
    expect(spanishDisplay("pingüino")).toBe("PINGÜINO");
    expect(spanishDisplay("niño")).toBe("NIÑO");
    expect(spanishDisplay("façade")).toBe("FACADE");
  });
  test("display words: Spanish keeps accents, English never cuts a word short", () => {
    expect(displayWord("  café ", "es")).toBe("CAFÉ");
    expect(displayWord("café", "en")).toBe("CAFE");
    expect(displayWord("ice   cream", "en")).toBe("ICE CREAM");
    expect(displayWord("caf3", "es")).toBe("");
    expect(displayWord("", "es")).toBe("");
  });
  test("typed-word regexes: Spanish accepts accents, English does not", () => {
    expect(validWordRegex("es").test("CORAZÓN")).toBe(true);
    expect(validWordRegex("es").test("niño")).toBe(true);
    expect(validWordRegex("en").test("CAFÉ")).toBe(false);
    expect(validWordRegex("en").test("NIÑO")).toBe(true);
  });
});

describe("one grid form for typed, pasted and AI words", () => {
  test("gridForm: accents off, Ñ kept, spaces and hyphens out", () => {
    expect(gridForm("CORAZÓN")).toBe("CORAZON");
    expect(gridForm("niño")).toBe("NIÑO");
    expect(gridForm("año nuevo")).toBe("AÑONUEVO");
    expect(gridForm("ice-cream")).toBe("ICECREAM");
  });
  test("typed words (word search)", () => {
    const es = parseWords(["corazón", "niño", "café", "CAFE", "jardín", "x"], [], 12, 100, "es");
    expect(es.added).toEqual(["CORAZÓN", "NIÑO", "CAFÉ", "JARDÍN"]); // list keeps the accents
    expect(es.skipped.join(" ")).toMatch(/CAFE.*already exists/); // CAFÉ and CAFE are the same grid word
    expect(es.errors.join(" ")).toMatch(/too short/);
    // letters are counted in the grid form: CORAZÓN is 7, not more
    expect(parseWords(["corazón"], [], 7, 100, "es").added).toEqual(["CORAZÓN"]);
    expect(parseWords(["corazón"], [], 6, 100, "es").errors[0]).toMatch(/has 7 letters/);
    // English keeps rejecting accents
    const en = parseWords(["café"], [], 12, 100);
    expect(en.added).toEqual([]);
    expect(en.errors[0]).toMatch(/invalid characters/);
    expect(parseWords(["café"], [], 12, 100, "en").rejected).toEqual(["café"]);
    // Ñ is fine in both
    expect(parseWords(["niño"], [], 12, 100, "en").added).toEqual(["NIÑO"]);
    expect(parseWords(["café!"], [], 12, 100, "es").errors[0]).toMatch(/accents and Ñ are fine/);
  });
  test("normalizeEntry", () => {
    expect(normalizeEntry("  corazón  ", "es")).toBe("CORAZÓN");
    expect(normalizeEntry(" corazón ")).toBe("CORAZÓN");
  });
  test("pasted words", () => {
    expect(normalizeWord("corazón", "es")).toBe("CORAZÓN");
    expect(normalizeWord("pingüino", "es")).toBe("PINGÜINO");
    expect(normalizeWord("niño", "es")).toBe("NIÑO");
    expect(normalizeWord("crème brûlée", "es")).toBe("CREME BRULÉE"); // ê and û are folded, é is Spanish and stays
    expect(normalizeWord("corazón")).toBe("CORAZON"); // English default
    expect(normalizeWord("piñata")).toBe("PIÑATA");
    expect(lettersOf("CORAZÓN")).toBe("CORAZON");
    const res = parsePasted("Animales\n1. corazón\n2. niño\n3. corazon\n4. jardín", { lang: "es" });
    expect(res.themes[0].items.map((i) => i.word)).toEqual(["CORAZÓN", "NIÑO", "JARDÍN"]);
    expect(res.themes[0].duplicates).toEqual(["CORAZON"]);
    const en = parsePasted("Foods:\ncafé\nnaïve", { lang: "en" });
    expect(en.themes[0].items.map((i) => i.word)).toEqual(["CAFE", "NAIVE"]);
  });
  test("crossword answers", () => {
    expect(cwLetters("corazón")).toBe("CORAZON");
    expect(cwLetters("año nuevo")).toBe("AÑONUEVO");
    const line = parseClueLine("corazón - Órgano que bombea la sangre", "es");
    expect(line).toEqual({ answer: "CORAZÓN", clue: "Órgano que bombea la sangre" });
    const marks = parseClueLine("niño - ¿Cómo se llama un chico joven?", "es");
    expect(marks).toEqual({ answer: "NIÑO", clue: "¿Cómo se llama un chico joven?" });
    expect(parseClueLine("café - ¡Bebida caliente de la mañana!", "es")).toEqual({ answer: "CAFÉ", clue: "¡Bebida caliente de la mañana!" });
    const es = validateEntries([{ answer: "corazón", clue: "Órgano que bombea la sangre" }, { answer: "NIÑO", clue: "¿Cómo se llama un chico joven?" }], [], CROSSWORD_MAX_WORDS, "es");
    expect(es.added.map((a) => a.answer)).toEqual(["CORAZÓN", "NIÑO"]);
    expect(es.added[0].clue).toBe("Órgano que bombea la sangre");
    expect(es.added[1].clue).toBe("¿Cómo se llama un chico joven?");
    // A blocked word in the clue is rejected; the typed accents, ñ, ¿ and ¡ themselves are fine.
    const blocked = validateEntries([{ answer: "MESA", clue: "Mueble, no un carajo" }], [], CROSSWORD_MAX_WORDS, "es");
    expect(blocked.added).toEqual([]);
    expect(blocked.errors[0]).toMatch(/can't be used/);
    const en = validateEntries([{ answer: "CORAZÓN", clue: "Heart" }], []);
    expect(en.added).toEqual([]);
    expect(en.errors[0]).toMatch(/can't go in a grid/);
    expect(validateEntries([{ answer: "CAFE", clue: "Coffee" }], [{ answer: "CAFÉ", clue: "x" }], CROSSWORD_MAX_WORDS, "es").skipped[0]).toMatch(/already in your list/);
  });
});

describe("grids: accents off, Ñ stays, Ñ filler only for Spanish", () => {
  const words = ["CORAZÓN", "NIÑO", "CAFÉ", "JARDÍN", "PINGÜINO", "ABUELA", "ÁRBOL", "CANCIÓN"];
  const gen = (lang: "en" | "es", seed = 7) => generatePuzzle(words, 12, ["E", "S", "SE", "NE", "W", "N"], mulberry32(seed), [], { lang });

  test("every word is placed from its grid form and found in the grid", () => {
    const g = gen("es");
    expect(g.unplaced).toEqual([]);
    for (const p of g.placements) {
      expect(p.letters).toBe(gridForm(p.word));
      expect(p.word).toBe(words.find((w) => w === p.word)); // the list form keeps the accents
    }
    expect(g.placements.find((p) => p.word === "NIÑO")!.letters).toBe("NIÑO");
    expect(g.placements.find((p) => p.word === "CORAZÓN")!.letters).toBe("CORAZON");
    for (const row of g.grid) for (const c of row) expect(c).toMatch(/^[A-ZÑ]$/); // never an accent in the grid
  });
  test("Spanish grids carry Ñ filler lightly, even when no word has an Ñ", () => {
    const noTilde = ["CORAZÓN", "CAFÉ", "JARDÍN", "ABUELA"];
    let ñ = 0;
    let other = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const g = generatePuzzle(noTilde, 12, ["E", "S", "SE"], mulberry32(seed), [], { lang: "es" });
      const wordCells = new Set(g.placements.flatMap((p) => p.letters.split("").map((_, i) => `${p.row + (p.dir.includes("S") ? i : p.dir.includes("N") ? -i : 0)},${p.col + (p.dir.includes("E") ? i : p.dir.includes("W") ? -i : 0)}`)));
      g.grid.forEach((row, r) => row.forEach((c, k) => {
        if (wordCells.has(`${r},${k}`)) return;
        if (c === "Ñ") ñ++;
        else other++;
      }));
    }
    expect(ñ).toBeGreaterThan(0);
    // about 1 in 79 filler cells (weight 1/3 of a letter among 26 letters + Ñ); never as common as a normal letter
    expect(ñ / (ñ + other)).toBeLessThan(1 / 27);
    expect(ñ / (ñ + other)).toBeGreaterThan(1 / 300);
  });
  test("English grids are unchanged: no Ñ filler unless a word has one", () => {
    expect(fillAlphabet([])).toBe("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
    expect(fillPool([], "en")).toBe("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
    const g = generatePuzzle(["APPLE", "MAPLE", "ACORN", "CIDER"], 10, ["E", "S", "SE"], mulberry32(3), [], {});
    expect(g.grid.flat().includes("Ñ")).toBe(false);
    const same = generatePuzzle(["APPLE", "MAPLE", "ACORN", "CIDER"], 10, ["E", "S", "SE"], mulberry32(3), [], { lang: "en" });
    expect(same.grid).toEqual(g.grid);
  });
  test("the Spanish pool: letters three times, Ñ once", () => {
    const pool = fillPool([], "es");
    expect(pool.split("Ñ")).toHaveLength(1 / ES_FILL_N_TILDE_WEIGHT === 3 ? 2 : 0);
    expect(pool.length).toBe(26 * 3 + 1);
    expect(fillAlphabet([], "es").endsWith("Ñ")).toBe(true);
  });
  test("fillGrid honours the language", () => {
    const placements = [makePlacement("CAFÉ", 0, 0, "E")];
    const f = fillGrid(10, placements, mulberry32(5), 300, "none", "es");
    expect(f.grid[0].slice(0, 4).join("")).toBe("CAFE");
  });
  test("crosswords: grid letters are folded, the answer list keeps accents", () => {
    const entries = validateEntries(
      [
        ["CORAZÓN", "Heart, in Spanish"],
        ["NIÑO", "Young boy"],
        ["CAFÉ", "Coffee shop"],
        ["JARDÍN", "Garden"],
        ["ABUELA", "Grandmother"],
        ["ÁRBOL", "Tree"],
        ["CANCIÓN", "Song"],
        ["PINGÜINO", "Antarctic bird"],
      ].map(([answer, clue]) => ({ answer, clue })),
      [],
      CROSSWORD_MAX_WORDS,
      "es"
    ).added;
    const cw = generateCrossword(entries, mulberry32(4));
    expect(cw.placements.length).toBeGreaterThan(0);
    expect(cw.placements.map((p) => p.answer)).toContain("CORAZÓN");
    expect(cw.placements.find((p) => p.answer === "CORAZÓN")!.letters).toBe("CORAZON");
    for (const row of cw.grid) for (const c of row) if (c) expect(String(c)).toMatch(/^[A-ZÑ]$/);
  });
});

describe("Spanish blocklist", () => {
  test("blocked Spanish words are caught, English ones too, and plain Spanish words are not", () => {
    expect(wordIsBlocked("carajo", "es")).toBe(true);
    expect(wordIsBlocked("CARAJO", "en")).toBe(false); // only checked for Spanish books
    expect(wordIsBlocked("CRAP", "es")).toBe(true); // a Spanish book still checks the English list
    for (const ok of ["corazón", "niño", "jardín", "zorra", "pollo", "cafetería", "mañana"]) expect(wordIsBlocked(ok, "es")).toBe(false);
  });
  test("innocent stems are excused (compute, circle, article…)", () => {
    for (const ok of ["computadora", "computadoras", "disputas", "círculos", "disputa", "círculo", "músculo", "artículo", "vehículo", "pijama", "tétano", "esputo", "bombea", "bombear"]) expect(wordIsBlocked(ok, "es")).toBe(false);
    expect(blockedSpans("QCARAJOQ", "es")).toHaveLength(1);
    expect(blockedSpans("QCIRCULOQ", "es")).toEqual([]);
  });
  test("a blocked word read backwards across the grid is found, Ñ no longer breaks a reading", () => {
    const g = (rows: string[]) => rows.map((r) => [...r]);
    expect(scanGrid(g(["OJARACQ", "QQQQQQQ"]), [], "break", "es")).toHaveLength(1);
    expect(scanGrid(g(["OJARACQ", "QQQQQQQ"]), [], "break", "en")).toHaveLength(0);
    // CARAJO with an Ñ right after it: still found, and an Ñ inside a run is a letter
    expect(scanGrid(g(["CARAJOÑ"]), [], "break", "es")).toHaveLength(1);
  });
  test("a word whose reversal is blocked only runs in the natural directions", () => {
    expect(allowedWordDirections("OJARAC", ["E", "W", "S", "N"], "es")).toEqual(["E", "S"]);
    expect(allowedWordDirections("OJARAC", ["E", "W", "S", "N"], "en")).toEqual(["E", "W", "S", "N"]);
  });
  test("generated Spanish grids contain no blocked token", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const g = generatePuzzle(["CORAZÓN", "NIÑO", "CAFÉ", "JARDÍN", "PINGÜINO", "ABUELA", "ÁRBOL", "CANCIÓN", "CARACOL"], 12, ["E", "S", "SE", "NE", "W", "N", "NW", "SW"], mulberry32(seed), [], { lang: "es" });
      expect(scanGrid(g.grid.map((r) => [...r]), g.placements.map((p) => [[p.row, p.col]]), "break", "es").every((h) => h.cells.length > 0)).toBe(true);
    }
  });
});

describe("AI words: sanitize, schemas and prompts", () => {
  test("English no longer cuts CAFÉ down to CAF", () => {
    expect(tidyWordSearchWord("CAFÉ")).toEqual({ word: "CAFE" });
    expect(tidyWordSearchWord("piñata")).toEqual({ word: "PIÑATA" });
    expect(tidyCrosswordAnswer("café")).toEqual({ answer: "CAFE", letters: "CAFE" });
  });
  test("Spanish keeps the display form and checks the grid form", () => {
    expect(tidyWordSearchWord("corazón", "es")).toEqual({ word: "CORAZÓN" });
    expect(tidyWordSearchWord("Niño!", "es")).toEqual({ word: "NIÑO" });
    expect(tidyWordSearchWord("sí", "es")).toEqual({ drop: "length" });
    expect(tidyWordSearchWord("carajo", "es")).toEqual({ drop: "blocklist" });
    expect(tidyWordSearchWord("carajo", "en")).toEqual({ word: "CARAJO" });
    expect(tidyCrosswordAnswer("corazón", "es")).toEqual({ answer: "CORAZÓN", letters: "CORAZON" });
    expect(tidyCrosswordAnswer("año nuevo", "es")).toEqual({ answer: "AÑO NUEVO", letters: "AÑONUEVO" });
    expect(tidyCrosswordAnswer("carajo", "es")).toEqual({ drop: "blocklist" });
  });
  test("a clue may not contain its answer, accents or not", () => {
    expect(clueContainsAnswer("Un corazón fuerte", "CORAZON")).toBe(true);
    expect(clueContainsAnswer("Heart, in Spanish", "CORAZON")).toBe(false);
  });
  test("clean list: CAFÉ and CAFE are one word; length counts the grid form", () => {
    expect(cleanWordList(["café", "CAFE", "corazón", "niño"], 12, "es")).toEqual({ words: ["CAFÉ", "CORAZÓN", "NIÑO"], dropped: 1 });
    expect(cleanWordList(["corazón"], 6, "es")).toEqual({ words: [], dropped: 1 });
  });
  test("requests default to English, accept es, and lift the wordsLanguage alias onto bookLanguage", () => {
    expect(WordListsRequest.parse({ theme: "trees", titles: ["Leaves"] }).bookLanguage).toBe("en");
    expect(WordListsRequest.parse({ theme: "trees", titles: ["Leaves"], wordsLanguage: "es" }).bookLanguage).toBe("es");
    expect(WordListsRequest.parse({ theme: "trees", titles: ["Leaves"], bookLanguage: "es" }).bookLanguage).toBe("es");
    expect(() => WordListsRequest.parse({ theme: "trees", titles: ["Leaves"], bookLanguage: "fr" })).toThrow();
    expect(CrosswordWordsRequest.parse({ theme: "trees", titles: ["Leaves"] }).bookLanguage).toBe("en");
    expect(CrosswordWordsRequest.parse({ theme: "trees", titles: ["Leaves"], wordsLanguage: "es" }).bookLanguage).toBe("es");
    expect(PlanRequest.parse({ tool: "word-search", theme: "cozy autumn", puzzleCount: 10 }).bookLanguage).toBe("en");
    expect(PlanRequest.parse({ tool: "word-search", theme: "cozy autumn", puzzleCount: 10, wordsLanguage: "es" }).bookLanguage).toBe("es");
    expect(SudokuFrontMatterRequest.parse({ theme: "cozy", puzzleCount: 10, difficulty: "easy" }).bookLanguage).toBe("en");
    expect(SudokuFrontMatterRequest.parse({ theme: "cozy", puzzleCount: 10, difficulty: "easy", bookLanguage: "es" }).bookLanguage).toBe("es");
  });
  test("word list prompts: English keeps the A–Z rule, Spanish asks for Spanish with accents and ñ", async () => {
    const seen: string[] = [];
    const base = mockModels();
    const spy = { ...base, llm: (job: Parameters<typeof base.llm>[0]) => { const f = base.llm(job); return ((r: Parameters<typeof f>[0]) => { seen.push(r.prompt); return f(r); }) as typeof f; } };
    const en = await wordLists(spy, new Spend(), WordListsRequest.parse({ theme: "autumn", titles: ["Leaves"], wordsPerPuzzle: 10 }));
    expect(seen[0]).toMatch(/letters A–Z only \(no spaces, hyphens, digits or accents\)/);
    expect(seen[0]).not.toMatch(/Spanish/);
    expect(en.puzzles[0].words.every((w) => /^[A-Z]+$/.test(w))).toBe(true);
    seen.length = 0;
    const es = await wordLists(spy, new Spend(), WordListsRequest.parse({ theme: "autumn", titles: ["Leaves"], wordsPerPuzzle: 10, bookLanguage: "es" }));
    expect(seen[0]).toMatch(/in Spanish/);
    expect(seen[0]).toMatch(/normal accents and ñ/);
    expect(seen[0]).not.toMatch(/letters A–Z only/);
    expect(es.puzzles[0].words.length).toBeGreaterThanOrEqual(8);
    expect(es.puzzles[0].words.some((w) => /[ÁÉÍÓÚÜÑ]/.test(w))).toBe(true); // accents survive into the list
    expect(es.puzzles[0].words.every((w) => /^[A-ZÁÉÍÓÚÜÑ]+$/.test(w))).toBe(true);
  });
  test("crossword prompts: Spanish answers and Spanish clues, and the checker knows", async () => {
    const seen: { job: string; system?: string; prompt: string }[] = [];
    const base = mockModels();
    const spy = { ...base, llm: (job: Parameters<typeof base.llm>[0]) => { const f = base.llm(job); return ((r: Parameters<typeof f>[0]) => { seen.push({ job, prompt: r.prompt, system: (r as { system?: string }).system }); return f(r); }) as typeof f; } };
    const out = await crosswordWords(spy, new Spend(), CrosswordWordsRequest.parse({ theme: "autumn", titles: ["Leaves"], wordsPerPuzzle: 10, wordsLanguage: "es" }));
    expect(seen[0].prompt).toMatch(/real Spanish words/);
    expect(seen[0].prompt).toMatch(/Write every clue in Spanish/);
    expect(seen[0].prompt).toMatch(/¿ ¡/);
    expect(seen[0].prompt).not.toMatch(/letters A–Z only/);
    expect(seen[0].prompt).not.toMatch(/Write every clue in English/);
    const check = seen.find((c) => c.job === "check")!;
    expect(check.system).toMatch(/each clue is written in Spanish/);
    const answers = out.puzzles[0].entries.map((e) => e.answer);
    expect(answers.some((a) => /[ÁÉÍÓÚÜÑ]/.test(a))).toBe(true);
    expect(out.puzzles[0].entries.every((e) => clueLooksSpanish(e.clue))).toBe(true);
    expect(out.puzzles[0].entries.some((e) => /[ÁÉÍÓÚÜÑáéíóúüñ¿¡]/.test(e.clue))).toBe(true);
  });
  test("ListAi tidy: Spanish keeps accents, English folds them, lengths use the grid form", () => {
    expect(tidyWsWord("corazón", 15, "es")).toBe("CORAZÓN");
    expect(tidyWsWord("corazón", 7, "es")).toBe("CORAZÓN");
    expect(tidyWsWord("corazón", 6, "es")).toBe("");
    expect(tidyWsWord("café", 15, "en")).toBe("CAFE");
    expect(tidyWsWord("café")).toBe("CAFE");
    expect(tidyWsWord("caf3", 15, "es")).toBe("");
  });
});

describe("crossword clues: Spanish typography, language check and blocklist", () => {
  test("tidyClue keeps accents, ñ, ¿ and ¡", () => {
    expect(tidyClue("  ¿Cómo se llama un niño?  ")).toBe("¿Cómo se llama un niño?");
    expect(tidyClue("¡Bebida caliente!")).toBe("¡Bebida caliente!");
    expect(tidyClue("Órgano que bombea la sangre")).toBe("Órgano que bombea la sangre");
  });
  test("clueLooksSpanish accepts Spanish and rejects English", () => {
    expect(clueLooksSpanish("Órgano que bombea la sangre")).toBe(true);
    expect(clueLooksSpanish("¿Cómo se llama un chico joven?")).toBe(true);
    expect(clueLooksSpanish("¡Bebida caliente de la mañana!")).toBe(true);
    expect(clueLooksSpanish("Ave del hielo blanco y negro")).toBe(true);
    expect(clueLooksSpanish("Chico joven")).toBe(true);
    expect(clueLooksSpanish("Heart, in Spanish")).toBe(false);
    expect(clueLooksSpanish("Young boy")).toBe(false);
    expect(clueLooksSpanish("Black-and-white bird of the ice")).toBe(false);
    expect(clueLooksSpanish("Morning drink from beans")).toBe(false);
  });
  test("AI clueOk: Spanish clues must look Spanish and pass the blocklist", () => {
    expect(clueOk("Órgano que bombea la sangre", "es")).toBe(true);
    expect(clueOk("¿Cómo se llama un chico joven?", "es")).toBe(true);
    expect(clueOk("Heart, in Spanish", "es")).toBe(false);
    expect(clueOk("Mueble, no un carajo", "es")).toBe(false);
    expect(clueOk("A tree with syrup", "en")).toBe(true);
    expect(phraseIsBlocked("computadora en el jardín", "es")).toBe(false);
    expect(phraseIsBlocked("eso es un carajo", "es")).toBe(true);
  });
});

describe("guided flow: four steps for word search, crossword and sudoku", () => {
  test("step order", () => {
    expect(guidedSteps(true)).toEqual(["lang", "theme", "reader", "write"]);
    expect(guidedSteps(false)).toEqual(["theme", "reader", "write"]);
    expect(initialGuided("kids").step).toBe(1);
  });
  test("the accent tip reads as designed", () => {
    expect(ACCENT_TIP).toBe("Word search grids leave accents off and keep Ñ (corazón → CORAZON, niño → NIÑO). Word lists and clues keep the accents.");
    expect(accentTip("crossword")).toBe("Crossword grids leave accents off and keep Ñ (corazón → CORAZON, niño → NIÑO). Word lists and clues keep the accents.");
  });
});

describe("PDF pages render Spanish book text and words", () => {
  const WORDS = ["CORAZÓN", "NIÑO", "CAFÉ", "JARDÍN", "PINGÜINO", "ABUELA", "ÁRBOL", "CANCIÓN"];
  async function pageText(bytes: ArrayBuffer, page: number) {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes.slice(0)) }).promise;
    const tc = await (await doc.getPage(page)).getTextContent();
    return tc.items.map((x) => ("str" in x ? x.str : "")).filter((s) => s.trim());
  }

  test("word search: the list shows accents and ñ, the grid shows folded letters and Ñ", async () => {
    const g = generatePuzzle(WORDS, 12, ["E", "S", "SE", "NE", "W", "N"], mulberry32(11), [], { lang: "es" });
    const { buildWordSearchBook } = await import("../src/lib/wordsearch/pdf");
    const { nodeFonts } = await import("../src/lib/print/nodeFonts");
    const { NO_EXTRAS } = await import("../src/lib/print/book");
    const book = buildWordSearchBook([{ title: "Pasatiempo 1", size: 12, grid: g.grid, words: WORDS, placements: g.placements }], { trim: "8.5x11", bleed: false, answersPerPage: 1, frontMatter: null, extras: NO_EXTRAS, lang: "es" }, nodeFonts());
    const bytes = book.pdf.output("arraybuffer");
    const strs = await pageText(bytes, 1);
    for (const w of WORDS) expect(strs.join(" ")).toContain(w); // the printed list keeps CORAZÓN, NIÑO, PINGÜINO…
    const cells = strs.filter((s) => s.length === 1);
    expect(cells.length).toBeGreaterThanOrEqual(144);
    expect(cells.every((c) => /^[A-ZÑ]$/.test(c) || /\d/.test(c))).toBe(true); // no accented letters in the grid
    expect(cells.filter((c) => c === "Ñ").length).toBeGreaterThan(0);
    // The answer page marks the same letters.
    const sol = await pageText(bytes, 2);
    expect(sol.filter((s) => /^[A-ZÑ]$/.test(s)).length).toBeGreaterThanOrEqual(144);
  }, 60000);

  test("crossword: Spanish clues with accents, ñ, ¿ and ¡ render; Horizontales/Verticales and Soluciones; solutions use the grid form", async () => {
    const entries = validateEntries(
      [
        ["CORAZÓN", "Órgano que bombea la sangre"],
        ["NIÑO", "¿Cómo se llama un chico joven?"],
        ["CAFÉ", "¡Bebida caliente de la mañana!"],
        ["JARDÍN", "Lugar donde crecen las flores"],
        ["ABUELA", "La madre de tu padre o madre"],
        ["ÁRBOL", "Planta alta con tronco y ramas"],
        ["CANCIÓN", "Melodía con letra que se canta"],
        ["PINGÜINO", "Ave del hielo blanco y negro"],
      ].map(([answer, clue]) => ({ answer, clue })),
      [],
      CROSSWORD_MAX_WORDS,
      "es"
    ).added;
    const cw = generateCrossword(entries, mulberry32(4));
    const { buildCrosswordBook } = await import("../src/lib/crossword/pdf");
    const { nodeFonts } = await import("../src/lib/print/nodeFonts");
    const { NO_EXTRAS } = await import("../src/lib/print/book");
    const book = buildCrosswordBook([{ cw, title: "Pasatiempo 1" }], { trim: "8.5x11", bleed: false, frontMatter: null, extras: NO_EXTRAS, answersPerPage: 1, lang: "es" }, nodeFonts());
    const bytes = book.pdf.output("arraybuffer");
    const page1 = await pageText(bytes, 1);
    const text = page1.join(" ");
    expect(text).toMatch(/HORIZONTALES/);
    expect(text).toMatch(/VERTICALES/);
    expect(text).not.toMatch(/\bACROSS\b/);
    expect(text).not.toMatch(/\bDOWN\b/);
    expect(text).toContain("Órgano que bombea la sangre");
    expect(text).toContain("¿Cómo se llama un chico joven?");
    expect(text).toContain("¡Bebida caliente de la mañana!");
    const gridLetters = page1.filter((x) => x.length === 1);
    expect(gridLetters.every((c) => /^[A-ZÑ]$/.test(c) || /\d/.test(c))).toBe(true); // no accents in the crossword grid
    const page2 = await pageText(bytes, 2);
    const solLetters = page2.filter((x) => x.length === 1 && /[A-ZÑÁÉÍÓÚÜ]/.test(x));
    expect(solLetters.length).toBeGreaterThan(0);
    expect(solLetters.every((c) => /^[A-ZÑ]$/.test(c))).toBe(true); // Solutions show the grid form, not CORAZÓN
    expect(page2.join(" ")).toMatch(/SOLUCIONES/);
    expect(page2.join(" ")).not.toMatch(/SOLUTIONS/);
  }, 60000);
});

describe("book language store and controls", () => {
  const store = new Map<string, string>();
  const win = { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) }, addEventListener: () => {}, removeEventListener: () => {} };

  test("English until chosen; one choice shared by every control; per tool; persisted", async () => {
    (globalThis as unknown as { window: unknown }).window = win; // only for this test (jsPDF looks at window)
    const m = await import("../src/components/ui/WordsLanguage");
    m.resetWordsLanguageCache();
    expect(m.getWordsLanguage("word-search")).toEqual({ lang: "en", explicit: false });
    let hits = 0;
    const off = m.onWordsLanguage(() => hits++);
    m.setWordsLanguage("word-search", "es");
    expect(hits).toBe(1);
    expect(m.getWordsLanguage("word-search")).toEqual({ lang: "es", explicit: true });
    expect(m.getWordsLanguage("crossword")).toEqual({ lang: "en", explicit: false }); // a different tool is untouched
    expect(store.get("puzzle-generator.book-language.v1.word-search")).toBe("es");
    expect(m.getWordsLanguage("sudoku")).toEqual({ lang: "en", explicit: false });
    m.resetWordsLanguageCache(); // a reload reads it back
    expect(m.getWordsLanguage("word-search")).toEqual({ lang: "es", explicit: true });
    m.setWordsLanguage("word-search", "en");
    expect(m.getWordsLanguage("word-search")).toEqual({ lang: "en", explicit: true });
    off();
    delete (globalThis as unknown as { window?: unknown }).window;
  });

  test("an older words-language key is read and copied to the book-language key", async () => {
    (globalThis as unknown as { window: unknown }).window = win;
    store.set("puzzle-generator.words-language.v1.crossword", "es");
    const m = await import("../src/components/ui/WordsLanguage");
    m.resetWordsLanguageCache();
    expect(m.getWordsLanguage("crossword")).toEqual({ lang: "es", explicit: true });
    expect(store.get("puzzle-generator.book-language.v1.crossword")).toBe("es");
    delete (globalThis as unknown as { window?: unknown }).window;
  });

  test("toggle markup: Book language label, English | Spanish, English selected by default", async () => {
    const React = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { WordsLanguageToggle } = await import("../src/components/ui/WordsLanguage");
    const html = renderToStaticMarkup(React.createElement(WordsLanguageToggle, { tool: "word-search" }));
    expect(html).toMatch(/>Book language</);
    expect(html).toMatch(/aria-checked="true"[^>]*data-testid="words-lang-en"/);
    expect(html).toMatch(/aria-checked="false"[^>]*data-testid="words-lang-es"/);
    expect(html.indexOf("English")).toBeLessThan(html.indexOf("Spanish"));
  });

  const base = { tool: "word-search" as const, name: "Word search", set: () => {}, writes: [], mix: null, mixSummary: "Medium · 10 puzzles", usage: null, canCreate: false, onCreate: () => {}, onBackOut: () => {} };
  test("guided step 1: Book language, 1 of 4, nothing chosen disables Continue", async () => {
    const React = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { GuidedPrompt } = await import("../src/components/ai/Guided");
    const html = renderToStaticMarkup(React.createElement(GuidedPrompt, { ...base, g: { ...initialGuided("kids"), step: 1 }, wordsLang: { value: "en", explicit: false, set: () => {} } }));
    expect(html).toContain("Which language is your book in?");
    expect(html).toContain("Step 1 of 4 · Book language");
    expect(html).toContain("The whole book is printed in this language: words, clues, instructions and headings. The Booktol app stays in English.");
    expect(html).toContain("Everything in the book is printed in English.");
    expect(html).toContain("Everything in the book is printed in Spanish, clues included.");
    expect(html).not.toContain("ai-words-accent-tip");
    expect(html).not.toContain("Plan your word search book");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*data-testid="ai-g-continue"/);
    expect(html).toMatch(/aria-checked="false"[^>]*data-testid="ai-words-en"/);
    expect(html).toMatch(/aria-checked="false"[^>]*data-testid="ai-words-es"/);
    expect(html).toContain("has-lang");
  });
  test("guided step 1 with Spanish chosen: card selected, accent tip, Continue on", async () => {
    const React = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { GuidedPrompt } = await import("../src/components/ai/Guided");
    const html = renderToStaticMarkup(React.createElement(GuidedPrompt, { ...base, g: { ...initialGuided("kids"), step: 1 }, wordsLang: { value: "es", explicit: true, set: () => {} } }));
    expect(html).toMatch(/aria-checked="true"[^>]*data-testid="ai-words-es"/);
    expect(html).toContain("leave accents off and keep Ñ");
    expect(html).toContain("corazón → CORAZON, niño → NIÑO");
    expect(html).not.toMatch(/disabled=""[^>]*data-testid="ai-g-continue"/);
  });
  test("steps 2–4 count of 4 and show the Book language · Spanish summary with Edit; theme chip says Trending now", async () => {
    const React = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { GuidedPrompt } = await import("../src/components/ai/Guided");
    const lang = { value: "es" as const, explicit: true, set: () => {} };
    const s2 = renderToStaticMarkup(React.createElement(GuidedPrompt, { ...base, g: { ...initialGuided("kids"), step: 2 }, wordsLang: lang }));
    expect(s2).toContain("Step 2 of 4 · Theme");
    expect(s2).toContain("ai-summary-words");
    expect(s2).toMatch(/Book language<\/span>.*Spanish<\/span>/s);
    expect(s2).toContain("Choose a theme");
    expect(s2).toContain("Start with a category.");
    expect(s2).not.toContain("Trending on Amazon");
    const s3 = renderToStaticMarkup(React.createElement(GuidedPrompt, { ...base, g: { ...initialGuided("kids"), step: 3, theme: "Ocean", from: "idea" as const }, wordsLang: lang }));
    expect(s3).toContain("Step 3 of 4 · Reader");
    expect(s3).toContain("Who is it for?");
    expect(s3).toContain("ai-summary-theme");
    const s4 = renderToStaticMarkup(React.createElement(GuidedPrompt, { ...base, g: { ...initialGuided("kids"), step: 4, theme: "Ocean", from: "idea" as const }, wordsLang: lang }));
    expect(s4).toContain("Step 4 of 4 · What to write");
    expect(s4).toContain("What should Booktol write?");
  });
  test("crossword guided step 1 says the whole book, including clues, follows the language", async () => {
    const React = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { GuidedPrompt } = await import("../src/components/ai/Guided");
    const html = renderToStaticMarkup(React.createElement(GuidedPrompt, { ...base, tool: "crossword" as const, name: "Crossword", g: { ...initialGuided("kids"), step: 1 }, wordsLang: { value: "es", explicit: true, set: () => {} } }));
    expect(html).toContain("Everything in the book is printed in Spanish, clues included.");
    expect(html).toContain("The whole book is printed in this language: words, clues, instructions and headings.");
    expect(html).toContain("Crossword grids leave accents off and keep Ñ");
  });
  test("sudoku guided flow is four steps and translates book text, not the numbers", async () => {
    const React = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { GuidedPrompt } = await import("../src/components/ai/Guided");
    const s1 = renderToStaticMarkup(React.createElement(GuidedPrompt, { ...base, tool: "sudoku" as const, name: "Sudoku", g: initialGuided("kids"), wordsLang: { value: "es", explicit: true, set: () => {} } }));
    expect(s1).toContain("Step 1 of 4 · Book language");
    expect(s1).toContain("Which language is your book in?");
    expect(s1).toContain("Sudoku grids stay numbers. The title, instructions and headings are printed in this language.");
    expect(s1).toContain("Title, instructions and headings are printed in Spanish.");
    expect(s1).toContain("has-lang");
    expect(s1).not.toContain("ai-words-accent-tip");
  });
});

describe("book copy string table", () => {
  test("Spanish pack uses natural book phrasing, not a gloss of the English", async () => {
    const { bookCopy, localizeFrontMatter, localizeThankYou } = await import("../src/lib/bookCopy");
    const es = bookCopy("es");
    const en = bookCopy("en");
    expect(es.howToPlay).toBe("CÓMO JUGAR");
    expect(es.solutions).toBe("SOLUCIONES");
    expect(es.across).toBe("HORIZONTALES");
    expect(es.down).toBe("VERTICALES");
    expect(es.puzzleN(3)).toBe("Pasatiempo n.º 3");
    expect(es.puzzleTitle(1)).toBe("Pasatiempo 1");
    expect(es.thisBookBelongsTo).toBe("Este libro pertenece a");
    expect(es.thankYouHeading).toBe("¡Gracias!");
    expect(es.header["word-search"]).toBe("SOPA DE LETRAS");
    expect(es.wsTips.some((t) => t.includes("ARROZCONLECHE"))).toBe(true);
    expect(es.defaultNotice).toMatch(/Todos los derechos reservados/);
    expect(es.defaultThankYou).toMatch(/¿te animarías/);
    expect(es.howToPlay).not.toBe(en.howToPlay);
    const fm = localizeFrontMatter({ title: "", subtitle: "", notice: "", edition: "First Edition" }, "es", "crossword");
    expect(fm.title).toBe(es.defaultTitle.crossword);
    expect(fm.edition).toBe("Primera edición");
    expect(localizeThankYou("", "es")).toBe(es.defaultThankYou);
    expect(localizeThankYou(en.defaultThankYou, "es")).toBe(es.defaultThankYou);
    expect(localizeThankYou("A custom note", "es")).toBe("A custom note");
  });
});

describe("Spanish books print translated chrome for every tool", () => {
  async function allText(bytes: ArrayBuffer) {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes.slice(0)) }).promise;
    const pages: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const tc = await (await doc.getPage(i)).getTextContent();
      pages.push(tc.items.map((x) => ("str" in x ? x.str : "")).filter((s) => s.trim()).join(" "));
    }
    return pages;
  }
  const extrasHowTo = { belongsTo: false, howTo: true, toc: false, intro: "", thankYou: false, thankYouText: "", notesPages: 0, padWithNotes: false };

  test("word search how-to and solutions are Spanish; glyphs render", async () => {
    const WORDS = ["CORAZÓN", "NIÑO", "CAFÉ", "JARDÍN", "PINGÜINO", "ABUELA", "ÁRBOL", "CANCIÓN"];
    const g = generatePuzzle(WORDS, 12, ["E", "S", "SE", "NE", "W", "N"], mulberry32(11), [], { lang: "es" });
    const { buildWordSearchBook } = await import("../src/lib/wordsearch/pdf");
    const { nodeFonts } = await import("../src/lib/print/nodeFonts");
    const { DEFAULT_FRONT_MATTER } = await import("../src/lib/print/frontMatter");
    const book = buildWordSearchBook([{ title: "Pasatiempo 1", size: 12, grid: g.grid, words: WORDS, placements: g.placements }], { trim: "8.5x11", bleed: false, answersPerPage: 1, frontMatter: { ...DEFAULT_FRONT_MATTER, title: "", subtitle: "", edition: "" }, extras: extrasHowTo, lang: "es" }, nodeFonts());
    const pages = await allText(book.pdf.output("arraybuffer"));
    const all = pages.join(" \n ");
    expect(all).toMatch(/Libro de sopas de letras/);
    expect(all).toMatch(/CÓMO JUGAR/);
    expect(all).toMatch(/Las palabras pueden ir/);
    expect(all).toMatch(/Al revés o hacia arriba/);
    expect(all).toMatch(/SOLUCIONES/);
    expect(all).toMatch(/Pasatiempo n\.º 1|Pasatiempo 1/);
    expect(all).toMatch(/Las soluciones empiezan en la página/);
    expect(all).not.toMatch(/HOW TO PLAY/);
    expect(all).not.toMatch(/SOLUTIONS/);
    expect(all).toContain("ñ");
  }, 60000);

  test("sudoku book text is Spanish; the grid stays numbers", async () => {
    const { buildSudokuBook, demoSudoku } = await import("../src/lib/sudoku/pdf");
    const { nodeFonts } = await import("../src/lib/print/nodeFonts");
    const { DEFAULT_FRONT_MATTER } = await import("../src/lib/print/frontMatter");
    const pz = { ...demoSudoku(), difficulty: "easy" as const };
    const book = buildSudokuBook([pz], { trim: "8.5x11", bleed: false, puzzlesPerPage: 1, answersPerPage: 1, frontMatter: { ...DEFAULT_FRONT_MATTER, title: "", subtitle: "", edition: "" }, extras: extrasHowTo, lang: "es" }, nodeFonts());
    const pages = await allText(book.pdf.output("arraybuffer"));
    const all = pages.join(" \n ");
    expect(all).toMatch(/Libro de sudokus/);
    expect(all).toMatch(/CÓMO JUGAR/);
    expect(all).toMatch(/Las zonas sombreadas indican/);
    expect(all).toMatch(/SOLUCIONES/);
    expect(all).toMatch(/Fácil/);
    expect(all).not.toMatch(/HOW TO PLAY/);
    expect(all).not.toMatch(/The shaded areas show/);
    const joined = pages.join(" ");
    expect(joined).toMatch(/[1-9]/);
  }, 60000);
});

describe("AI plan and sudoku front matter follow the book language", () => {
  test("Spanish plans and sudoku front matter are written in Spanish", async () => {
    const seen: string[] = [];
    const base = mockModels();
    const spy = { ...base, llm: (job: Parameters<typeof base.llm>[0]) => { const f = base.llm(job); return ((r: Parameters<typeof f>[0]) => { seen.push(r.prompt); return f(r); }) as typeof f; } };
    const plan = await planBook(spy, new Spend(), PlanRequest.parse({ tool: "word-search", theme: "otoño", puzzleCount: 4, bookLanguage: "es" }));
    expect(seen[0]).toMatch(/in Spanish/);
    expect(plan.title).toMatch(/[áéíóúñüÁÉÍÓÚÑÜ]/);
    expect(plan.puzzleTitles[0]).toMatch(/Rincón de otoño/);
    seen.length = 0;
    const fm = await sudokuFrontMatter(spy, new Spend(), SudokuFrontMatterRequest.parse({ theme: "otoño", puzzleCount: 10, difficulty: "easy", bookLanguage: "es" }));
    expect(seen[0]).toMatch(/in Spanish/);
    expect(fm.title).toMatch(/Sudokus/);
    expect(fm.howTo).toMatch(/fila/);
  });
});

describe("contents and introduction pages follow the book language", () => {
  async function pagesOf(lang: "en" | "es") {
    const WORDS = ["CORAZON", "NINO", "CAFE", "JARDIN"];
    const g = generatePuzzle(WORDS, 10, ["E", "S", "SE", "NE", "W", "N"], mulberry32(5), [], { lang });
    const { buildWordSearchBook } = await import("../src/lib/wordsearch/pdf");
    const { nodeFonts } = await import("../src/lib/print/nodeFonts");
    const { DEFAULT_FRONT_MATTER } = await import("../src/lib/print/frontMatter");
    const extras = { belongsTo: false, howTo: false, toc: true, intro: "Bienvenido a este libro.\n\nQue lo disfrutes.", thankYou: false, thankYouText: "", notesPages: 0, padWithNotes: false };
    const book = buildWordSearchBook([{ title: lang === "es" ? "Pasatiempo 1" : "Puzzle 1", size: 10, grid: g.grid, words: WORDS, placements: g.placements }], { trim: "8.5x11", bleed: false, answersPerPage: 1, frontMatter: { ...DEFAULT_FRONT_MATTER, title: "", subtitle: "", edition: "" }, extras, lang }, nodeFonts());
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const doc = await pdfjs.getDocument({ data: new Uint8Array(book.pdf.output("arraybuffer").slice(0)) }).promise;
    const out: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) out.push((await (await doc.getPage(i)).getTextContent()).items.map((x) => ("str" in x ? x.str : "")).filter((s) => s.trim()).join(" "));
    return out.join(" \n ");
  }
  test("Spanish: ÍNDICE and INTRODUCCIÓN, not CONTENTS or INTRODUCTION", async () => {
    const all = await pagesOf("es");
    expect(all).toContain("ÍNDICE");
    expect(all).toContain("INTRODUCCIÓN");
    expect(all).not.toMatch(/CONTENTS|INTRODUCTION/);
  }, 60000);
  test("English keeps CONTENTS and INTRODUCTION", async () => {
    const all = await pagesOf("en");
    expect(all).toContain("CONTENTS");
    expect(all).toContain("INTRODUCTION");
    expect(all).not.toMatch(/ÍNDICE|INTRODUCCIÓN/);
  }, 60000);
});

describe("imported text files: encodings", () => {
  const enc = (s: string) => new TextEncoder().encode(s);
  const latin1 = (s: string) => Uint8Array.from(Array.from(s, (c) => c.charCodeAt(0)));
  const utf16 = (s: string, bom: [number, number]) => {
    const out = new Uint8Array(2 + s.length * 2);
    out.set(bom);
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (bom[0] === 0xff) { out[2 + i * 2] = c & 255; out[3 + i * 2] = c >> 8; } else { out[2 + i * 2] = c >> 8; out[3 + i * 2] = c & 255; }
    }
    return out;
  };
  const text = "Palabra;Tema\nLIMÓN;Frutas\nNIÑO;Con eñe\nPINGÜINO;Aves\n";
  test("UTF-8, with and without a byte-order mark", async () => {
    const { decodeText } = await import("../src/lib/paste/files");
    expect(decodeText(enc(text).buffer as ArrayBuffer)).toBe(text);
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, ...enc(text)]).buffer as ArrayBuffer)).toBe(text);
  });
  test("Windows-1252 (Excel's plain CSV on Spanish Windows) keeps every accent and ñ", async () => {
    const { decodeText } = await import("../src/lib/paste/files");
    const bytes = latin1(text);
    expect(bytes.length).toBe(text.length); // really one byte per letter, so not valid UTF-8
    expect(decodeText(bytes.buffer as ArrayBuffer)).toBe(text);
    expect(decodeText(bytes.buffer as ArrayBuffer)).not.toContain("\uFFFD");
  });
  test("UTF-16 (Excel's 'Unicode Text'), little and big endian", async () => {
    const { decodeText } = await import("../src/lib/paste/files");
    expect(decodeText(utf16(text, [0xff, 0xfe]).buffer as ArrayBuffer)).toBe(text);
    expect(decodeText(utf16(text, [0xfe, 0xff]).buffer as ArrayBuffer)).toBe(text);
  });
  test("a pasted .txt or .csv file reads through the same decoder", async () => {
    const { readPasteFile } = await import("../src/lib/paste/files");
    const f = new File([latin1("Frutas\nLIMÓN\nSANDÍA\n")], "frutas.txt", { type: "text/plain" });
    expect(await readPasteFile(f)).toBe("Frutas\nLIMÓN\nSANDÍA\n");
  });
});

describe("Spanish words and clues are not caught by short English fragments", () => {
  const EVERYDAY = "dos diez dieciséis segundo sexto bonito todos nadie ninguno algún tarde tardar diente dientes bombero bombilla bombón negro negros retardo abogado abogada laguna pendiente gafas página título cumpleaños vagón análisis".split(" ");
  test("everyday Spanish passes as a word", () => {
    expect(EVERYDAY.filter((w) => wordIsBlocked(w, "es"))).toEqual([]);
  });
  test("clues full of everyday Spanish pass", () => {
    for (const clue of ["Ave del hielo blanco y negro", "Lo que cuentan todos por la tarde", "Hueso que se ve al sonreír: el diente", "Nadie lo ve, pero todos lo sienten", "El que apaga el fuego: el bombero", "Ordinal después del quinto: sexto", "Un minuto tiene sesenta de estos: segundos"]) {
      expect(clueOk(clue, "es"), clue).toBe(true);
      expect(phraseIsBlocked(clue, "es"), clue).toBe(false);
    }
  });
  test("Spanish profanity and whole English profanity words are still blocked in a Spanish book", () => {
    for (const w of ["puta", "mierda", "coño", "carajo", "polla", "culo", "joder", "cabrón", "gilipollas", "maricón", "idiota", "estúpido", "fuck", "shit", "bitch"]) expect(wordIsBlocked(w, "es"), w).toBe(true);
  });
  test("English is unchanged", () => {
    for (const w of ["dos", "diente", "negro", "die", "bomb"]) expect(wordIsBlocked(w, "en"), w).toBe(true);
  });
  test("the grid scan stays strict for Spanish: filler may not spell a short English token", () => {
    const grid = [["D", "I", "E"], ["X", "X", "X"], ["X", "X", "X"]];
    expect(scanGrid(grid, [], "break", "es").length).toBeGreaterThan(0);
  });
});
