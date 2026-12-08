/**
 * Per-member AI cost meter with hard caps (server-only).
 *
 * Store: an append-only JSON Lines ledger, one file per UTC month, under AI_USAGE_DIR
 * (production: /var/www/puzzles-web/shared/ai-usage, which survives releases and rollbacks).
 * Why not SQLite: the host runs Node 20.20.2, which has no built-in `node:sqlite` (Node 22.5+), and a
 * native addon (better-sqlite3) would have to compile or download a binary during the server-side
 * `npm ci` of every deploy. puzzles-web is one `next start` process on one EC2 host, so an in-process
 * total backed by an fsync'd append-only file is just as durable here, needs no dependency, and is easy
 * to audit (`cat`, `jq`). The `UsageLedger` interface keeps a later move to SQLite/DynamoDB small.
 *
 * Flow per request: `reserve()` writes a "hold" for the most a request can cost (its token and image
 * ceiling) and refuses it if that would pass a cap; `settle()` writes the real cost from Bedrock's token
 * usage. A hold that was never settled (crash, restart) keeps counting at its full amount, so a crash can
 * only over-count, never let a member past the cap.
 */
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface MeterLimits {
  monthlyUsd: number;
  trialMonthlyUsd: number;
  dailyUsd: number;
  dailyRequests: number;
  dailyImages: number;
  trialMonthlyImages: number;
  concurrent: number;
  /** Credits per member per period (one full AI run = 1 credit). */
  monthlyCredits: number;
  /** Free single-item regenerates per period. */
  singleRegenerates: number;
  /** Most AI calls one run may make (a 200-puzzle word search is 1 plan + 10 batches). */
  runSteps: number;
  /** How long a run stays open for its remaining batches. */
  runHours: number;
}

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return v != null && v.trim() !== "" && Number.isFinite(n) && n >= 0 ? n : d;
};

/** Approved Dec 5, 2026: $4 hard cap per member per month. The rest are sensible defaults, tunable by env. */
export function limitsFromEnv(env: NodeJS.ProcessEnv = process.env): MeterLimits {
  return {
    monthlyUsd: Math.min(num(env.AI_MEMBER_MONTHLY_USD, 4), 4),
    trialMonthlyUsd: Math.min(num(env.AI_TRIAL_MONTHLY_USD, 1), 4),
    dailyUsd: num(env.AI_MEMBER_DAILY_USD, 1.5),
    dailyRequests: num(env.AI_MEMBER_DAILY_REQUESTS, 150),
    dailyImages: num(env.AI_MEMBER_DAILY_IMAGES, 40),
    trialMonthlyImages: num(env.AI_TRIAL_MONTHLY_IMAGES, 10),
    concurrent: Math.max(1, num(env.AI_MEMBER_CONCURRENT, 2)),
    monthlyCredits: num(env.AI_MONTHLY_CREDITS, 40),
    singleRegenerates: num(env.AI_SINGLE_REGENERATES, 50),
    runSteps: Math.max(1, num(env.AI_RUN_STEPS, 40)),
    runHours: Math.max(1, num(env.AI_RUN_HOURS, 24)),
  };
}

export function usageDir(env: NodeJS.ProcessEnv = process.env): string {
  if (env.AI_USAGE_DIR?.trim()) return env.AI_USAGE_DIR.trim();
  if (env.NODE_ENV === "production" && fs.existsSync("/var/www/puzzles-web")) {
    return "/var/www/puzzles-web/shared/ai-usage";
  }
  return path.join(os.tmpdir(), "kdpen-ai-usage");
}

/** Members are stored by a hash of their Booktol id (Cognito `sub`), never the raw id or email. */
export const memberKey = (sub: string) => createHash("sha256").update(`booktol-member:${sub}`).digest("base64url").slice(0, 32);

export type LedgerEvent =
  | { v: 1; t: number; k: "hold"; id: string; m: string; usd: number; img: number; op: string }
  | { v: 1; t: number; k: "settle"; id: string; m: string; usd: number; img: number; op: string; tin?: number; tout?: number; model?: string }
  /** One credit charged for run `id` (written once, when the run's first AI call succeeds). */
  | { v: 1; t: number; k: "credit"; id: string; m: string; usd: 0; op: string }
  /** One free single-item regenerate used. */
  | { v: 1; t: number; k: "regen"; id: string; m: string; usd: 0; op: string };

export interface UsageLedger {
  append(e: LedgerEvent): void;
  /** Every event of the UTC month that `t` falls in. */
  month(t: number): LedgerEvent[];
}

const monthKey = (t: number) => new Date(t).toISOString().slice(0, 7);
const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10);

