/**
 * Crossword clue text: tidy-up, a light Spanish/English check for AI output,
 * and a phrase-level blocklist (clues are sentences, not a single grid word).
 */
import { wordIsBlocked } from "./wordsearch/blocklist";
import type { WordsLang } from "./wordsLang";

const ES_MARK = /[ÁÉÍÓÚÜÑáéíóúüñ¿¡]/;
const WORD = /[\p{L}]+/gu;

/** Frequent Spanish words (articles, prepositions, and a few clue-like nouns) that mark a clue as Spanish. */
const ES_WORDS = new Set(
  `el la los las un una unos unas de del al y e o u en con por para que qué es se su sus lo le les me te nos os como más muy ya no sí está están este esta estos estas eso esa esos esas hay sin sobre entre desde hasta cuando donde quién cuál cómo cuánto también pero porque aunque según cada todo toda todos todas otro otra gran grande pequeño chico chica niño niña hombre mujer animal fruta planta árbol bebida comida ave pez perro gato color órgano corazón jardín mañana canción abuela`.split(
    " "
  )
);

/** Frequent English words that mark a clue as English (used to drop an AI "Spanish" clue that came back in English). */
const EN_WORDS = new Set(
  `the a an of and or in on at by for with from to is are was were be been this that these those which who whom whose what where when why how not no yes also but because although if than then so very more most many some any every each all both few such same other another own just only even still already yet about into over under after before during without within across around against among between through until since while can could should would will may might must your you we they he she it its their his her my our young old boy girl man woman child animal fruit plant tree drink food bird fish dog cat color colour heart morning night sky white black organ garden song grandmother`.split(
    " "
  )
);

/** Keep typography, including Spanish accents, ñ, ¿ and ¡; collapse spaces; cap length. */
export function tidyClue(raw: string): string {
  return String(raw ?? "")
    .normalize("NFC")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 140);
}

function score(clue: string, lexicon: Set<string>): number {
  const words = clue
    .normalize("NFC")
    .toLowerCase()
    .match(WORD) ?? [];
  let n = 0;
  for (const w of words) if (lexicon.has(w)) n++;
  return n;
}

/**
 * True when a clue looks like Spanish (accents, ñ, ¿ ¡, or more Spanish function words than English ones).
 * Used to validate AI output, not to reject a clue someone typed by hand.
 */
export function clueLooksSpanish(clue: string): boolean {
  const s = tidyClue(clue);
  if (!s) return false;
  if (ES_MARK.test(s)) return true;
  const es = score(s, ES_WORDS);
  const en = score(s, EN_WORDS);
  return es > 0 && es >= en;
}

/** A blocked token in any word of the phrase (spaces keep words apart, so "es puto" is not read as one word). */
export function phraseIsBlocked(text: string, lang: WordsLang = "en"): boolean {
  const parts = text
    .normalize("NFC")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3);
  return parts.some((w) => wordIsBlocked(w, lang));
}
