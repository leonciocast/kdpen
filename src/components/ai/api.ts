"use client";
/**
 * Browser side of Create with AI (word search, crossword, sudoku). Calm, fixed copy only: whatever the
 * server says, the member never sees a raw error. No secrets here, and no dollar amounts anywhere.
 */
import { useCallback, useEffect, useState } from "react";

export interface AiCredits {
  creditsLeft: number;
  monthlyCredits: number;
  /** ISO date the credits refresh (the 1st of next month). */
  resetDate: string;
  singleRegeneratesLeft: number;
}
export interface AiUsage extends AiCredits {
  /** False while Create with AI is switched off on the server (BEDROCK_DISABLED=1). */
  enabled: boolean;
  pictures: boolean;
}

export type AiFailKind = "credits" | "regenerates" | "off" | "cancelled" | "error";
export class AiFail extends Error {
  /** `answered`: the server answered with an error, so nothing was done or charged (a dropped connection is not that). */
  constructor(
    public kind: AiFailKind,
    public answered = false,
  ) {
    super(kind);
  }
}

/** Server code → what the screen shows. Every other answer is the gentle error state. */
export function failKindOf(status: number, code?: string): AiFailKind {
  if (code === "limit-credits" || code === "limit-month") return "credits";
  if (code === "limit-regenerates") return "regenerates";
  if (code === "not-configured") return "off";
  void status;
  return "error";
}

const OFF: AiUsage = { enabled: false, pictures: false, creditsLeft: 0, monthlyCredits: 40, resetDate: "", singleRegeneratesLeft: 0 };

let cached: AiUsage | null = null;
let inflight: Promise<AiUsage> | null = null;
const listeners = new Set<(u: AiUsage) => void>();
const publish = (u: AiUsage) => {
  cached = u;
  listeners.forEach((f) => f(u));
};

export async function fetchUsage(): Promise<AiUsage> {
  try {
    const r = await fetch("/api/ai/usage", { cache: "no-store" });
    if (!r.ok) return OFF;
    const j = (await r.json()) as Partial<AiUsage>;
    if (typeof j.creditsLeft !== "number") return OFF;
    return { ...OFF, ...j, enabled: j.enabled === true } as AiUsage;
  } catch {
    return OFF;
  }
}

/** The member's credits, shared by every AI screen on the page. Stays "off" until the server says otherwise. */
export function useAiUsage(): { usage: AiUsage | null; refresh: () => void } {
  const [usage, setUsage] = useState<AiUsage | null>(cached);
  const refresh = useCallback(() => {
    inflight = fetchUsage().then((u) => {
      publish(u);
      inflight = null;
      return u;
    });
  }, []);
  useEffect(() => {
    listeners.add(setUsage);
    if (!cached && !inflight) refresh();
    return () => {
      listeners.delete(setUsage);
    };
  }, [refresh]);
  return { usage, refresh };
}

/** Every AI answer carries the member's credits; keep the meter in step without another request. */
export function applyCredits(c?: Partial<AiCredits>) {
  if (!c || typeof c.creditsLeft !== "number") return;
  publish({ ...(cached ?? { ...OFF, enabled: true }), ...c } as AiUsage);
}

/** POST to an AI route. Resolves with the JSON answer, or throws AiFail (never the server's words). */
export async function aiPost<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T & { runId?: string }> {
  let r: Response;
  try {
    r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  } catch (e) {
    throw new AiFail(signal?.aborted || (e as Error)?.name === "AbortError" ? "cancelled" : "error");
  }
  let j: (T & { runId?: string; credits?: AiCredits; code?: string }) | null = null;
  try {
    j = await r.json();
  } catch {
    /* not JSON (a proxy page): treated as an error below */
  }
  if (j && typeof j === "object" && "credits" in j) applyCredits(j.credits);
  if (!r.ok || !j) {
    const kind = failKindOf(r.status, j?.code);
    // The server turned AI off (or AWS refused it): hide the entry until the next page load.
    if (kind === "off" || j?.code === "ai-config") publish({ ...(cached ?? OFF), enabled: false } as AiUsage);
    if (kind === "credits") applyCredits({ creditsLeft: 0 });
    if (kind === "regenerates") applyCredits({ singleRegeneratesLeft: 0 });
    throw new AiFail(kind, !r.ok);
  }
  return j;
}

