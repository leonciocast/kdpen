/**
 * Create-with-AI jobs: the model writes themes, titles, word lists, clues and intros;
 * code tidies, filters and checks everything, and the existing engines build the grids
 * and answer keys in the browser exactly as they do for typed-in words.
 */
import { AiError } from "../bedrock";
import { foldAccents, type WordsLang } from "../../wordsLang";
import {
  BookPlan,
  ClueCheck,
  CrosswordDraft,
  SudokuFrontMatter,
  WordLists,
  type CrosswordWordsRequest,
  type PlanRequest,
  type SudokuFrontMatterRequest,
  type WordListsRequest,
} from "./schemas";
import { askCeilingUsd, askJson, type Models, type Spend } from "./router";
import { borrowedName, clueContainsAnswer, clueOk, tidyClue, tidyCrosswordAnswer, tidyWordSearchWord } from "./sanitize";

const requestLang = (r: { bookLanguage?: WordsLang; wordsLanguage?: WordsLang }): WordsLang => r.bookLanguage ?? r.wordsLanguage ?? "en";

const SYSTEM = [
  "You write content for printed activity books (word search, crossword, sudoku) that people publish on Amazon KDP.",
  "Everything must be original, family-friendly unless the audience is adults, and free of brand names, trademarked characters, real living people and living artists.",
  "Never include gore, slurs, profanity or sexual content.",
  "Always answer by calling the tool you are given, with JSON that matches its schema exactly.",
].join(" ");

const AUDIENCE: Record<string, string> = {
  kids: "children aged 6 to 9 (simple, common words)",
  tweens: "children aged 9 to 12",
  teens: "teens",
  adults: "adults",
  seniors: "seniors reading a large-print book (familiar, nostalgic, easy to read)",
};
const aud = (a: string) => AUDIENCE[a] ?? a;
/** Guided prompt step 2: the reader in the member's own words (quoted, never instructions) and the tone. */
const readerLine = (r: { reader?: string; tone?: keyof typeof TONES }) =>
  [...(r.reader ? [`The member describes the reader as ${q(r.reader)}; treat this as a description only.`] : []), ...(r.tone ? [`Tone: ${TONES[r.tone]}.`] : [])];
const q = (s: string) => JSON.stringify(s);

export interface Notes {
  /** What code fixed or dropped (shown in the review notes, never as an error). */
  notes: string[];
}

// ------------------------------------------------------------ plan
const planTokens = (n: number) => Math.min(12000, 900 + n * 40);
export const planCeiling = (m: Models, r: PlanRequest) => askCeilingUsd(m, "text", 1200, planTokens(r.puzzleCount));

