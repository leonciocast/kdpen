/**
 * BEDROCK_MOCK=1 (local and tests only; the deploy refuses it): stand-in models that answer
 * every Create-with-AI tool from templates, with token usage, so routes, checks and the cost
 * meter can be exercised without AWS.
 */
import type { Llm } from "../bedrock";
import type { Job, Models } from "./router";
import { checkModel, textModel } from "./pricing";

const WORDS = ["APPLE", "MAPLE", "ACORN", "HARVEST", "PUMPKIN", "CIDER", "SCARF", "LEAVES", "BREEZE", "COCOA", "QUILT", "CANDLE", "ORCHARD", "SQUASH", "TWIG", "PINECONE", "MITTENS", "FLANNEL", "BONFIRE", "HAYRIDE", "CRISP", "GOLDEN", "AMBER", "RUSSET"];
const CLUES: Record<string, string> = Object.fromEntries(WORDS.map((w) => [w, `Autumn thing spelled with ${w.length} letters`]));

/** Spanish stand-ins (accents and ñ on purpose); the clues are in Spanish too. */
const WORDS_ES = ["MANZANA", "OTOÑO", "CORAZÓN", "NIÑO", "CAFÉ", "JARDÍN", "PINGÜINO", "ABUELA", "COSECHA", "CALABAZA", "BUFANDA", "VELA", "HOGUERA", "SIDRA", "HOJAS", "BRISA", "CACAO", "COLCHA", "HUERTO", "CALABACÍN", "MANTA", "CANCIÓN", "DUEÑO", "ÁRBOL"];
const CLUES_ES: Record<string, string> = {
  MANZANA: "Fruta roja o verde del árbol",
  OTOÑO: "Estación de las hojas caídas",
  CORAZÓN: "Órgano que bombea la sangre",
  NIÑO: "Chico joven, no un adulto",
  CAFÉ: "Bebida caliente de la mañana",
  JARDÍN: "Lugar donde crecen las flores",
  PINGÜINO: "¿Ave del hielo blanco y negro?",
  ABUELA: "La madre de tu padre o madre",
  COSECHA: "Recogida de frutos del campo",
  CALABAZA: "Fruto grande y naranja de otoño",
  BUFANDA: "Prenda que abriga el cuello",
  VELA: "Da luz cuando se enciende",
  HOGUERA: "Fuego grande al aire libre",
  SIDRA: "Bebida de manzana fermentada",
  HOJAS: "Cubren las ramas en primavera",
  BRISA: "Viento suave que refresca",
  CACAO: "Semilla de la que sale el chocolate",
  COLCHA: "Cubre la cama para abrigar",
  HUERTO: "Terreno pequeño para cultivar",
  CALABACÍN: "Verdura alargada de color verde",
  MANTA: "Sirve para taparse del frío",
  CANCIÓN: "Melodía con letra que se canta",
  DUEÑO: "Persona a quien pertenece algo",
  ÁRBOL: "Planta alta con tronco y ramas",
};

/** Faith & calm stand-ins: real religious words, including ones the blocklist drops (GRATITUDE, SHEEP, VERSÍCULO). */
const FAITH = ["PRAYER", "FAITH", "GRACE", "PSALM", "HEAVEN", "ANGEL", "HYMN", "PRAISE", "MERCY", "GOSPEL", "CHURCH", "BIBLE", "JESUS", "SHEPHERD", "MANGER", "PROPHET", "MIRACLE", "PARABLE", "GRATITUDE", "SHEEP", "BLESSING", "AMEN", "SPIRIT", "HOPE"];
const FAITH_ES = ["ORACIÓN", "FE", "GRACIA", "SALMO", "CIELO", "ÁNGEL", "HIMNO", "ALABANZA", "IGLESIA", "BIBLIA", "JESÚS", "DIOS", "PESEBRE", "PROFETA", "MILAGRO", "PARÁBOLA", "VERSÍCULO", "BENDICIÓN", "AMÉN", "ESPÍRITU", "ESPERANZA", "GRATITUD", "PASTOR", "BELÉN", "MISERICORDIA"];
const faith = (prompt: string) => /Theme[^\n]*"[^"]*(bible|prayer|gratitude|mindful|relig|jesus|god|psalm|church|biblia|oraci|gratitud|atenci|salmo|iglesia|dios)/i.test(prompt);

const spanish = (prompt: string) => /in Spanish/.test(prompt);

const titlesIn = (prompt: string) => [...prompt.matchAll(/^\d+\. (.+)$/gm)].map((m) => m[1]);

