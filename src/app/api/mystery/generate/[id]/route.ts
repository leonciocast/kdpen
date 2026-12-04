import { cancelJob, getJob } from "@/lib/ai/server";
import { requirePaid } from "@/lib/auth/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requirePaid(req);
  if (gate.denied) return gate.denied;
  const job = getJob((await ctx.params).id, gate.user.sub);
  if (!job) return Response.json({ error: "This job has expired. Please generate again." }, { status: 404 });
  const { status, progress, error, result, stats } = job;
  return Response.json(
    { status, progress, error, stats, result: result ? { book: result.book, outline: result.outline, caseNotes: result.caseNotes, indexes: result.indexes, notes: result.notes } : undefined },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requirePaid(req);
  if (gate.denied) return gate.denied;
  return Response.json({ cancelled: cancelJob((await ctx.params).id, gate.user.sub) });
}