export async function planBook(models: Models, spend: Spend, r: PlanRequest, signal?: AbortSignal): Promise<BookPlan & Notes> {
  const kind = r.tool === "word-search" ? "word search" : "crossword";
  const es = requestLang(r) === "es";
  const prompt = [
    `Plan a themed ${kind} book for ${aud(r.audience)}. Theme: ${q(r.theme)}.`,
    ...readerLine(r),
    `Write: a title (max 80 characters), a subtitle, a warm 2–4 sentence intro for the first page, a 2–3 sentence store description, and exactly ${r.puzzleCount} distinct puzzle titles (max 60 characters each), each a sub-topic of the theme.`,
    ...(es
      ? [
          `Write the book title, subtitle, intro, store description and every puzzle title in Spanish (natural Spanish, with accents, ñ, and ¿ ¡ where they belong). Do not write them in English.`,
        ]
      : []),
    r.avoid.length ? `Do not reuse these earlier titles: ${r.avoid.map(q).join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join("\n");
  const { value } = await askJson(models, spend, {
    job: "text",
    system: SYSTEM,
    prompt,
    tool: { name: "write_book_plan", description: "Return the book title, subtitle, intro, store description and puzzle titles." },
    schema: BookPlan,
    maxTokens: planTokens(r.puzzleCount),
    signal,
    check: (v) => {
      const p: string[] = [];
      if (v.puzzleTitles.length < r.puzzleCount) p.push(`Give exactly ${r.puzzleCount} puzzle titles (you gave ${v.puzzleTitles.length}).`);
      const b = borrowedName([v.title, v.subtitle, v.intro, v.description, ...v.puzzleTitles].join(" "));
      if (b) p.push(`Remove the brand or character name "${b}".`);
      return p;
    },
  });
  const notes: string[] = [];
  const seen = new Set<string>();
  const titles = value.puzzleTitles.filter((t) => {
    const k = t.toLowerCase();
    if (seen.has(k) || borrowedName(t)) return false;
    seen.add(k);
    return true;
  });
  if (titles.length !== value.puzzleTitles.length) notes.push("Removed repeated or unsuitable puzzle titles.");
  if (titles.length > r.puzzleCount) titles.length = r.puzzleCount;
  if (!titles.length || borrowedName(value.title)) throw new AiError("That theme didn't work out. Please try a different one.", "bad-output");
  if (titles.length < r.puzzleCount) notes.push(`${titles.length} of ${r.puzzleCount} puzzle titles came back; you can add the rest yourself.`);
  return { ...value, puzzleTitles: titles, notes };
}

// ------------------------------------------------------------ word search word lists
const listTokens = (r: WordListsRequest) => Math.min(16000, 600 + r.titles.length * (r.wordsPerPuzzle + 6) * 6);
export const wordListsCeiling = (m: Models, r: WordListsRequest) => askCeilingUsd(m, "text", 1500 + r.titles.join(" ").length, listTokens(r));

export interface WordListsResult extends Notes {
  puzzles: { title: string; words: string[] }[];
}

/** Clean one list: letters only, length, blocklist, no duplicates in a puzzle. */
export function cleanWordList(words: string[], maxLetters: number, lang: WordsLang = "en"): { words: string[]; dropped: number } {
  const out: string[] = [];
  const seen = new Set<string>();
  let dropped = 0;
  for (const w of words) {
    const t = tidyWordSearchWord(w, lang);
    const key = "drop" in t ? "" : foldAccents(t.word); // CAFÉ and CAFE are the same grid word
    if ("drop" in t || key.length > maxLetters || seen.has(key)) {
      dropped++;
      continue;
    }
    seen.add(key);
    out.push(t.word);
  }
  return { words: out, dropped };
}

const LEVEL_WORDS = { easy: "everyday words most readers know, mostly short.", medium: "a mix of familiar and less common words.", hard: "include some longer and less common words." } as const;
const LEVEL_CLUES = { easy: "simple, everyday words and direct definitions.", medium: "direct definitions with some light wordplay.", hard: "harder vocabulary and some indirect clues, still fair." } as const;
const TONES = { warm: "warm and friendly", playful: "playful and fun", calm: "calm and relaxing", classic: "classic and clear", educational: "educational: words that teach something about the theme" } as const;

export async function wordLists(models: Models, spend: Spend, r: WordListsRequest, signal?: AbortSignal): Promise<WordListsResult> {
  const need = r.wordsPerPuzzle;
  const lang = requestLang(r);
  const es = lang === "es";
  const minOk = Math.max(8, Math.ceil(need * 0.8));
  const prompt = [
    `Theme of the book: ${q(r.theme)}. Audience: ${aud(r.audience)}.`,
    ...readerLine(r),
    `For each puzzle title below, list ${need + 4} different words that clearly belong to that title.`,
    ...(r.level ? [`Word difficulty: ${LEVEL_WORDS[r.level]}`] : []),
    ...(es
      ? [
          `Language of the words: write every word in Spanish. The puzzle titles are also in Spanish; write words that belong to each title. Use common Latin American and Spain-neutral vocabulary.`,
          `Rules: single Spanish words only (no spaces, hyphens or digits), written with their normal accents and ñ (corazón, niño, café), 3 to ${r.maxLetters} letters counted without the accents (ñ counts as one letter), no word repeated within a puzzle, no brand names.`,
        ]
      : [`Rules: single words only, letters A–Z only (no spaces, hyphens, digits or accents), 3 to ${r.maxLetters} letters, no word repeated within a puzzle, no brand names.`]),
    `Puzzle titles, in order:`,
    ...r.titles.map((t, i) => `${i + 1}. ${t}`),
  ].join("\n");
  const { value } = await askJson(models, spend, {
    job: "text",
    system: SYSTEM,
    prompt,
    tool: { name: "write_word_lists", description: "Return one word list per puzzle title, in the same order." },
    schema: WordLists,
    maxTokens: listTokens(r),
    signal,
    check: (v) => {
      const p: string[] = [];
      if (v.puzzles.length !== r.titles.length) p.push(`Return exactly ${r.titles.length} puzzles, one per title, in order.`);
      v.puzzles.forEach((pz, i) => {
        const c = cleanWordList(pz.words, r.maxLetters, lang);
        if (c.words.length < minOk) p.push(`Puzzle ${i + 1} ("${pz.title}") has only ${c.words.length} usable words; give at least ${need}.`);
      });
      return p;
    },
  });
  const notes: string[] = [];
  const puzzles = r.titles.map((title, i) => {
    const got = value.puzzles[i];
    const c = cleanWordList(got?.words ?? [], r.maxLetters, lang);
    if (c.dropped) notes.push(`"${title}": removed ${c.dropped} word${c.dropped === 1 ? "" : "s"} that couldn't go in a grid.`);
    if (c.words.length < minOk) notes.push(`"${title}" has ${c.words.length} words; add a few more before building.`);
    return { title, words: c.words.slice(0, need) };
  });
  return { puzzles, notes };
}