export function mockBookLlm(job: Job, opts: { delayMs?: number; badClueEvery?: number } = {}): Llm {
  return async (r) => {
    if (opts.delayMs) await new Promise((res) => setTimeout(res, opts.delayMs));
    const usage = { inputTokens: Math.ceil(r.prompt.length / 4) + 300, outputTokens: 0 };
    let input: unknown;
    switch (r.tool.name) {
      case "write_book_plan": {
        const n = Number(r.prompt.match(/exactly (\d+) distinct/)?.[1] ?? 10);
        const es = spanish(r.prompt);
        input = es
          ? {
              title: "Sopa de letras de otoño",
              subtitle: "Pasatiempos en letra grande para tardes frescas",
              intro: "Siéntate con algo caliente y disfruta de estos pasatiempos inspirados en los colores y el encanto del otoño.",
              description: "Un libro de pasatiempos de otoño, con las soluciones al final.",
              puzzleTitles: Array.from({ length: n }, (_, i) => `Rincón de otoño ${i + 1}`),
            }
          : {
              title: "Cozy Autumn Word Search",
              subtitle: "Large-print puzzles for crisp afternoons",
              intro: "Settle in with a warm drink and enjoy these puzzles inspired by the colors and comforts of autumn.",
              description: "A themed activity book of autumn puzzles with answer keys at the back.",
              puzzleTitles: Array.from({ length: n }, (_, i) => `Autumn Corner ${i + 1}`),
            };
        break;
      }
      case "write_word_lists":
        {
          const list = faith(r.prompt) ? (spanish(r.prompt) ? FAITH_ES : FAITH) : spanish(r.prompt) ? WORDS_ES : WORDS;
          input = { puzzles: titlesIn(r.prompt).map((title, i) => ({ title, words: [...list.slice(i % 4), ...list.slice(0, i % 4)], })) };
        }
        break;
      case "write_crossword_entries":
        {
          const es = spanish(r.prompt);
          const f = faith(r.prompt);
          const list = f ? (es ? FAITH_ES : FAITH) : es ? WORDS_ES : WORDS;
          const clue = (w: string) => (f ? (es ? `Palabra de fe de ${w.length} letras` : `Faith word with ${w.length} letters`) : (es ? CLUES_ES : CLUES)[w]);
          input = { puzzles: titlesIn(r.prompt).map((title) => ({ title, entries: list.map((w) => ({ answer: w, clue: clue(w) })) })) };
        }
        break;
      case "check_clues": {
        const pairs = [...r.prompt.matchAll(/^(\d+)\. ANSWER: (.+?) \| CLUE: (.+)$/gm)];
        const every = opts.badClueEvery ?? 7;
        input = { results: pairs.map((m) => (Number(m[1]) % every === 0 ? { n: Number(m[1]), ok: false, rewrite: spanish(r.prompt) ? `Una palabra de temporada (${m[2].length} letras)` : `A seasonal word (${m[2].length} letters)`, reason: "too vague" } : { n: Number(m[1]), ok: true })) };
        break;
      }
      case "write_sudoku_front_matter":
        input = spanish(r.prompt)
          ? {
              title: "Sudokus tranquilos para las tardes de otoño",
              subtitle: "Pasatiempos de fácil a difícil, con soluciones",
              intro: "Cada pasatiempo es un pequeño reto en calma. Empieza por los fáciles y ve subiendo.",
              howTo: "Rellena cada fila, cada columna y cada recuadro de 3×3 con los números del 1 al 9, usando cada número una sola vez. Empieza donde una fila o un recuadro esté casi lleno.",
              description: "Un libro de sudokus con cuadrículas claras y todas las soluciones al final.",
            }
          : {
              title: "Calm Sudoku for Autumn Evenings",
              subtitle: "Easy to hard puzzles with solutions",
              intro: "Each puzzle is a small, quiet challenge. Start with the easy ones and work your way up.",
              howTo: "Fill every row, every column and every 3×3 box with the numbers 1 to 9, using each number once. Start where a row or box is nearly full.",
              description: "A themed sudoku book with clear grids and every solution at the back.",
            };
        break;
      case "cover_copy":
        input = spanish(r.prompt)
          ? {
              kicker: "EDICIÓN LETRA GRANDE · FÁCIL DE LEER",
              backHeadline: "Disfruta de horas de calma y entretenimiento sin pantallas",
              backBlurb: "Cuadrículas amplias, limpias y cuidadas para relajar la mente y disfrutar cada página a tu ritmo.",
              backBullets: [
                "Pasatiempos originales con temas variados",
                "Letra grande y clara para leer sin esfuerzo",
                "Soluciones completas incluidas al final",
                "Un regalo pensado para amantes de los pasatiempos",
              ],
              artSubject: "cozy autumn leaves warm teacup and notebook illustration",
            }
          : {
              kicker: "LARGE PRINT EDITION · EASY ON THE EYES",
              backHeadline: "Unwind with hours of relaxing, screen-free puzzle fun",
              backBlurb: "Spacious, high-contrast grids crafted so every page feels calm, clear, and rewarding from start to finish.",
              backBullets: [
                "Thoughtfully themed puzzles for smooth solving",
                "Generous large-print lettering with room to write",
                "Complete answer keys included at the back",
                "A wonderful gift for puzzle lovers and travelers",
              ],
              artSubject: "cozy autumn leaves warm teacup and notebook illustration",
            };
        break;
      default:
        input = {};
    }
    usage.outputTokens = Math.ceil(JSON.stringify(input).length / 4);
    return { input, usage, ms: 5 };
  };
}

export function mockModels(opts: { delayMs?: number; badClueEvery?: number } = {}): Models {
  return { id: (job) => (job === "check" ? checkModel() : textModel()), llm: (job) => mockBookLlm(job, opts) };
}
