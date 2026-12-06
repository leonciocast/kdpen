/**
 * Fixed strings printed inside a puzzle book. The book language (English or Spanish) chooses
 * the pack; the app UI stays in English. Write these as a native speaker would, not as a gloss.
 */
import type { WordsLang } from "./wordsLang";

export type BookLang = WordsLang;
export type BookTool = "word-search" | "crossword" | "sudoku";

export interface BookCopy {
  header: Record<BookTool, string>;
  howToPlay: string;
  howToToc: string;
  solutions: string;
  solutionsToc: string;
  notes: string;
  notesToc: string;
  introduction: string;
  /** Heading of the table-of-contents page. */
  contents: string;
  thankYouHeading: string;
  thisBookBelongsTo: string;
  name: string;
  startedOn: string;
  finishedOn: string;
  happyPuzzling: string;
  puzzleBook: string;
  volume: (n: number) => string;
  volumeParen: (n: number) => string;
  publishedBy: (imprint: string) => string;
  firstEdition: string;
  theAuthor: string;
  across: string;
  down: string;
  wordsCanRun: string;
  wsDirections: { across: string; down: string; diagonal: string; back: string };
  tips: string;
  solutionsStart: (page: number) => string;
  /** "Puzzle #3" / "Pasatiempo n.º 3" on a solutions page. */
  puzzleN: (n: number) => string;
  /** Default puzzle title when the member hasn't named it: "Puzzle 3" / "Pasatiempo 3". */
  puzzleTitle: (n: number) => string;
  isDefaultPuzzleTitle: (title: string) => boolean;
  titleDetail: (n: number, tool: BookTool) => string;
  difficulty: Record<"easy" | "medium" | "hard" | "expert", string>;
  difficultySection: (d: "easy" | "medium" | "hard" | "expert") => string;
  sectionTitle: Record<BookTool, string>;
  morePuzzles: string;
  wsHowTo: (checkbox: boolean) => string;
  wsTips: string[];
  cwHowTo: string;
  cwTips: string[];
  sdHowTo: string;
  sdShaded: string;
  sdRow: [string, string];
  sdCol: [string, string];
  sdBox: [string, string];
  sdTips: string[];
  defaultTitle: Record<BookTool, string>;
  defaultSubtitle: Record<BookTool, string>;
  defaultNotice: string;
  defaultThankYou: string;
}

const EN_PUZZLE_TITLE = /^Puzzle \d+$/;
const ES_PUZZLE_TITLE = /^Pasatiempo(?: n\.º)? \d+$/;

