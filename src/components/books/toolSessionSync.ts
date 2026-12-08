import { getCoverInteriorSnapshot, recordCoverInteriorSnapshot } from "@/components/cover/BookCoverBridge";
import { setWordsLanguage, type WordsTool } from "@/components/ui/WordsLanguage";
import { listedWords, type PuzzleModel, type WordEntry } from "@/components/word-search/model";
import type { WsSettings } from "@/components/word-search/StepSettings";
import { bookCopy } from "@/lib/bookCopy";
import {
  buildInitialCoverForBook,
  clampKdpPageCount,
  loadSavedBook,
  setActiveBookId,
  slugifyFileBase,
  upsertSavedBook,
} from "@/lib/books/store";
import type {
  BookModuleKind,
  SavedBookProject,
  SavedCrosswordPuzzle,
} from "@/lib/books/types";
import { buildSamplePuzzleSnapshots } from "@/lib/cover/suggestions";
import type { ClueEntry } from "@/lib/crossword/engine";
import type { Design } from "@/lib/design/types";
import { DEFAULT_EXTRAS, type BookExtras } from "@/lib/print/book";
import { estimatePages } from "@/lib/print/estimate";
import {
  DEFAULT_FRONT_MATTER,
  EXTRAS_STORAGE_KEY,
  FRONT_MATTER_STORAGE_KEY,
  type FrontMatter,
  parseStoredFrontMatter,
} from "@/lib/print/frontMatter";
import type { SudokuMix, SudokuPuzzle } from "@/lib/sudoku";
import type { WordsLang } from "@/lib/wordsLang";

