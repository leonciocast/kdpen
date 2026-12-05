/** Book types with Trending on Amazon chips, and the evergreen chips (Booktol Designer's set). */
export type OppTool = "word-search" | "crossword" | "sudoku";
export const OPP_TOOLS: readonly OppTool[] = ["word-search", "crossword", "sudoku"];
export const isOppTool = (v: unknown): v is OppTool => typeof v === "string" && (OPP_TOOLS as readonly string[]).includes(v);

/** Shown always, and alone when Amazon data is missing or stale. */
export const EVERGREEN_THEMES = ["Ocean animals", "Farm animals", "Space", "Dinosaurs", "Sports", "Food", "Travel", "Holidays"];
