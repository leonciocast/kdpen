/**
 * Blocked words in puzzle grids (profanity, slurs, violence). Every row, column and diagonal
 * is read in all 8 directions. A hole in a shaped grid (or a dotted blank) ends the reading,
 * since nobody reads a word across it; "join" mode reads across holes like the shared
 * Python scanner, for comparison.
 *
 * The list itself ships only as hashes (blocklistData.ts, blocklistEsData.ts) and is never shown in the app.
 * Spanish puzzles check the English list and the basic Spanish list together (a Spanish book can still
 * hold an English-looking grid word).
 */
import {
  BLOCKED_TOKEN_HASHES,
  BLOCKED_TOKEN_LENGTHS,
  INNOCENT_STEMS,
} from "./blocklistData";
import {
  BLOCKED_TOKEN_HASHES_ES,
  BLOCKED_TOKEN_LENGTHS_ES,
  INNOCENT_STEMS_ES,
} from "./blocklistEsData";
import { foldAccents, type WordsLang } from "../wordsLang";

type Cell = [number, number];

interface Lists {
  hashes: Set<number>;
  lengths: Set<number>;
  maxLen: number;
  stems: readonly string[];
}
const EN_LISTS: Lists = {
  hashes: new Set(BLOCKED_TOKEN_HASHES),
  lengths: new Set(BLOCKED_TOKEN_LENGTHS),
  maxLen: Math.max(...BLOCKED_TOKEN_LENGTHS),
  stems: INNOCENT_STEMS,
};
const ES_LISTS: Lists = {
  hashes: new Set([...BLOCKED_TOKEN_HASHES, ...BLOCKED_TOKEN_HASHES_ES]),
  lengths: new Set([...BLOCKED_TOKEN_LENGTHS, ...BLOCKED_TOKEN_LENGTHS_ES]),
  maxLen: Math.max(...BLOCKED_TOKEN_LENGTHS, ...BLOCKED_TOKEN_LENGTHS_ES),
  stems: [...INNOCENT_STEMS, ...INNOCENT_STEMS_ES],
};
/** The Spanish list alone (without the English one), with the same excusing stems. */
const ES_ONLY_LISTS: Lists = {
  hashes: new Set(BLOCKED_TOKEN_HASHES_ES),
  lengths: new Set(BLOCKED_TOKEN_LENGTHS_ES),
  maxLen: Math.max(...BLOCKED_TOKEN_LENGTHS_ES),
  stems: [...INNOCENT_STEMS, ...INNOCENT_STEMS_ES],
};
/** The English list read inside Spanish text: its stems are the Spanish ones too (so NEGRO the colour, BOMBEA the verb, pass). */
const EN_IN_ES_LISTS: Lists = { ...EN_LISTS, stems: [...INNOCENT_STEMS, ...INNOCENT_STEMS_ES] };
const listsFor = (lang: WordsLang): Lists => (lang === "es" ? ES_LISTS : EN_LISTS);

/** FNV-1a with the length mixed in (must match scripts/blocklist-hashes.mjs). */
export function tokenHash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return (h ^ Math.imul(s.length, 0x9e3779b1)) >>> 0;
}

/** Blocked tokens inside one reading of letters: [start, end) spans, innocent stems excused. */
export function blockedSpans(text: string, lang: WordsLang = "en"): [number, number][] {
  return spansIn(text, listsFor(lang));
}

function spansIn(text: string, lists: Lists): [number, number][] {
  const { hashes: HASHES, lengths: LENGTHS, maxLen: MAX_LEN } = lists;
  const out: [number, number][] = [];
  for (let i = 0; i < text.length; i++) {
    let h = 0x811c9dc5;
    for (let j = i; j < Math.min(text.length, i + MAX_LEN); j++) {
      h = Math.imul(h ^ text.charCodeAt(j), 0x01000193) >>> 0;
      const len = j - i + 1;
      if (
        LENGTHS.has(len) &&
        HASHES.has((h ^ Math.imul(len, 0x9e3779b1)) >>> 0) &&
        !inStem(text, i, j + 1, lists)
      )
        out.push([i, j + 1]);
    }
  }
  return out;
}

function inStem(text: string, a: number, b: number, lists: Lists): boolean {
  for (const s of lists.stems) {
    for (
      let k = text.indexOf(s, Math.max(0, b - s.length));
      k >= 0 && k <= a;
      k = text.indexOf(s, k + 1)
    )
      if (k + s.length >= b) return true;
  }
  return false;
}

