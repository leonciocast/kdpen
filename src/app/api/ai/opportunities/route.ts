import { requirePaid } from "@/lib/auth/server";
import { opportunitiesFor, pickChips } from "@/lib/ai/opportunities/feed";
import { isOppTool } from "@/lib/ai/opportunities/themes";
import { checkEnabled } from "@/lib/ai/opportunities/check";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Trending on Amazon chips for the Create with AI prompt: GET /api/ai/opportunities?type=word-search|crossword|sudoku.
 * Paid members only, like every AI route. Uses no AI and no credits. Never an error page: anything
 * unexpected (unknown type, bad or stale data) answers with the evergreen chips.
 */
export async function GET(request: Request) {
  const gate = await requirePaid(request);
  if (gate.denied) return gate.denied;
  const type = new URL(request.url).searchParams.get("type");
  let body;
  try {
    body = isOppTool(type) ? await opportunitiesFor(type) : pickChips(null, "word-search");
  } catch {
    body = pickChips(null, "word-search");
  }
  return Response.json({ ...body, check: checkEnabled() }, { headers: { "Cache-Control": "private, max-age=3600" } });
}
