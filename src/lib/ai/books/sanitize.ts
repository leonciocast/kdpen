/**
 * Local tidy-up for AI word lists and crossword entries: letters, length, the
 * shared word-search blocklist, and a few brand / living-artist names that never
 * belong in a KDP book. Same spirit as src/lib/ai/check.ts for mystery cases.
 */
import { wordIsBlocked } from "@/lib/wordsearch/blocklist";
import { cwLetters } from "@/lib/crossword/engine";

const LETTERS = /^[A-Za-zÑñ]+$/;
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

export function tidyWordSearchWord(raw: string): { word: string } | { drop: string } {
  const word = String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-ZÑ]/g, "");
  if (word.length < WS_MIN || word.length > WS_MAX) return { drop: "length" };
  if (!LETTERS.test(word)) return { drop: "letters" };
  if (wordIsBlocked(word)) return { drop: "blocklist" };
  if (borrowedName(word)) return { drop: "borrowed" };
  return { word };
}

export function tidyCrosswordAnswer(raw: string): { answer: string; letters: string } | { drop: string } {
  const answer = String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");
  const letters = cwLetters(answer);
  if (letters.length < CW_MIN || letters.length > CW_MAX) return { drop: "length" };
  if (!/^[A-Z0-9Ñ -]+$/.test(answer)) return { drop: "letters" };
  if (wordIsBlocked(letters)) return { drop: "blocklist" };
  if (borrowedName(answer)) return { drop: "borrowed" };
  return { answer, letters };
}

/** Clue must not contain its own answer as a whole word. */
export function clueContainsAnswer(clue: string, letters: string): boolean {
  const c = clue.toUpperCase().replace(/[^A-Z0-9Ñ]/g, " ");
  const a = letters.toUpperCase();
  return new RegExp(`(?:^|\\s)${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\s|$)`).test(c);
}

export function tidyClue(raw: string): string {
  return String(raw ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 140);
}