/** fsync'd append-only JSONL files, one per UTC month. A torn last line (power loss) is skipped on read. */
export class FileLedger implements UsageLedger {
  constructor(readonly dir: string) {}
  private file(t: number) {
    return path.join(this.dir, `usage-${monthKey(t)}.jsonl`);
  }
  append(e: LedgerEvent) {
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o750 });
    const fd = fs.openSync(this.file(e.t), "a", 0o640);
    try {
      fs.writeSync(fd, JSON.stringify(e) + "\n");
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
  }
  month(t: number): LedgerEvent[] {
    let text = "";
    try {
      text = fs.readFileSync(this.file(t), "utf8");
    } catch {
      return [];
    }
    const out: LedgerEvent[] = [];
    for (const line of text.split("\n")) {
      if (!line.trim()) continue;
      try {
        const e = JSON.parse(line) as LedgerEvent;
        if (e && e.v === 1 && ["hold", "settle", "credit", "regen"].includes(e.k) && typeof e.id === "string" && typeof e.m === "string" && Number.isFinite(e.usd)) out.push(e);
      } catch {
        /* torn or foreign line: ignore */
      }
    }
    return out;
  }
}

export class MemoryLedger implements UsageLedger {
  events: LedgerEvent[] = [];
  append(e: LedgerEvent) {
    this.events.push(e);
  }
  month(t: number) {
    return this.events.filter((e) => monthKey(e.t) === monthKey(t));
  }
}

interface Totals {
  usd: number;
  img: number;
  requests: number;
}
interface MemberState {
  month: Totals;
  days: Map<string, Totals>;
  /** Open holds: id -> amount (counted until settled). */
  open: Map<string, { usd: number; img: number; day: string }>;
  running: number;
  credits: number;
  regens: number;
  /** Runs this period: id -> when it opened, whether its credit is charged, AI calls so far. */
  runs: Map<string, { t: number; charged: boolean; steps: number }>;
}

export type DenyReason = "month" | "day" | "images" | "busy" | "requests" | "credits" | "regenerates" | "run";
export interface Hold {
  id: string;
  /** Record the real cost. Safe to call once; later calls are ignored. */
  settle(actual: { usd: number; images?: number; inputTokens?: number; outputTokens?: number; model?: string }): void;
}
export type Reservation = { ok: true; hold: Hold } | { ok: false; reason: DenyReason; resetsAt: string };

export interface UsageSummary {
  trial: boolean;
  credits: { left: number; monthly: number; used: number; singleRegeneratesLeft: number; singleRegenerates: number; resetDate: string; period: "calendar-month" };
  month: { usedUsd: number; capUsd: number; remainingUsd: number; percentUsed: number; resetsAt: string };
  day: { usedUsd: number; capUsd: number; requests: number; requestCap: number; resetsAt: string };
  images: { today: number; dailyCap: number; thisMonth: number; monthlyCap: number | null };
}

/** Below this much of the cost cap left, a new run can't fit (an average run costs a few cents). */
export const MIN_RUN_USD = 0.05;
const round = (n: number) => Math.round(n * 1e6) / 1e6;
const zero = (): Totals => ({ usd: 0, img: 0, requests: 0 });

export class CostMeter {
  private loadedMonth = "";
  private members = new Map<string, MemberState>();
  private monthImages = new Map<string, number>();

  constructor(
    readonly ledger: UsageLedger,
    readonly limits: MeterLimits = limitsFromEnv(),
    readonly now: () => number = Date.now,
  ) {}

  /** Rebuild the month's totals from the ledger the first time a month is touched (startup, month change). */
  private sync() {
    const t = this.now();
    const mk = monthKey(t);
    if (mk === this.loadedMonth) return;
    this.members.clear();
    this.monthImages.clear();
    const holds = new Map<string, LedgerEvent>();
    const settled = new Set<string>();
    const events = this.ledger.month(t);
    for (const e of events) if (e.k === "settle") settled.add(e.id);
    for (const e of events) {
      const s = this.state(e.m);
      if (e.k === "credit") {
        s.credits++;
        s.runs.set(e.id, { t: e.t, charged: true, steps: 0 });
        continue;
      }
      if (e.k === "regen") {
        s.regens++;
        continue;
      }
      const d = dayKey(e.t);
      const day = s.days.get(d) ?? zero();
      s.days.set(d, day);
      if (e.k === "hold") {
        holds.set(e.id, e);
        day.requests++;
        if (!settled.has(e.id)) {
          // Never settled (crash or restart mid-request): keep counting the full hold.
          s.month.usd += e.usd;
          s.month.img += e.img;
          day.usd += e.usd;
          day.img += e.img;
        }
      } else {
        const h = holds.get(e.id);
        const hd = h ? dayKey(h.t) : d;
        const hday = s.days.get(hd) ?? zero();
        s.days.set(hd, hday);
        s.month.usd += e.usd;
        s.month.img += e.img;
        hday.usd += e.usd;
        hday.img += e.img;
      }
    }
    this.loadedMonth = mk;
  }

