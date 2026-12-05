import { GenerateRequest } from "@/lib/ai/schema";
import { aiConfigured, mysteryCeilingUsd, startJob } from "@/lib/ai/server";
import { denyMessage, meter } from "@/lib/ai/books/meter";
import { requirePaid } from "@/lib/auth/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Start writing a book; poll GET /api/mystery/generate/{id} for progress and the result. */
export async function POST(request: Request) {
  const gate = await requirePaid(request);
  if (gate.denied) return gate.denied;
  if (!aiConfigured()) return Response.json({ error: "AI cases need AWS setup on the server.", code: "not-configured" }, { status: 503 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Send the options as JSON." }, { status: 400 });
  }
  const parsed = GenerateRequest.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Some options are out of range.", details: parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`) }, { status: 400 });
  // Limits are per Booktol member: the cost meter holds this book's worst-case cost against the caps.
  const owner = gate.user.sub;
  // One book = one credit, charged only if the book is written (failed runs never charge).
  const run = meter().openRun(owner);
  if (!run.ok) return Response.json({ error: denyMessage(run.reason), code: `limit-${run.reason}`, resetsAt: run.resetsAt }, { status: 429 });
  const step = meter().useRun(owner, run.runId);
  if (!step.ok) return Response.json({ error: denyMessage(step.reason), code: `limit-${step.reason}`, resetsAt: step.resetsAt }, { status: 429 });
  const res = meter().reserve(owner, { usd: mysteryCeilingUsd(parsed.data.caseCount), op: "mystery-book", trial: gate.user.trial === true });
  if (!res.ok) return Response.json({ error: denyMessage(res.reason), code: `limit-${res.reason}`, resetsAt: res.resetsAt }, { status: 429 });
  const job = startJob(parsed.data, owner, res.hold, () => meter().runSucceeded(owner, run.runId, "mystery-book"));
  if (typeof job === "string") return Response.json({ error: job }, { status: 429 });
  return Response.json({ id: job.id }, { status: 202 });
}
