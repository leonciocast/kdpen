/**
 * Server side of AI cases: is it configured, a small in-memory job store (polling),
 * cost-meter helpers, and token/cost logging. Server-only.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { AiError, bedrockLlm, costOf, DEFAULT_MODEL, type Llm } from "./bedrock";
import { generateAiBook, type AiBook, type AiProgress, type AiStats } from "./generate";
import { mockLlm } from "./mock";
import type { GenerateRequest } from "./schema";
import type { Hold } from "./books/meter";

export const isMock = () => process.env.BEDROCK_MOCK === "1";

/** True when credentials for the standard AWS chain look present (never reads or returns them). */
export function aiConfigured(): boolean {
  if (isMock()) return true; // the local mock never calls AWS
  // Off unless explicitly turned on: BEDROCK_DISABLED defaults to "1"; set it to "0" to allow real Bedrock.
  if ((process.env.BEDROCK_DISABLED ?? "1").trim() !== "0") return false;
  const e = process.env;
  if (e.AWS_ACCESS_KEY_ID && e.AWS_SECRET_ACCESS_KEY) return true;
  // On EC2 the SDK finds the instance role by itself, but nothing in the environment says so: opt in.
  if ((e.BEDROCK_USE_INSTANCE_ROLE ?? "").trim() === "1") return true;
  if (e.AWS_BEARER_TOKEN_BEDROCK || e.AWS_PROFILE || e.AWS_WEB_IDENTITY_TOKEN_FILE || e.AWS_CONTAINER_CREDENTIALS_RELATIVE_URI || e.AWS_CONTAINER_CREDENTIALS_FULL_URI) return true;
  try {
    return fs.existsSync(path.join(os.homedir(), ".aws", "credentials"));
  } catch {
    return false;
  }
}
// ---------------------------------------------------------------- fail safe
// If AWS refuses Bedrock (no model access, a policy missing, a model not in the region), every member would
// hit the same wall. One refusal pauses Create with AI for a few minutes: the usage endpoint reports it off
// (the UI hides the card) and the routes answer "not on" without calling AWS. Nothing is charged.
const latch = globalThis as unknown as { __aiBlockedUntil?: number };
export function markAiBlocked(why: string) {
  const min = Number(process.env.AI_BLOCK_MINUTES ?? 10);
  latch.__aiBlockedUntil = Date.now() + (Number.isFinite(min) && min > 0 ? min : 10) * 60_000;
  console.warn(`[ai-books] Bedrock refused (${why.slice(0, 120)}); Create with AI paused until ${new Date(latch.__aiBlockedUntil).toISOString()}`);
}
export const aiBlocked = () => (latch.__aiBlockedUntil ?? 0) > Date.now();
export const clearAiBlock = () => void (latch.__aiBlockedUntil = 0);
/** Configured and not paused by a recent AWS refusal. */
export const aiAvailable = () => aiConfigured() && !aiBlocked();

export const modelId = () => process.env.BEDROCK_MODEL_ID ?? DEFAULT_MODEL;

export function llmFor(req: GenerateRequest): Llm {
  return isMock() ? mockLlm(req, { delayMs: Number(process.env.BEDROCK_MOCK_DELAY ?? 150) }) : bedrockLlm();
}

export function log(id: string, label: string, u: { inputTokens: number; outputTokens: number }, ms: number) {
  console.log(`[ai-cases] ${id} ${label} in=${u.inputTokens} out=${u.outputTokens} ~$${costOf(u).toFixed(4)} ${(ms / 1000).toFixed(1)}s${isMock() ? " (mock)" : ""}`);
}

// ---------------------------------------------------------------- cost meter
// The old per-IP rate limit is replaced by the per-member cost meter (books/meter.ts): every AI request
// holds its worst-case cost against the member's daily and monthly caps and settles the real cost after.

/** Most a mystery book can cost: generous token budget per case at the mystery model's price. */
export function mysteryCeilingUsd(caseCount: number): number {
  return costOf({ inputTokens: 15_000 + caseCount * 600, outputTokens: 2_500 + caseCount * 1_500 });
}
/** Most a single "Regenerate this case" can cost (up to 3 tries). */
export const caseCeilingUsd = () => costOf({ inputTokens: 3 * 6_000, outputTokens: 3 * 6_000 });

