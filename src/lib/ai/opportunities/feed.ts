/**
 * Server side of Trending on Amazon. Reads Booktol's opportunity scanner (keywords-api
 * GET /api/v1/internal/opportunities, refreshed daily on Booktol's server) and decides, per book
 * type, whether the prompt shows Amazon chips or only the evergreen ones.
 *
 *   OPPORTUNITIES_FEED_URL     the scanner endpoint (all types in one answer), e.g.
 *                              http://127.0.0.1:8020/api/v1/internal/opportunities
 *   OPPORTUNITIES_SERVICE_KEY  sent as X-Booktol-Service-Key (the keywords-api service key)
 *
 * Read at most every 3 hours (30 minutes after a failure); the last good answer is kept.
 * Unset, bad, missing or stale data never errors: members just see the evergreen chips.
 * No opportunity data is bundled in this repo.
 */
import { z } from "zod";
import { EVERGREEN_THEMES, OPP_TOOLS, type OppTool } from "./themes";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const REFRESH = 3 * HOUR;
const RETRY_AFTER_FAIL = HOUR / 2;
export const MIN_CHIPS = 6;
export const MAX_CHIPS = 8;

export type OppTag = "High demand" | "Low competition" | "Rising";
const Chip = z.object({
  theme: z.string().min(2).max(40).regex(/^[A-Za-z][A-Za-z0-9 '&-]*$/),
  tag: z.enum(["High demand", "Low competition", "Rising"]),
  score: z.union([z.literal(1), z.literal(2), z.literal(3)]),
});
const Feed = z.object({
  version: z.literal(1),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  types: z.object(Object.fromEntries(OPP_TOOLS.map((t) => [t, z.array(Chip).max(20).catch([])])) as Record<OppTool, z.ZodCatch<z.ZodArray<typeof Chip>>>),
});
type ValidFeed = z.infer<typeof Feed>;

export function parseFeed(raw: unknown): ValidFeed | null {
  const r = Feed.safeParse(raw);
  return r.success ? r.data : null;
}

let cache: { at: number; ttl: number; feed: ValidFeed | null } | null = null;
export const clearFeedCache = () => {
  cache = null;
};

async function readSource(): Promise<ValidFeed | null> {
  const url = process.env.OPPORTUNITIES_FEED_URL?.trim();
  if (!url) return null;
  const key = process.env.OPPORTUNITIES_SERVICE_KEY?.trim();
  try {
    const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(5000), headers: { Accept: "application/json", ...(key ? { "X-Booktol-Service-Key": key } : {}) } });
    if (r.ok) return parseFeed(await r.json());
  } catch {
    /* keep the last good feed */
  }
  return null;
}

export async function loadFeed(now = Date.now()): Promise<ValidFeed | null> {
  if (cache && now - cache.at < cache.ttl) return cache.feed;
  const fresh = await readSource();
  cache = { at: now, ttl: fresh ? REFRESH : RETRY_AFTER_FAIL, feed: fresh ?? cache?.feed ?? null };
  return cache.feed;
}

export interface OpportunityChip {
  theme: string;
  tag?: OppTag;
  score?: 1 | 2 | 3;
}
export interface OpportunityAnswer {
  source: "amazon" | "evergreen";
  updated: string | null;
  chips: OpportunityChip[];
  evergreen: string[];
}

/** The scanner already hides a type after 36 h; this is the puzzles side's own guard. */
export const maxAgeDays = () => {
  const n = Number(process.env.OPPORTUNITIES_MAX_AGE_DAYS ?? 2);
  return Number.isFinite(n) && n > 0 ? n : 2;
};
export const ageDays = (asOf: string, now: number) => Math.floor((now - Date.parse(`${asOf}T12:00:00Z`)) / DAY + 0.5);

export function pickChips(feed: ValidFeed | null, tool: OppTool, now = Date.now()): OpportunityAnswer {
  const evergreen: OpportunityAnswer = { source: "evergreen", updated: null, chips: [], evergreen: EVERGREEN_THEMES };
  if (!feed) return evergreen;
  const age = ageDays(feed.asOf, now);
  if (!(age >= -1 && age <= maxAgeDays())) return evergreen;
  const seen = new Set<string>();
  const chips = feed.types[tool].filter((c) => !seen.has(c.theme.toLowerCase()) && seen.add(c.theme.toLowerCase())).slice(0, MAX_CHIPS);
  if (!chips.length) return evergreen;
  // Fewer than MIN_CHIPS fresh themes: trending first, then untagged evergreen chips fill the row.
  const out: OpportunityChip[] = chips.map(({ theme, tag, score }) => ({ theme, tag, score }));
  for (const t of EVERGREEN_THEMES) {
    if (out.length >= MIN_CHIPS) break;
    if (!seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase());
      out.push({ theme: t });
    }
  }
  return {
    source: "amazon",
    updated: feed.asOf,
    chips: out,
    evergreen: EVERGREEN_THEMES.filter((t) => !seen.has(t.toLowerCase())),
  };
}

export async function opportunitiesFor(tool: OppTool, now = Date.now()): Promise<OpportunityAnswer> {
  return pickChips(await loadFeed(now), tool, now);
}
