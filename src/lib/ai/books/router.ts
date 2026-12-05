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
        l = bedrockLlm({ modelId: m, region: env.AI_TEXT_REGION?.trim() || env.AWS_REGION || DEFAULT_TEXT_REGION, retries: 3, timeoutMs: 120_000 });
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
  signal?: AbortSignal;
}

const issues = (e: z.ZodError) =>
  e.issues
    .slice(0, 6)
    .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
    .join("; ");

/** Most a single ask can cost (every attempt using its full output budget). Used for the meter's hold. */
export function askCeilingUsd(models: Models, job: Job, promptChars: number, maxTokens: number, reasks = 2): number {
  const p = tokenPrice(models.id(job));
  const attempts = reasks + 1;
  const inTok = approxTokens("x".repeat(Math.min(promptChars, MAX_PROMPT_CHARS))) + 1500; // system prompt, schema, feedback
  return (attempts * (inTok * p.input + maxTokens * p.output)) / 1e6;
}

/** Ask for JSON through a tool, validate it, re-ask with the problems. Throws AiError("bad-output") when it never fits. */
export async function askJson<T>(models: Models, spend: Spend, o: AskOptions<T>): Promise<{ value: T; problems: string[] }> {
  if (o.prompt.length > MAX_PROMPT_CHARS) throw new AiError("That request is too long. Please shorten it.", "bad-output");
  const llm = models.llm(o.job);
  const model = models.id(o.job);
  const reasks = o.reasks ?? 2;
  let feedback = "";
  let last: string[] = [];
  let lastValue: T | undefined;
  for (let attempt = 0; attempt <= reasks; attempt++) {
    const req: ToolRequest = { system: o.system, prompt: o.prompt + feedback, tool: { ...o.tool, schema: toolSchema(o.schema) }, maxTokens: o.maxTokens };
    const out = await llm(req, o.signal);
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
