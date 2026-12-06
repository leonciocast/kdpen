/**
 * A stand-in for Bedrock's Converse API that behaves like the real one where it matters for
 * Create with AI: the reply is cut off (stopReason "max_tokens", no tool call) when the JSON plus
 * the model's thinking doesn't fit maxTokens, the answers follow the theme in English or Spanish,
 * and faith themes use real religious vocabulary (including words the blocklist drops, such as
 * GRATITUDE, SHEEP, BLOOD, VERSÍCULO, and clue words such as "died"). Token counts are estimates:
 * ~3.4 characters per token in English JSON, ~2.4 in Spanish, plus a fixed amount of thinking.
 */
import type { ConverseCommand, ConverseCommandOutput } from "@aws-sdk/client-bedrock-runtime";
import { bedrockLlm, type ConverseSender } from "@/lib/ai/bedrock";
import type { Job, Models } from "@/lib/ai/books/router";
import { THEME_WORDS } from "@/lib/ai/themeWords";

export const FAITH_EN = "PRAYER FAITH GRACE AMEN PSALM HEAVEN ANGEL CROSS SAVIOR LORD MOSES NOAH DAVID GOLIATH GOSPEL APOSTLE DISCIPLE CHURCH BIBLE JESUS GOD SPIRIT HOLY HYMN PRAISE MERCY GRATITUDE SHEEP BLOOD BEATITUDES TITUS SHEPHERD MANGER BETHLEHEM PROPHET MIRACLE PARABLE".split(" ");
export const FAITH_ES = "ORACIÓN FE GRACIA AMÉN SALMO CIELO ÁNGEL CRUZ SALVADOR SEÑOR MOISÉS NOÉ DAVID GOLIAT EVANGELIO APÓSTOL DISCÍPULO IGLESIA BIBLIA JESÚS DIOS ESPÍRITU SANTO HIMNO ALABANZA MISERICORDIA VERSÍCULO VERSÍCULOS GRATITUD PASTOR PESEBRE BELÉN PROFETA MILAGRO PARÁBOLA AGRADECIMIENTO BIENAVENTURANZAS RESURRECCIÓN".split(" ");
const CALM_EN = "BREATHE STILLNESS SERENITY PEACE QUIET GENTLE MINDFUL PRESENT RELAX CALM GRATEFUL THANKFUL JOY KINDNESS PATIENCE BALANCE NATURE SUNRISE JOURNAL HOPE REST HEART SOUL SMILE".split(" ");
const CALM_ES = "RESPIRAR CALMA SERENIDAD PAZ QUIETUD SUAVE PRESENTE RELAJACIÓN AGRADECIDO ALEGRÍA BONDAD PACIENCIA EQUILIBRIO NATURALEZA AMANECER DIARIO ESPERANZA DESCANSO CORAZÓN ALMA SONRISA SILENCIO ARMONÍA MEDITACIÓN".split(" ");
const PAD_EN = "APPLE RIVER GARDEN WINDOW SUNSHINE MEADOW CANDLE BASKET LANTERN PEBBLE HARBOR VALLEY FOREST ORCHARD BLANKET COOKIE TEAPOT BREEZE MAPLE ROBIN".split(" ");
const PAD_ES = "MANZANA RÍO JARDÍN VENTANA SOL PRADO VELA CESTA FAROL PIEDRA PUERTO VALLE BOSQUE HUERTO MANTA GALLETA TETERA BRISA ARCE PETIRROJO".split(" ");

const FAITH = /bible|prayer|faith|relig|jesus|god|psalm|church|biblia|oraci|relig|salmo|iglesia|dios|fe\b|santo|disc[ií]pulo|apost/i;
const CALM = /gratitude|mindful|calm|medita|gratitud|atenci|calma|sleep|dormir/i;

/** Vocabulary for a theme (and puzzle title), in the book language. */
export function vocab(theme: string, es: boolean): string[] {
  const base = FAITH.test(theme) ? (es ? FAITH_ES : FAITH_EN) : CALM.test(theme) ? (es ? CALM_ES : CALM_EN) : [];
  const preset = THEME_WORDS[theme]?.[es ? "es" : "en"].map((w) => w.toUpperCase()) ?? [];
  return [...new Set([...preset, ...base, ...(es ? PAD_ES : PAD_EN)])];
}

const CLUE_EN = (w: string, faith: boolean, i: number) => (faith && i % 6 === 0 ? `Word linked to the one who died on the cross` : faith && i % 6 === 1 ? `Shed blood in the old stories` : `A word of ${w.length} letters about this theme`);
const CLUE_ES = (w: string, faith: boolean, i: number) => (faith && i % 6 === 0 ? `Palabra de un versículo de la Biblia` : `Palabra de ${w.length} letras sobre este tema`);

export interface FakeOpts {
  /** Thinking tokens the model spends before answering (counted against maxTokens, like Bedrock). */
  thinking?: number;
  /** Tool names that answer with chat text instead of a tool call, this many times. */
  refuse?: Partial<Record<string, number>>;
  /** Plan replies with an over-long subtitle and puzzle titles (Spanish books run long). */
  longPlan?: boolean;
}

