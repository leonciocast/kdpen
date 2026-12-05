/** Public booktol.com addresses used by the puzzle maker's header, breadcrumb, footer and gate screens. */
export const BOOKTOL = "https://booktol.com";

export const SITE = {
  home: BOOKTOL,
  kdpCreate: `${BOOKTOL}/kdp-create`,
  lowContent: `${BOOKTOL}/kdp-create/low-content`,
  activityBooks: `${BOOKTOL}/kdp-create/low-content/activity-books`,
  pricing: `${BOOKTOL}/frontend-pages/pricing`,
  /** booktol.com's signed-in profile page (the "My Profile · Account Settings" item of its own avatar menu). */
  account: `${BOOKTOL}/apps/user-profile/profile`,
  /** booktol.com's "Manage subscription and payment details" link (Stripe customer portal sign-in). */
  billing: `${BOOKTOL}/api/billing/login`,
  support: "mailto:support@booktol.com",
  signOut: "/auth/signout",
} as const;

export type ToolKey = "word-search" | "sudoku" | "crossword";

export const TOOLS: { key: ToolKey; href: string; label: string; lead: string }[] = [
  { key: "word-search", href: "/word-search", label: "Word search", lead: "Turn your word lists into print-ready word search puzzles for your KDP book." },
  { key: "sudoku", href: "/sudoku", label: "Sudoku", lead: "Make print-ready sudoku books with easy to expert puzzles and answer keys." },
  { key: "crossword", href: "/cross-word", label: "Crossword", lead: "Turn words and clues into print-ready crosswords with numbered grids and answer keys." },
];

export function toolForPath(path: string | null | undefined) {
  return TOOLS.find((t) => path === t.href || path?.startsWith(`${t.href}/`)) ?? null;
}
