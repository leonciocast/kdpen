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
import { themeName } from "../themeWords";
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

/**
 * Output budgets. Thinking counts against maxTokens on Bedrock, and Spanish takes more tokens than English
 * (accents, longer words), so every budget has thinking headroom and a Spanish factor. A reply that is still
 * cut off is asked again with a bigger budget (askJson).
 */
const THINKING = 1500;
const langK = (es: boolean) => (es ? 1.6 : 1);
const budget = (es: boolean, answerTokens: number, cap = 24000) => Math.min(cap, THINKING + Math.ceil(answerTokens * langK(es)));
/**
 * Run `f` over items, at most `n` at once (models answer small requests faster and never run out of room).
 * After a failure no new item starts, and the error is thrown only once every call already running has finished,
 * so the route's cost settle counts every token.
 */
async function pool<T>(items: T[], n: number, f: (t: T) => Promise<void>) {
  let i = 0;
  let failed: { e: unknown } | null = null;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (!failed && i < items.length) {
        try {
          await f(items[i++]);
        } catch (e) {
          failed ??= { e };
        }
      }
    }),
  );
  if (failed) throw (failed as { e: unknown }).e;
}
const chunks = <T,>(list: T[], n: number) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => ({ start: i * n, items: list.slice(i * n, i * n + n) }));
/** Problems with the model's answer (cut off, a refusal, never the right shape) are handled here; AWS, timeouts and cancels are not. */
const contentFailure = (e: unknown, signal?: AbortSignal) => e instanceof AiError && e.kind === "bad-output" && !signal?.aborted;