const EN: BookCopy = {
  header: { "word-search": "WORD SEARCH PUZZLE", crossword: "CROSSWORD PUZZLE", sudoku: "SUDOKU PUZZLE" },
  howToPlay: "HOW TO PLAY",
  howToToc: "How to Play",
  solutions: "SOLUTIONS",
  solutionsToc: "Solutions",
  notes: "NOTES",
  notesToc: "Notes",
  introduction: "Introduction",
  contents: "CONTENTS",
  thankYouHeading: "Thank You!",
  thisBookBelongsTo: "This Book Belongs To",
  name: "Name",
  startedOn: "Started on",
  finishedOn: "Finished on",
  happyPuzzling: "Happy puzzling!",
  puzzleBook: "Puzzle Book",
  volume: (n) => `Volume ${n}`,
  volumeParen: (n) => ` (Volume ${n})`,
  publishedBy: (imprint) => `Published by ${imprint}`,
  firstEdition: "First Edition",
  theAuthor: "the author",
  across: "ACROSS",
  down: "DOWN",
  wordsCanRun: "Words can run:",
  wsDirections: { across: "Across", down: "Down", diagonal: "Diagonally", back: "Backwards or upwards" },
  tips: "Tips",
  solutionsStart: (page) => `Solutions start on page ${page}.`,
  puzzleN: (n) => `Puzzle #${n}`,
  puzzleTitle: (n) => `Puzzle ${n}`,
  isDefaultPuzzleTitle: (title) => EN_PUZZLE_TITLE.test(title) || ES_PUZZLE_TITLE.test(title),
  titleDetail: (n, tool) => {
    const one = { "word-search": "Word Search Puzzle", crossword: "Crossword Puzzle", sudoku: "Sudoku Puzzle" }[tool];
    const many = { "word-search": "Word Search Puzzles", crossword: "Crossword Puzzles", sudoku: "Sudoku Puzzles" }[tool];
    return `${n} ${n === 1 ? one : many}`;
  },
  difficulty: { easy: "Easy", medium: "Medium", hard: "Hard", expert: "Expert" },
  difficultySection: (d) => `${{ easy: "Easy", medium: "Medium", hard: "Hard", expert: "Expert" }[d]} puzzles`,
  sectionTitle: { "word-search": "Word searches", crossword: "Crosswords", sudoku: "Sudoku" },
  morePuzzles: "More puzzles",
  wsHowTo: (checkbox) =>
    "Every puzzle hides the words from its list inside the letter grid. Words run in straight lines and never bend. When you find one, draw a loop around it" +
    (checkbox ? " and tick its box on the list." : " and cross it off the list."),
  wsTips: [
    "Start with words that contain rare letters such as Q, X, Z, J or K: they are easier to spot.",
    "Scan one row at a time for the first letter of a word, then check all eight directions around it.",
    "Phrases are hidden without spaces or hyphens: ICE CREAM appears as ICECREAM.",
    "Words may cross and share letters.",
  ],
  cwHowTo:
    "Read each clue and write the answer in the squares that start at the matching number, one letter per square. ACROSS answers run left to right; DOWN answers run top to bottom. The number in brackets tells you how many letters the answer has.",
  cwTips: [
    "Start with the clues you are sure about: their letters help with the crossing answers.",
    "Phrases are written without spaces or hyphens.",
    "Work in pencil so you can change your mind.",
  ],
  sdHowTo:
    "Fill every empty square with a number from 1 to 9. Each ROW, each COLUMN and each of the nine 3×3 BOXES must contain every number exactly once. Every puzzle has exactly one solution.",
  sdShaded: "The shaded areas show:",
  sdRow: ["Row", "9 squares across"],
  sdCol: ["Column", "9 squares down"],
  sdBox: ["Box", "the 3×3 block in the middle"],
  sdTips: [
    "Look for a row, column or box that is almost full and find the missing number.",
    "For each number, check where it can still go in a box: often there is only one square left.",
    "Use a pencil and write small candidate numbers in the corner of a square.",
  ],
  defaultTitle: { "word-search": "Word Search Puzzle Book", crossword: "Crossword Puzzle Book", sudoku: "Sudoku Puzzle Book" },
  defaultSubtitle: {
    "word-search": "Large Print Puzzles for Relaxing Fun",
    crossword: "Easy Crosswords for Every Day",
    sudoku: "Puzzles with Solutions",
  },
  defaultNotice: [
    "Copyright © {year} {author}. All rights reserved.",
    "No part of this publication may be reproduced, stored in a retrieval system, or transmitted in any form or by any means, electronic, mechanical, photocopying, recording, or otherwise, without the prior written permission of the publisher, except for brief quotations used in reviews.",
    "The puzzles in this book are intended for personal use. The purchaser may photocopy puzzle pages for their own personal, non-commercial use only.",
  ].join("\n\n"),
  defaultThankYou:
    "Thank you for choosing this book! We hope you enjoyed every puzzle.\n\nIf you did, would you leave a short review on Amazon? It takes a minute, helps other puzzle lovers find this book, and means a lot to a small publisher.",
};

