/**
 * Model routing for "Create with AI" (server-only): "text" jobs go to Claude Haiku 5.5,
 * "check" jobs (crossword clue/answer checks, journals later) go to Claude Sonnet 5.5.
 * Same Converse + JSON tool schema wrapper as the mystery maker (bedrock.ts), plus zod
 * validation and a re-ask with the exact problems when the answer doesn't fit.
 */
import type { z } from "zod";
import { AiError, bedrockLlm, type Llm, type ToolRequest } from "../bedrock";
import { toolSchema } from "../schema";
import { approxTokens, checkModel, costOfTokens, DEFAULT_TEXT_REGION, MAX_PROMPT_CHARS, textModel, tokenPrice, type Usage } from "./pricing";

export type Job = "text" | "check";

/** What a generator needs: a model per job. Tests and BEDROCK_MOCK pass their own. */
export interface Models {
  llm(job: Job): Llm;
  id(job: Job): string;
}

const clients = new Map<string, Llm>();
export function bedrockModels(env: NodeJS.ProcessEnv = process.env): Models {
  const id = (job: Job) => (job === "check" ? checkModel(env) : textModel(env));
  return {
    id,
    llm(job) {
      const m = id(job);
      let l = clients.get(m);
      if (!l) {
        l = bedrockLlm({ modelId: m, region: env.AI_TEXT_REGION?.trim() || env.AWS_REGION || DEFAULT_TEXT_REGION, retries: 3, timeoutMs: 120_000, retryBadOutput: false });
        clients.set(m, l);
      }
      return l;
    },
  };
}

/** Running totals for one request, across every call and model. */
export class Spend {
  inputTokens = 0;
  outputTokens = 0;
  usd = 0;
  calls = 0;
  readonly models = new Set<string>();
  add(model: string, u: Usage) {
    this.inputTokens += u.inputTokens;
    this.outputTokens += u.outputTokens;
    this.usd += costOfTokens(model, u);
    this.calls++;
    this.models.add(model);
  }
}

export interface AskOptions<T> {
  job: Job;
  system: string;
  prompt: string;
  tool: { name: string; description: string };
  schema: z.ZodType<T>;
  maxTokens: number;
  /** Extra code checks after the schema passes; return problems to re-ask with. */
  check?: (value: T) => string[];
  /** Re-asks after the first try (default 2). */
  reasks?: number;
  /** How much bigger each attempt's output budget may grow after a cut-off reply (default GROWTH). */
  growth?: readonly number[];
  signal?: AbortSignal;
}

const issues = (e: z.ZodError) =>
  e.issues
    .slice(0, 6)
    .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
    .join("; ");

/** Most output tokens one reply may use: a cut-off reply is asked again with a bigger budget, up to this. */
export const MAX_OUTPUT_TOKENS = 32_000;
/** The output budget of each attempt: x3, then x8 after cut-off replies (thinking can be long), capped. */
export const GROWTH: readonly number[] = [1, 3, 8];
export const attemptBudgets = (maxTokens: number, reasks = 2, growth: readonly number[] = GROWTH) =>
  Array.from({ length: reasks + 1 }, (_, i) => Math.min(MAX_OUTPUT_TOKENS, Math.ceil(maxTokens * growth[Math.min(i, growth.length - 1)])));

/** Most a single ask can cost (every attempt cut off at its full, growing output budget). Used for the meter's hold. */
export function askCeilingUsd(models: Models, job: Job, promptChars: number, maxTokens: number, reasks = 2, growth: readonly number[] = GROWTH): number {
  const p = tokenPrice(models.id(job));
  const inTok = approxTokens("x".repeat(Math.min(promptChars, MAX_PROMPT_CHARS))) + 1500; // system prompt, schema, feedback
  return attemptBudgets(maxTokens, reasks, growth).reduce((usd, out) => usd + (inTok * p.input + out * p.output) / 1e6, 0);
}

/**
 * Ask for JSON through a tool, validate it, re-ask with the problems. A reply that was cut off is asked
 * again with a bigger output budget (x3, then x8); a reply with no tool call (a refusal or chat text) is asked again
 * with plain feedback. Throws AiError("bad-output") only when no attempt ever fits the schema.
 */
export async function askJson<T>(models: Models, spend: Spend, o: AskOptions<T>): Promise<{ value: T; problems: string[] }> {
  if (o.prompt.length > MAX_PROMPT_CHARS) throw new AiError("That request is too long. Please shorten it.", "bad-output");
  const llm = models.llm(o.job);
  const model = models.id(o.job);
  const reasks = o.reasks ?? 2;
  const budgets = attemptBudgets(o.maxTokens, reasks, o.growth);
  let feedback = "";
  let last: string[] = [];
  let lastValue: T | undefined;
  let grow = 0;
  for (let attempt = 0; attempt <= reasks; attempt++) {
    const req: ToolRequest = { system: o.system, prompt: o.prompt + feedback, tool: { ...o.tool, schema: toolSchema(o.schema) }, maxTokens: budgets[grow] };
    let out: Awaited<ReturnType<Llm>>;
    try {
      out = await llm(req, o.signal);
    } catch (e) {
      if (!(e instanceof AiError) || e.kind !== "bad-output" || o.signal?.aborted) throw e;
      if (e.usage) spend.add(model, e.usage);
      last = [e.message];
      if (e.detail === "cut-off") {
        grow = Math.min(grow + 1, budgets.length - 1);
        feedback = `\n\nYour previous answer was cut off because it ran too long. Think briefly, keep every field short, and answer again, in full, by calling the ${o.tool.name} tool.`;
      } else {
        feedback = `\n\nYour previous reply did not call the ${o.tool.name} tool. This is ordinary, family-friendly content for a printed activity book. Answer by calling the ${o.tool.name} tool with JSON only.`;
      }
      continue;
    }
    spend.add(model, out.usage);
    const parsed = o.schema.safeParse(out.input);
    if (!parsed.success) {
      last = [`schema: ${issues(parsed.error)}`];
      feedback = `\n\nYour previous answer didn't match the schema (${issues(parsed.error)}). Answer again, in full, by calling the ${o.tool.name} tool.`;
      continue;
    }
    lastValue = parsed.data;
    const problems = o.check ? o.check(parsed.data) : [];
    if (!problems.length) return { value: parsed.data, problems: [] };
    last = problems;
    feedback = `\n\nYour previous answer had these problems:\n- ${problems.slice(0, 20).join("\n- ")}\nAnswer again, in full, fixing them, by calling the ${o.tool.name} tool.`;
  }
  // Schema-valid but still imperfect: let the caller keep what passed its own checks.
  if (lastValue !== undefined) return { value: lastValue, problems: last };
  throw new AiError("The AI answer didn't come out right. Please try again.", "bad-output");
}