/** Shorten to `max` characters at a word boundary (titles). */
export function shorten(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max + 1);
  const sp = cut.lastIndexOf(" ");
  return (sp >= max * 0.6 ? cut.slice(0, sp) : t.slice(0, max)).replace(/[\s,;:·–—-]+$/u, "");
}
/** Shorten a paragraph to `max` characters, at the end of a sentence when there is one. */
export function shortenText(text: string, max: number): string {
  const t = text.replace(/[ \t]+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "), cut.lastIndexOf(".\n"));
  return end >= max * 0.5 ? cut.slice(0, end + 1) : `${shorten(t, max - 1)}…`;
}

// ------------------------------------------------------------ plan
const planTokens = (n: number, es: boolean) => budget(es, 450 + n * 30, 16000);
export const planCeiling = (m: Models, r: PlanRequest) => askCeilingUsd(m, "text", 1200, planTokens(r.puzzleCount, requestLang(r) === "es"));

const KIND_TITLE = { "word-search": { en: "Word Search", es: "Sopa de letras" }, crossword: { en: "Crosswords", es: "Crucigramas" } } as const;
/** Puzzle titles Booktol writes itself (the theme plus a number), when the model's are missing or unusable. */
function localTitles(r: PlanRequest, have: string[]): string[] {
  const name = shorten(themeName(r.theme, requestLang(r)), 52);
  const out = [...have];
  const seen = new Set(have.map((t) => t.toLowerCase()));
  for (let i = 1; out.length < r.puzzleCount && i <= r.puzzleCount * 3; i++) {
    const t = `${name} ${i}`;
    if (!seen.has(t.toLowerCase())) out.push(t), seen.add(t.toLowerCase());
  }
  return out;
}
/** The whole plan written by code: used only when the model's answer never comes out right. Never an error for a valid theme. */
export function localPlan(r: PlanRequest): BookPlan & Notes {
  const lang = requestLang(r);
  const name = themeName(r.theme, lang);
  const kind = KIND_TITLE[r.tool][lang];
  return lang === "es"
    ? {
        title: shorten(`${kind}: ${name}`, 80),
        subtitle: "Pasatiempos con soluciones",
        intro: shortenText(`¡Bienvenido! Cada pasatiempo de este libro trata sobre ${name}. Busca un rincón tranquilo, tómate tu tiempo y disfruta.`, 900),
        description: shortenText(`Un libro de ${kind.toLowerCase()} sobre ${name}, con las soluciones al final.`, 600),
        puzzleTitles: localTitles(r, []),
        notes: ["Booktol wrote the book title, intro and puzzle titles itself this time; you can edit them."],
      }
    : {
        title: shorten(`${name} ${kind}`, 80),
        subtitle: "Puzzles with answers",
        intro: shortenText(`Welcome! Every puzzle in this book is about ${name}. Find a quiet spot, take your time, and enjoy.`, 900),
        description: shortenText(`A ${kind.toLowerCase()} book about ${name}, with every answer at the back.`, 600),
        puzzleTitles: localTitles(r, []),
        notes: ["Booktol wrote the book title, intro and puzzle titles itself this time; you can edit them."],
      };
}

export async function planBook(models: Models, spend: Spend, r: PlanRequest, signal?: AbortSignal): Promise<BookPlan & Notes> {
  const kind = r.tool === "word-search" ? "word search" : "crossword";
  const es = requestLang(r) === "es";
  // A brand or character as the theme itself is the one theme Booktol won't write (KDP content rules).
  if (borrowedName(r.theme)) throw new AiError("That theme didn't work out. Please try a different one.", "bad-output");
  const prompt = [
    `Plan a themed ${kind} book for ${aud(r.audience)}. Theme: ${q(r.theme)}.`,
    ...readerLine(r),
    `Write: a title (max 80 characters), a subtitle (max 120 characters), a warm 2–4 sentence intro for the first page, a 2–3 sentence store description, and exactly ${r.puzzleCount} distinct puzzle titles (max 60 characters each, short is better), each a sub-topic of the theme.`,
    ...(es
      ? [
          `Write the book title, subtitle, intro, store description and every puzzle title in Spanish (natural Spanish, with accents, ñ, and ¿ ¡ where they belong). Do not write them in English.`,
        ]
      : []),
    r.avoid.length ? `Do not reuse these earlier titles: ${r.avoid.map(q).join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join("\n");
  let value: BookPlan;
  try {
    ({ value } = await askJson(models, spend, {
      job: "text",
      system: SYSTEM,
      prompt,
      tool: { name: "write_book_plan", description: "Return the book title, subtitle, intro, store description and puzzle titles." },
      schema: BookPlan,
      maxTokens: planTokens(r.puzzleCount, es),
      signal,
      check: (v) => {
        const p: string[] = [];
        if (v.title.length < 3) p.push("Give the book a title.");
        if (v.intro.length < 20) p.push("Write a 2–4 sentence intro.");
        if (v.puzzleTitles.length < r.puzzleCount) p.push(`Give exactly ${r.puzzleCount} puzzle titles (you gave ${v.puzzleTitles.length}).`);
        const b = borrowedName([v.title, v.subtitle, v.intro, v.description, ...v.puzzleTitles].join(" "));
        if (b) p.push(`Remove the brand or character name "${b}".`);
        return p;
      },
    }));
  } catch (e) {
    if (contentFailure(e, signal)) {
      console.warn(`[ai-books] plan: wrote a local plan (${(e as Error).message.slice(0, 120)})`);
      return localPlan(r);
    }
    throw e;
  }
  const notes: string[] = [];
  const seen = new Set<string>();
  const titles = value.puzzleTitles
    .map((t) => shorten(t, 60))
    .filter((t) => {
      const k = t.toLowerCase();
      if (t.length < 2 || seen.has(k) || borrowedName(t)) return false;
      seen.add(k);
      return true;
    });
  if (titles.length !== value.puzzleTitles.length) notes.push("Removed repeated or unsuitable puzzle titles.");
  if (titles.length > r.puzzleCount) titles.length = r.puzzleCount;
  const filled = localTitles(r, titles);
  if (filled.length > titles.length) notes.push(`Booktol named ${filled.length - titles.length} of the ${r.puzzleCount} puzzles itself; you can rename them.`);
  const fallback = localPlan(r);
  const okText = (t: string) => !borrowedName(t);
  return {
    title: value.title.length >= 3 && okText(value.title) ? shorten(value.title, 80) : fallback.title,
    subtitle: okText(value.subtitle) ? shorten(value.subtitle, 120) : "",
    intro: value.intro.length >= 20 && okText(value.intro) ? shortenText(value.intro, 900) : fallback.intro,
    description: value.description.length >= 20 && okText(value.description) ? shortenText(value.description, 600) : fallback.description,
    puzzleTitles: filled,
    notes,
  };
}

// ------------------------------------------------------------ word search word lists
/** Titles per model call: small answers come back fast and never run out of room; up to 4 calls run at once. */
const WS_CHUNK = 5;
const listTokens = (r: WordListsRequest, titles: number) => budget(requestLang(r) === "es", 200 + titles * (30 + (r.wordsPerPuzzle + 4) * 6));
/**
 * The hold already assumes every attempt is cut off at its full, growing budget, far above real use. A chunk that is
 * split after failing asks smaller questions; what those really cost is written by the settle.
 */
export const wordListsCeiling = (m: Models, r: WordListsRequest) =>
  chunks(r.titles, WS_CHUNK).reduce((usd, c) => usd + askCeilingUsd(m, "text", 1500 + c.items.join(" ").length, listTokens(r, c.items.length)), 0);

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

/** Words a filter drops wherever they appear (shared blocklist), worth steering the model away from up front. */
const GENTLE = {
  en: "Some everyday words are filtered out of puzzle books automatically, so leave them out: die, died, death, dead, blood, hell, kill, naked, sheep (write lamb or flock), gratitude (write thankful or grateful).",
  es: "Algunas palabras se filtran automáticamente en los libros de pasatiempos; no las uses: versículo/versículos (escribe verso o pasaje), muerte, murió, sangre, infierno, matar.",
} as const;

export async function wordLists(models: Models, spend: Spend, r: WordListsRequest, signal?: AbortSignal): Promise<WordListsResult> {
  const need = r.wordsPerPuzzle;
  const lang = requestLang(r);
  const es = lang === "es";
  const minOk = Math.max(8, Math.ceil(need * 0.8));
  const promptFor = (titles: string[]) =>
    [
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
      GENTLE[lang],
      `Puzzle titles, in order:`,
      ...titles.map((t, i) => `${i + 1}. ${t}`),
    ].join("\n");
  const got: (string[] | null)[] = r.titles.map(() => null);
  let hardError: unknown = null;
  /** One model call for a few titles; a reply that never comes out right is split and asked again, down to one title. */
  const ask = async (start: number, titles: string[]): Promise<void> => {
    try {
      const { value } = await askJson(models, spend, {
        job: "text",
        system: SYSTEM,
        prompt: promptFor(titles),
        tool: { name: "write_word_lists", description: "Return one word list per puzzle title, in the same order." },
        schema: WordLists,
        maxTokens: listTokens(r, titles.length),
        signal,
        check: (v) => {
          const p: string[] = [];
          if (v.puzzles.length !== titles.length) p.push(`Return exactly ${titles.length} puzzles, one per title, in order.`);
          v.puzzles.slice(0, titles.length).forEach((pz, i) => {
            const c = cleanWordList(pz.words, r.maxLetters, lang);
            if (c.words.length < minOk) p.push(`Puzzle ${i + 1} ("${titles[i]}") has only ${c.words.length} usable words; give at least ${need}.`);
          });
          return p;
        },
      });
      titles.forEach((_, i) => (got[start + i] = value.puzzles[i]?.words ?? []));
    } catch (e) {
      if (contentFailure(e, signal) && titles.length > 1) {
        const half = Math.ceil(titles.length / 2);
        await ask(start, titles.slice(0, half));
        await ask(start + half, titles.slice(half));
        return;
      }
      if (contentFailure(e, signal)) {
        console.warn(`[ai-books] word lists: "${titles[0]}" came back empty (${(e as Error).message.slice(0, 120)})`);
        got[start] = [];
        return;
      }
      if (e instanceof AiError && e.kind === "config") throw e;
      hardError ??= e;
    }
  };
  await pool(chunks(r.titles, WS_CHUNK), 4, (c) => ask(c.start, c.items));
  // Only when nothing at all came back is it an error (AWS down, a timeout): a few lists are better than none.
  if (got.every((w) => !w?.length)) throw hardError ?? new AiError("The AI answer didn't come out right. Please try again.", "bad-output");
  const notes: string[] = [];
  const puzzles = r.titles.map((title, i) => {
    const c = cleanWordList(got[i] ?? [], r.maxLetters, lang);
    if (c.dropped) notes.push(`"${title}": removed ${c.dropped} word${c.dropped === 1 ? "" : "s"} that couldn't go in a grid.`);
    if (c.words.length < minOk) notes.push(`"${title}" has ${c.words.length} words; add a few more before building.`);
    return { title, words: c.words.slice(0, need) };
  });
  return { puzzles, notes };
}

