import { aiRoute } from "@/lib/ai/books/http";
import { planBook, planCeiling } from "@/lib/ai/books/jobs";
import { PlanRequest } from "@/lib/ai/books/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Create with AI, step 1 (word search, crossword): title, subtitle, intro, description and puzzle titles. */
export const POST = aiRoute({ single: () => false, op: "plan", schema: PlanRequest, ceiling: planCeiling, run: ({ models, spend, body, signal }) => planBook(models, spend, body, signal) });
