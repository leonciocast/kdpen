import { requirePaid } from "@/lib/auth/server";
import { allowCheck, checkEnabled, checkTheme, cleanTheme, unavailable } from "@/lib/ai/opportunities/check";
import { isOppTool } from "@/lib/ai/opportunities/themes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Draft (OPPORTUNITIES_CHECK_ENABLED=1): GET /api/ai/opportunities/check?type=word-search&theme=Cats.
 * Paid members only, no AI, no credits, 30 checks an hour per member. Never an error page:
 * anything unexpected answers { status: "unavailable" }.
 */
export async function GET(request: Request) {
  const gate = await requirePaid(request);
  if (gate.denied) return gate.denied;
  const p = new URL(request.url).searchParams;
  const type = p.get("type");
  const theme = cleanTheme(p.get("theme") ?? "");
  if (!checkEnabled() || !isOppTool(type) || !theme) return Response.json(unavailable(theme ?? ""));
  if (!allowCheck(gate.user.sub)) return Response.json({ ...unavailable(theme), limited: true });
  return Response.json(await checkTheme(type, theme), { headers: { "Cache-Control": "private, max-age=600" } });
}
