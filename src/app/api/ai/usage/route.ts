import { requirePaid } from "@/lib/auth/server";
import { aiConfigured } from "@/lib/ai/server";
import { imagesEnabled } from "@/lib/ai/books/images";
import { meter } from "@/lib/ai/books/meter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The member's AI credits for the meter in the UI. Credits only, never dollar amounts.
 * resetDate is the start of the next calendar month (UTC): the plan check doesn't give a billing date.
 */
export async function GET(request: Request) {
  const gate = await requirePaid(request);
  if (gate.denied) return gate.denied;
  const c = meter().summary(gate.user.sub, gate.user.trial === true).credits;
  return Response.json(
    {
      enabled: aiConfigured(),
      pictures: imagesEnabled() || process.env.BEDROCK_MOCK === "1",
      creditsLeft: c.left,
      monthlyCredits: c.monthly,
      resetDate: c.resetDate,
      singleRegeneratesLeft: c.singleRegeneratesLeft,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