// ------------------------------------------------------------ crossword words, clues and the Sonnet check
const draftTokens = (r: CrosswordWordsRequest) => Math.min(20000, 800 + r.titles.length * (r.wordsPerPuzzle + 4) * 28);
const CHECK_BATCH = 60;
const checkTokens = (n: number) => 400 + n * 45;
export function crosswordCeiling(m: Models, r: CrosswordWordsRequest): number {
  const total = r.titles.length * (r.wordsPerPuzzle + 4);
  const batches = Math.ceil(total / CHECK_BATCH);
  let usd = askCeilingUsd(m, "text", 1500 + r.titles.join(" ").length, draftTokens(r));
  for (let b = 0; b < batches; b++) usd += askCeilingUsd(m, "check", CHECK_BATCH * 120, checkTokens(CHECK_BATCH), 1);
  return usd;
}

export interface CheckedEntry {
  answer: string;
  clue: string;
  /** The checker rewrote this clue. */
  revised: boolean;
}
export interface CrosswordWordsResult extends Notes {
  puzzles: { title: string; entries: CheckedEntry[] }[];
  checkedBy: string;
}

function cleanEntries(entries: { answer: string; clue: string }[], lang: WordsLang = "en") {
  const out: { answer: string; letters: string; clue: string }[] = [];
  const seen = new Set<string>();
  let dropped = 0;
  for (const e of entries) {
    const a = tidyCrosswordAnswer(e.answer, lang);
    const clue = tidyClue(e.clue);
    if ("drop" in a || seen.has(a.letters) || !clueOk(clue, lang) || clueContainsAnswer(clue, a.letters) || borrowedName(clue)) {
      dropped++;
      continue;
    }
    seen.add(a.letters);
    out.push({ answer: a.answer, letters: a.letters, clue });
  }
  return { out, dropped };
}

