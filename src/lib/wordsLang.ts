/**
 * Book language (English or Spanish): the words and grid answers, and everything printed in the book
 * (headings, instructions, clues, titles, themes). The app UI around the book stays English. The fixed
 * strings live in bookCopy.ts.
 *
 * One pipeline for typed, pasted and AI words:
 *  - display form: what the word list shows. Uppercase; Spanish keeps its accents (CORAZÓN, NIÑO, PINGÜINO).
 *  - grid form: what is written in the grid and used to fit and count letters. Uppercase, accents and ü
 *    taken off (Á→A, Ü→U), Ñ kept (ñ is a letter of the alphabet, not an accent). See gridForm in the engine.
 */

export type WordsLang = "en" | "es";
export const WORDS_LANGS: readonly WordsLang[] = ["en", "es"];
export const DEFAULT_WORDS_LANG: WordsLang = "en";
export const WORDS_LANG_LABEL: Record<WordsLang, string> = { en: "English", es: "Spanish" };

export const parseWordsLang = (v: unknown): WordsLang => (v === "es" ? "es" : "en");

/** Spanish letters that keep their mark in a word list (never in a grid). */
const ES_ACCENTED = "ÁÉÍÓÚÜ";
const ES_LETTERS = `A-Z${ES_ACCENTED}Ñ`;

/** Uppercase, combining marks off, Ñ kept: "corazón" → "CORAZON", "niño" → "NIÑO", "Ü" → "U". */
export function foldAccents(raw: string): string {
  return raw
    .normalize("NFC")
    .replace(/ñ/g, "\u0001")
    .replace(/Ñ/g, "\u0002")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0001|\u0002/g, "Ñ")
    .toUpperCase();
}

/** Letters only (A–Z and Ñ) in the grid form: accents off, Ñ kept, everything else dropped. */
export function gridLetters(raw: string): string {
  return foldAccents(raw).replace(/[^A-ZÑ]/g, "");
}

/**
 * Keep the marks Spanish uses (á é í ó ú ü), take any other mark off (à→A, ç→C), keep ñ.
 * The result is uppercase.
 */
export function spanishDisplay(raw: string): string {
  let out = "";
  for (const ch of raw.normalize("NFC")) {
    const up = ch.toUpperCase();
    out += ES_ACCENTED.includes(up) || up === "Ñ" ? up : foldAccents(ch);
  }
  return out;
}

/** A typed word: one entry the member can keep. Letters, digits, spaces and hyphens (accents too for Spanish). */
export function validWordRegex(lang: WordsLang = "en"): RegExp {
  return lang === "es" ? /^[A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ -]+$/ : /^[A-Za-z0-9Ññ -]+$/;
}

/** Same, but with no digits (AI words and answers are words, not codes). */
export function wordLettersRegex(lang: WordsLang = "en"): RegExp {
  return lang === "es" ? new RegExp(`^[${ES_LETTERS}][${ES_LETTERS} \\-]*$`) : /^[A-ZÑ][A-ZÑ \-]*$/;
}

/**
 * The display form of a word or phrase (spaces tidied, uppercase), or "" when it can't be used.
 * Spanish: accents kept, other marks folded. English: accents folded (café → CAFE) so a word is never cut short.
 */
export function displayWord(raw: string, lang: WordsLang = "en"): string {
  const s = String(raw ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
  if (!s) return "";
  const shown = lang === "es" ? spanishDisplay(s) : foldAccents(s);
  return wordLettersRegex(lang).test(shown) ? shown : "";
}