/**
 * True when a word (or phrase) contains a blocked token forwards or backwards.
 *
 * Spanish words and clues are read against the Spanish list in full, and against the English list only
 * for long tokens (5+ letters) or when the whole word is the token. The English list holds short stems
 * (DIE, GUN, SOD, TARD, BOMB…) that sit inside everyday Spanish: DIENTE, SEGUNDO, TODOS, TARDE, BOMBERO.
 * Grid scans (scanGrid) stay strict in both languages, because random filler letters can be re-rolled.
 */
export function wordIsBlocked(word: string, lang: WordsLang = "en"): boolean {
  const w = foldAccents(word).replace(/[^A-ZÑ]/g, "");
  const reversed = [...w].reverse().join("");
  if (lang !== "es") return blockedSpans(w, lang).length > 0 || blockedSpans(reversed, lang).length > 0;
  // The whole-word case is forwards only: DOS read backwards is SOD, which is nobody's insult.
  return [w, reversed].some((t) => spansIn(t, ES_ONLY_LISTS).length > 0 || spansIn(t, EN_IN_ES_LISTS).some(([a, b]) => b - a >= 5 || (t === w && a === 0 && b === t.length)));
}

export interface BlockedHit {
  /** The grid cells that spell it, in reading order. */
  cells: Cell[];
}

const ORIENT: Cell[] = [
  [0, 1],
  [1, 0],
  [1, 1],
  [-1, 1],
];

/**
 * Every blocked token readable in a grid. `words` are the placed answers' cells: a token that
 * lies wholly inside one answer (PARCEL read backwards) can't be fixed by moving letters, so it
 * is left to the word list check and not reported here.
 */
export function scanGrid(
  grid: readonly (readonly (string | null | undefined)[])[],
  words: Cell[][] = [],
  gaps: "join" | "break" = "break",
  lang: WordsLang = "en",
): BlockedHit[] {
  const rows = grid.length;
  const cols = Math.max(0, ...grid.map((r) => r.length));
  const letter = (r: number, c: number) => {
    const v = (grid[r]?.[c] ?? "").toUpperCase();
    return v.length === 1 && ((v >= "A" && v <= "Z") || v === "Ñ") ? v : "";
  };
  const owner = new Map<string, number[]>();
  words.forEach((cells, i) =>
    cells.forEach(([r, c]) =>
      owner.set(`${r},${c}`, [...(owner.get(`${r},${c}`) ?? []), i]),
    ),
  );
  const hits: BlockedHit[] = [];
  const seen = new Set<string>();
  for (const [dr, dc] of ORIENT) {
    for (let r0 = 0; r0 < rows; r0++)
      for (let c0 = 0; c0 < cols; c0++) {
        const pr = r0 - dr;
        const pc = c0 - dc;
        if (pr >= 0 && pr < rows && pc >= 0 && pc < cols) continue; // not the start of a line
        // "join" skips empty cells like the shared scanner; "break" (a half-built grid) splits the line there.
        const runs: Cell[][] = [[]];
        for (
          let r = r0, c = c0;
          r >= 0 && r < rows && c >= 0 && c < cols;
          r += dr, c += dc
        ) {
          if (letter(r, c)) runs[runs.length - 1].push([r, c]);
          else if (gaps === "break" && runs[runs.length - 1].length)
            runs.push([]);
        }
        for (const cells of runs) {
          if (cells.length < 3) continue;
          for (const seq of [cells, cells.slice().reverse()]) {
            const text = seq.map(([r, c]) => letter(r, c)).join("");
            for (const [a, b] of blockedSpans(text, lang)) {
              const span = seq.slice(a, b);
              const key = span
                .map(([r, c]) => `${r},${c}`)
                .sort()
                .join(" ");
              if (seen.has(key)) continue;
              seen.add(key);
              const shared = span
                .map(([r, c]) => owner.get(`${r},${c}`) ?? [])
                .reduce((acc, ids) => acc.filter((x) => ids.includes(x)));
              if (shared.length) continue; // inside one answer word
              hits.push({ cells: span });
            }
          }
        }
      }
  }
  return hits;
}

/** Directions a word reads forwards in the usual way (left to right, downwards). */
const NATURAL = new Set(["E", "S", "SE", "NE"]);
/**
 * A word whose reversal holds a blocked token (PARCEL backwards is LECRAP) may only run in a
 * natural direction, so the token can only be read backwards against the usual flow.
 */
export function allowedWordDirections<D extends string>(letters: string, dirs: D[], lang: WordsLang = "en"): D[] {
  const w = foldAccents(letters).replace(/[^A-ZÑ]/g, "");
  if (!blockedSpans([...w].reverse().join(""), lang).length) return dirs;
  const ok = dirs.filter((d) => NATURAL.has(d));
  return ok.length ? ok : dirs;
}

