import type { PuzzleModel, WordEntry } from "@/components/word-search/model";
import type { WsSettings } from "@/components/word-search/StepSettings";
import type {
  CoverCopyFields,
  CoverDesignPage,
  CoverDocument,
  PaperStockKey,
  SamplePuzzleSnapshot,
} from "@/lib/cover/types";
import type { ClueEntry, Crossword } from "@/lib/crossword/engine";
import type { Design, ToolKind } from "@/lib/design/types";
import type { BookExtras } from "@/lib/print/book";
import type { FrontMatter } from "@/lib/print/frontMatter";
import type { TrimKey } from "@/lib/print/kdp";
import type { SudokuMix, SudokuPuzzle } from "@/lib/sudoku";
import type { WordsLang } from "@/lib/wordsLang";

/**
 * Content-tier classification independent of puzzle generators:
 * - low-content: Journals, notebooks, planners, logbooks, sketchbooks, simple activity books
 * - medium-content: Word search, crossword, sudoku, guided workbooks, themed puzzle collections
 * - high-content: Non-fiction, fiction novels, guides, memoirs, chapter & educational books
 */
export type BookContentTier = "low-content" | "medium-content" | "high-content";

export type BookModuleKind =
  | "word-search"
  | "crossword"
  | "sudoku"
  | "mystery"
  | "lined-journal"
  | "planner-logbook"
  | "activity-workbook"
  | "nonfiction-book"
  | "fiction-novel"
  | "custom-book";

export type BookLifecycleStatus =
  | "draft"
  | "interior-ready"
  | "cover-ready"
  | "ready-to-publish"
  | "published";

export interface SavedCrosswordPuzzle {
  id: number;
  title: string;
  theme?: string;
  entries: ClueEntry[];
  cw: Crossword;
}

export interface SavedBookSection {
  id: string;
  title: string;
  summary?: string;
  pageEstimate: number;
}

export type SavedBookInteriorPayload =
  | {
      kind: "word-search";
      entries: WordEntry[];
      settings: WsSettings;
      puzzles: PuzzleModel[];
      answersPerPage?: 1 | 2 | 4 | 6;
    }
  | {
      kind: "crossword";
      entries: ClueEntry[];
      perPuzzle: number;
      puzzles: SavedCrosswordPuzzle[];
      answersPerPage?: 1 | 2 | 4 | 6;
    }
  | {
      kind: "sudoku";
      mix: SudokuMix;
      puzzles: SudokuPuzzle[];
      perPage?: 1 | 2 | 4 | 6;
      answersPerPage?: 1 | 2 | 4 | 6;
    }
  | {
      kind: "structured-book";
      pageTemplate: "lined" | "dot-grid" | "planner" | "workbook" | "manuscript" | "blank";
      sections: SavedBookSection[];
    };

export interface SavedBookCoverState {
  paperStock: PaperStockKey;
  selectedPresetId: string;
  copy: CoverCopyFields;
  doc: CoverDocument;
  /** Alternative cover sample pages (Adobe Express-style). `doc` always mirrors the active page. */
  pages?: CoverDesignPage[];
  activePageId?: string;
  updatedAt: string;
}

/**
 * Complete persisted Book Project (supports Low, Medium, and High Content books).
 */
export interface SavedBookProject {
  version: 1;
  id: string;
  createdAt: string;
  updatedAt: string;
  pinned: boolean;
  status: BookLifecycleStatus;
  contentTier: BookContentTier;
  moduleKind: BookModuleKind;
  seriesName: string;
  volumeNumber?: number;
  tags: string[];
  notes: string;

  // Print & KDP format specification
  lang: WordsLang;
  trim: TrimKey;
  /** Primary volume page count (even, 24..828 for KDP). */
  pageCount: number;
  volumePages: number[];
  paperStock: PaperStockKey;
  bleed: boolean;
  padForKdp: boolean;

  // Book metadata & front matter
  frontMatter: FrontMatter;
  extras: BookExtras;

  // Outline / themes / chapters summary
  themes: string[];
  itemCount: number;
  itemNoun: string;
  fileBase: string;
  design: Design;

