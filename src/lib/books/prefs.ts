import {
  BOOK_STATUS_META,
  type BookContentTier,
  type BookLifecycleStatus,
  CONTENT_TIER_META,
} from "./types";

export const BOOKS_HUB_PREFS_KEY = "booktol:books-hub-prefs:v1";
const BOOKS_HUB_PREFS_EVENT = "booktol:books-hub-prefs-changed";

export type BooksHubViewMode = "grid" | "table";
export type BooksHubSortBy = "recent" | "title" | "pages";
export type BooksHubTierFilter = "all" | BookContentTier;
export type BooksHubStatusFilter = "all" | BookLifecycleStatus;

export interface BooksHubPrefs {
  viewMode: BooksHubViewMode;
  sortBy: BooksHubSortBy;
  tierFilter: BooksHubTierFilter;
  statusFilter: BooksHubStatusFilter;
  showStarters: boolean;
}

export const DEFAULT_BOOKS_HUB_PREFS: BooksHubPrefs = Object.freeze({
  viewMode: "grid",
  sortBy: "recent",
  tierFilter: "all",
  statusFilter: "all",
  showStarters: false,
});

function isValidTierFilter(v: unknown): v is BooksHubTierFilter {
  return v === "all" || (typeof v === "string" && v in CONTENT_TIER_META);
}

function isValidStatusFilter(v: unknown): v is BooksHubStatusFilter {
  return v === "all" || (typeof v === "string" && v in BOOK_STATUS_META);
}

function isValidViewMode(v: unknown): v is BooksHubViewMode {
  return v === "grid" || v === "table";
}

function isValidSortBy(v: unknown): v is BooksHubSortBy {
  return v === "recent" || v === "title" || v === "pages";
}

export function sanitizeBooksHubPrefs(raw: unknown): BooksHubPrefs {
  if (!raw || typeof raw !== "object") {
    return DEFAULT_BOOKS_HUB_PREFS;
  }
  const obj = raw as Record<string, unknown>;
  return {
    viewMode: isValidViewMode(obj.viewMode) ? obj.viewMode : DEFAULT_BOOKS_HUB_PREFS.viewMode,
    sortBy: isValidSortBy(obj.sortBy) ? obj.sortBy : DEFAULT_BOOKS_HUB_PREFS.sortBy,
    tierFilter: isValidTierFilter(obj.tierFilter) ? obj.tierFilter : DEFAULT_BOOKS_HUB_PREFS.tierFilter,
    statusFilter: isValidStatusFilter(obj.statusFilter)
      ? obj.statusFilter
      : DEFAULT_BOOKS_HUB_PREFS.statusFilter,
    showStarters:
      typeof obj.showStarters === "boolean" ? obj.showStarters : DEFAULT_BOOKS_HUB_PREFS.showStarters,
  };
}

let cachedRaw: string | null | undefined = undefined;
let cachedSnapshot: BooksHubPrefs = DEFAULT_BOOKS_HUB_PREFS;

export function resetBooksHubPrefsCacheForTests(): void {
  cachedRaw = undefined;
  cachedSnapshot = DEFAULT_BOOKS_HUB_PREFS;
}

export function getBooksHubPrefsServerSnapshot(): BooksHubPrefs {
  return DEFAULT_BOOKS_HUB_PREFS;
}

function getStorage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
    const g = globalThis as { localStorage?: Storage };
    if (g.localStorage && typeof g.localStorage.getItem === "function") {
      return g.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function getBooksHubPrefsSnapshot(): BooksHubPrefs {
  const storage = getStorage();
  if (!storage) {
    return DEFAULT_BOOKS_HUB_PREFS;
  }
  let raw: string | null = null;
  try {
    raw = storage.getItem(BOOKS_HUB_PREFS_KEY);
  } catch {
    raw = null;
  }
  if (raw === cachedRaw) {
    return cachedSnapshot;
  }
  cachedRaw = raw;
  if (!raw) {
    cachedSnapshot = DEFAULT_BOOKS_HUB_PREFS;
    return cachedSnapshot;
  }
  try {
    cachedSnapshot = sanitizeBooksHubPrefs(JSON.parse(raw));
  } catch {
    cachedSnapshot = DEFAULT_BOOKS_HUB_PREFS;
  }
  return cachedSnapshot;
}

export function updateBooksHubPrefs(patch: Partial<BooksHubPrefs>): BooksHubPrefs {
  const current = getBooksHubPrefsSnapshot();
  const next = sanitizeBooksHubPrefs({ ...current, ...patch });
  const raw = JSON.stringify(next);
  cachedRaw = raw;
  cachedSnapshot = next;
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(BOOKS_HUB_PREFS_KEY, raw);
    } catch {
      // Ignore private-mode storage quota errors; in-memory cache still updates for session.
    }
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(BOOKS_HUB_PREFS_EVENT));
  }
  return next;
}

export function subscribeBooksHubPrefs(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === BOOKS_HUB_PREFS_KEY) {
      onStoreChange();
    }
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(BOOKS_HUB_PREFS_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(BOOKS_HUB_PREFS_EVENT, onStoreChange);
  };
}
