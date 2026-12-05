/**
 * Review renders for Spanish books (Node):
 *   npx tsx scripts/words-language-review.ts [outDir=review/words-language]
 * Writes a Spanish puzzle page and solution page for word search, crossword and Sudoku as PDF and PNG
 * (pdftoppm), at 1440 and 390 px wide, next to a text dump of each book.
 */
import { writeFileSync, mkdirSync } from "fs";
import { join } from "path";
import { execFileSync } from "child_process";
import { generatePuzzle, mulberry32 } from "../src/lib/wordsearch/engine";
import { buildWordSearchBook } from "../src/lib/wordsearch/pdf";
import { buildCrosswordBook } from "../src/lib/crossword/pdf";
import { CROSSWORD_MAX_WORDS, generateCrossword, validateEntries } from "../src/lib/crossword/engine";
import { buildSudokuBook, demoSudoku } from "../src/lib/sudoku/pdf";
import { nodeFonts } from "../src/lib/print/nodeFonts";
import { NO_EXTRAS } from "../src/lib/print/book";

const out = process.argv[2] ?? "review/words-language";
mkdirSync(out, { recursive: true });
const fonts = nodeFonts();
const extras = { ...NO_EXTRAS };

const WORDS = ["ABUELA", "NIÑO", "CORAZÓN", "JARDÍN", "CAFÉ", "PINGÜINO", "ÁRBOL", "CANCIÓN", "MAÑANA", "PRIMAVERA", "FAMILIA", "ESTRELLA"];
const g = generatePuzzle(WORDS, 14, ["E", "S", "SE", "NE"], mulberry32(2026), [], { lang: "es" });
if (g.unplaced.length) throw new Error(`unplaced: ${g.unplaced.join(", ")}`);
const ws = buildWordSearchBook([{ title: "Pasatiempo 1", size: 14, grid: g.grid, words: WORDS, placements: g.placements }], { trim: "8.5x11", bleed: false, answersPerPage: 1, frontMatter: null, extras, lang: "es" }, fonts);

const entries = validateEntries(
  [
    ["ABUELA", "La madre de tu padre o madre"],
    ["NIÑO", "¿Cómo se llama un chico joven?"],
    ["CORAZÓN", "Órgano que bombea la sangre"],
    ["JARDÍN", "Lugar donde crecen las flores"],
    ["CAFÉ", "¡Bebida caliente de la mañana!"],
    ["PINGÜINO", "Ave del hielo blanco y negro"],
    ["ÁRBOL", "Planta alta con tronco y ramas"],
    ["CANCIÓN", "Melodía con letra que se canta"],
    ["MAÑANA", "El día que viene después de hoy"],
    ["ESTRELLA", "Brilla en el cielo de noche"],
  ].map(([answer, clue]) => ({ answer, clue })),
  [],
  CROSSWORD_MAX_WORDS,
  "es"
).added;
const cw = generateCrossword(entries, mulberry32(9));
const cwBook = buildCrosswordBook([{ cw, title: "Pasatiempo 1" }], { trim: "8.5x11", bleed: false, frontMatter: null, extras, answersPerPage: 1, lang: "es" }, fonts);
console.log("crossword left out:", cw.leftOut);

const sd = buildSudokuBook([{ ...demoSudoku(), difficulty: "easy" }], { trim: "8.5x11", bleed: false, puzzlesPerPage: 1, answersPerPage: 1, frontMatter: null, extras, lang: "es" }, fonts);

function render(name: string, bytes: ArrayBuffer) {
  const pdf = join(out, `${name}.pdf`);
  writeFileSync(pdf, Buffer.from(bytes));
  for (const w of [1440, 390] as const) execFileSync("pdftoppm", ["-png", "-f", "1", "-l", "2", "-scale-to-x", String(w), "-scale-to-y", "-1", pdf, join(out, `${name}-${w}`)]);
  writeFileSync(join(out, `${name}.txt`), execFileSync("pdftotext", ["-layout", pdf, "-"]));
}
render("word-search-spanish", ws.pdf.output("arraybuffer"));
render("crossword-spanish", cwBook.pdf.output("arraybuffer"));
render("sudoku-spanish", sd.pdf.output("arraybuffer"));
console.log("wrote", out);