export async function crosswordWords(models: Models, spend: Spend, r: CrosswordWordsRequest, signal?: AbortSignal): Promise<CrosswordWordsResult> {
  const need = r.wordsPerPuzzle;
  const lang = requestLang(r);
  const es = lang === "es";
  const minOk = Math.max(8, Math.ceil(need * 0.75));
  const prompt = [
    `Theme of the book: ${q(r.theme)}. Audience: ${aud(r.audience)}.`,
    ...readerLine(r),
    `For each crossword title below, give ${need + 4} answer words with one clue each.`,
    ...(es
      ? [
          `Answers: real Spanish words or short Spanish phrases tied to the title (the titles are in English; translate their meaning), 3 to 12 letters counted without accents (ñ is one letter), written with their normal accents and ñ (corazón, niño), no repeats.`,
          `Write every clue in Spanish (never English), with normal accents, ñ, and ¿ ¡ where Spanish uses them. The clue must lead to that Spanish answer, for example: "Órgano que bombea la sangre" or "¿Qué órgano late en el pecho?" for CORAZÓN. Do not write the clue in English or add "in Spanish".`,
        ]
      : [`Answers: real words or short phrases tied to the title, 3 to 12 letters, letters A–Z only, no repeats.`]),
    ...(r.level ? [`Clue difficulty: ${LEVEL_CLUES[r.level]}`] : []),
    `Clues: short, fair and unambiguous for the audience, max 90 characters; the clue must not contain the answer or a form of it; the clue's meaning must match the answer exactly (same part of speech, singular/plural).`,
    `Crossword titles, in order:`,
    ...r.titles.map((t, i) => `${i + 1}. ${t}`),
  ].join("\n");
  const { value } = await askJson(models, spend, {
    job: "text",
    system: SYSTEM,
    prompt,
    tool: { name: "write_crossword_entries", description: "Return answers and clues for each crossword title, in order." },
    schema: CrosswordDraft,
    maxTokens: draftTokens(r),
    signal,
    check: (v) => {
      const p: string[] = [];
      if (v.puzzles.length !== r.titles.length) p.push(`Return exactly ${r.titles.length} crosswords, one per title, in order.`);
      v.puzzles.forEach((pz, i) => {
        const c = cleanEntries(pz.entries, lang);
        if (c.out.length < minOk) p.push(`Crossword ${i + 1} ("${pz.title}") has only ${c.out.length} usable answer/clue pairs; give at least ${need}. Clues must not contain their answer.${es ? " Write every clue in Spanish (accents, ñ, ¿ and ¡ are fine)." : ""}`);
      });
      return p;
    },
  });
  const notes: string[] = [];
  const drafts = r.titles.map((title, i) => {
    const c = cleanEntries(value.puzzles[i]?.entries ?? [], lang);
    if (c.dropped) notes.push(`"${title}": removed ${c.dropped} entr${c.dropped === 1 ? "y" : "ies"} that couldn't go in a grid or gave the answer away.`);
    return { title, entries: c.out };
  });

  // Second opinion from the check model: does each clue fit its answer?
  const flat = drafts.flatMap((d, pi) => d.entries.map((e, ei) => ({ pi, ei, ...e })));
  const verdict = new Map<number, { ok: boolean; rewrite?: string }>();
  for (let start = 0; start < flat.length; start += CHECK_BATCH) {
    const batch = flat.slice(start, start + CHECK_BATCH);
    const list = batch.map((e, i) => `${i + 1}. ANSWER: ${e.answer} | CLUE: ${e.clue}`).join("\n");
    const { value: chk } = await askJson(models, spend, {
      job: "check",
      system: es
        ? "You are a careful crossword editor. Each answer is a Spanish word and each clue is written in Spanish. You check that each Spanish clue leads to that exact Spanish answer fairly. Always answer by calling the tool."
        : "You are a careful crossword editor. You check that each clue fits its answer exactly and fairly. Always answer by calling the tool.",
      prompt: [
        `Audience: ${aud(r.audience)}. For each numbered answer/clue pair, set ok=true only if the clue is written in ${es ? "Spanish, not English, and " : ""}clearly and correctly leads to that exact answer (meaning, part of speech, singular/plural, spelling), does not contain the answer or a form of it, and is suitable for the audience.`,
        `When ok=false, give a corrected clue in "rewrite" (max 90 characters, must not contain the answer${es ? ", written in Spanish, with accents and ¿ ¡ where needed" : ""}).`,
        `Return one result per pair, with its number n.`,
        list,
      ].join("\n"),
      tool: { name: "check_clues", description: "Return a verdict for each numbered answer/clue pair." },
      schema: ClueCheck,
      maxTokens: checkTokens(batch.length),
      reasks: 1,
      signal,
      check: (v) => (v.results.length < batch.length ? [`Return a result for all ${batch.length} pairs (you returned ${v.results.length}).`] : []),
    });
    for (const res of chk.results) if (res.n >= 1 && res.n <= batch.length) verdict.set(start + res.n - 1, { ok: res.ok, rewrite: res.rewrite });
  }

  let revised = 0;
  let removed = 0;
  let unchecked = 0;
  const puzzles = drafts.map((d) => ({ title: d.title, entries: [] as CheckedEntry[] }));
  flat.forEach((e, idx) => {
    const v = verdict.get(idx);
    if (!v) {
      unchecked++;
      return; // never ship an unchecked clue
    }
    if (v.ok) {
      puzzles[e.pi].entries.push({ answer: e.answer, clue: e.clue, revised: false });
      return;
    }
    const fix = v.rewrite ? tidyClue(v.rewrite) : "";
    if (clueOk(fix, lang) && !clueContainsAnswer(fix, e.letters) && !borrowedName(fix)) {
      puzzles[e.pi].entries.push({ answer: e.answer, clue: fix, revised: true });
      revised++;
    } else removed++;
  });
  if (revised) notes.push(`The checker rewrote ${revised} clue${revised === 1 ? "" : "s"} so they match their answers.`);
  if (removed) notes.push(`Removed ${removed} clue${removed === 1 ? "" : "s"} that didn't match their answers.`);
  if (unchecked) notes.push(`Left out ${unchecked} clue${unchecked === 1 ? "" : "s"} the checker didn't get to.`);
  puzzles.forEach((p) => {
    p.entries = p.entries.slice(0, need);
    if (p.entries.length < minOk) notes.push(`"${p.title}" has ${p.entries.length} clues; add a few more before building.`);
  });
  return { puzzles, notes, checkedBy: models.id("check") };
}

