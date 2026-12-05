/**
 * Kept AI text → the book: the title and theme line become the Export step's title and subtitle, the
 * intro becomes the welcome note (Export → Extra pages → Introduction). Export reads these when it opens.
 */
import { EXTRAS_STORAGE_KEY as EXTRAS_KEY, FRONT_MATTER_STORAGE_KEY } from "@/lib/print/frontMatter";

const merge = (key: string, patch: Record<string, string>) => {
  try {
    const raw = localStorage.getItem(key);
    const cur = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    localStorage.setItem(key, JSON.stringify({ ...cur, ...patch }));
  } catch {
    /* storage unavailable: the member can still type them in Export */
  }
};

export function saveBookText(tool: string, t: { title?: string; subtitle?: string; intro?: string }) {
  const fm: Record<string, string> = {};
  if (t.title?.trim()) fm.title = t.title.trim();
  if (t.subtitle?.trim()) fm.subtitle = t.subtitle.trim();
  if (Object.keys(fm).length) merge(`${FRONT_MATTER_STORAGE_KEY}.${tool}`, fm);
  if (t.intro?.trim()) merge(`${EXTRAS_KEY}.${tool}`, { intro: t.intro.trim() });
}