export const asFail = (e: unknown): AiFail => (e instanceof AiFail ? e : new AiFail((e as Error)?.name === "AbortError" ? "cancelled" : "error"));

const pause = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((res, rej) => {
    const t = setTimeout(res, ms);
    signal?.addEventListener("abort", () => (clearTimeout(t), rej(new AiFail("cancelled"))), { once: true });
  });
/** Quiet waits before asking again (the member only sees the working screen). */
export const RETRY_WAITS_MS = [1500, 5000];

/**
 * aiPost, asked again quietly when the answer was a passing problem (the AI answer didn't come out right, the
 * service was busy). Credits, AI switched off and Cancel are final. Inside a run (`runId` sent) asking again is
 * always free. Without one, only a server error is asked again: that run was never charged. A dropped connection
 * may hide an answer that worked and charged its run, so it is not repeated (that would charge a second credit).
 */
export async function aiPostRetry<T>(path: string, body: object, signal?: AbortSignal, waits: number[] = RETRY_WAITS_MS): Promise<T & { runId?: string }> {
  for (let i = 0; ; i++) {
    try {
      return await aiPost<T>(path, body, signal);
    } catch (e) {
      const f = asFail(e);
      const free = !!(body as { runId?: unknown }).runId || f.answered;
      if (f.kind !== "error" || !free || i >= waits.length || signal?.aborted) throw f;
      await pause(waits[i], signal);
    }
  }
}

/** Split a list into batches of n. */
export const batches = <T,>(list: T[], n: number): T[][] => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

let uid = 1;
export const nextId = () => uid++;

export { EVERGREEN_THEMES as THEME_CHIPS } from "@/lib/ai/opportunities/themes";
import { EVERGREEN_THEMES } from "@/lib/ai/opportunities/themes";
import type { OppTool } from "@/lib/ai/opportunities/themes";

export interface TrendingChip {
  theme: string;
  tag?: "High demand" | "Low competition" | "Rising";
  score?: 1 | 2 | 3;
  /** Short evidence-based reason (3–5 words) for the guided prompt's trending rows. */
  reason?: string;
}
export interface Opportunities {
  source: "amazon" | "evergreen";
  updated: string | null;
  chips: TrendingChip[];
  evergreen: string[];
  /** The on-demand theme check is switched on (draft). */
  check?: boolean;
}
const EVERGREEN_ONLY: Opportunities = { source: "evergreen", updated: null, chips: [], evergreen: EVERGREEN_THEMES };
const oppCache = new Map<OppTool, Opportunities>();
const oppInflight = new Map<OppTool, Promise<{ ok: boolean; value: Opportunities }>>();
const FAIL_RETRY_MS = 15_000;
export const clearOppCache = () => {
  oppCache.clear();
  oppInflight.clear();
};

/** Keeps only well-formed answers; anything else is the evergreen set (never an error on screen). */
export function readOpportunities(j: unknown): Opportunities {
  const o = j as Partial<Opportunities> | null;
  if (!o || typeof o !== "object" || !Array.isArray(o.evergreen)) return EVERGREEN_ONLY;
  const chips =
    o.source === "amazon" && Array.isArray(o.chips)
      ? o.chips
          .filter((c) => c && typeof c.theme === "string" && c.theme.length <= 40)
          .slice(0, 8)
          .map((c) => ({ theme: c.theme, tag: c.tag, score: c.score, ...(typeof c.reason === "string" && c.reason.length <= 40 ? { reason: c.reason } : {}) }))
      : [];
  const evergreen = o.evergreen.filter((t): t is string => typeof t === "string" && t.length <= 40);
  const check = o.check === true;
  if (!chips.length) return { ...EVERGREEN_ONLY, evergreen: evergreen.length ? evergreen : EVERGREEN_THEMES, check };
  return { source: "amazon", updated: typeof o.updated === "string" ? o.updated : null, chips, evergreen, check };
}

async function loadOpportunities(tool: OppTool): Promise<{ ok: boolean; value: Opportunities }> {
  const have = oppInflight.get(tool);
  if (have) return have;
  const p = (async () => {
    try {
      const r = await fetch(`/api/ai/opportunities?type=${tool}`);
      if (!r.ok) return { ok: false, value: EVERGREEN_ONLY };
      return { ok: true, value: readOpportunities(await r.json()) };
    } catch {
      return { ok: false, value: EVERGREEN_ONLY };
    }
  })();
  oppInflight.set(tool, p);
  try {
    return await p;
  } finally {
    oppInflight.delete(tool);
  }
}

