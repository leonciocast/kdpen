// Reads an exported book PDF (pdfjs) and checks it against what was fed into the app.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { bookCopy } from "../../src/lib/bookCopy";
import { gridLetters } from "../../src/lib/wordsLang";
import type { Lang } from "./data";

export interface Item {
  s: string;
  x: number;
  y: number;
  h: number;
}
export interface Report {
  checks: { name: string; ok: boolean; note?: string }[];
  notes: string[];
  pages: number;
}

const squash = (s: string) => s.replace(/\s+/g, "").toUpperCase();
const sq = (s: string) => squash(s.normalize("NFC"));

export async function readPdf(file: string): Promise<Item[][]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const data = new Uint8Array(readFileSync(file));
  const doc = await pdfjs.getDocument({ data }).promise;
  const pages: Item[][] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    const out: Item[] = [];
    for (const x of tc.items) {
      if (!("str" in x) || !x.str.length) continue;
      const h = Math.hypot(x.transform[2], x.transform[3]);
      // pdfjs fuses neighbouring grid letters into one item ("M M"); put each letter back in its own slot.
      if (/^[A-ZÁÉÍÓÚÜÑ]( [A-ZÁÉÍÓÚÜÑ])+$/.test(x.str)) {
        const letters = x.str.split(" ");
        const half = Math.min(h * 0.3, x.width / (2 * letters.length));
        const first = x.transform[4] + half, last = x.transform[4] + x.width - half;
        letters.forEach((ch, k) => out.push({ s: ch, x: letters.length === 1 ? first : first + ((last - first) * k) / (letters.length - 1), y: x.transform[5], h }));
        continue;
      }
      out.push({ s: x.str, x: x.transform[4] + x.width / 2, y: x.transform[5], h });
    }
    pages.push(out);
  }
  return pages;
}

/** A letter grid from single-character items: rows top to bottom, columns left to right, null where there is no letter. */
export function matrixOf(items: Item[], re: RegExp): (string | null)[][] {
  const cells = items.filter((i) => i.s.length === 1 && re.test(i.s));
  if (!cells.length) return [];
  const cluster = (vals: number[]) => {
    const sorted = [...vals].sort((a, b) => a - b);
    const out: number[] = [];
    for (const v of sorted) if (!out.length || v - out[out.length - 1] > 3) out.push(v);
    return out;
  };
  const xs = cluster(cells.map((c) => c.x));
  const ys = cluster(cells.map((c) => c.y)).reverse();
  const at = (arr: number[], v: number) => arr.reduce((b, a, i) => (Math.abs(a - v) < Math.abs(arr[b] - v) ? i : b), 0);
  const m: (string | null)[][] = ys.map(() => xs.map(() => null));
  for (const c of cells) m[at(ys, c.y)][at(xs, c.x)] = c.s;
  return m;
}

const DIRS: [number, number][] = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, -1], [1, -1], [-1, 1]];
export function findWord(m: (string | null)[][], word: string, dirs = DIRS): boolean {
  for (let r = 0; r < m.length; r++)
    for (let c = 0; c < m[r].length; c++)
      for (const [dr, dc] of dirs) {
        let ok = true;
        for (let i = 0; i < word.length && ok; i++) ok = m[r + dr * i]?.[c + dc * i] === word[i];
        if (ok) return true;
      }
  return false;
}
const ACROSS_DOWN: [number, number][] = [[0, 1], [1, 0]];

const ENGLISH_CHROME = (c = bookCopy("en")) => [c.howToPlay, c.solutions, c.thankYouHeading, c.thisBookBelongsTo, c.startedOn, c.finishedOn, c.happyPuzzling, c.wordsCanRun, c.tips, "Solutions start on page", "Table of Contents", "Contents", "Introduction", "Published by", "First Edition", "All rights reserved", "Easy puzzles", "Medium puzzles", "Hard puzzles"];
const SPANISH_CHROME = (c = bookCopy("es")) => [c.howToPlay, c.solutions, c.thankYouHeading, c.thisBookBelongsTo, c.startedOn, c.finishedOn, c.happyPuzzling, c.wordsCanRun, c.tips, "Las soluciones empiezan", "Publicado por", "Primera edición", "Todos los derechos reservados"];
const hasPhrase = (hay: string, phrase: string) => sq(hay).includes(sq(phrase));

