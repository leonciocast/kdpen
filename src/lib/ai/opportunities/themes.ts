/**
 * Opportunity themes for the Create with AI prompt ("What is your book about?").
 * Raw Amazon titles and search phrases become short, clean themes a member can write a book about.
 * Only themes in this list are ever shown: no brand names, series names or invented words reach a chip.
 */
export type OppTool = "word-search" | "crossword" | "sudoku";
export const OPP_TOOLS: readonly OppTool[] = ["word-search", "crossword", "sudoku"];
export const isOppTool = (v: unknown): v is OppTool => typeof v === "string" && (OPP_TOOLS as readonly string[]).includes(v);

/** The evergreen chips (Booktol Designer's set). Shown always, and alone when Amazon data is missing or stale. */
export const EVERGREEN_THEMES = ["Ocean animals", "Farm animals", "Space", "Dinosaurs", "Sports", "Food", "Travel", "Holidays"];

export interface ThemeDef {
  /** What the chip says and what fills the theme field. */
  label: string;
  match: RegExp;
  /** Only for these book types (default: all). */
  tools?: OppTool[];
}

/** Order matters only for display ties. Patterns run on lower-cased titles and phrases. */
export const THEMES: ThemeDef[] = [
  { label: "Christmas", match: /\bchristmas|\bxmas\b|\bholiday|\bfestive|north pole|stocking stuffer|\bsanta\b|\badvent\b/ },
  { label: "Cozy winter", match: /\bwinter\b|\bsnow(y|bound|flake)?\b|\bfireside\b/ },
  { label: "Murder mystery", match: /\bmurder|\bkiller\b|\bcrime\b|\bdetective|\bwhodunit|cold case|case files|\bmurdoku|\bsuspects?\b|\bmyster(y|ies)\b/ },
  { label: "Nostalgia", match: /nostalg|remember that|baby boomer|\bgen x\b|\b19[5-9]0s\b|\b[5-9]0s\b|we lived it|good old days|\bretro\b/ },
  { label: "Bible and faith", match: /\bbible|\bpsalms?\b|\bfaith\b|\bscripture|\bchristian\b|\bdevotional|\bhymns?\b|\bgospel\b/ },
  { label: "Calm and mindful", match: /\bcalm(ing)?\b|\brelax(ing|ation)?\b|\bmindful|\bpeaceful\b|\bstress relief\b/ },
  { label: "Classic movies", match: /\bmovies?\b|\bfilms?\b|\bhollywood\b|\bcinema\b/ },
  { label: "Rock and pop music", match: /\brock music\b|\bmusic\b|\bsongs?\b|\bswiftie\b/ },
  { label: "Baseball", match: /\bbaseball\b/ },
  { label: "Football", match: /\bfootball\b/ },
  { label: "Travel", match: /\btravel|\broad trip\b|\bvacation\b/ },
  // A pocket or "to go" sudoku is a travel gift; a pocket word search isn't about travel, so only sudoku.
  { label: "Travel", match: /\bpocket\b|\bto go\b|\bon the go\b/, tools: ["sudoku"] },
  { label: "Get well soon", match: /\bsurgery\b|\brecovery\b|\bget well\b|\bhospital\b/ },
  { label: "Gardening and flowers", match: /\bgarden|\bflowers?\b|\bfloral\b|\bbotanical\b/ },
  { label: "Dogs and cats", match: /\bdogs?\b|\bpupp(y|ies)\b|\bcats?\b|\bkittens?\b/ },
  { label: "Birds and nature", match: /\bbirds?\b|\bnature\b|\bnational parks?\b|\bwildlife\b/ },
  { label: "American history", match: /\bamerican\b|\bus history\b|\bpresidents\b|\bpatriotic\b|\bamerica\b/ },
  { label: "Valentine's Day", match: /\bvalentine/ },
  { label: "New Year", match: /\bnew year|\b2027 word search\b/ },
  { label: "Halloween", match: /\bhalloween\b|\bspooky\b/ },
  { label: "Thanksgiving", match: /\bthanksgiving\b|\bgratitude\b/ },
  { label: "Cooking and food", match: /\bcooking\b|\brecipes?\b|\bbaking\b|\bfoods?\b|\bkitchen\b/ },
  { label: "Ocean animals", match: /\bocean\b|\bsea life\b|\bmarine\b/ },
  { label: "Space", match: /\bspace\b|\bplanets?\b|\bastronom/ },
  { label: "Dinosaurs", match: /\bdinosaurs?\b/ },
];

/** Format, audience and size words: never a theme on their own. */
const NOISE = [
  /\bword ?(search|find|seek)(es)?\b/g, /\bcross ?words?\b/g, /\bsudoku\b/g, /\bpuzzles?\b/g, /\bbooks?\b/g,
  /\bfor (adults?|seniors?|kids|teens|women|men|beginners)\b/g, /\badults?\b/g, /\bseniors?\b/g, /\bkids\b/g, /\bteens?\b/g,
  /\b(extra )?large print\b/g, /\bjumbo\b/g, /\bbig font\b/g, /\beasy\b/g, /\bmedium\b/g, /\bhard\b/g, /\bextreme\b/g,
  /\bages? \d+(\s*(-|to)\s*\d+)?\b/g, /\b\d[\d,+]*\b/g, /\bvol(ume)?\.?\b/g, /\bwith (answers|solutions)\b/g, /\bactivity\b/g,
  /\bgifts?\b/g, /\band\b/g, /\bfor\b/g, /\bthe\b/g, /\bof\b/g, /\bwith\b/g, /\bnew\b/g, /\bpaperback\b/g,
];

/** "Christmas word search for adults large print" → "christmas". Lower-case, single-spaced, no format words. */
export function cleanPhrase(raw: string): string {
  let s = ` ${raw.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' &-]+/g, " ")} `;
  for (const n of NOISE) s = s.replace(n, " ");
  return s.replace(/\s+/g, " ").trim();
}

/** The themes a title or search phrase is about (zero or more). */
export function themesIn(text: string, tool?: OppTool): string[] {
  const t = text.toLowerCase().replace(/[’]/g, "'");
  const hits = THEMES.filter((d) => (!d.tools || (tool && d.tools.includes(tool))) && d.match.test(t)).map((d) => d.label);
  return [...new Set(hits)];
}

/** Clean theme for a raw phrase: the known theme it maps to, or null (unknown words never become chips). */
export function themeOf(raw: string, tool?: OppTool): string | null {
  const cleaned = cleanPhrase(raw);
  if (!cleaned) return null;
  return themesIn(cleaned, tool)[0] ?? null;
}
