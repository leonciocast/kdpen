/**
 * Server side of Trending on Amazon. Reads the opportunity feed at most once a day and decides,
 * per book type, whether the prompt shows Amazon chips or only the evergreen ones.
 *
 * Where the feed comes from (first that works):
 *   1. OPPORTUNITIES_FEED_URL  — a JSON file a daily job publishes (read-only GET, 5 s timeout).
 *   2. OPPORTUNITIES_FEED_FILE — the same JSON on the server's disk.
 *   3. The feed bundled with this release (src/lib/ai/opportunities/feed.json).
 * Bad, missing or stale data never errors: the member just sees the evergreen chips.
 */
import { promises as fs } from "node:fs";
import { z } from "zod";
import bundled from "./feed.json";
import { MAX_CHIPS, MIN_CHIPS, type OppFeed } from "./score";
import { EVERGREEN_THEMES, OPP_TOOLS, type OppTool } from "./themes";

const DAY = 24 * 60 * 60 * 1000;
const RETRY_AFTER_FAIL = 60 * 60 * 1000;

const Chip = z.object({
  theme: z.string().min(2).max(40).regex(/^[A-Za-z][A-Za-z0-9 '&-]*$/),
  tag: z.enum(["High demand", "Low competition"]),
  score: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  evidence: z.record(z.string(), z.unknown()).optional(),
});
const Feed = z.object({
  version: z.literal(1),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  types: z.object(Object.fromEntries(OPP_TOOLS.map((t) => [t, z.array(Chip).max(20)])) as Record<OppTool, z.ZodArray<typeof Chip>>),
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
  const file = process.env.OPPORTUNITIES_FEED_FILE?.trim();
  try {
    if (url) {
      const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(5000), headers: { Accept: "application/json" } });
      if (r.ok) return parseFeed(await r.json());
    } else if (file) {
      return parseFeed(JSON.parse(await fs.readFile(file, "utf8")));
    }
  } catch {
    /* falls through to the last good feed, then the bundled one */
  }
  return null;
}

/** The current feed, refreshed at most once a day (an hour after a failed read). */
export async function loadFeed(now = Date.now()): Promise<ValidFeed | null> {
  if (cache && now - cache.at < cache.ttl) return cache.feed;
  const fresh = await readSource();
  const fallback = parseFeed(bundled as unknown as OppFeed);
  const usedSource = !!fresh || (!process.env.OPPORTUNITIES_FEED_URL && !process.env.OPPORTUNITIES_FEED_FILE);
  const feed = fresh ?? cache?.feed ?? fallback;
  cache = { at: now, ttl: usedSource ? DAY : RETRY_AFTER_FAIL, feed: newest(feed, fallback) };
  return cache.feed;
}
const newest = (a: ValidFeed | null, b: ValidFeed | null) => (!a ? b : !b ? a : a.asOf >= b.asOf ? a : b);

export interface OpportunityChip {
  theme: string;
  tag?: "High demand" | "Low competition";
  score?: 1 | 2 | 3;
}
export interface OpportunityAnswer {
  source: "amazon" | "evergreen";
  /** YYYY-MM-DD of the Amazon snapshot, or null for evergreen. */
  updated: string | null;
  chips: OpportunityChip[];
  evergreen: string[];
}

export const maxAgeDays = () => {
  const n = Number(process.env.OPPORTUNITIES_MAX_AGE_DAYS ?? 7);
  return Number.isFinite(n) && n > 0 ? n : 7;
};
/** Days between the snapshot day and now (by calendar day, UTC noon, so time zones can't flip it). */
export const ageDays = (asOf: string, now: number) => Math.floor((now - Date.parse(`${asOf}T12:00:00Z`)) / DAY + 0.5);

export function pickChips(feed: ValidFeed | null, tool: OppTool, now = Date.now()): OpportunityAnswer {
  const evergreen: OpportunityAnswer = { source: "evergreen", updated: null, chips: [], evergreen: EVERGREEN_THEMES };
  if (!feed) return evergreen;
  const age = ageDays(feed.asOf, now);
  if (!(age >= -1 && age <= maxAgeDays())) return evergreen;
  const seen = new Set<string>();
  const chips = feed.types[tool].filter((c) => !seen.has(c.theme.toLowerCase()) && seen.add(c.theme.toLowerCase())).slice(0, MAX_CHIPS);
  if (chips.length < MIN_CHIPS) return evergreen;
  const lower = new Set(chips.map((c) => c.theme.toLowerCase()));
  return {
    source: "amazon",
    updated: feed.asOf,
    chips: chips.map(({ theme, tag, score }) => ({ theme, tag, score })),
    evergreen: EVERGREEN_THEMES.filter((t) => !lower.has(t.toLowerCase())),
  };
}

export async function opportunitiesFor(tool: OppTool, now = Date.now()): Promise<OpportunityAnswer> {
  return pickChips(await loadFeed(now), tool, now);
}
