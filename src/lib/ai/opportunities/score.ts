/**
 * Demand vs competition for each theme, per book type, from daily Amazon bestseller snapshots.
 * Code measures; nothing here is a guess. Every chip keeps its evidence (titles, best rank, reviews).
 *
 * Demand      = how much of the type's bestseller list the theme holds, rank-weighted, averaged over the days.
 * Competition = how established the books that win are: share of ranking titles under 300 reviews,
 *               plus new releases with the theme (new books are getting in).
 * Score 1–3   = demand (60%) + openness (40%), relative to the strongest theme of that type.
 */
import { Lists, ListItem } from "./lists";
import { OppTool, themesIn } from "./themes";

export type OppTag = "High demand" | "Low competition";
export interface OppEvidence {
  /** Distinct bestseller titles with the theme across the window. */
  titles: number;
  bestRank: number | null;
  medianReviews: number | null;
  newReleases: number;
  daysOnList: number;
  /** Seen in Amazon's Books search suggestions. */
  searched: boolean;
  demand: number;
  openness: number;
}
export interface OppChip {
  theme: string;
  tag: OppTag;
  score: 1 | 2 | 3;
  evidence: OppEvidence;
}
export interface DaySnapshot {
  /** YYYY-MM-DD (America/New_York day the lists were read). */
  date: string;
  lists: Lists;
  autocomplete?: string[];
}

/** Which lists count for which book type. Bestseller lists rank 1–100 within the Amazon category. */
export const LISTS_FOR: Record<OppTool, { best: string[]; fresh: string[]; word: RegExp }> = {
  "word-search": { best: ["ws1", "ws2", "ms"], fresh: ["nrws"], word: /word ?(search|find)/ },
  crossword: { best: ["cw"], fresh: ["nrcw"], word: /crossword/ },
  sudoku: { best: ["sudoku"], fresh: [], word: /sudoku/ },
};
/** Titles must be about the type itself (e.g. a crossword list also holds word search books). */
const ABOUT: Record<OppTool, RegExp> = {
  "word-search": /word ?(search|find|seek)|\bwordsearch|kill grid|crimesearch|\bword puzzles?\b/i,
  crossword: /crossword|\bcryptic\b/i,
  sudoku: /sudoku|murdoku/i,
};

const LOW_REVIEWS = 300;
const HIGH_DEMAND = 0.4;
const LOW_COMPETITION = 0.5;
/** Fewer real chips than this and the prompt shows only the evergreen chips for that type. */
const MIN_CHIPS = 6;
export const MAX_CHIPS = 8;

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};
const weight = (rank: number) => Math.max(0, 1 - (rank - 1) / 100);

export function scoreTool(days: DaySnapshot[], tool: OppTool): OppChip[] {
  const cfg = LISTS_FOR[tool];
  const about = ABOUT[tool];
  const nDays = days.length || 1;
  type Acc = { demand: number; titles: Map<string, ListItem>; days: Set<string>; fresh: Set<string>; best: number | null; searched: boolean };
  const acc = new Map<string, Acc>();
  const get = (t: string) => acc.get(t) ?? acc.set(t, { demand: 0, titles: new Map(), days: new Set(), fresh: new Set(), best: null, searched: false }).get(t)!;

  for (const day of days) {
    for (const name of cfg.best) {
      for (const it of day.lists[name] ?? []) {
        if (!about.test(it.title)) continue;
        for (const th of themesIn(it.title, tool)) {
          const a = get(th);
          a.demand += weight(it.rank) / nDays;
          a.titles.set(it.asin, it); // the latest day's review count wins (days are oldest first)
          a.days.add(day.date);
          a.best = a.best == null ? it.rank : Math.min(a.best, it.rank);
        }
      }
    }
    for (const name of cfg.fresh) for (const it of day.lists[name] ?? []) if (about.test(it.title)) for (const th of themesIn(it.title, tool)) get(th).fresh.add(it.asin);
  }
  const ac = days.at(-1)?.autocomplete ?? [];
  for (const phrase of ac) if (cfg.word.test(phrase)) for (const th of themesIn(phrase, tool)) if (acc.has(th)) get(th).searched = true;

  const rows = [...acc.entries()]
    // Needs real proof: on the bestseller list most of the window, or several brand-new books.
    .filter(([, a]) => a.days.size >= Math.min(3, nDays) || a.fresh.size >= 2)
    .map(([theme, a]) => {
      const reviews = [...a.titles.values()].map((t) => t.reviews).filter((r): r is number => r != null);
      const low = reviews.length ? reviews.filter((r) => r < LOW_REVIEWS).length / reviews.length : 0;
      const openness = Math.min(1, 0.7 * low + 0.15 * Math.min(a.fresh.size, 2));
      return { theme, a, reviews, openness };
    });
  const maxDemand = Math.max(0.0001, ...rows.map((r) => r.a.demand));
  const chips: OppChip[] = rows.flatMap(({ theme, a, reviews, openness }) => {
    const demand = a.demand / maxDemand;
    // A chip needs one clear reason: strong demand, or an open door. Otherwise it isn't shown.
    if (demand < HIGH_DEMAND && openness < LOW_COMPETITION) return [];
    const value = 0.6 * demand + 0.4 * openness + (a.searched ? 0.05 : 0);
    const score = (value >= 0.6 ? 3 : value >= 0.35 ? 2 : 1) as 1 | 2 | 3;
    const tag: OppTag = demand >= HIGH_DEMAND ? "High demand" : "Low competition";
    return [{
      theme,
      tag,
      score,
      evidence: { titles: a.titles.size, bestRank: a.best, medianReviews: median(reviews), newReleases: a.fresh.size, daysOnList: a.days.size, searched: a.searched, demand: +demand.toFixed(3), openness: +openness.toFixed(3) },
    }];
  });
  chips.sort((x, y) => y.score - x.score || y.evidence.demand + y.evidence.openness - (x.evidence.demand + x.evidence.openness) || x.theme.localeCompare(y.theme));
  return chips.slice(0, MAX_CHIPS);
}

export interface OppFeed {
  version: 1;
  /** Day of the newest snapshot (YYYY-MM-DD). */
  asOf: string;
  generatedAt: string;
  source: "amazon-bestsellers";
  window: { from: string; to: string; days: number };
  types: Record<OppTool, OppChip[]>;
}

export function buildFeed(days: DaySnapshot[], now = new Date()): OppFeed {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  return {
    version: 1,
    asOf: sorted.at(-1)?.date ?? "",
    generatedAt: now.toISOString(),
    source: "amazon-bestsellers",
    window: { from: sorted[0]?.date ?? "", to: sorted.at(-1)?.date ?? "", days: sorted.length },
    types: { "word-search": scoreTool(sorted, "word-search"), crossword: scoreTool(sorted, "crossword"), sudoku: scoreTool(sorted, "sudoku") },
  };
}

export { MIN_CHIPS };