  // Interior preview cards for back cover + full editable interior payload
  samplePuzzles: SamplePuzzleSnapshot[];
  interior: SavedBookInteriorPayload;

  // Saved KDP Cover Studio state
  cover?: SavedBookCoverState;
}

/** Lightweight summary stored in localStorage index for instant 0ms shelf rendering & header counts. */
export interface SavedBookSummary {
  id: string;
  createdAt: string;
  updatedAt: string;
  pinned: boolean;
  status: BookLifecycleStatus;
  contentTier: BookContentTier;
  moduleKind: BookModuleKind;
  title: string;
  subtitle: string;
  author: string;
  seriesName: string;
  volumeNumber?: number;
  lang: WordsLang;
  trim: TrimKey;
  pageCount: number;
  paperStock: PaperStockKey;
  themes: string[];
  itemCount: number;
  itemNoun: string;
  hasCover: boolean;
  coverPresetId?: string;
  tags: string[];
}

export const CONTENT_TIER_META: Record<
  BookContentTier,
  { label: string; shortLabel: string; badgeClass: string; description: string }
> = {
  "low-content": {
    label: "Low Content",
    shortLabel: "Low",
    badgeClass: "bt-tier-low",
    description: "Journals, notebooks, planners, logbooks & simple repeat-page books",
  },
  "medium-content": {
    label: "Medium Content",
    shortLabel: "Medium",
    badgeClass: "bt-tier-medium",
    description: "Word search, crossword, sudoku, activity books & guided workbooks",
  },
  "high-content": {
    label: "High Content",
    shortLabel: "High",
    badgeClass: "bt-tier-high",
    description: "Non-fiction, novels, guides, memoirs & chapter manuscripts",
  },
};

export const MODULE_KIND_META: Record<
  BookModuleKind,
  { label: string; defaultTier: BookContentTier; editorHref?: string; toolKind: ToolKind; itemNoun: string }
> = {
  "word-search": {
    label: "Word Search Book",
    defaultTier: "low-content",
    editorHref: "/word-search",
    toolKind: "word-search",
    itemNoun: "puzzle",
  },
  crossword: {
    label: "Crossword Book",
    defaultTier: "low-content",
    editorHref: "/cross-word",
    toolKind: "crossword",
    itemNoun: "crossword",
  },
  sudoku: {
    label: "Sudoku Book",
    defaultTier: "low-content",
    editorHref: "/sudoku",
    toolKind: "sudoku",
    itemNoun: "puzzle",
  },
  mystery: {
    label: "Mystery Puzzle Book",
    defaultTier: "medium-content",
    editorHref: "/word-search",
    toolKind: "mystery",
    itemNoun: "case",
  },
  "lined-journal": {
    label: "Journal / Notebook",
    defaultTier: "low-content",
    toolKind: "word-search",
    itemNoun: "section",
  },
  "planner-logbook": {
    label: "Planner / Logbook",
    defaultTier: "low-content",
    toolKind: "word-search",
    itemNoun: "section",
  },
  "activity-workbook": {
    label: "Activity / Workbook",
    defaultTier: "medium-content",
    toolKind: "word-search",
    itemNoun: "unit",
  },
  "nonfiction-book": {
    label: "Non-Fiction / Guide",
    defaultTier: "high-content",
    toolKind: "word-search",
    itemNoun: "chapter",
  },
  "fiction-novel": {
    label: "Fiction / Novel",
    defaultTier: "high-content",
    toolKind: "mystery",
    itemNoun: "chapter",
  },
  "custom-book": {
    label: "Custom KDP Book",
    defaultTier: "medium-content",
    toolKind: "word-search",
    itemNoun: "section",
  },
};

export const BOOK_STATUS_META: Record<
  BookLifecycleStatus,
  { label: string; tone: "neutral" | "info" | "success" | "warn" }
> = {
  draft: { label: "Draft", tone: "neutral" },
  "interior-ready": { label: "Interior Ready", tone: "info" },
  "cover-ready": { label: "Cover Ready", tone: "info" },
  "ready-to-publish": { label: "Ready for KDP", tone: "success" },
  published: { label: "Published", tone: "success" },
};