  private state(m: string): MemberState {
    let s = this.members.get(m);
    if (!s) {
      s = { month: zero(), days: new Map(), open: new Map(), running: 0, credits: 0, regens: 0, runs: new Map() };
      this.members.set(m, s);
    }
    return s;
  }

  private committed(s: MemberState, d: string) {
    let usd = s.month.usd;
    let img = s.month.img;
    let dayUsd = s.days.get(d)?.usd ?? 0;
    let dayImg = s.days.get(d)?.img ?? 0;
    for (const o of s.open.values()) {
      usd += o.usd;
      img += o.img;
      if (o.day === d) {
        dayUsd += o.usd;
        dayImg += o.img;
      }
    }
    return { usd, img, dayUsd, dayImg };
  }

  private resets(t: number) {
    const d = new Date(t);
    return {
      month: new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString(),
      day: new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)).toISOString(),
    };
  }

  /** Reserve the most this request can cost. Refused if it could pass any cap. */
  reserve(sub: string, want: { usd: number; images?: number; op: string; trial?: boolean }): Reservation {
    this.sync();
    const t = this.now();
    const d = dayKey(t);
    const m = memberKey(sub);
    const s = this.state(m);
    const L = this.limits;
    const r = this.resets(t);
    const c = this.committed(s, d);
    const img = Math.max(0, Math.floor(want.images ?? 0));
    const usd = Math.max(0, want.usd);
    const monthCap = want.trial ? L.trialMonthlyUsd : L.monthlyUsd;
    if (s.running >= L.concurrent) return { ok: false, reason: "busy", resetsAt: r.day };
    if (c.usd + usd > monthCap + 1e-9) return { ok: false, reason: "month", resetsAt: r.month };
    if (img && want.trial && c.img + img > L.trialMonthlyImages) return { ok: false, reason: "images", resetsAt: r.month };
    if (img && c.dayImg + img > L.dailyImages) return { ok: false, reason: "images", resetsAt: r.day };
    if (c.dayUsd + usd > L.dailyUsd + 1e-9) return { ok: false, reason: "day", resetsAt: r.day };
    if ((s.days.get(d)?.requests ?? 0) >= L.dailyRequests) return { ok: false, reason: "requests", resetsAt: r.day };

    const id = randomUUID();
    this.ledger.append({ v: 1, t, k: "hold", id, m, usd: round(usd), img, op: want.op });
    const day = s.days.get(d) ?? zero();
    day.requests++;
    s.days.set(d, day);
    s.open.set(id, { usd, img, day: d });
    s.running++;
    let done = false;
    const hold: Hold = {
      id,
      settle: (a) => {
        if (done) return;
        done = true;
        s.open.delete(id);
        s.running = Math.max(0, s.running - 1);
        const real = { usd: Math.max(0, a.usd || 0), img: Math.max(0, Math.floor(a.images ?? 0)) };
        this.ledger.append({ v: 1, t: this.now(), k: "settle", id, m, usd: round(real.usd), img: real.img, op: want.op, tin: a.inputTokens, tout: a.outputTokens, model: a.model });
        s.month.usd += real.usd;
        s.month.img += real.img;
        const hd = s.days.get(d) ?? zero();
        hd.usd += real.usd;
        hd.img += real.img;
        s.days.set(d, hd);
      },
    };
    return { ok: true, hold };
  }

  /**
   * Credits. Period: the calendar month (UTC). booktol.com's keywords-access check returns only
   * {active, status, plan, subject}, no billing date, so the member's billing anniversary isn't known here.
   * A run is opened free; its one credit is charged by `runSucceeded` on the run's first successful AI call,
   * so failed runs never cost a credit. Later calls in the same run (more batches) are free.
   */
  openRun(sub: string): { ok: true; runId: string } | { ok: false; reason: DenyReason; resetsAt: string } {
    this.sync();
    const s = this.state(memberKey(sub));
    const r = this.resets(this.now());
    if (s.credits >= this.limits.monthlyCredits) return { ok: false, reason: "credits", resetsAt: r.month };
    const runId = randomUUID();
    s.runs.set(runId, { t: this.now(), charged: false, steps: 0 });
    return { ok: true, runId };
  }

  /** Use one step of an open run. Uncharged runs still need a credit left. */
  useRun(sub: string, runId: string): { ok: true } | { ok: false; reason: DenyReason; resetsAt: string } {
    this.sync();
    const s = this.state(memberKey(sub));
    const r = this.resets(this.now());
    const run = s.runs.get(runId);
    if (!run || this.now() - run.t > this.limits.runHours * 3600_000) return { ok: false, reason: "run", resetsAt: r.day };
    if (run.steps >= this.limits.runSteps) return { ok: false, reason: "run", resetsAt: r.day };
    if (!run.charged && s.credits >= this.limits.monthlyCredits) return { ok: false, reason: "credits", resetsAt: r.month };
    run.steps++;
    return { ok: true };
  }

  /** The run's AI call worked: charge its one credit if it isn't charged yet. */
  runSucceeded(sub: string, runId: string, op: string) {
    this.sync();
    const m = memberKey(sub);
    const s = this.state(m);
    const run = s.runs.get(runId);
    if (!run || run.charged) return;
    run.charged = true;
    s.credits++;
    this.ledger.append({ v: 1, t: this.now(), k: "credit", id: runId, m, usd: 0, op });
  }

  canRegenerate(sub: string): { ok: true } | { ok: false; reason: DenyReason; resetsAt: string } {
    this.sync();
    const s = this.state(memberKey(sub));
    if (s.regens >= this.limits.singleRegenerates) return { ok: false, reason: "regenerates", resetsAt: this.resets(this.now()).month };
    return { ok: true };
  }

  /** Count one successful single-item regenerate. */
  regenerated(sub: string, op: string) {
    this.sync();
    const m = memberKey(sub);
    this.state(m).regens++;
    this.ledger.append({ v: 1, t: this.now(), k: "regen", id: randomUUID(), m, usd: 0, op });
  }

  summary(sub: string, trial = false): UsageSummary {
    this.sync();
    const t = this.now();
    const d = dayKey(t);
    const s = this.state(memberKey(sub));
    const c = this.committed(s, d);
    const L = this.limits;
    const r = this.resets(t);
    const cap = trial ? L.trialMonthlyUsd : L.monthlyUsd;
    const used = Math.min(c.usd, cap);
    // Whichever limit hits first blocks: with too little of the cost cap left for a run, no credits show as left.
    const dollarsOut = Math.max(0, cap - c.usd) < MIN_RUN_USD;
    return {
      trial,
      credits: {
        left: dollarsOut ? 0 : Math.max(0, L.monthlyCredits - s.credits),
        monthly: L.monthlyCredits,
        used: s.credits,
        singleRegeneratesLeft: dollarsOut ? 0 : Math.max(0, L.singleRegenerates - s.regens),
        singleRegenerates: L.singleRegenerates,
        resetDate: r.month,
        period: "calendar-month",
      },
      month: { usedUsd: round(c.usd), capUsd: cap, remainingUsd: round(Math.max(0, cap - c.usd)), percentUsed: cap ? Math.min(100, Math.round((used / cap) * 100)) : 100, resetsAt: r.month },
      day: { usedUsd: round(c.dayUsd), capUsd: L.dailyUsd, requests: s.days.get(d)?.requests ?? 0, requestCap: L.dailyRequests, resetsAt: r.day },
      images: { today: c.dayImg, dailyCap: L.dailyImages, thisMonth: c.img, monthlyCap: trial ? L.trialMonthlyImages : null },
    };
  }
}

const g = globalThis as unknown as { __aiMeter?: CostMeter };
/** The process-wide meter (one `next start` process on the host). */
export const meter = (): CostMeter => (g.__aiMeter ??= new CostMeter(new FileLedger(usageDir())));
/** Tests only. */
export const setMeter = (m: CostMeter | undefined) => {
  g.__aiMeter = m;
};

/** Calm words for a refused request. */
export function denyMessage(reason: DenyReason): string {
  switch (reason) {
    case "month":
      return "You've used this month's AI allowance. It renews on the 1st.";
    case "day":
    case "requests":
      return "You've reached today's AI limit. Please try again tomorrow.";
    case "images":
      return "You've reached the AI picture limit for now. Please try again later.";
    case "busy":
      return "Two AI requests are already running. Please wait for one to finish.";
    case "credits":
      return "You've used all of this month's AI credits. They renew on the 1st.";
    case "regenerates":
      return "You've used this month's free single regenerates. You can still regenerate the whole book with a credit.";
    case "run":
      return "This AI session has ended. Please start again; a run only uses a credit when it works.";
  }
}
