/**
 * Request and response shapes for Create-with-AI book jobs (zod). The response
 * shapes double as the JSON tool schemas the model must answer with.
 */
import { z } from "zod";
import { LIMITS } from "@/lib/limits";

/** Prefer bookLanguage; copy a legacy wordsLanguage value when bookLanguage is omitted. */
const liftBookLang = (raw: unknown) => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const o = { ...(raw as Record<string, unknown>) };
  if (o.bookLanguage == null && (o.wordsLanguage === "en" || o.wordsLanguage === "es")) o.bookLanguage = o.wordsLanguage;
  return o;
};

const theme = z.string().trim().min(2).max(120);
const audience = z.enum(["kids", "tweens", "teens", "adults", "seniors"]).default("adults");
/** Guided prompt step 2: an optional reader in the member's words, and a tone. */
const reader = z.string().trim().max(80).optional();
const tone = z.enum(["warm", "playful", "calm", "classic", "educational"]).optional();
const title = z.string().trim().min(2).max(60);
/**
 * Text the model writes back. Kept roomy on purpose: a reply that runs a little long (Spanish runs ~20% longer)
 * is shortened in code instead of failing the whole answer; the prompts still ask for the real limits.
 */
const outText = (max: number) => z.string().trim().max(max);
/** How hard the words (word search) or clues (crossword) should be. */
const level = z.enum(["easy", "medium", "hard"]).optional();

/**
 * Credits: every Create-with-AI call belongs to a run. Leave `runId` out to start a new run (generate or
 * regenerate all: 1 credit, charged only when it works); send the `runId` you got back for the rest of
 * that run's batches (free). `regenerate: true` on a single item (one title, one picture) is a free
 * single-item regenerate instead (50 a month).
 */
const runFields = {
  runId: z.string().uuid().optional(),
  regenerate: z.boolean().optional(),
};

// ------------------------------------------------------------ book plan (word search, crossword)
export const PlanRequest = z.preprocess(liftBookLang, z.object({
  ...runFields,
  tool: z.enum(["word-search", "crossword"]),
  theme,
  audience,
  reader,
  tone,
  puzzleCount: z.number().int().min(1).max(200),
  /** Recent titles to steer away from. */
  avoid: z.array(z.string().trim().max(80)).max(10).default([]),
  /** Language of everything printed in the book (titles, headings, instructions, words and clues). The app UI stays English. */
  bookLanguage: z.enum(["en", "es"]).default("en"),
  /** @deprecated Alias of bookLanguage, still accepted from older clients. */
  wordsLanguage: z.enum(["en", "es"]).optional(),
}));
export type PlanRequest = z.infer<typeof PlanRequest>;

export const BookPlan = z.object({
  title: outText(240).default(""),
  subtitle: outText(400).default(""),
  intro: outText(3000).default(""),
  description: outText(2000).default(""),
  puzzleTitles: z.array(outText(240)).max(260).default([]),
});
export type BookPlan = z.infer<typeof BookPlan>;

// ------------------------------------------------------------ word search word lists
export const WORDS_PER_CALL = 20;
export const WordListsRequest = z.preprocess(liftBookLang, z.object({
  ...runFields,
  theme,
  audience,
  reader,
  tone,
  /** Puzzle titles to fill, at most 20 per request (the browser sends batches). */
  titles: z.array(title).min(1).max(WORDS_PER_CALL),
  wordsPerPuzzle: z.number().int().min(8).max(Math.min(30, LIMITS.maxWordsPerPuzzle)).default(16),
  maxLetters: z.number().int().min(5).max(15).default(12),
  level,
  /** Language of everything printed in the book (titles, headings, instructions, words and clues). The app UI stays English. */
  bookLanguage: z.enum(["en", "es"]).default("en"),
  /** @deprecated Alias of bookLanguage, still accepted from older clients. */
  wordsLanguage: z.enum(["en", "es"]).optional(),
}));
export type WordListsRequest = z.infer<typeof WordListsRequest>;

export const WordLists = z.object({
  puzzles: z.array(z.object({ title: outText(240).default(""), words: z.array(z.string().trim().max(80)).max(80).default([]) })).min(1).max(WORDS_PER_CALL),
});
export type WordLists = z.infer<typeof WordLists>;

// ------------------------------------------------------------ crossword words + clues
export const CROSSWORDS_PER_CALL = 5;
export const CrosswordWordsRequest = z.preprocess(liftBookLang, z.object({
  ...runFields,
  theme,
  audience,
  reader,
  tone,
  titles: z.array(title).min(1).max(CROSSWORDS_PER_CALL),
  /** Candidate answers per puzzle (the layout engine may leave a few out). */
  wordsPerPuzzle: z.number().int().min(10).max(LIMITS.maxCluesPerCrossword).default(20),
  level,
  /** Language of everything printed in the book (titles, headings, instructions, words and clues). The app UI stays English. */
  bookLanguage: z.enum(["en", "es"]).default("en"),
  /** @deprecated Alias of bookLanguage, still accepted from older clients. */
  wordsLanguage: z.enum(["en", "es"]).optional(),
}));
export type CrosswordWordsRequest = z.infer<typeof CrosswordWordsRequest>;

const entry = z.object({ answer: z.string().trim().max(80), clue: z.string().trim().max(400) });
export const CrosswordDraft = z.object({
  puzzles: z.array(z.object({ title: outText(240).default(""), entries: z.array(entry).max(80).default([]) })).min(1).max(CROSSWORDS_PER_CALL),
});
export type CrosswordDraft = z.infer<typeof CrosswordDraft>;

export const ClueCheck = z.object({
  results: z.array(
    z.object({
      n: z.number().int().min(1),
      ok: z.boolean(),
      /** A better clue when ok is false. Must not contain the answer. */
      rewrite: z.string().trim().max(200).optional(),
      reason: z.string().trim().max(160).optional(),
    }),
  ),
});
export type ClueCheck = z.infer<typeof ClueCheck>;

// ------------------------------------------------------------ sudoku front matter
export const SudokuFrontMatterRequest = z.preprocess(liftBookLang, z.object({
  ...runFields,
  theme,
  audience,
  puzzleCount: z.number().int().min(1).max(LIMITS.maxSudokus).default(100),
  difficulty: z.enum(["easy", "medium", "hard", "mixed"]).default("mixed"),
  reader,
  tone: z.enum(["warm", "playful", "calm", "classic", "educational"]).default("warm"),
  /** Language of everything printed in the book (titles, headings, instructions, words and clues). The app UI stays English. */
  bookLanguage: z.enum(["en", "es"]).default("en"),
  /** @deprecated Alias of bookLanguage, still accepted from older clients. */
  wordsLanguage: z.enum(["en", "es"]).optional(),
}));
export type SudokuFrontMatterRequest = z.infer<typeof SudokuFrontMatterRequest>;

export const SudokuFrontMatter = z.object({
  title: outText(240).default(""),
  subtitle: outText(400).default(""),
  intro: outText(3000).default(""),
  howTo: outText(4000).default(""),
  description: outText(2000).default(""),
});
export type SudokuFrontMatter = z.infer<typeof SudokuFrontMatter>;

// ------------------------------------------------------------ images (behind AI_IMAGES_ENABLED)
export const ImageApiRequest = z.object({
  ...runFields,
  kind: z.enum(["coloring-page", "cover", "cover-premium"]),
  subject: z.string().trim().min(3).max(200),
  audience,
  seed: z.number().int().min(0).max(4294967294).optional(),
});
export type ImageApiRequest = z.infer<typeof ImageApiRequest>;
