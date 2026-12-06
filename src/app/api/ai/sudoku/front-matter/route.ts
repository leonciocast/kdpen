import { aiRoute } from "@/lib/ai/books/http";
import { sudokuCeiling, sudokuFrontMatter } from "@/lib/ai/books/jobs";
import { SudokuFrontMatterRequest } from "@/lib/ai/books/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Sudoku title, intro, how-to and description. Every puzzle is still made by code. */
export const POST = aiRoute({ single: () => true, op: "sudoku-front-matter", schema: SudokuFrontMatterRequest, ceiling: (m, body) => sudokuCeiling(m, body), run: ({ models, spend, body, signal }) => sudokuFrontMatter(models, spend, body, signal) });
