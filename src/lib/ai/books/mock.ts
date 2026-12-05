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

/** Spanish stand-ins (accents and ñ on purpose); the clues stay in English. */
const WORDS_ES = ["MANZANA", "OTOÑO", "CORAZÓN", "NIÑO", "CAFÉ", "JARDÍN", "PINGÜINO", "ABUELA", "COSECHA", "CALABAZA", "BUFANDA", "VELA", "HOGUERA", "SIDRA", "HOJAS", "BRISA", "CACAO", "COLCHA", "HUERTO", "CALABACÍN", "MANTA", "CANCIÓN", "DUEÑO", "ÁRBOL"];
const CLUES_ES: Record<string, string> = Object.fromEntries(WORDS_ES.map((w) => [w, `Spanish word with ${w.length} letters, autumn mood`]));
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
        input = {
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
          const list = spanish(r.prompt) ? WORDS_ES : WORDS;
          input = { puzzles: titlesIn(r.prompt).map((title, i) => ({ title, words: [...list.slice(i % 4), ...list.slice(0, i % 4)], })) };
        }
        break;
      case "write_crossword_entries":
        {
          const es = spanish(r.prompt);
          input = { puzzles: titlesIn(r.prompt).map((title) => ({ title, entries: (es ? WORDS_ES : WORDS).map((w) => ({ answer: w, clue: (es ? CLUES_ES : CLUES)[w] })) })) };
        }
        break;
      case "check_clues": {
        const pairs = [...r.prompt.matchAll(/^(\d+)\. ANSWER: (.+?) \| CLUE: (.+)$/gm)];
        const every = opts.badClueEvery ?? 7;
        input = { results: pairs.map((m) => (Number(m[1]) % every === 0 ? { n: Number(m[1]), ok: false, rewrite: `A seasonal word (${m[2].length} letters)`, reason: "too vague" } : { n: Number(m[1]), ok: true })) };
        break;
      }
      case "write_sudoku_front_matter":
        input = {
          title: "Calm Sudoku for Autumn Evenings",
          subtitle: "Easy to hard puzzles with solutions",
          intro: "Each puzzle is a small, quiet challenge. Start with the easy ones and work your way up.",
          howTo: "Fill every row, every column and every 3×3 box with the numbers 1 to 9, using each number once. Start where a row or box is nearly full.",
          description: "A themed sudoku book with clear grids and every solution at the back.",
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
