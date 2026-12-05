import { aiRoute } from "@/lib/ai/books/http";
import { wordLists, wordListsCeiling } from "@/lib/ai/books/jobs";
import { WordListsRequest } from "@/lib/ai/books/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Word lists for up to 20 puzzle titles per request; the browser builds the grids. */
export const POST = aiRoute({ single: (b) => b.titles.length === 1, op: "word-search-words", schema: WordListsRequest, ceiling: wordListsCeiling, run: ({ models, spend, body, signal }) => wordLists(models, spend, body, signal) });