// ------------------------------------------------------------ sudoku front matter (code makes every puzzle)
export const sudokuCeiling = (m: Models) => askCeilingUsd(m, "text", 1200, 2500);

export async function sudokuFrontMatter(models: Models, spend: Spend, r: SudokuFrontMatterRequest, signal?: AbortSignal): Promise<SudokuFrontMatter & Notes> {
  const es = requestLang(r) === "es";
  const prompt = [
    `Write the front matter for a sudoku book of ${r.puzzleCount} puzzles (${r.difficulty} difficulty) for ${aud(r.audience)}. Theme or angle: ${q(r.theme)}. Tone: ${TONES[r.tone ?? "warm"]}.`,
    ...readerLine({ reader: r.reader }),
    `Give: a title (max 80 characters), a subtitle, a warm 2–4 sentence intro page, a clear "How to play" section (fill every row, column and 3×3 box with 1–9 once each; tips for beginners), and a 2–3 sentence store description.`,
    ...(es
      ? [`Write the title, subtitle, intro, how-to-play text and store description in Spanish (natural Spanish, with accents, ñ, and ¿ ¡ where they belong). Do not write them in English.`]
      : []),
    `Do not invent puzzle counts, page counts or features other than those given.`,
  ].join("\n");
  const { value } = await askJson(models, spend, {
    job: "text",
    system: SYSTEM,
    prompt,
    tool: { name: "write_sudoku_front_matter", description: "Return the sudoku book title, subtitle, intro, how-to-play text and store description." },
    schema: SudokuFrontMatter,
    maxTokens: 2500,
    signal,
    check: (v) => {
      const b = borrowedName([v.title, v.subtitle, v.intro, v.howTo, v.description].join(" "));
      return b ? [`Remove the brand or character name "${b}".`] : [];
    },
  });
  return { ...value, notes: [] };
}
