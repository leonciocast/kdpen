import { aiConfigured, isMock, modelId } from "@/lib/ai/server";
import { requirePaid } from "@/lib/auth/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Whether AI cases can run here (no secrets in the answer). */
export async function GET(request: Request) {
  const gate = await requirePaid(request);
  if (gate.denied) return gate.denied;
  return Response.json({ configured: aiConfigured(), mock: isMock(), model: modelId() }, { headers: { "Cache-Control": "no-store" } });
}
