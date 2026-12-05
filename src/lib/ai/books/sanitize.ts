/**
 * Local tidy-up for AI word lists and crossword entries: letters, length, the
 * shared word-search blocklist, and a few brand / living-artist names that never
 * belong in a KDP book. Same spirit as src/lib/ai/check.ts for mystery cases.
 */
import { wordIsBlocked } from "@/lib/wordsearch/blocklist";
import { cwLetters } from "@/lib/crossword/engine";
import { foldAccents, spanishDisplay, type WordsLang } from "@/lib/wordsLang";
import { clueLooksSpanish, phraseIsBlocked } from "@/lib/clueText";
export { tidyClue } from "@/lib/clueText";

const LETTERS = /^[A-ZÑ]+$/;
/** The display form of an AI word: uppercase; Spanish keeps á é í ó ú ü ñ, English folds accents (CAFÉ → CAFE, never CAF). */
const shown = (raw: string, lang: WordsLang) => (lang === "es" ? spanishDisplay(raw) : foldAccents(raw));
const WS_MIN = 3;
const WS_MAX = 15;
const CW_MIN = 2;
const CW_MAX = 15;

/** Brands, characters and living artists a KDP book must not borrow. Whole-word-ish. */
const BORROWED =
  /\b(disney|marvel|pokemon|pokémon|harry\s*potter|star\s*wars|barbie|minecraft|fortnite|spiderman|spider-man|batman|superman|hello\s*kitty|peppa\s*pig|elsa|frozen|nintendo|pixar|lucasfilm|warner\s*bros|dr\.?\s*seuss|j\.?\s*k\.?\s*rowling)\b/i;

export function borrowedName(text: string): string | null {
  const m = text.match(BORROWED);
  return m ? m[0] : null;
}

export function tidyWordSearchWord(raw: string, lang: WordsLang = "en"): { word: string } | { drop: string } {
  const word = shown(String(raw ?? "").trim(), lang).replace(lang === "es" ? /[^A-ZÑÁÉÍÓÚÜ]/g : /[^A-ZÑ]/g, "");
  const letters = foldAccents(word);
  if (letters.length < WS_MIN || letters.length > WS_MAX) return { drop: "length" };
  if (!LETTERS.test(letters)) return { drop: "letters" };
  if (wordIsBlocked(word, lang)) return { drop: "blocklist" };
  if (borrowedName(word)) return { drop: "borrowed" };
  return { word };
}

/** `letters` is the grid form (accents off, Ñ kept); `answer` is the display form. */
export function tidyCrosswordAnswer(raw: string, lang: WordsLang = "en"): { answer: string; letters: string } | { drop: string } {
  const answer = shown(String(raw ?? "").trim(), lang).replace(/\s+/g, " ");
  const letters = cwLetters(answer);
  if (letters.length < CW_MIN || letters.length > CW_MAX) return { drop: "length" };
  if (!/^[A-Z0-9ÑÁÉÍÓÚÜ -]+$/.test(answer) || (lang !== "es" && /[ÁÉÍÓÚÜ]/.test(answer))) return { drop: "letters" };
  if (wordIsBlocked(letters, lang)) return { drop: "blocklist" };
  if (borrowedName(answer)) return { drop: "borrowed" };
  return { answer, letters };
}

/** Clue must not contain its own answer as a whole word. */
export function clueContainsAnswer(clue: string, letters: string): boolean {
  const c = foldAccents(clue).replace(/[^A-Z0-9Ñ]/g, " ");
  const a = foldAccents(letters);
  return new RegExp(`(?:^|\\s)${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\s|$)`).test(c);
}

/** True when an AI clue is usable in this words language (Spanish clues must look Spanish and pass the blocklist). */
export function clueOk(clue: string, lang: WordsLang = "en"): boolean {
  if (clue.length < 3) return false;
  if (phraseIsBlocked(clue, lang)) return false;
  if (lang === "es" && !clueLooksSpanish(clue)) return false;
  return true;
}