export function fakeConverse(opts: FakeOpts = {}): ConverseSender & { calls: { tool: string; maxTokens: number; cut: boolean }[] } {
  const refusals = { ...(opts.refuse ?? {}) };
  const calls: { tool: string; maxTokens: number; cut: boolean }[] = [];
  return {
    calls,
    async send(cmd: ConverseCommand): Promise<ConverseCommandOutput> {
      const input = cmd.input;
      const tool = input.toolConfig!.tools![0].toolSpec!.name!;
      const prompt = input.messages![0].content![0].text!;
      const maxTokens = input.inferenceConfig!.maxTokens!;
      const es = /in Spanish|en español/i.test(prompt);
      const theme = prompt.match(/Theme(?: of the book| or angle)?: "([^"]+)"/)?.[1] ?? "";
      const titles = [...prompt.matchAll(/^\d+\. (.+)$/gm)].map((m) => m[1]);
      const faith = FAITH.test(theme);
      if (refusals[tool]) {
        refusals[tool]!--;
        calls.push({ tool, maxTokens, cut: false });
        return { stopReason: "end_turn", output: { message: { role: "assistant", content: [{ text: "I'd rather not write that." }] } }, usage: { inputTokens: 500, outputTokens: 20, totalTokens: 520 }, $metadata: {}, metrics: { latencyMs: 1 } };
      }
      let out: unknown;
      const words = vocab(theme, es);
      switch (tool) {
        case "write_book_plan": {
          const n = Number(prompt.match(/exactly (\d+) distinct/)?.[1] ?? 10);
          const long = opts.longPlan;
          out = es
            ? { title: `Sopa de letras: ${theme}`, subtitle: long ? "Pasatiempos en letra grande para adultos mayores, con versículos, oraciones y palabras de esperanza para cada día del año, con soluciones" : "Pasatiempos en letra grande", intro: "Bienvenido a este libro. Cada página es un momento de calma y alegría. Tómate tu tiempo.", description: "Un libro de pasatiempos con soluciones al final, en letra grande.", puzzleTitles: Array.from({ length: n }, (_, i) => (long ? `Palabras de esperanza y fe para cada mañana tranquila del día ${i + 1}` : `Tema ${i + 1}: ${theme}`.slice(0, 60))) }
            : { title: `${theme} Word Search`, subtitle: long ? "Large-print puzzles for seniors with verses, prayers and words of hope for every single day of the year, with answers" : "Large-print puzzles", intro: "Welcome to this book. Each page is a quiet moment of joy. Take your time.", description: "An activity book of themed puzzles with answers at the back.", puzzleTitles: Array.from({ length: n }, (_, i) => (long ? `Words of hope and faith for every quiet morning, part ${i + 1}` : `${theme} ${i + 1}`.slice(0, 60))) };
          break;
        }
        case "write_word_lists": {
          const want = Number(prompt.match(/list (\d+) different words/)?.[1] ?? 20);
          out = { puzzles: titles.map((title, t) => ({ title, words: Array.from({ length: want }, (_, i) => words[(t * 3 + i) % words.length]) })) };
          break;
        }
        case "write_crossword_entries": {
          const want = Number(prompt.match(/give (\d+) answer words/)?.[1] ?? 20);
          out = { puzzles: titles.map((title, t) => ({ title, entries: Array.from({ length: want }, (_, i) => { const w = words[(t * 3 + i) % words.length]; return { answer: w, clue: es ? CLUE_ES(w, faith, i) : CLUE_EN(w, faith, i) }; }) })) };
          break;
        }
        case "check_clues": {
          const pairs = [...prompt.matchAll(/^(\d+)\. ANSWER: (.+?) \| CLUE: (.+)$/gm)];
          out = { results: pairs.map((m) => ({ n: Number(m[1]), ok: true })) };
          break;
        }
        case "write_sudoku_front_matter":
          out = es
            ? { title: `Sudoku: ${theme}`, subtitle: "Pasatiempos de fácil a difícil", intro: "Cada sudoku es un pequeño reto en calma. Empieza por los fáciles.", howTo: "Rellena cada fila, cada columna y cada recuadro de 3×3 con los números del 1 al 9, una sola vez cada uno.", description: "Un libro de sudokus con todas las soluciones al final." }
            : { title: `${theme} Sudoku`, subtitle: "Easy to hard puzzles", intro: "Each sudoku is a small, quiet challenge. Start with the easy ones.", howTo: "Fill every row, every column and every 3×3 box with the numbers 1 to 9, using each number once.", description: "A sudoku book with every solution at the back." };
          break;
        default:
          out = {};
      }
      const json = JSON.stringify(out);
      const need = Math.ceil(json.length / (es ? 2.4 : 3.4)) + (opts.thinking ?? Number(process.env.FAKE_THINKING ?? 700));
      const cut = need > maxTokens;
      calls.push({ tool, maxTokens, cut });
      const usage = { inputTokens: Math.ceil(prompt.length / 3), outputTokens: Math.min(need, maxTokens), totalTokens: 0 };
      if (cut) return { stopReason: "max_tokens", output: { message: { role: "assistant", content: [{ text: json.slice(0, 200) }] } }, usage, $metadata: {}, metrics: { latencyMs: 1 } };
      return { stopReason: "tool_use", output: { message: { role: "assistant", content: [{ toolUse: { toolUseId: "t", name: tool, input: out as never } }] } }, usage, $metadata: {}, metrics: { latencyMs: 1 } };
    },
  };
}

/** Models wired exactly like bedrockModels(), but talking to the fake. */
export function fakeModels(sender: ConverseSender): Models {
  const id = (job: Job) => (job === "check" ? "global.anthropic.claude-sonnet-5-5" : "global.anthropic.claude-haiku-5-5");
  const cache = new Map<Job, ReturnType<typeof bedrockLlm>>();
  return {
    id,
    llm(job) {
      if (!cache.has(job)) cache.set(job, bedrockLlm({ client: sender, modelId: id(job), retries: 3, backoffMs: 1, retryBadOutput: false } as Parameters<typeof bedrockLlm>[0]));
      return cache.get(job)!;
    },
  };
}