function makeSessionBookId(kind: BookModuleKind): string {
  return `${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function readStoredToolFrontMatter(tool: WordsTool, lang: WordsLang): FrontMatter {
  const t = bookCopy(lang);
  const defaults: FrontMatter = {
    ...DEFAULT_FRONT_MATTER,
    title: t.defaultTitle[tool],
    subtitle: t.defaultSubtitle[tool],
  };
  if (typeof window === "undefined") return defaults;
  try {
    const shared = parseStoredFrontMatter(
      window.localStorage.getItem(`${FRONT_MATTER_STORAGE_KEY}.shared`),
      defaults,
    );
    const own = parseStoredFrontMatter(
      window.localStorage.getItem(`${FRONT_MATTER_STORAGE_KEY}.${tool}`),
      defaults,
    );
    return {
      ...own,
      author: shared.author || own.author,
      imprint: shared.imprint || own.imprint,
      year: shared.year || own.year,
      edition: shared.edition || own.edition,
      website: shared.website || own.website,
      notice: shared.notice || own.notice,
    };
  } catch {
    return defaults;
  }
}

export function writeStoredToolFrontMatter(tool: WordsTool, fm: FrontMatter): void {
  if (typeof window === "undefined") return;
  try {
    const shared = {
      author: fm.author,
      imprint: fm.imprint,
      year: fm.year,
      edition: fm.edition,
      website: fm.website,
      notice: fm.notice,
    };
    const own = {
      title: fm.title,
      subtitle: fm.subtitle,
      isbn: fm.isbn,
      dedication: fm.dedication,
    };
    window.localStorage.setItem(`${FRONT_MATTER_STORAGE_KEY}.shared`, JSON.stringify(shared));
    window.localStorage.setItem(`${FRONT_MATTER_STORAGE_KEY}.${tool}`, JSON.stringify(own));
  } catch {
    /* ignore */
  }
}

export function readStoredToolExtras(tool: WordsTool): BookExtras {
  if (typeof window === "undefined") return DEFAULT_EXTRAS;
  try {
    const raw = window.localStorage.getItem(`${EXTRAS_STORAGE_KEY}.${tool}`);
    return raw ? { ...DEFAULT_EXTRAS, ...JSON.parse(raw) } : DEFAULT_EXTRAS;
  } catch {
    return DEFAULT_EXTRAS;
  }
}

export function hydrateToolGlobalsFromSavedBook(tool: WordsTool, book: SavedBookProject): void {
  setWordsLanguage(tool, book.lang);
  writeStoredToolFrontMatter(tool, book.frontMatter);
  recordCoverInteriorSnapshot(tool, {
    trim: book.trim,
    volumePages: book.volumePages?.length ? book.volumePages : [book.pageCount],
  });
  setActiveBookId(tool, book.id);
}

export function readUrlBookQuery(): { bookId: string | null; stepParam: string | null } {
  if (typeof window === "undefined") return { bookId: null, stepParam: null };
  const params = new URLSearchParams(window.location.search);
  return {
    bookId: params.get("bookId"),
    stepParam: params.get("step"),
  };
}

export function clearUrlBookQuery(pathname: string): void {
  if (typeof window === "undefined") return;
  window.history.replaceState(null, "", pathname);
}

export async function saveWordSearchSessionBook(args: {
  existingId: string | null;
  entries: WordEntry[];
  settings: WsSettings;
  puzzles: PuzzleModel[];
  design: Design;
  lang: WordsLang;
}): Promise<SavedBookProject> {
  const prev = args.existingId ? await loadSavedBook(args.existingId) : null;
  const id = prev?.id ?? makeSessionBookId("word-search");
  const now = new Date().toISOString();
  const fm = prev?.frontMatter?.title
    ? prev.frontMatter
    : readStoredToolFrontMatter("word-search", args.lang);
  const extras = prev?.extras ?? readStoredToolExtras("word-search");
  const synced = getCoverInteriorSnapshot("word-search");
  const finished = args.puzzles.filter((p) => p.grid);
  const themes = Array.from(
    new Set(
      [
        ...args.entries.map((e) => (e.theme ?? "").trim()),
        ...finished.map((p) => (p.theme ?? p.title ?? "").trim()),
      ].filter(Boolean),
    ),
  );

  // Give an untitled book a meaningful title from its first real theme if still on generic default
  const defaultTitle = bookCopy(args.lang).defaultTitle["word-search"];
  const effectiveTitle =
    (!prev && (!fm.title || fm.title === defaultTitle) && themes[0])
      ? args.lang === "es"
        ? `Sopa de Letras · ${themes[0]}`
        : `${themes[0]} Word Search`
      : fm.title || defaultTitle;
  const frontMatter: FrontMatter = { ...fm, title: effectiveTitle };

  const itemCount = finished.length || Math.max(1, args.puzzles.length || themes.length || 1);
  const computedPages = clampKdpPageCount(
    synced?.volumePages?.[0] ??
      estimatePages({
        items: itemCount,
        layout: { perPage: 1, answersPerPage: 4, sectionCount: themes.length },
        frontMatter,
        extras,
        padForKdp: true,
      }),
  );
  const samplePuzzles = finished.length
    ? buildSamplePuzzleSnapshots({
        tool: "word-search",
        items: finished.slice(0, 3).map((p) => ({
          title: p.title,
          theme: p.theme,
          size: p.size,
          grid: p.grid!,
          words: listedWords(p),
          placements: p.placements,
          shape: p.shape,
        })),
      })
    : prev?.samplePuzzles ?? [];

  const draft: SavedBookProject = {
    version: 1,
    id,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
    pinned: prev?.pinned ?? false,
    status: prev?.cover ? prev.status : finished.length > 0 ? "interior-ready" : "draft",
    contentTier: prev?.contentTier ?? "low-content",
    moduleKind: "word-search",
    seriesName: prev?.seriesName ?? "",
    volumeNumber: prev?.volumeNumber,
    tags: prev?.tags ?? ["low-content", "word-search"],
    notes: prev?.notes ?? "",
    lang: args.lang,
    trim: synced?.trim ?? prev?.trim ?? "8.5x11",
    pageCount: computedPages,
    volumePages: synced?.volumePages?.length ? synced.volumePages : [computedPages],
    paperStock: prev?.paperStock ?? "bw-white",
    bleed: prev?.bleed ?? false,
    padForKdp: true,
    frontMatter,
    extras,
    themes,
    itemCount: finished.length || args.puzzles.length,
    itemNoun: "puzzle",
    fileBase: prev?.fileBase || slugifyFileBase(effectiveTitle, "word-search-book"),
    design: args.design,
    samplePuzzles,
    interior: {
      kind: "word-search",
      entries: args.entries,
      settings: args.settings,
      puzzles: args.puzzles,
      answersPerPage: 4,
    },
    cover: prev?.cover,
  };
  if (!draft.cover && finished.length > 0) {
    draft.cover = buildInitialCoverForBook(draft);
  }
  const saved = await upsertSavedBook(draft);
  setActiveBookId("word-search", saved.id);
  return saved;
}

export async function saveCrosswordSessionBook(args: {
  existingId: string | null;
  entries: ClueEntry[];
  perPuzzle: number;
  puzzles: SavedCrosswordPuzzle[];
  design: Design;
  lang: WordsLang;
}): Promise<SavedBookProject> {
  const prev = args.existingId ? await loadSavedBook(args.existingId) : null;
  const id = prev?.id ?? makeSessionBookId("crossword");
  const now = new Date().toISOString();
  const fm = prev?.frontMatter?.title
    ? prev.frontMatter
    : readStoredToolFrontMatter("crossword", args.lang);
  const extras = prev?.extras ?? readStoredToolExtras("crossword");
  const synced = getCoverInteriorSnapshot("crossword");
  const usable = args.puzzles.filter((p) => p.cw.placements.length > 1);
  const themes = Array.from(
    new Set(
      [
        ...args.entries.map((e) => (e.theme ?? "").trim()),
        ...usable.map((p) => (p.theme ?? p.title ?? "").trim()),
      ].filter(Boolean),
    ),
  );
  const defaultTitle = bookCopy(args.lang).defaultTitle.crossword;
  const effectiveTitle =
    (!prev && (!fm.title || fm.title === defaultTitle) && themes[0])
      ? args.lang === "es"
        ? `Crucigramas · ${themes[0]}`
        : `${themes[0]} Crosswords`
      : fm.title || defaultTitle;
  const frontMatter: FrontMatter = { ...fm, title: effectiveTitle };

  const itemCount = usable.length || Math.max(1, args.puzzles.length || 1);
  const computedPages = clampKdpPageCount(
    synced?.volumePages?.[0] ??
      estimatePages({
        items: itemCount,
        layout: { perPage: 1, answersPerPage: 2, sectionCount: themes.length },
        frontMatter,
        extras,
        padForKdp: true,
      }),
  );
  const samplePuzzles = usable.length
    ? buildSamplePuzzleSnapshots({
        tool: "crossword",
        items: usable.slice(0, 3).map((p) => ({ cw: p.cw, title: p.title, theme: p.theme })),
      })
    : prev?.samplePuzzles ?? [];

  const draft: SavedBookProject = {
    version: 1,
    id,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
    pinned: prev?.pinned ?? false,
    status: prev?.cover ? prev.status : usable.length > 0 ? "interior-ready" : "draft",
    contentTier: prev?.contentTier ?? "low-content",
    moduleKind: "crossword",
    seriesName: prev?.seriesName ?? "",
    volumeNumber: prev?.volumeNumber,
    tags: prev?.tags ?? ["low-content", "crossword"],
    notes: prev?.notes ?? "",
    lang: args.lang,
    trim: synced?.trim ?? prev?.trim ?? "8.5x11",
    pageCount: computedPages,
    volumePages: synced?.volumePages?.length ? synced.volumePages : [computedPages],
    paperStock: prev?.paperStock ?? "bw-white",
    bleed: prev?.bleed ?? false,
    padForKdp: true,
    frontMatter,
    extras,
    themes,
    itemCount: usable.length || args.puzzles.length,
    itemNoun: "crossword",
    fileBase: prev?.fileBase || slugifyFileBase(effectiveTitle, "crossword-book"),
    design: args.design,
    samplePuzzles,
    interior: {
      kind: "crossword",
      entries: args.entries,
      perPuzzle: args.perPuzzle,
      puzzles: args.puzzles,
      answersPerPage: 2,
    },
    cover: prev?.cover,
  };
  if (!draft.cover && usable.length > 0) {
    draft.cover = buildInitialCoverForBook(draft);
  }
  const saved = await upsertSavedBook(draft);
  setActiveBookId("crossword", saved.id);
  return saved;
}

export async function saveSudokuSessionBook(args: {
  existingId: string | null;
  mix: SudokuMix;
  puzzles: SudokuPuzzle[];
  design: Design;
  lang: WordsLang;
}): Promise<SavedBookProject> {
  const prev = args.existingId ? await loadSavedBook(args.existingId) : null;
  const id = prev?.id ?? makeSessionBookId("sudoku");
  const now = new Date().toISOString();
  const fm = prev?.frontMatter?.title
    ? prev.frontMatter
    : readStoredToolFrontMatter("sudoku", args.lang);
  const extras = prev?.extras ?? readStoredToolExtras("sudoku");
  const synced = getCoverInteriorSnapshot("sudoku");
  const diffs = Array.from(
    new Set(args.puzzles.map((p) => `${p.difficulty[0].toUpperCase()}${p.difficulty.slice(1)}`)),
  );
  const itemCount = Math.max(1, args.puzzles.length);
  const computedPages = clampKdpPageCount(
    synced?.volumePages?.[0] ??
      estimatePages({
        items: itemCount,
        layout: { perPage: 2, answersPerPage: 6, sectionCount: Math.max(0, diffs.length - 1) },
        frontMatter: fm,
        extras,
        padForKdp: true,
      }),
  );
  const samplePuzzles = args.puzzles.length
    ? buildSamplePuzzleSnapshots({ tool: "sudoku", items: args.puzzles.slice(0, 3) })
    : prev?.samplePuzzles ?? [];

  const draft: SavedBookProject = {
    version: 1,
    id,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
    pinned: prev?.pinned ?? false,
    status: prev?.cover ? prev.status : args.puzzles.length > 0 ? "interior-ready" : "draft",
    contentTier: prev?.contentTier ?? "low-content",
    moduleKind: "sudoku",
    seriesName: prev?.seriesName ?? "",
    volumeNumber: prev?.volumeNumber,
    tags: prev?.tags ?? ["low-content", "sudoku"],
    notes: prev?.notes ?? "",
    lang: args.lang,
    trim: synced?.trim ?? prev?.trim ?? "8.5x11",
    pageCount: computedPages,
    volumePages: synced?.volumePages?.length ? synced.volumePages : [computedPages],
    paperStock: prev?.paperStock ?? "bw-white",
    bleed: prev?.bleed ?? false,
    padForKdp: true,
    frontMatter: fm,
    extras,
    themes: diffs,
    itemCount: args.puzzles.length,
    itemNoun: "puzzle",
    fileBase: prev?.fileBase || slugifyFileBase(fm.title, "sudoku-book"),
    design: args.design,
    samplePuzzles,
    interior: {
      kind: "sudoku",
      mix: args.mix,
      puzzles: args.puzzles,
      perPage: 2,
      answersPerPage: 6,
    },
    cover: prev?.cover,
  };
  if (!draft.cover && args.puzzles.length > 0) {
    draft.cover = buildInitialCoverForBook(draft);
  }
  const saved = await upsertSavedBook(draft);
  setActiveBookId("sudoku", saved.id);
  return saved;
}