const ES: BookCopy = {
  header: { "word-search": "SOPA DE LETRAS", crossword: "CRUCIGRAMA", sudoku: "SUDOKU" },
  howToPlay: "CÓMO JUGAR",
  howToToc: "Cómo jugar",
  solutions: "SOLUCIONES",
  solutionsToc: "Soluciones",
  notes: "NOTAS",
  notesToc: "Notas",
  introduction: "Introducción",
  contents: "ÍNDICE",
  thankYouHeading: "¡Gracias!",
  thisBookBelongsTo: "Este libro pertenece a",
  name: "Nombre",
  startedOn: "Empezó el",
  finishedOn: "Terminó el",
  happyPuzzling: "¡Disfruta de los pasatiempos!",
  puzzleBook: "Libro de pasatiempos",
  volume: (n) => `Volumen ${n}`,
  volumeParen: (n) => ` (Volumen ${n})`,
  publishedBy: (imprint) => `Publicado por ${imprint}`,
  firstEdition: "Primera edición",
  theAuthor: "el autor",
  across: "HORIZONTALES",
  down: "VERTICALES",
  wordsCanRun: "Las palabras pueden ir:",
  wsDirections: { across: "En horizontal", down: "En vertical", diagonal: "En diagonal", back: "Al revés o hacia arriba" },
  tips: "Consejos",
  solutionsStart: (page) => `Las soluciones empiezan en la página ${page}.`,
  puzzleN: (n) => `Pasatiempo n.º ${n}`,
  puzzleTitle: (n) => `Pasatiempo ${n}`,
  isDefaultPuzzleTitle: (title) => EN_PUZZLE_TITLE.test(title) || ES_PUZZLE_TITLE.test(title),
  titleDetail: (n, tool) => {
    const one = { "word-search": "sopa de letras", crossword: "crucigrama", sudoku: "sudoku" }[tool];
    const many = { "word-search": "sopas de letras", crossword: "crucigramas", sudoku: "sudokus" }[tool];
    return `${n} ${n === 1 ? one : many}`;
  },
  difficulty: { easy: "Fácil", medium: "Medio", hard: "Difícil", expert: "Experto" },
  difficultySection: (d) => `Pasatiempos ${{ easy: "fáciles", medium: "medios", hard: "difíciles", expert: "expertos" }[d]}`,
  sectionTitle: { "word-search": "Sopas de letras", crossword: "Crucigramas", sudoku: "Sudokus" },
  morePuzzles: "Más pasatiempos",
  wsHowTo: (checkbox) =>
    "En cada pasatiempo, las palabras de la lista están escondidas en la cuadrícula de letras. Van en línea recta y nunca doblan. Cuando encuentres una, enciérrala en un círculo" +
    (checkbox ? " y marca su casilla en la lista." : " y táchala de la lista."),
  wsTips: [
    "Empieza por las palabras que tengan letras poco frecuentes, como la Q, la X, la Z, la J o la K: son más fáciles de ver.",
    "Recorre una fila cada vez buscando la primera letra de una palabra y, a continuación, mira a su alrededor en las ocho direcciones.",
    "Las frases se esconden sin espacios ni guiones: ARROZ CON LECHE aparece como ARROZCONLECHE.",
    "Las palabras pueden cruzarse y compartir letras.",
  ],
  cwHowTo:
    "Lee cada pista y escribe la respuesta en las casillas que empiezan en el número correspondiente, una letra por casilla. Las respuestas HORIZONTALES se leen de izquierda a derecha; las VERTICALES, de arriba abajo. El número entre paréntesis indica cuántas letras tiene la respuesta.",
  cwTips: [
    "Empieza por las pistas que tengas más claras: sus letras te ayudarán con las que se cruzan.",
    "Las frases se escriben sin espacios ni guiones.",
    "Usa lápiz, por si quieres cambiar de idea.",
  ],
  sdHowTo:
    "Rellena cada casilla vacía con un número del 1 al 9. Cada FILA, cada COLUMNA y cada uno de los nueve RECUADROS de 3×3 debe contener todos los números una sola vez. Cada pasatiempo tiene una única solución.",
  sdShaded: "Las zonas sombreadas indican:",
  sdRow: ["Fila", "9 casillas en horizontal"],
  sdCol: ["Columna", "9 casillas en vertical"],
  sdBox: ["Recuadro", "el bloque de 3×3 del centro"],
  sdTips: [
    "Busca una fila, una columna o un recuadro que esté casi lleno y averigua el número que falta.",
    "Para cada número, mira en qué casillas de un recuadro puede ir: a menudo solo queda una.",
    "Usa lápiz y anota en una esquina los candidatos de cada casilla.",
  ],
  defaultTitle: { "word-search": "Libro de sopas de letras", crossword: "Libro de crucigramas", sudoku: "Libro de sudokus" },
  defaultSubtitle: {
    "word-search": "Pasatiempos en letra grande para relajarse",
    crossword: "Crucigramas fáciles para cada día",
    sudoku: "Pasatiempos con soluciones",
  },
  defaultNotice: [
    "Copyright © {year} {author}. Todos los derechos reservados.",
    "Queda prohibida la reproducción, el almacenamiento en un sistema de recuperación o la transmisión de esta obra, total o parcial, por cualquier medio —electrónico, mecánico, de fotocopia, de grabación u otro—, sin la autorización previa y por escrito del editor, salvo las citas breves en reseñas.",
    "Los pasatiempos de este libro están pensados para uso personal. Quien lo adquiera puede fotocopiar las páginas de los pasatiempos solo para su uso personal y no comercial.",
  ].join("\n\n"),
  defaultThankYou:
    "¡Gracias por elegir este libro! Esperamos que hayas disfrutado de cada pasatiempo.\n\nSi ha sido así, ¿te animarías a dejar una reseña breve en Amazon? Te lleva un minuto, ayuda a que otras personas encuentren el libro y es de gran ayuda para una editorial pequeña.",
};

const PACK: Record<BookLang, BookCopy> = { en: EN, es: ES };

export const bookCopy = (lang: BookLang = "en"): BookCopy => PACK[lang] ?? EN;

/** Apply Spanish (or English) defaults to blank or stock front-matter fields, without touching custom text. */
export function localizeFrontMatter<T extends { title: string; subtitle: string; notice: string; edition: string }>(fm: T, lang: BookLang, tool: BookTool): T {
  const cur = bookCopy(lang);
  const other = bookCopy(lang === "es" ? "en" : "es");
  const swap = (value: string, ours: string, theirs: string) => (!value.trim() || value === theirs ? ours : value);
  return {
    ...fm,
    title: swap(fm.title, cur.defaultTitle[tool], other.defaultTitle[tool]),
    subtitle: swap(fm.subtitle, cur.defaultSubtitle[tool], other.defaultSubtitle[tool]),
    notice: swap(fm.notice, cur.defaultNotice, other.defaultNotice),
    edition: swap(fm.edition, cur.firstEdition, other.firstEdition),
  };
}

export function localizeThankYou(text: string, lang: BookLang): string {
  const cur = bookCopy(lang);
  const other = bookCopy(lang === "es" ? "en" : "es");
  if (!text.trim() || text === other.defaultThankYou) return cur.defaultThankYou;
  return text;
}