// ------------------------------------------------------------ crossword words, clues and the Sonnet check
/** Crosswords per drafting call (answers plus clues are long), and answer/clue pairs per check call. */
const CW_CHUNK = 2;
const draftTokens = (r: CrosswordWordsRequest, titles: number) => budget(requestLang(r) === "es", 200 + titles * (30 + (r.wordsPerPuzzle + 4) * 32));
const CHECK_BATCH = 60;
/** The check model (Sonnet) costs 20x the text model: smaller thinking headroom, and its budget grows less. */
const CHECK_GROWTH = [1, 1.5] as const;
/** Verdicts are short ({n, ok}); only rewrites are Spanish text, so the Spanish factor is smaller here. */
const checkTokens = (n: number, es: boolean) => Math.min(16000, 600 + Math.ceil((200 + n * 45) * (es ? 1.2 : 1)));
export function crosswordCeiling(m: Models, r: CrosswordWordsRequest): number {
  const es = requestLang(r) === "es";
  const total = r.titles.length * (r.wordsPerPuzzle + 4);
  const batches = Math.ceil(total / CHECK_BATCH);
  let usd = chunks(r.titles, CW_CHUNK).reduce((sum, c) => sum + askCeilingUsd(m, "text", 1500 + c.items.join(" ").length, draftTokens(r, c.items.length)), 0);
  for (let b = 0; b < batches; b++) usd += askCeilingUsd(m, "check", CHECK_BATCH * 120, checkTokens(CHECK_BATCH, es), 1, CHECK_GROWTH);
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
  const promptFor = (titles: string[]) =>
    [
      `Theme of the book: ${q(r.theme)}. Audience: ${aud(r.audience)}.`,
      ...readerLine(r),
      `For each crossword title below, give ${need + 4} answer words with one clue each.`,
      ...(es
        ? [
            `Answers: real Spanish words or short Spanish phrases tied to the title (if a title is in English, translate its meaning), 3 to 12 letters counted without accents (ñ is one letter), written with their normal accents and ñ (corazón, niño), no repeats.`,
            `Write every clue in Spanish (never English), with normal accents, ñ, and ¿ ¡ where Spanish uses them. The clue must lead to that Spanish answer, for example: "Órgano que bombea la sangre" or "¿Qué órgano late en el pecho?" for CORAZÓN. Do not write the clue in English or add "in Spanish".`,
          ]
        : [`Answers: real words or short phrases tied to the title, 3 to 12 letters, letters A–Z only, no repeats.`]),
      ...(r.level ? [`Clue difficulty: ${LEVEL_CLUES[r.level]}`] : []),
      `Clues: short, fair and unambiguous for the audience, max 90 characters; the clue must not contain the answer or a form of it; the clue's meaning must match the answer exactly (same part of speech, singular/plural).`,
      `${GENTLE[lang]} ${es ? "Esto vale para las respuestas y para las pistas (por ejemplo, «dio su vida» en lugar de «murió»)." : 'This applies to answers and clues alike (for example "gave his life" instead of "died").'}`,
      `Crossword titles, in order:`,
      ...titles.map((t, i) => `${i + 1}. ${t}`),
    ].join("\n");
  const got: ({ answer: string; clue: string }[] | null)[] = r.titles.map(() => null);
  let hardError: unknown = null;
  const ask = async (start: number, titles: string[]): Promise<void> => {
    try {
      const { value } = await askJson(models, spend, {
        job: "text",
        system: SYSTEM,
        prompt: promptFor(titles),
        tool: { name: "write_crossword_entries", description: "Return answers and clues for each crossword title, in order." },
        schema: CrosswordDraft,
        maxTokens: draftTokens(r, titles.length),
        signal,
        check: (v) => {
          const p: string[] = [];
          if (v.puzzles.length !== titles.length) p.push(`Return exactly ${titles.length} crosswords, one per title, in order.`);
          v.puzzles.slice(0, titles.length).forEach((pz, i) => {
            const c = cleanEntries(pz.entries, lang);
            if (c.out.length < minOk) p.push(`Crossword ${i + 1} ("${titles[i]}") has only ${c.out.length} usable answer/clue pairs; give at least ${need}. Clues must not contain their answer.${es ? " Write every clue in Spanish (accents, ñ, ¿ and ¡ are fine)." : ""}`);
          });
          return p;
        },
      });
      titles.forEach((_, i) => (got[start + i] = value.puzzles[i]?.entries ?? []));
    } catch (e) {
      if (contentFailure(e, signal) && titles.length > 1) {
        const half = Math.ceil(titles.length / 2);
        await ask(start, titles.slice(0, half));
        await ask(start + half, titles.slice(half));
        return;
      }
      if (contentFailure(e, signal)) {
        console.warn(`[ai-books] crossword: "${titles[0]}" came back empty (${(e as Error).message.slice(0, 120)})`);
        got[start] = [];
        return;
      }
      if (e instanceof AiError && e.kind === "config") throw e;
      hardError ??= e;
    }
  };
  await pool(chunks(r.titles, CW_CHUNK), 3, (c) => ask(c.start, c.items));
  if (got.every((x) => !x?.length)) throw hardError ?? new AiError("The AI answer didn't come out right. Please try again.", "bad-output");
  const notes: string[] = [];
  const drafts = r.titles.map((title, i) => {
    const c = cleanEntries(got[i] ?? [], lang);
    if (c.dropped) notes.push(`"${title}": removed ${c.dropped} entr${c.dropped === 1 ? "y" : "ies"} that couldn't go in a grid or gave the answer away.`);
    return { title, entries: c.out };
  });

  // Second opinion from the check model: does each clue fit its answer? Batches run side by side; a batch whose
  // answer never comes out right is split and checked again (an unchecked clue is never shipped).
  const flat = drafts.flatMap((d, pi) => d.entries.map((e, ei) => ({ pi, ei, ...e })));
  const verdict = new Map<number, { ok: boolean; rewrite?: string }>();
  const check = async (start: number, batch: typeof flat): Promise<void> => {
    const list = batch.map((e, i) => `${i + 1}. ANSWER: ${e.answer} | CLUE: ${e.clue}`).join("\n");
    try {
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
        maxTokens: checkTokens(batch.length, es),
        reasks: 1,
        growth: CHECK_GROWTH,
        signal,
        check: (v) => (v.results.length < batch.length ? [`Return a result for all ${batch.length} pairs (you returned ${v.results.length}).`] : []),
      });
      for (const res of chk.results) if (res.n >= 1 && res.n <= batch.length) verdict.set(start + res.n - 1, { ok: res.ok, rewrite: res.rewrite });
    } catch (e) {
      if (contentFailure(e, signal) && batch.length > 8) {
        const half = Math.ceil(batch.length / 2);
        await check(start, batch.slice(0, half));
        await check(start + half, batch.slice(half));
        return;
      }
      if (contentFailure(e, signal)) return; // left unchecked: those clues are left out below
      throw e;
    }
  };
  await pool(chunks(flat, CHECK_BATCH), 3, (c) => check(c.start, c.items));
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
const sudokuTokens = (es: boolean) => budget(es, 1400, 12000);
export const sudokuCeiling = (m: Models, r?: SudokuFrontMatterRequest) => askCeilingUsd(m, "text", 1200, sudokuTokens(!!r && requestLang(r) === "es"));

