/**
 * Review renders for Spanish puzzle words (Node):
 *   npx tsx scripts/words-language-review.ts [outDir=review/words-language]
 * Writes a Spanish word search page (puzzle + solution) and a Spanish crossword page as PDF and PNG (pdftoppm), at 1440 and
 * 390 px wide (the page image scaled to the screenshot widths), next to a text dump of each page.
 */
import { writeFileSync, mkdirSync } from "fs";
import { join } from "path";
import { execFileSync } from "child_process";
import { generatePuzzle, mulberry32 } from "../src/lib/wordsearch/engine";
import { buildWordSearchBook } from "../src/lib/wordsearch/pdf";
import { buildCrosswordBook } from "../src/lib/crossword/pdf";
import { CROSSWORD_MAX_WORDS, generateCrossword, validateEntries } from "../src/lib/crossword/engine";
import { nodeFonts } from "../src/lib/print/nodeFonts";
import { NO_EXTRAS } from "../src/lib/print/book";

const out = process.argv[2] ?? "review/words-language";
mkdirSync(out, { recursive: true });
const fonts = nodeFonts();

const WORDS = ["ABUELA", "NIÑO", "CORAZÓN", "JARDÍN", "CAFÉ", "PINGÜINO", "ÁRBOL", "CANCIÓN", "MAÑANA", "PRIMAVERA", "FAMILIA", "ESTRELLA"];
const g = generatePuzzle(WORDS, 14, ["E", "S", "SE", "NE"], mulberry32(2026), [], { lang: "es" });
if (g.unplaced.length) throw new Error(`unplaced: ${g.unplaced.join(", ")}`);
const ws = buildWordSearchBook([{ title: "Puzzle 1", size: 14, grid: g.grid, words: WORDS, placements: g.placements }], { trim: "8.5x11", bleed: false, answersPerPage: 1, frontMatter: null, extras: NO_EXTRAS }, fonts);

const entries = validateEntries(
  [
    ["ABUELA", "Your parent's mother"],
    ["NIÑO", "Young boy"],
    ["CORAZÓN", "Heart, in Spanish"],
    ["JARDÍN", "Where flowers grow"],
    ["CAFÉ", "Morning drink from beans"],
    ["PINGÜINO", "Black-and-white bird of the ice"],
    ["ÁRBOL", "Tall plant with leaves"],
    ["CANCIÓN", "A tune with words"],
    ["MAÑANA", "Tomorrow, or the early hours"],
    ["ESTRELLA", "Twinkles in the night sky"],
  ].map(([answer, clue]) => ({ answer, clue })),
  [],
  CROSSWORD_MAX_WORDS,
  "es"
).added;
const cw = generateCrossword(entries, mulberry32(9));
const cwBook = buildCrosswordBook([{ cw, title: "Crossword 1" }], { trim: "8.5x11", bleed: false, frontMatter: null, extras: NO_EXTRAS, answersPerPage: 1 }, fonts);
console.log("crossword left out:", cw.leftOut);

function render(name: string, bytes: ArrayBuffer) {
  const pdf = join(out, `${name}.pdf`);
  writeFileSync(pdf, Buffer.from(bytes));
  for (const w of [1440, 390]) execFileSync("pdftoppm", ["-png", "-f", "1", "-l", "2", "-scale-to-x", String(w), "-scale-to-y", "-1", pdf, join(out, `${name}-${w}`)]);
  writeFileSync(join(out, `${name}.txt`), execFileSync("pdftotext", ["-layout", pdf, "-"]));
}
render("word-search-spanish", ws.pdf.output("arraybuffer"));
render("crossword-spanish", cwBook.pdf.output("arraybuffer"));
console.log("wrote", out);
