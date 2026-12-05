"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DEFAULT_FRONT_MATTER, FRONT_MATTER_STORAGE_KEY, FrontMatter, parseStoredFrontMatter } from "@/lib/print/frontMatter";
import { localizeFrontMatter, type BookLang, type BookTool } from "@/lib/bookCopy";

const SHARED: (keyof FrontMatter)[] = ["author", "imprint", "year", "edition", "website", "notice"];

function load(sharedKey: string, toolKey: string, defaults: FrontMatter): FrontMatter {
  if (typeof window === "undefined") return defaults;
  try {
    const shared = parseStoredFrontMatter(localStorage.getItem(sharedKey), defaults);
    const own = parseStoredFrontMatter(localStorage.getItem(toolKey), defaults);
    const merged = { ...own };
    SHARED.forEach((k) => (merged[k] = shared[k]));
    return merged;
  } catch {
    return defaults;
  }
}

/**
 * Front matter persisted in localStorage. Author/imprint/notice are shared by
 * all tools; title, subtitle, ISBN and dedication are remembered per tool.
 * Only used in client-only wizard steps, so reading storage on init is safe.
 */
export function useFrontMatter(tool: string, toolDefaults: Partial<FrontMatter>, lang: BookLang = "en") {
  const bookTool: BookTool = tool === "crossword" || tool === "sudoku" ? tool : "word-search";
  const sharedKey = `${FRONT_MATTER_STORAGE_KEY}.shared`;
  const toolKey = `${FRONT_MATTER_STORAGE_KEY}.${tool}`;
  const [fm, setFm] = useState<FrontMatter>(() => localizeFrontMatter(load(sharedKey, toolKey, { ...DEFAULT_FRONT_MATTER, ...toolDefaults }), lang, bookTool));

  useEffect(() => {
    try {
      const shared: Partial<FrontMatter> = {};
      const own: Partial<FrontMatter> = {};
      (Object.keys(fm) as (keyof FrontMatter)[]).forEach((k) => ((SHARED.includes(k) ? shared : own)[k] = fm[k]));
      localStorage.setItem(sharedKey, JSON.stringify(shared));
      localStorage.setItem(toolKey, JSON.stringify(own));
    } catch {
      /* storage unavailable */
    }
  }, [fm, sharedKey, toolKey]);

  const displayed = useMemo(() => localizeFrontMatter(fm, lang, bookTool), [fm, lang, bookTool]);
  const update = useCallback((patch: Partial<FrontMatter>) => setFm((f) => ({ ...f, ...patch })), []);
  const reset = useCallback(() => setFm({ ...DEFAULT_FRONT_MATTER, ...toolDefaults }), [toolDefaults]);
  return { fm: displayed, update, reset };
}