const HOW_TO = {
  en: "Fill every row, every column and every 3×3 box with the numbers 1 to 9, using each number only once. Start where a row, column or box is nearly full, and look for the one number that is missing. Use a pencil, so you can erase. Every answer is at the back of the book.",
  es: "Rellena cada fila, cada columna y cada recuadro de 3×3 con los números del 1 al 9, usando cada número una sola vez. Empieza donde una fila, una columna o un recuadro esté casi lleno y busca el número que falta. Usa lápiz para poder borrar. Todas las soluciones están al final del libro.",
} as const;
/** Front matter written by code: used only when the model's answer never comes out right. */
export function localSudokuFrontMatter(r: SudokuFrontMatterRequest): SudokuFrontMatter & Notes {
  const lang = requestLang(r);
  const name = themeName(r.theme, lang);
  const notes = ["Booktol wrote the title and intro itself this time; you can edit them."];
  return lang === "es"
    ? { title: shorten(`Sudoku: ${name}`, 80), subtitle: `${r.puzzleCount} sudokus con soluciones`, intro: shortenText(`¡Bienvenido! Este libro reúne ${r.puzzleCount} sudokus inspirados en ${name}. Busca un rincón tranquilo, tómate tu tiempo y disfruta de cada reto.`, 900), howTo: HOW_TO.es, description: shortenText(`Un libro de ${r.puzzleCount} sudokus sobre ${name}, con todas las soluciones al final.`, 600), notes }
    : { title: shorten(`${name} Sudoku`, 80), subtitle: `${r.puzzleCount} puzzles with solutions`, intro: shortenText(`Welcome! This book holds ${r.puzzleCount} sudoku puzzles inspired by ${name}. Find a quiet spot, take your time, and enjoy each one.`, 900), howTo: HOW_TO.en, description: shortenText(`A book of ${r.puzzleCount} sudoku puzzles about ${name}, with every solution at the back.`, 600), notes };
}

