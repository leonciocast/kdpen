// Builds the Trending on Amazon feed from the Amazon KDP Researcher's daily snapshot folders.
//   npx tsx scripts/opportunities/build-feed.mts 2026-12-05=/workspace/kdp1205 2026-12-04=/workspace/kdp1204 ...
//   (or folder names like kdp1205: the date is read from the name) [--out src/lib/ai/opportunities/feed.json]
// Reads lists.txt (bestseller and new-release lists) and ac.txt (Books search suggestions) only.
// No network, no paid keyword tools. Keeps the newest 7 days.
import fs from "node:fs";
import path from "node:path";
import { parseAutocomplete, parseLists } from "../../src/lib/ai/opportunities/lists";
import { buildFeed, type DaySnapshot } from "../../src/lib/ai/opportunities/score";

const args = process.argv.slice(2);
const oi = args.indexOf("--out");
const out = oi >= 0 ? args.splice(oi, 2)[1] : "src/lib/ai/opportunities/feed.json";
const year = new Date().getFullYear();
const days: DaySnapshot[] = [];
for (const a of args) {
  let [date, dir] = a.includes("=") ? a.split("=") : ["", a];
  if (!date) {
    const m = /kdp(\d{2})(\d{2})$/.exec(path.basename(dir));
    if (!m) throw new Error(`Can't tell the date of ${dir}; pass YYYY-MM-DD=${dir}`);
    // Folders carry no year: a December run reading late-November folders stays in the same year.
    date = `${year}-${m[1]}-${m[2]}`;
  }
  const lists = path.join(dir, "lists.txt");
  if (!fs.existsSync(lists)) continue;
  const ac = path.join(dir, "ac.txt");
  days.push({ date, lists: parseLists(fs.readFileSync(lists, "utf8")), autocomplete: fs.existsSync(ac) ? parseAutocomplete(fs.readFileSync(ac, "utf8")) : [] });
}
days.sort((x, y) => x.date.localeCompare(y.date));
const feed = buildFeed(days.slice(-7));
fs.writeFileSync(out, JSON.stringify(feed, null, 2) + "\n");
for (const [t, chips] of Object.entries(feed.types)) console.log(t, chips.map((c) => `${c.theme} [${c.tag}, ${c.score}]`).join(" · "));
console.log("asOf", feed.asOf, "days", feed.window.days, "→", out);
