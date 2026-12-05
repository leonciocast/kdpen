/**
 * Reads the Amazon KDP Researcher's daily bestseller snapshots (lists.txt: one block per list,
 * "===== ws1" then "#12 ASIN Title | 1,234 4.7 | $9.99"). Pure parsing, no network.
 */
export interface ListItem {
  rank: number;
  asin: string;
  title: string;
  /** Review count when shown; null when the list shows an author or format instead. */
  reviews: number | null;
}
export type Lists = Record<string, ListItem[]>;

export function parseLists(text: string): Lists {
  const out: Lists = {};
  let cur: ListItem[] | null = null;
  for (const line of text.split(/\r?\n/)) {
    const head = /^=====\s*(\S+)/.exec(line);
    if (head) {
      cur = out[head[1]] = [];
      continue;
    }
    const m = /^#(\d+)\s+(\S+)\s+(.*)$/.exec(line.trim());
    if (!m || !cur) continue;
    const parts = m[3].split(" | ");
    // Last part is the price, the one before is "reviews rating"; anything earlier is the title.
    const tail = parts.length >= 3 ? parts.slice(-2) : [parts[1] ?? "", ""];
    const title = (parts.length >= 3 ? parts.slice(0, -2) : parts.slice(0, 1)).join(" | ").trim();
    const rv = /^([\d,]+)\s+\d(\.\d)?$/.exec(tail[0].trim());
    cur.push({ rank: Number(m[1]), asin: m[2], title, reviews: rv ? Number(rv[1].replace(/,/g, "")) : null });
  }
  return out;
}

/** Autocomplete lines: "[prefix] -> phrase ; phrase". Returns every suggested phrase. */
export function parseAutocomplete(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const i = line.indexOf("->");
    if (i < 0) continue;
    for (const p of line.slice(i + 2).split(";")) if (p.trim()) out.push(p.trim().toLowerCase());
  }
  return out;
}