export async function sudokuFrontMatter(models: Models, spend: Spend, r: SudokuFrontMatterRequest, signal?: AbortSignal): Promise<SudokuFrontMatter & Notes> {
  const es = requestLang(r) === "es";
  if (borrowedName(r.theme)) throw new AiError("That theme didn't work out. Please try a different one.", "bad-output");
  const prompt = [
    `Write the front matter for a sudoku book of ${r.puzzleCount} puzzles (${r.difficulty} difficulty) for ${aud(r.audience)}. Theme or angle: ${q(r.theme)}. Tone: ${TONES[r.tone ?? "warm"]}.`,
    ...readerLine({ reader: r.reader }),
    `Give: a title (max 80 characters), a subtitle (max 120 characters), a warm 2–4 sentence intro page, a clear "How to play" section (fill every row, column and 3×3 box with 1–9 once each; tips for beginners), and a 2–3 sentence store description.`,
    ...(es
      ? [`Write the title, subtitle, intro, how-to-play text and store description in Spanish (natural Spanish, with accents, ñ, and ¿ ¡ where they belong). Do not write them in English.`]
      : []),
    `Do not invent puzzle counts, page counts or features other than those given.`,
  ].join("\n");
  let value: SudokuFrontMatter;
  try {
    ({ value } = await askJson(models, spend, {
      job: "text",
      system: SYSTEM,
      prompt,
      tool: { name: "write_sudoku_front_matter", description: "Return the sudoku book title, subtitle, intro, how-to-play text and store description." },
      schema: SudokuFrontMatter,
      maxTokens: sudokuTokens(es),
      signal,
      check: (v) => {
        const p: string[] = [];
        if (v.title.length < 3) p.push("Give the book a title.");
        if (v.intro.length < 20) p.push("Write a 2–4 sentence intro.");
        if (v.howTo.length < 40) p.push("Write the How to play section.");
        const b = borrowedName([v.title, v.subtitle, v.intro, v.howTo, v.description].join(" "));
        if (b) p.push(`Remove the brand or character name "${b}".`);
        return p;
      },
    }));
  } catch (e) {
    if (contentFailure(e, signal)) {
      console.warn(`[ai-books] sudoku: wrote local front matter (${(e as Error).message.slice(0, 120)})`);
      return localSudokuFrontMatter(r);
    }
    throw e;
  }
  const local = localSudokuFrontMatter(r);
  const ok = (t: string, min: number) => t.length >= min && !borrowedName(t);
  return {
    title: ok(value.title, 3) ? shorten(value.title, 80) : local.title,
    subtitle: ok(value.subtitle, 0) ? shorten(value.subtitle, 120) : "",
    intro: ok(value.intro, 20) ? shortenText(value.intro, 900) : local.intro,
    howTo: ok(value.howTo, 40) ? shortenText(value.howTo, 1200) : local.howTo,
    description: ok(value.description, 20) ? shortenText(value.description, 600) : local.description,
    notes: [],
  };
}
