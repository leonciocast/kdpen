import { aiRoute } from "@/lib/ai/books/http";
import { imagePrompt, imagesEnabled, imagesFor } from "@/lib/ai/books/images";
import { imagePrice } from "@/lib/ai/books/pricing";
import { borrowedName } from "@/lib/ai/books/sanitize";
import { ImageApiRequest } from "@/lib/ai/books/schemas";
import { AiError } from "@/lib/ai/bedrock";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * One picture (coloring page or cover art). Off unless AI_IMAGES_ENABLED=1 and BEDROCK_DISABLED=0;
 * until then it answers 503 "not turned on" and never calls AWS.
 */
const route = aiRoute({
  op: "image",
  single: () => true,
  schema: ImageApiRequest,
  ceiling: (_m, b) => imagePrice(b.kind),
  images: () => 1,
  timeoutMs: 120_000,
  run: async ({ body, signal }) => {
    if (borrowedName(body.subject)) throw new AiError("Please describe the picture without brand or character names.", "bad-output");
    const p = imagePrompt(body.kind, body.subject, body.audience);
    const img = await imagesFor().generate({ kind: body.kind, prompt: p.prompt, negativePrompt: p.negativePrompt, aspect: p.aspect, seed: body.seed }, signal);
    return { image: img.pngBase64 ? `data:image/png;base64,${img.pngBase64}` : "", stub: img.stub, imagesUsed: 1, imageUsd: img.costUsd };
  },
});

export async function POST(request: Request): Promise<Response> {
  if (!imagesEnabled() && process.env.BEDROCK_MOCK !== "1") {
    const { requirePaid } = await import("@/lib/auth/server");
    const gate = await requirePaid(request);
    if (gate.denied) return gate.denied;
    return Response.json({ error: "AI pictures aren't turned on yet.", code: "not-configured" }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
  return route(request);
}
