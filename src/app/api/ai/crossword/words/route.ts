import { aiRoute } from "@/lib/ai/books/http";
import { crosswordCeiling, crosswordWords } from "@/lib/ai/books/jobs";
import { CrosswordWordsRequest } from "@/lib/ai/books/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Answers and clues for up to 5 crosswords per request, each clue checked against its answer by the check model. */
export const POST = aiRoute({ single: (b) => b.titles.length === 1, op: "crossword-words", schema: CrosswordWordsRequest, ceiling: crosswordCeiling, run: ({ models, spend, body, signal }) => crosswordWords(models, spend, body, signal) });