export async function fetchOpportunities(tool: OppTool): Promise<Opportunities> {
  const hit = oppCache.get(tool);
  if (hit) return hit;
  const r = await loadOpportunities(tool);
  if (r.ok) oppCache.set(tool, r.value);
  return r.value;
}

/** Trending on Amazon chips for one tool; null while loading (at most ~2 s, then evergreen). */
export function useOpportunities(tool: OppTool | undefined): Opportunities | null {
  const [o, setO] = useState<Opportunities | null>(tool ? (oppCache.get(tool) ?? null) : EVERGREEN_ONLY);
  useEffect(() => {
    if (!tool || oppCache.has(tool)) return;
    let live = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const slow = setTimeout(() => live && setO((cur) => cur ?? EVERGREEN_ONLY), 2000);
    const run = (attempt = 0) => {
      loadOpportunities(tool).then((r) => {
        if (r.ok) oppCache.set(tool, r.value);
        if (live) setO(r.value);
        // A failed read must not stick for the life of the tab: retry quietly, still showing evergreen.
        if (!r.ok && live && attempt < 4) retry = setTimeout(() => run(attempt + 1), FAIL_RETRY_MS * (attempt + 1));
      });
    };
    run();
    return () => {
      live = false;
      clearTimeout(slow);
      if (retry) clearTimeout(retry);
    };
  }, [tool]);
  return o;
}

export interface ThemeCheckResult {
  status: "rated" | "unknown" | "unavailable";
  theme: string;
  matchedTheme: string | null;
  rating: { demand: "high" | "medium" | "low"; competition: "high" | "medium" | "low"; rising: boolean } | null;
  books: number | null;
  alternatives: TrendingChip[];
}

/** Keeps only well-formed check answers; anything else is "unavailable" (quiet on screen). */
export function readThemeCheck(j: unknown, theme: string): ThemeCheckResult {
  const o = j as Partial<ThemeCheckResult> | null;
  const off: ThemeCheckResult = { status: "unavailable", theme, matchedTheme: null, rating: null, books: null, alternatives: [] };
  if (!o || typeof o !== "object" || (o.status !== "rated" && o.status !== "unknown")) return off;
  const lv = (v: unknown) => v === "high" || v === "medium" || v === "low";
  const r = o.rating;
  const rating = r && lv(r.demand) && lv(r.competition) ? { demand: r.demand, competition: r.competition, rising: r.rising === true } : null;
  if (o.status === "rated" && !rating) return off;
  const alternatives = Array.isArray(o.alternatives) ? o.alternatives.filter((a) => a && typeof a.theme === "string" && a.theme.length <= 40).slice(0, 3) : [];
  return { status: o.status, theme, matchedTheme: typeof o.matchedTheme === "string" ? o.matchedTheme : null, rating, books: typeof o.books === "number" ? o.books : null, alternatives };
}

export async function fetchThemeCheck(tool: OppTool, theme: string): Promise<ThemeCheckResult> {
  try {
    const r = await fetch(`/api/ai/opportunities/check?${new URLSearchParams({ type: tool, theme })}`);
    return readThemeCheck(r.ok ? await r.json() : null, theme);
  } catch {
    return readThemeCheck(null, theme);
  }
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-12-05" → "Dec 5" (the snapshot's own day; no time zone shift). */
export function shortDay(iso: string | null): string | null {
  const m = iso ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) : null;
  return m && +m[2] >= 1 && +m[2] <= 12 ? `${MONTHS[+m[2] - 1]} ${+m[3]}` : null;
}
export const AUDIENCES = [
  { value: "kids", label: "Kids 6–9" },
  { value: "tweens", label: "Kids 9–12" },
  { value: "teens", label: "Teens" },
  { value: "adults", label: "Adults" },
  { value: "seniors", label: "Seniors (large print)" },
] as const;
/** Step 2 tone (guided prompt), the same four for every tool. */
export const TONES = [
  { value: "warm", label: "Warm and friendly" },
  { value: "playful", label: "Fun and playful" },
  { value: "calm", label: "Calm and relaxing" },
  { value: "educational", label: "Educational" },
] as const;
export type Tone = (typeof TONES)[number]["value"];
export type Audience = (typeof AUDIENCES)[number]["value"];
export const PRICING_URL = "https://booktol.com/frontend-pages/pricing";
