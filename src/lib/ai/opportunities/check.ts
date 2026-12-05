/**
 * On-demand theme check (draft, off by default): rates any theme a member types against Booktol's
 * opportunity data (keywords-api GET /api/v1/internal/opportunities/check).
 *
 *   OPPORTUNITIES_CHECK_ENABLED=1   turns it on (needs a Designer frame before shipping)
 *   OPPORTUNITIES_CHECK_URL         default: OPPORTUNITIES_FEED_URL + "/check"
 *   OPPORTUNITIES_SERVICE_KEY       sent as X-Booktol-Service-Key
 *
 * Answers are cached 6 hours per type + theme; members get at most 30 checks an hour. Never throws.
 */
import { z } from "zod";
import type { OppTag } from "./feed";
import type { OppTool } from "./themes";

const SAFE = /^[A-Za-z0-9][A-Za-z0-9 '&,.-]*$/;
export const CHECK_MAX = 60;
export const CHECKS_PER_HOUR = 30;
const TTL = 6 * 60 * 60 * 1000;

export const checkEnabled = () => process.env.OPPORTUNITIES_CHECK_ENABLED === "1" && !!checkUrl();
const checkUrl = () => {
  const explicit = process.env.OPPORTUNITIES_CHECK_URL?.trim();
  if (explicit) return explicit;
  const feed = process.env.OPPORTUNITIES_FEED_URL?.trim();
  return feed ? `${feed.replace(/\/+$/, "")}/check` : null;
};

export const cleanTheme = (raw: string): string | null => {
  const t = raw.replace(/\s+/g, " ").trim().slice(0, CHECK_MAX);
  return t.length >= 2 && SAFE.test(t) ? t : null;
};

const Level = z.enum(["high", "medium", "low"]);
const Alt = z.object({ theme: z.string().min(2).max(40).regex(/^[A-Za-z][A-Za-z0-9 '&-]*$/), tag: z.enum(["High demand", "Low competition", "Rising"]), score: z.number().int().min(1).max(3) });
const Answer = z.object({
  status: z.enum(["rated", "unknown", "stale"]),
  matchedTheme: z.string().max(60).nullable().optional(),
  rating: z.object({ demand: Level, competition: Level, rising: z.boolean() }).nullable(),
  tag: z.enum(["High demand", "Low competition", "Rising"]).nullable().optional(),
  evidence: z.object({ rankingBooks: z.number().nullable().optional(), daysOnList: z.number().nullable().optional(), windowDays: z.number().nullable().optional() }).partial().catch({}),
  alternatives: z.array(Alt).max(3).catch([]),
});

export interface ThemeCheck {
  status: "rated" | "unknown" | "unavailable";
  theme: string;
  matchedTheme: string | null;
  rating: { demand: "high" | "medium" | "low"; competition: "high" | "medium" | "low"; rising: boolean } | null;
  tag: OppTag | null;
  books: number | null;
  alternatives: { theme: string; tag: OppTag; score: number }[];
}

export const unavailable = (theme: string): ThemeCheck => ({ status: "unavailable", theme, matchedTheme: null, rating: null, tag: null, books: null, alternatives: [] });

const cache = new Map<string, { at: number; v: ThemeCheck }>();
const hits = new Map<string, number[]>();
export const clearCheckState = () => {
  cache.clear();
  hits.clear();
};

/** true when this member may run another check now (30 per rolling hour). */
export function allowCheck(user: string, now = Date.now()): boolean {
  const recent = (hits.get(user) ?? []).filter((t) => now - t < 60 * 60 * 1000);
  if (recent.length >= CHECKS_PER_HOUR) {
    hits.set(user, recent);
    return false;
  }
  recent.push(now);
  hits.set(user, recent);
  return true;
}

export async function checkTheme(tool: OppTool, theme: string, now = Date.now()): Promise<ThemeCheck> {
  const url = checkUrl();
  if (!url) return unavailable(theme);
  const key = `${tool}|${theme.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && now - hit.at < TTL) return hit.v;
  try {
    const sk = process.env.OPPORTUNITIES_SERVICE_KEY?.trim();
    const q = new URLSearchParams({ type: tool, theme });
    const r = await fetch(`${url}?${q}`, { cache: "no-store", signal: AbortSignal.timeout(6000), headers: { Accept: "application/json", ...(sk ? { "X-Booktol-Service-Key": sk } : {}) } });
    if (!r.ok) return unavailable(theme);
    const a = Answer.safeParse(await r.json());
    if (!a.success || a.data.status === "stale") return unavailable(theme);
    const v: ThemeCheck = {
      status: a.data.status,
      theme,
      matchedTheme: a.data.matchedTheme ?? null,
      rating: a.data.rating,
      tag: a.data.tag ?? null,
      books: a.data.evidence.rankingBooks ?? null,
      alternatives: a.data.alternatives.map((x) => ({ theme: x.theme, tag: x.tag, score: x.score })),
    };
    cache.set(key, { at: now, v });
    return v;
  } catch {
    return unavailable(theme);
  }
}