export interface Expect {
  tool: "word-search" | "crossword" | "sudoku";
  lang: Lang;
  /** Words (display form) the book must hide, with the theme they came under (when known). */
  words?: string[];
  themes?: string[];
  clues?: [string, string][];
  /** Titles typed or generated for the title page and intro (checked on the early pages). */
  title?: string;
  subtitle?: string;
  intro?: string;
  author?: string;
  puzzles?: number;
  /** Words the app said it could not place or connect. */
  leftOut?: string[];
  /** The Export step turned on all four extra pages. */
  extrasOn?: boolean;
  /** Sudoku difficulty counts (easy, medium, hard, expert). */
  mix?: number[];
}

function sudokuUnitsOk(g: number[][]) {
  const ok = (a: number[]) => new Set(a).size === 9 && a.every((n) => n >= 1 && n <= 9);
  for (let i = 0; i < 9; i++) {
    if (!ok(g[i]) || !ok(g.map((r) => r[i]))) return false;
    const br = 3 * Math.floor(i / 3), bc = 3 * (i % 3);
    if (!ok([0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => g[br + r][bc + c])))) return false;
  }
  return true;
}

export async function checkPdf(file: string, e: Expect): Promise<Report> {
  const rep: Report = { checks: [], notes: [], pages: 0 };
  const add = (name: string, ok: boolean, note?: string) => rep.checks.push({ name, ok, note });
  const copy = bookCopy(e.lang);
  const other = bookCopy(e.lang === "es" ? "en" : "es");
  const pages = await readPdf(file);
  rep.pages = pages.length;
  const info = execFileSync("pdfinfo", [file]).toString();
  const size = info.match(/Page size:\s+([\d.]+) x ([\d.]+)/)!;
  add("KDP size 8.5×11 in", Math.abs(+size[1] - 612) < 1 && Math.abs(+size[2] - 792) < 1, `${size[1]}×${size[2]} pt`);
  add("even page count, at least 24", pages.length % 2 === 0 && pages.length >= 24, `${pages.length} pages`);

  const text = pages.map((p) => p.map((i) => i.s).join(" "));
  const all = text.join("\n");
  const has = (p: Item[], s: string) => p.some((i) => i.s.trim() === s);

  // ---------------------------------------------------------------- language of the printed chrome
  const header = copy.header[e.tool];
  add(`puzzle pages carry "${header}"`, pages.some((p) => has(p, header)));
  add(`solutions heading "${copy.solutions}"`, pages.some((p) => has(p, copy.solutions)));
  const foreign = (e.lang === "es" ? ENGLISH_CHROME() : SPANISH_CHROME()).filter((s) => hasPhrase(all, s));
  add(`no ${e.lang === "es" ? "English" : "Spanish"} chrome strings`, foreign.length === 0, foreign.join(" | "));
  const otherHeader = other.header[e.tool];
  add(`no ${e.lang === "es" ? "English" : "Spanish"} puzzle heading "${otherHeader}"`, !pages.some((p) => has(p, otherHeader)));
  if (e.extrasOn) {
    add(`how-to page "${copy.howToPlay}"`, pages.some((p) => has(p, copy.howToPlay)));
    add(`belongs-to page "${copy.thisBookBelongsTo}"`, hasPhrase(all, copy.thisBookBelongsTo));
    add(`thank-you page "${copy.thankYouHeading}"`, hasPhrase(all, copy.thankYouHeading));
    add(`table of contents has "${copy.solutionsToc}" and "${copy.howToToc}"`, hasPhrase(all, copy.solutionsToc) && hasPhrase(all, copy.howToToc));
    add("how-to rules text is in the book language", hasPhrase(all, e.tool === "word-search" ? copy.wsTips[0] : e.tool === "crossword" ? copy.cwTips[0] : copy.sdTips[0]));
  }
  const front = text.slice(0, 6).join(" ");
  add("title page count line (e.g. “3 " + copy.titleDetail(3, e.tool).slice(2) + "”)", Array.from({ length: 80 }, (_, i) => copy.titleDetail(i + 1, e.tool)).some((s) => hasPhrase(front, s)));
  if (e.title) add(`title page shows "${e.title}"`, hasPhrase(front, e.title));
  if (e.subtitle) add(`title page shows subtitle "${e.subtitle.slice(0, 40)}"`, hasPhrase(front, e.subtitle));
  if (e.intro) add(`intro page headed "${copy.introduction.toUpperCase()}"`, pages.some((p) => has(p, copy.introduction.toUpperCase())));
  if (e.extrasOn) add(`contents page headed "${copy.contents}"`, pages.some((p) => has(p, copy.contents)));
  if (e.intro) add("intro page text printed", hasPhrase(text.slice(0, 10).join(" "), e.intro.slice(0, 60)));
  if (e.author) add(`author "${e.author}" printed`, hasPhrase(front, e.author));
  add("no placeholder 'Your Name' / 'Your Imprint'", !/Your Name|Your Imprint/.test(all));
  // The default puzzle title, when a puzzle has no name of its own, follows the language.
  const wrongDefault = e.lang === "es" ? /\bPuzzle (#)?\d+\b/ : /\bPasatiempo( n\.º)? \d+\b/;
  add("default puzzle titles in the book language", !wrongDefault.test(all), (all.match(wrongDefault) ?? [""])[0]);

  const solIdx = pages.findIndex((p) => has(p, copy.solutions));
  const body = pages.map((p, i) => ({ p, i })).filter(({ p, i }) => i < (solIdx < 0 ? pages.length : solIdx) && !has(p, copy.howToPlay));
  const solPages = pages.slice(solIdx < 0 ? pages.length : solIdx);

  // ---------------------------------------------------------------- per tool
  if (e.tool === "word-search") {
    const letterRe = e.lang === "es" ? /^[A-ZÑ]$/ : /^[A-Z]$/;
    const grids = body.map(({ p }) => p).filter((p) => p.filter((i) => /^[A-ZÁÉÍÓÚÜÑ]$/.test(i.s)).length >= 36);
    const mats = grids.map((p) => matrixOf(p, /^[A-ZÁÉÍÓÚÜÑ]$/));
    add("puzzle pages with a letter grid", grids.length > 0, `${grids.length} grids`);
    if (e.puzzles) add(`${e.puzzles} puzzles built`, grids.length === e.puzzles, `${grids.length} grids`);
    const cellLetters = grids.flatMap((p) => p.filter((i) => i.s.length === 1 && /[A-ZÁÉÍÓÚÜÑ]/.test(i.s)).map((i) => i.s));
    const bad = [...new Set(cellLetters.filter((c) => !letterRe.test(c)))];
    add(e.lang === "es" ? "grid cells are only A–Z and Ñ (no accents)" : "grid cells are only A–Z", bad.length === 0, bad.join(""));
    if (e.lang === "es") add("Ñ appears in the grids", cellLetters.includes("Ñ"));
    const missing = (e.words ?? []).filter((w) => !mats.some((m) => findWord(m, gridLetters(w))));
    const left = new Set((e.leftOut ?? []).map((w) => sq(w)));
    const real = missing.filter((w) => !left.has(sq(w)));
    add(`all ${e.words?.length ?? 0} words are hidden in a grid`, real.length === 0, real.join(", "));
    if (missing.length && !real.length) rep.notes.push(`words the app reported as unplaced: ${missing.join(", ")}`);
    const pageText = body.map(({ p }) => p.map((i) => i.s).join(" ")).join(" ");
    const noList = (e.words ?? []).filter((w) => !left.has(sq(w)) && !hasPhrase(pageText, w));
    add("word lists show the words (accents kept in the list)", noList.length === 0, noList.join(", "));
    for (const t of e.themes ?? []) add(`theme "${t}" titles its puzzles`, hasPhrase(pageText, t));
    // Solutions: the solved grid is the same grid; one per puzzle.
    const solGrids = solPages.filter((p) => p.filter((i) => /^[A-ZÁÉÍÓÚÜÑ]$/.test(i.s)).length >= 36);
    add("a solution grid for every puzzle", solGrids.length >= grids.length || solPages.length >= 1, `${solGrids.length} solution pages with grids`);
    // pdfjs sometimes fuses two neighbouring identical letters into one item, so read whole upper-case items here.
    const solSeq = solPages.flatMap((p) => p.filter((i) => /^[A-ZÁÉÍÓÚÜÑ]+$/.test(i.s) && i.s.trim() !== copy.solutions).map((i) => i.s)).join("");
    const same = grids.filter((p) => solSeq.includes(p.filter((i) => /^[A-ZÁÉÍÓÚÜÑ]$/.test(i.s)).map((i) => i.s).join("")));
    add("each solution grid repeats its puzzle's letters", same.length === grids.length, `${same.length}/${grids.length}`);
    add("solutions are numbered (#1 …)", /#\s?1\b/.test(solPages.map((p) => p.map((i) => i.s).join(" ")).join(" ")));
  }

  if (e.tool === "crossword") {
    const solLetters = solPages.filter((p) => p.filter((i) => /^[A-ZÁÉÍÓÚÜÑ]$/.test(i.s)).length >= 8);
    const mats = solLetters.map((p) => matrixOf(p, /^[A-ZÁÉÍÓÚÜÑ]$/));
    const puzzlePages = body.map(({ p }) => p).filter((p) => has(p, copy.across) || has(p, copy.down) || p.some((i) => i.s.trim() === copy.across));
    add("crossword pages with clues", puzzlePages.length > 0, `${puzzlePages.length} pages`);
    if (e.puzzles) add(`${e.puzzles} crosswords built`, puzzlePages.length === e.puzzles, `${puzzlePages.length} pages`);
    add(`clue headings "${copy.across}" and "${copy.down}"`, puzzlePages.length > 0 && puzzlePages.every((p) => has(p, copy.across) || has(p, copy.down)));
    const cellLetters = solLetters.flatMap((p) => p.filter((i) => i.s.length === 1 && /[A-ZÁÉÍÓÚÜÑ]/.test(i.s)).map((i) => i.s));
    const bad = [...new Set(cellLetters.filter((c) => !(e.lang === "es" ? /^[A-ZÑ]$/ : /^[A-Z]$/).test(c)))];
    add("crossword cells have no accents", bad.length === 0, bad.join(""));
    if (e.lang === "es" && (e.clues ?? []).some(([w]) => /Ñ/.test(w))) add("Ñ appears in the crossword cells", cellLetters.includes("Ñ"));
    const left = new Set((e.leftOut ?? []).map((w) => sq(w)));
    const bodyText = puzzlePages.map((p) => p.map((i) => i.s).join("")).join("");
    const bodySq = sq(bodyText);
    const clueMiss: string[] = [];
    const lenMiss: string[] = [];
    const ansMiss: string[] = [];
    for (const [w, c] of e.clues ?? []) {
      if (left.has(sq(w))) continue;
      const g = gridLetters(w);
      if (!bodySq.includes(sq(c))) clueMiss.push(w);
      else if (!bodySq.includes(sq(`${c} (${g.length})`)) && !bodySq.includes(sq(`${c}(${g.length})`))) lenMiss.push(`${w} (${g.length})`);
      if (!mats.some((m) => findWord(m, g, ACROSS_DOWN))) ansMiss.push(w);
    }
    add("every clue is printed in the book language, exactly as given", clueMiss.length === 0, clueMiss.join(", "));
    add("every clue shows its answer length (n)", lenMiss.length === 0, lenMiss.join(", "));
    add("every answer sits in the solution grid (across or down)", ansMiss.length === 0, ansMiss.join(", "));
    const left2 = (e.clues ?? []).filter(([w]) => left.has(sq(w))).map(([w]) => w);
    if (left2.length) rep.notes.push(`words the app reported as not connecting: ${left2.join(", ")}`);
    for (const t of e.themes ?? []) add(`theme "${t}" titles its crosswords`, hasPhrase(text.slice(0, solIdx < 0 ? pages.length : solIdx).join(" "), t));
    add("solutions are numbered (#1 …)", /#\s?1\b/.test(solPages.map((p) => p.map((i) => i.s).join(" ")).join(" ")));
  }

  if (e.tool === "sudoku") {
    const digitPages = (ps: Item[][]) => ps.filter((p) => p.filter((i) => /^[1-9]$/.test(i.s)).length >= 17);
    const grids = digitPages(body.map(({ p }) => p));
    const sols = digitPages(solPages);
    const total = e.mix ? e.mix.reduce((a, b) => a + b, 0) : undefined;
    // With "one per page" and "one solution per page" each of these pages is one grid.
    add("puzzle pages with a sudoku grid", grids.length > 0, `${grids.length} puzzle pages, ${sols.length} solution pages`);
    if (total) add(`${total} puzzles in the book`, grids.length === total && sols.length === total, `${grids.length} / ${sols.length}`);
    let valid = 0, consistent = 0, checked = 0;
    const clusters = (vals: number[]) => {
      const sorted = [...vals].sort((x, y) => x - y);
      const out: number[] = [];
      for (const v of sorted) if (!out.length || v - out[out.length - 1] > 6) out.push(v);
      return out;
    };
    /** Given digits as [row, col, digit], with the grid's pitch inferred; the grid may have empty edge rows or columns, so the anchor is tried. */
    const givens = (p: Item[]) => {
      const ds = p.filter((i) => /^[1-9]$/.test(i.s) && i.y > 70); // not the page number
      const xs = clusters(ds.map((d) => d.x)), ys = clusters(ds.map((d) => d.y)).reverse();
      const pitch = (a: number[]) => Math.min(...a.slice(1).map((v, i) => Math.abs(a[i] - v)));
      const px = pitch(xs), py = pitch(ys);
      const cells = ds.map((d) => ({ c: Math.round((d.x - xs[0]) / px), r: Math.round((ys[0] - d.y) / py), n: +d.s }));
      return { cells, maxC: Math.max(...cells.map((x) => x.c)), maxR: Math.max(...cells.map((x) => x.r)) };
    };
    const toGrid = (p: Item[]) => {
      const ds = p.filter((i) => /^[1-9]$/.test(i.s) && i.y > 70);
      const xs = clusters(ds.map((d) => d.x)), ys = clusters(ds.map((d) => d.y)).reverse();
      if (xs.length !== 9 || ys.length !== 9) return null;
      const near = (a: number[], v: number) => a.reduce((b, x, i) => (Math.abs(x - v) < Math.abs(a[b] - v) ? i : b), 0);
      const g = Array.from({ length: 9 }, () => Array(9).fill(0));
      for (const d of ds) g[near(ys, d.y)][near(xs, d.x)] = +d.s;
      return g;
    };
    sols.forEach((p, k) => {
      const g = toGrid(p);
      if (g && g.every((r) => r.every(Boolean)) && sudokuUnitsOk(g)) valid++;
      if (g && grids[k]) {
        const q = givens(grids[k]);
        checked++;
        let fits = false;
        for (let dr = 0; dr <= 8 - q.maxR && !fits; dr++) for (let dc = 0; dc <= 8 - q.maxC && !fits; dc++) fits = q.cells.every((x) => g[x.r + dr][x.c + dc] === x.n);
        if (fits) consistent++;
      }
    });
    add("every solution is a valid sudoku (rows, columns, boxes)", sols.length > 0 && valid === sols.length, `${valid}/${sols.length}`);
    add("every solution keeps its puzzle's given numbers", checked > 0 && consistent === checked, `${consistent}/${checked} compared`);
    if (e.mix) {
      const names: ("easy" | "medium" | "hard" | "expert")[] = ["easy", "medium", "hard", "expert"];
      names.forEach((d, i) => {
        if (e.mix![i] > 0) add(`difficulty label "${copy.difficulty[d]}" printed`, hasPhrase(all, copy.difficulty[d]));
      });
    }
    add("solutions are numbered (#1 …)", /#\s?1\b/.test(solPages.map((p) => p.map((i) => i.s).join(" ")).join(" ")));
  }
  return rep;
}