/** Wrap a model so every call's tokens are counted (for settling the meter even when a job fails). */
export function counted(llm: Llm, onUsage: (u: { inputTokens: number; outputTokens: number }) => void): Llm {
  return async (r, signal) => {
    const out = await llm(r, signal);
    onUsage(out.usage);
    return out;
  };
}

// ---------------------------------------------------------------- jobs
export interface Job {
  stats?: AiStats;
  id: string;
  ip: string;
  status: "running" | "done" | "failed" | "cancelled";
  progress: AiProgress;
  result?: AiBook;
  error?: string;
  started: number;
  ctl: AbortController;
}
const g = globalThis as unknown as { __aiJobs?: Map<string, Job> };
const jobs = (g.__aiJobs ??= new Map());
const JOB_TIMEOUT_MS = Number(process.env.AI_JOB_TIMEOUT_MS ?? 20 * 60 * 1000);

export function startJob(req: GenerateRequest, ip: string, hold?: Hold, onSuccess?: () => void): Job | string {
  const running = [...jobs.values()].filter((j) => j.ip === ip && j.status === "running").length;
  if (running >= 2) {
    hold?.settle({ usd: 0 });
    return "Two books are already being written. Please wait for one to finish.";
  }
  // Forget old jobs (an hour is plenty to pick up a result).
  for (const [k, j] of jobs) if (Date.now() - j.started > 60 * 60 * 1000) jobs.delete(k);
  const id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  const ctl = new AbortController();
  const job: Job = { id, ip, status: "running", progress: { phase: "outline", done: 0, total: req.caseCount, message: "Starting…" }, started: Date.now(), ctl };
  jobs.set(id, job);
  const timer = setTimeout(() => ctl.abort(), JOB_TIMEOUT_MS);
  const used = { inputTokens: 0, outputTokens: 0 };
  const llm = counted(llmFor(req), (u) => {
    used.inputTokens += u.inputTokens;
    used.outputTokens += u.outputTokens;
  });
  generateAiBook(req, llm, { signal: ctl.signal, concurrency: Number(process.env.AI_CONCURRENCY ?? 6), onProgress: (p) => (job.progress = p), onCall: (label, r) => log(id, label, r.usage, r.ms) })
    .then((res) => {
      job.result = res;
      job.stats = { ...res.usage, costUsd: Number(costOf(res.usage).toFixed(4)), calls: res.calls, ms: res.ms, model: modelId() + (isMock() ? " (mock)" : "") };
      job.status = "done";
      onSuccess?.();
      console.log(`[ai-cases] ${id} book ${req.caseCount} cases: ${res.book.cases.length} kept, ${res.calls} calls, in=${res.usage.inputTokens} out=${res.usage.outputTokens} ~$${costOf(res.usage).toFixed(3)} ${(res.ms / 1000).toFixed(0)}s model=${modelId()}${isMock() ? " (mock)" : ""}`);
    })
    .catch((e) => {
      job.status = ctl.signal.aborted && job.status === "cancelled" ? "cancelled" : "failed";
      job.error = e instanceof AiError ? e.message : "The AI service couldn't write the cases right now. Please try again.";
      if (!(e instanceof AiError)) console.error(`[ai-cases] ${id} failed:`, (e as Error)?.message);
      else console.warn(`[ai-cases] ${id} ${e.kind}: ${e.message}`);
    })
    .finally(() => {
      clearTimeout(timer);
      hold?.settle({ usd: costOf(used), ...used, model: modelId() });
    });
  return job;
}
/** A job is only visible to the Booktol account that started it. */
export const getJob = (id: string, owner: string) => {
  const j = jobs.get(id);
  return j && j.ip === owner ? j : undefined;
};
export function cancelJob(id: string, owner: string): boolean {
  const j = getJob(id, owner);
  if (!j || j.status !== "running") return false;
  j.status = "cancelled";
  j.ctl.abort();
  return true;
}
