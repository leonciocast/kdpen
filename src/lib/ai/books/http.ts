/**
 * Shared server handler for Create-with-AI routes: paid gate, AI on/off, input check,
 * cost-meter hold and settle, and calm errors only (never raw AWS or stack text).
 */
import type { z } from "zod";
import { AiError } from "../bedrock";
import { aiBlocked, aiConfigured, isMock, markAiBlocked } from "../server";
import { requirePaid } from "@/lib/auth/server";
import type { BooktolUser } from "@/lib/auth/token";
import { denyMessage, meter, type CostMeter, type DenyReason } from "./meter";
import { mockModels } from "./mock";
import { bedrockModels, Spend, type Models } from "./router";

export const NO_STORE = { "Cache-Control": "private, no-store" };
export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(body, { status, headers: { ...NO_STORE, ...headers } });

export const NOT_ON = { error: "Create with AI isn't turned on yet.", code: "not-configured" } as const;

export const modelsFor = (): Models => (isMock() ? mockModels({ delayMs: Number(process.env.BEDROCK_MOCK_DELAY ?? 50) }) : bedrockModels());

export interface AiContext<T> {
  user: BooktolUser;
  body: T;
  models: Models;
  spend: Spend;
  signal: AbortSignal;
}

export interface AiRoute<S extends z.ZodType, R> {
  op: string;
  schema: S;
  /** Most this request can cost, in USD (the meter holds it up front). */
  ceiling: (models: Models, body: z.infer<S>) => number;
  images?: (body: z.infer<S>) => number;
  run: (ctx: AiContext<z.infer<S>>) => Promise<R>;
  /** Is this request a single item (one title, one picture)? Only those may be free single regenerates. */
  single: (body: z.infer<S>) => boolean;
  timeoutMs?: number;
  /** Test seams. */
  deps?: { meter?: () => CostMeter; models?: () => Models; gate?: typeof requirePaid; configured?: () => boolean };
}

const FAIL: Record<AiError["kind"], { status: number; error: string }> = {
  config: { status: 503, error: "Create with AI isn't available right now. Please try again later." },
  throttled: { status: 503, error: "The AI service is busy. Please try again in a minute." },
  timeout: { status: 504, error: "That took too long. Please try again." },
  "bad-output": { status: 502, error: "The AI answer didn't come out right. Please try again." },
  upstream: { status: 502, error: "The AI service couldn't answer right now. Please try again." },
};

export function aiRoute<S extends z.ZodType, R extends object>(def: AiRoute<S, R>) {
  return async function POST(request: Request): Promise<Response> {
    const gate = await (def.deps?.gate ?? requirePaid)(request);
    if (gate.denied) return gate.denied;
    if (!(def.deps?.configured ?? aiConfigured)() || aiBlocked()) return json(NOT_ON, 503);
    const raw = await request.json().catch(() => undefined);
    const parsed = def.schema.safeParse(raw);
    if (!parsed.success) return json({ error: "Some options are out of range. Please check them and try again.", code: "bad-request" }, 400);
    const body = parsed.data as z.infer<S> & { runId?: string; regenerate?: boolean };
    const models = (def.deps?.models ?? modelsFor)();
    const m = (def.deps?.meter ?? meter)();
    const deny = (d: { reason: DenyReason; resetsAt: string }) => {
      const retry = Math.max(60, Math.ceil((Date.parse(d.resetsAt) - Date.now()) / 1000));
      return json({ error: denyMessage(d.reason), code: `limit-${d.reason}`, resetsAt: d.resetsAt }, d.reason === "run" ? 409 : 429, { "Retry-After": String(d.reason === "busy" ? 30 : retry) });
    };
    // Credits first (whichever limit hits first blocks), then the cost cap below.
    const regen = body.regenerate === true;
    let runId: string | undefined;
    if (regen) {
      if (!def.single(body)) return json({ error: "Regenerate one item at a time, or start a new run to regenerate everything.", code: "bad-request" }, 400);
      const ok = m.canRegenerate(gate.user.sub);
      if (!ok.ok) return deny(ok);
    } else {
      runId = body.runId;
      if (!runId) {
        const opened = m.openRun(gate.user.sub);
        if (!opened.ok) return deny(opened);
        runId = opened.runId;
      }
      const step = m.useRun(gate.user.sub, runId);
      if (!step.ok) return deny(step);
    }
    const ceiling = def.ceiling(models, body);
    const images = def.images?.(body) ?? 0;
    const res = m.reserve(gate.user.sub, { usd: ceiling, images, op: def.op, trial: gate.user.trial === true });
    if (!res.ok) return deny(res);
    const spend = new Spend();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(def.timeoutMs ?? 240_000)].filter(Boolean) as AbortSignal[]);
    let imagesUsed = 0;
    let extraUsd = 0;
    try {
      const out = (await def.run({ user: gate.user, body, models, spend, signal })) as R & { imagesUsed?: number; imageUsd?: number };
      const { imagesUsed: img = 0, imageUsd = 0, ...rest } = out;
      imagesUsed = img;
      extraUsd = imageUsd;
      settle();
      if (regen) m.regenerated(gate.user.sub, def.op);
      else if (runId) m.runSucceeded(gate.user.sub, runId, def.op);
      const after = m.summary(gate.user.sub, gate.user.trial === true).credits;
      return json({ ...rest, ...(runId ? { runId } : {}), credits: { creditsLeft: after.left, monthlyCredits: after.monthly, resetDate: after.resetDate, singleRegeneratesLeft: after.singleRegeneratesLeft } });
    } catch (e) {
      settle();
      if (e instanceof AiError) {
        const f = FAIL[e.kind] ?? FAIL.upstream;
        // AWS said no (access, policy, model or region): pause for everyone rather than fail each member.
        if (e.kind === "config" && !def.images) markAiBlocked(`${def.op}: ${e.message}`);
        console.warn(`[ai-books] ${def.op} ${e.kind}: ${e.message.slice(0, 200)}`);
        return json({ error: e.kind === "bad-output" && /shorten|theme/i.test(e.message) ? e.message : f.error, code: `ai-${e.kind}` }, f.status);
      }
      console.error(`[ai-books] ${def.op} failed:`, (e as Error)?.name, String((e as Error)?.message ?? "").slice(0, 200));
      return json({ error: FAIL.upstream.error, code: "ai-upstream" }, 502);
    }
    function settle() {
      const model = [...spend.models].join(",");
      res.ok && res.hold.settle({ usd: spend.usd + extraUsd, images: imagesUsed, inputTokens: spend.inputTokens, outputTokens: spend.outputTokens, model });
      console.log(`[ai-books] ${def.op} calls=${spend.calls} in=${spend.inputTokens} out=${spend.outputTokens} img=${imagesUsed} ~$${(spend.usd + extraUsd).toFixed(4)} (hold $${ceiling.toFixed(4)}) model=${model}${isMock() ? " (mock)" : ""}`);
    }
  };
}
