import { z } from "zod";
import { AiError } from "@/lib/ai/bedrock";
import { regenerateCase } from "@/lib/ai/generate";
import { AiOutline, GenerateRequest } from "@/lib/ai/schema";
import { aiConfigured, caseCeilingUsd, counted, llmFor, log, modelId } from "@/lib/ai/server";
import { costOf } from "@/lib/ai/bedrock";
import { denyMessage, meter } from "@/lib/ai/books/meter";
import { requirePaid } from "@/lib/auth/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const Body = z.object({ options: GenerateRequest, outline: AiOutline, index: z.number().int().min(1), avoid: z.object({ title: z.string().max(80).optional(), words: z.array(z.string().max(30)).max(20).optional() }).default({}) });

/** Write one case again (same outline and cast). */
export async function POST(request: Request) {
  const gate = await requirePaid(request);
  if (gate.denied) return gate.denied;
  if (!aiConfigured()) return Response.json({ error: "AI cases need AWS setup on the server.", code: "not-configured" }, { status: 503 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Some options are out of range." }, { status: 400 });
  const { options, outline, index, avoid } = parsed.data;
  if (index > outline.cases.length) return Response.json({ error: "No such case." }, { status: 400 });
  // A single-case rewrite is a free single regenerate (50 a month).
  const regen = meter().canRegenerate(gate.user.sub);
  if (!regen.ok) return Response.json({ error: denyMessage(regen.reason), code: `limit-${regen.reason}`, resetsAt: regen.resetsAt }, { status: 429 });
  const res = meter().reserve(gate.user.sub, { usd: caseCeilingUsd(), op: "mystery-case", trial: gate.user.trial === true });
  if (!res.ok) return Response.json({ error: denyMessage(res.reason), code: `limit-${res.reason}`, resetsAt: res.resetsAt }, { status: 429 });
  const used = { inputTokens: 0, outputTokens: 0 };
  const llm = counted(llmFor(options), (u) => {
    used.inputTokens += u.inputTokens;
    used.outputTokens += u.outputTokens;
  });
  const t0 = Date.now();
  try {
    const out = await regenerateCase(options, outline, index, avoid, llm, AbortSignal.timeout(240000));
    log("case", `regenerate #${index}`, out.usage, Date.now() - t0);
    meter().regenerated(gate.user.sub, "mystery-case");
    return Response.json({ spec: out.spec, notes: out.notes });
  } catch (e) {
    return Response.json({ error: e instanceof AiError ? e.message : "This case couldn't be rewritten right now." }, { status: 502 });
  } finally {
    res.hold.settle({ usd: costOf(used), ...used, model: modelId() });
  }
}
