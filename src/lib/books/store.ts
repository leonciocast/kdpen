import { listedWords, type PuzzleModel, type WordEntry } from "@/components/word-search/model";
import { dirOptsFor, type WsSettings } from "@/components/word-search/StepSettings";
import { bookCopy } from "@/lib/bookCopy";
import {
  PAPER_STOCKS,
  autoFixCoverMargins,
  makeKdpCoverSpec,
} from "@/lib/cover/kdpCover";
import {
  applyCopyToCoverDocument,
  buildDefaultCoverCopy,
  buildSamplePuzzleSnapshots,
  generateCoverSuggestions,
} from "@/lib/cover/suggestions";
import type {
  CoverBookContext,
  CoverCopyFields,
  CoverDocument,
  PaperStockKey,
  SamplePuzzleSnapshot,
} from "@/lib/cover/types";
import {
  type ClueEntry,
  generateCrossword,
  parseClueLine,
} from "@/lib/crossword/engine";
import { templateDesign } from "@/lib/design/templates";
import type { Design, ToolKind } from "@/lib/design/types";
import { generateOneWordSearch } from "@/lib/jobs/run";
import { DEFAULT_EXTRAS, type BookExtras } from "@/lib/print/book";
import { estimatePages } from "@/lib/print/estimate";
import { DEFAULT_FRONT_MATTER, type FrontMatter } from "@/lib/print/frontMatter";
import { KDP_MAX_PAGES, KDP_MIN_PAGES, TRIM_SIZES, type TrimKey } from "@/lib/print/kdp";
import {
  type SudokuDifficulty,
  type SudokuMix,
  generateSudoku,
} from "@/lib/sudoku";
import { splitIntoPuzzles } from "@/lib/wordsearch/bulk";
import { presetFor } from "@/lib/wordsearch/difficulty";
import { allowedDirections, mulberry32 } from "@/lib/wordsearch/engine";
import type { WordsLang } from "@/lib/wordsLang";
import {
  type BookContentTier,
  type BookLifecycleStatus,
  type BookModuleKind,
  MODULE_KIND_META,
  type SavedBookCoverState,
  type SavedBookInteriorPayload,
  type SavedBookProject,
  type SavedBookSection,
  type SavedBookSummary,
  type SavedCrosswordPuzzle,
} from "./types";

export const BOOKS_CHANGED_EVENT = "booktol:books-changed";
const SUMMARY_INDEX_KEY = "booktol.books.index.v1";
const FALLBACK_ITEM_PREFIX = "booktol.books.item.v1.";
const ACTIVE_BOOK_PREFIX = "booktol.books.active.v1.";
const ACCOUNT_KEY_STORAGE = "booktol.books.account.v1";
const IDB_NAME = "booktol-book-vault-v1";
const IDB_STORE = "books";
const MAX_LOCALSTORAGE_ITEM_CHARS = 900_000;

export type BookCloudSyncStatus = "idle" | "syncing" | "synced" | "local-only";

export interface BookCloudSyncSnapshot {
  status: BookCloudSyncStatus;
  accountKey: string | null;
  accountEmail: string;
  lastSyncedAt: string | null;
}

const SERVER_CLOUD_SNAPSHOT: BookCloudSyncSnapshot = {
  status: "idle",
  accountKey: null,
  accountEmail: "",
  lastSyncedAt: null,
};

let cloudSyncSnapshot: BookCloudSyncSnapshot = { ...SERVER_CLOUD_SNAPSHOT };
const pendingCloudPushTimers = new Map<string, ReturnType<typeof setTimeout>>();
let activeCloudSyncPromise: Promise<BookCloudSyncSnapshot> | null = null;
let lastFocusSyncMs = 0;
let focusListenerAttached = false;

const memoryVault = new Map<string, SavedBookProject>();
const listeners = new Set<() => void>();
let hydratePromise: Promise<void> | null = null;
let summarySnapshotCache: { raw: string; list: SavedBookSummary[] } = { raw: "", list: [] };

export function getBookCloudSyncSnapshot(): BookCloudSyncSnapshot {
  return cloudSyncSnapshot;
}

export function getServerBookCloudSyncSnapshot(): BookCloudSyncSnapshot {
  return SERVER_CLOUD_SNAPSHOT;
}

function setCloudSyncSnapshot(patch: Partial<BookCloudSyncSnapshot>): void {
  const next: BookCloudSyncSnapshot = { ...cloudSyncSnapshot, ...patch };
  if (
    next.status === cloudSyncSnapshot.status &&
    next.accountKey === cloudSyncSnapshot.accountKey &&
    next.accountEmail === cloudSyncSnapshot.accountEmail &&
    next.lastSyncedAt === cloudSyncSnapshot.lastSyncedAt
  ) {
    return;
  }
  cloudSyncSnapshot = next;
  notifyVaultListeners();
}

function hasWindow(): boolean {
  return typeof window !== "undefined";
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== "undefined" && indexedDB !== null;
}

export function clampKdpPageCount(pages: number): number {
  const n = Math.round(Number.isFinite(pages) ? pages : 100);
  const clamped = Math.max(KDP_MIN_PAGES, Math.min(KDP_MAX_PAGES, n));
  return clamped % 2 === 1 ? Math.min(KDP_MAX_PAGES, clamped + 1) : clamped;
}

export function slugifyFileBase(title: string, fallback = "kdp-book"): string {
  const slug = String(title || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56);
  return slug || fallback;
}

function makeBookId(prefix = "book"): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function defaultDesignForModule(kind: BookModuleKind): Design {
  if (kind === "crossword") return templateDesign("elegant");
  if (kind === "sudoku") return templateDesign("classic");
  return templateDesign("banner");
}

function defaultPresetForBook(book: Pick<SavedBookProject, "contentTier" | "moduleKind">): string {
  if (book.contentTier === "high-content") {
    return book.moduleKind === "fiction-novel" ? "illustrated-arch" : "luxury-foil";
  }
  if (book.moduleKind === "lined-journal" || book.moduleKind === "planner-logbook") {
    return "amazon-cozy-script";
  }
  if (book.moduleKind === "crossword") return "amazon-crossword-pencil";
  if (book.moduleKind === "mystery") return "amazon-crime-dossier";
  return "amazon-power-words";
}

export function toSavedBookSummary(book: SavedBookProject): SavedBookSummary {
  const title =
    book.frontMatter.title?.trim() ||
    book.cover?.copy.title?.trim() ||
    MODULE_KIND_META[book.moduleKind]?.label ||
    "Untitled Book";
  const subtitle =
    book.frontMatter.subtitle?.trim() ||
    book.cover?.copy.subtitle?.trim() ||
    "";
  const author =
    book.frontMatter.author?.trim() ||
    book.cover?.copy.author?.trim() ||
    "";

  return {
    id: book.id,
    createdAt: book.createdAt,
    updatedAt: book.updatedAt,
    pinned: Boolean(book.pinned),
    status: book.status,
    contentTier: book.contentTier,
    moduleKind: book.moduleKind,
    title,
    subtitle,
    author,
    seriesName: book.seriesName || "",
    volumeNumber: book.volumeNumber,
    lang: book.lang,
    trim: book.trim,
    pageCount: clampKdpPageCount(book.pageCount),
    paperStock: book.paperStock,
    themes: book.themes.slice(0, 24),
    itemCount: book.itemCount,
    itemNoun: book.itemNoun,
    hasCover: Boolean(book.cover?.doc),
    coverPresetId: book.cover?.selectedPresetId,
    tags: book.tags ?? [],
  };
}

function sortSummaries(list: SavedBookSummary[]): SavedBookSummary[] {
  return [...list].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

function notifyVaultListeners(): void {
  listeners.forEach((cb) => cb());
  if (hasWindow()) {
    try {
      window.dispatchEvent(new CustomEvent(BOOKS_CHANGED_EVENT));
    } catch {
      /* ignore custom event error in non-DOM test runners */
    }
  }
}

export function subscribeSavedBooks(cb: () => void): () => void {
  listeners.add(cb);
  if (!hasWindow()) {
    return () => {
      listeners.delete(cb);
    };
  }
  const onStorage = (e: StorageEvent) => {
    if (!e.key || e.key === SUMMARY_INDEX_KEY || e.key.startsWith(FALLBACK_ITEM_PREFIX) || e.key.startsWith(ACTIVE_BOOK_PREFIX)) {
      cb();
    }
  };
  const onCustom = () => cb();
  window.addEventListener("storage", onStorage);
  window.addEventListener(BOOKS_CHANGED_EVENT, onCustom);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(BOOKS_CHANGED_EVENT, onCustom);
  };
}

function readStoredSummaryIndexRaw(): string {
  if (!hasWindow()) {
    const mem = sortSummaries(Array.from(memoryVault.values()).map(toSavedBookSummary));
    return JSON.stringify(mem);
  }
  try {
    const raw = window.localStorage.getItem(SUMMARY_INDEX_KEY);
    if (raw) return raw;
  } catch {
    /* ignore */
  }
  if (memoryVault.size > 0) {
    return JSON.stringify(sortSummaries(Array.from(memoryVault.values()).map(toSavedBookSummary)));
  }
  return "[]";
}

export function listSavedBookSummaries(): SavedBookSummary[] {
  const raw = readStoredSummaryIndexRaw();
  if (raw === summarySnapshotCache.raw) return summarySnapshotCache.list;
  try {
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? sortSummaries(parsed as SavedBookSummary[]) : [];
    summarySnapshotCache = { raw, list };
    return list;
  } catch {
    summarySnapshotCache = { raw: "[]", list: [] };
    return [];
  }
}

function writeSummaryIndex(summaries: SavedBookSummary[]): void {
  const sorted = sortSummaries(summaries);
  const raw = JSON.stringify(sorted);
  summarySnapshotCache = { raw, list: sorted };
  if (!hasWindow()) return;
  try {
    window.localStorage.setItem(SUMMARY_INDEX_KEY, raw);
  } catch {
    /* ignore storage quota */
  }
}

function openBooksIdb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPutBook(book: SavedBookProject): Promise<void> {
  const db = await openBooksIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(book);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function idbGetBook(id: string): Promise<SavedBookProject | null> {
  const db = await openBooksIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(id);
      req.onsuccess = () => {
        const found = (req.result as SavedBookProject | undefined) ?? null;
        db.close();
        resolve(found);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function idbGetAllBooks(): Promise<SavedBookProject[]> {
  const db = await openBooksIdb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? (req.result as SavedBookProject[]) : [];
        db.close();
        resolve(list);
      };
      req.onerror = () => {
        db.close();
        resolve([]);
      };
    } catch {
      db.close();
      resolve([]);
    }
  });
}

async function idbDeleteBook(id: string): Promise<void> {
  const db = await openBooksIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function idbClearAllBooks(): Promise<void> {
  const db = await openBooksIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

function saveBookLocalOnlySync(book: SavedBookProject): SavedBookProject {
  const normalizedPages = clampKdpPageCount(book.pageCount || book.volumePages?.[0] || 100);
  const normalized: SavedBookProject = {
    ...book,
    version: 1,
    createdAt: book.createdAt || new Date().toISOString(),
    updatedAt: book.updatedAt || new Date().toISOString(),
    pageCount: normalizedPages,
    volumePages:
      book.volumePages && book.volumePages.length > 0
        ? [normalizedPages, ...book.volumePages.slice(1).map(clampKdpPageCount)]
        : [normalizedPages],
    fileBase: book.fileBase || slugifyFileBase(book.frontMatter.title || book.id),
  };

  memoryVault.set(normalized.id, normalized);
  const currentSummaries = listSavedBookSummaries().filter((s) => s.id !== normalized.id);
  writeSummaryIndex([toSavedBookSummary(normalized), ...currentSummaries]);

  if (hasWindow()) {
    try {
      const serialized = JSON.stringify(normalized);
      if (serialized.length <= MAX_LOCALSTORAGE_ITEM_CHARS) {
        window.localStorage.setItem(`${FALLBACK_ITEM_PREFIX}${normalized.id}`, serialized);
      }
    } catch {
      /* IndexedDB handles full payload */
    }
  }
  void idbPutBook(normalized);
  return normalized;
}

async function deleteBookLocalOnly(id: string): Promise<void> {
  memoryVault.delete(id);
  writeSummaryIndex(listSavedBookSummaries().filter((s) => s.id !== id));
  if (hasWindow()) {
    try {
      window.localStorage.removeItem(`${FALLBACK_ITEM_PREFIX}${id}`);
      for (const scope of ["word-search", "crossword", "sudoku", "cover-studio"]) {
        if (getActiveBookId(scope) === id) {
          window.localStorage.removeItem(`${ACTIVE_BOOK_PREFIX}${scope}`);
        }
      }
    } catch {
      /* ignore */
    }
  }
  await idbDeleteBook(id);
}

async function clearLocalAccountCache(): Promise<void> {
  const existingIds = listSavedBookSummaries().map((s) => s.id);
  memoryVault.clear();
  writeSummaryIndex([]);
  if (hasWindow()) {
    try {
      for (const id of existingIds) {
        window.localStorage.removeItem(`${FALLBACK_ITEM_PREFIX}${id}`);
      }
      for (const scope of ["word-search", "crossword", "sudoku", "cover-studio"]) {
        window.localStorage.removeItem(`${ACTIVE_BOOK_PREFIX}${scope}`);
      }
    } catch {
      /* ignore */
    }
  }
  await idbClearAllBooks();
  notifyVaultListeners();
}

function scheduleCloudPushForBook(book: SavedBookProject): void {
  if (!hasWindow() || typeof fetch !== "function") return;
  const existingTimer = pendingCloudPushTimers.get(book.id);
  if (existingTimer) clearTimeout(existingTimer);

  const timer = setTimeout(() => {
    pendingCloudPushTimers.delete(book.id);
    const latest = memoryVault.get(book.id) ?? book;
    setCloudSyncSnapshot({ status: "syncing" });
    void fetch(`/api/books/${encodeURIComponent(latest.id)}`, {
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ book: latest }),
    })
      .then(async (res) => {
        if (!res.ok) {
          setCloudSyncSnapshot({ status: "local-only" });
          return;
        }
        const data = (await res.json().catch(() => ({}))) as {
          accountKey?: string;
          status?: string;
          book?: SavedBookProject;
        };
        if (data.accountKey && hasWindow()) {
          try {
            window.localStorage.setItem(ACCOUNT_KEY_STORAGE, data.accountKey);
          } catch {
            /* ignore */
          }
        }
        if (data.status === "skipped-stale" && data.book?.id) {
          saveBookLocalOnlySync(data.book);
          notifyVaultListeners();
        }
        setCloudSyncSnapshot({
          status: "synced",
          accountKey: data.accountKey ?? cloudSyncSnapshot.accountKey,
          lastSyncedAt: new Date().toISOString(),
        });
      })
      .catch(() => {
        setCloudSyncSnapshot({ status: "local-only" });
      });
  }, 260);

  pendingCloudPushTimers.set(book.id, timer);
}

/**
 * Bidirectional Booktol Account Cloud Sync:
 * - Isolates local browser cache if a different Booktol account signs in,
 * - Respects cross-device deletion tombstones,
 * - Pushes any local-only or newer local books up to the signed-in user's Booktol account,
 * - Pulls any cloud-only or newer cloud books down into local IndexedDB + memoryVault.
 */
export async function syncBookVaultWithCloud(opts?: {
  fetchImpl?: typeof fetch;
}): Promise<BookCloudSyncSnapshot> {
  const fetchFn = opts?.fetchImpl ?? (typeof fetch === "function" ? fetch : null);
  if (!fetchFn || (!hasWindow() && !opts?.fetchImpl)) {
    return cloudSyncSnapshot;
  }
  if (activeCloudSyncPromise && !opts?.fetchImpl) return activeCloudSyncPromise;

  const run = (async (): Promise<BookCloudSyncSnapshot> => {
    setCloudSyncSnapshot({ status: "syncing" });
    try {
      const res = await fetchFn("/api/books", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!res.ok) {
        setCloudSyncSnapshot({ status: "local-only" });
        return cloudSyncSnapshot;
      }
      const remote = (await res.json()) as {
        accountKey?: string;
        email?: string;
        summaries?: SavedBookSummary[];
        deleted?: Record<string, string>;
      };
      const accountKey = typeof remote.accountKey === "string" ? remote.accountKey : null;
      const email = typeof remote.email === "string" ? remote.email : "";
      const remoteSummaries = Array.isArray(remote.summaries) ? remote.summaries : [];
      const remoteDeleted = remote.deleted ?? {};

      // Isolate local storage if a different Booktol account signed in on this browser
      if (accountKey && hasWindow()) {
        let prevAccountKey: string | null = null;
        try {
          prevAccountKey = window.localStorage.getItem(ACCOUNT_KEY_STORAGE);
        } catch {
          prevAccountKey = null;
        }
        if (prevAccountKey && prevAccountKey !== accountKey) {
          await clearLocalAccountCache();
        }
        try {
          window.localStorage.setItem(ACCOUNT_KEY_STORAGE, accountKey);
        } catch {
          /* ignore */
        }
      }

      // 1. Apply remote deletion tombstones against older local copies
      let localSummaries = listSavedBookSummaries();
      let changedLocally = false;
      for (const loc of localSummaries) {
        const tomb = remoteDeleted[loc.id];
        if (tomb && tomb >= loc.updatedAt) {
          await deleteBookLocalOnly(loc.id);
          changedLocally = true;
        }
      }
      if (changedLocally) {
        localSummaries = listSavedBookSummaries();
      }

      const localById = new Map(localSummaries.map((s) => [s.id, s]));
      const remoteById = new Map(remoteSummaries.map((s) => [s.id, s]));

      // 2. Push local-only or local-newer books up to the signed-in user's cloud vault
      const toPush: SavedBookProject[] = [];
      for (const loc of localSummaries) {
        const rem = remoteById.get(loc.id);
        const tomb = remoteDeleted[loc.id];
        if (tomb && tomb >= loc.updatedAt) continue;
        if (!rem || loc.updatedAt > rem.updatedAt) {
          const full =
            memoryVault.get(loc.id) ??
            loadSavedBookSync(loc.id) ??
            (await idbGetBook(loc.id));
          if (full) toPush.push(full);
        }
      }
      if (toPush.length > 0) {
        for (let i = 0; i < toPush.length; i += 25) {
          const chunk = toPush.slice(i, i + 25);
          await fetchFn("/api/books", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ books: chunk }),
          }).catch(() => null);
        }
      }

      // 3. Pull cloud-only or cloud-newer books down into local IndexedDB + memoryVault
      const toPullIds: string[] = [];
      for (const rem of remoteSummaries) {
        const loc = localById.get(rem.id);
        if (!loc || rem.updatedAt > loc.updatedAt || !memoryVault.has(rem.id)) {
          toPullIds.push(rem.id);
        }
      }

      if (toPullIds.length > 0) {
        // Merge remote summaries into the local index right away so header count & shelf update immediately
        const mergedMap = new Map<string, SavedBookSummary>();
        for (const s of listSavedBookSummaries()) mergedMap.set(s.id, s);
        for (const rem of remoteSummaries) {
          const cur = mergedMap.get(rem.id);
          if (!cur || rem.updatedAt >= cur.updatedAt) {
            mergedMap.set(rem.id, rem);
          }
        }
        writeSummaryIndex(Array.from(mergedMap.values()));
        notifyVaultListeners();

        for (const id of toPullIds) {
          const itemRes = await fetchFn(`/api/books/${encodeURIComponent(id)}`, {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store",
          }).catch(() => null);
          if (itemRes?.ok) {
            const payload = (await itemRes.json().catch(() => null)) as {
              book?: SavedBookProject;
            } | null;
            if (payload?.book?.id) {
              const curMem = memoryVault.get(payload.book.id);
              if (!curMem || payload.book.updatedAt >= curMem.updatedAt) {
                saveBookLocalOnlySync(payload.book);
              }
            }
          }
        }
      }

      setCloudSyncSnapshot({
        status: "synced",
        accountKey,
        accountEmail: email,
        lastSyncedAt: new Date().toISOString(),
      });
      notifyVaultListeners();
      return cloudSyncSnapshot;
    } catch {
      setCloudSyncSnapshot({ status: "local-only" });
      return cloudSyncSnapshot;
    }
  })();

  if (!opts?.fetchImpl) {
    activeCloudSyncPromise = run.finally(() => {
      activeCloudSyncPromise = null;
    });
    return activeCloudSyncPromise;
  }
  return run;
}

/** Hydrate memoryVault from IndexedDB + localStorage once on client startup, then reconcile with Booktol Cloud Vault. */
export function ensureBookVaultHydrated(): Promise<void> {
  if (hydratePromise) return hydratePromise;
  hydratePromise = (async () => {
    const fromIdb = await idbGetAllBooks();
    for (const b of fromIdb) {
      if (b && b.id) {
        const existing = memoryVault.get(b.id);
        if (!existing || existing.updatedAt <= b.updatedAt) {
          memoryVault.set(b.id, b);
        }
      }
    }
    if (hasWindow()) {
      const idx = listSavedBookSummaries();
      for (const s of idx) {
        if (!memoryVault.has(s.id)) {
          try {
            const raw = window.localStorage.getItem(`${FALLBACK_ITEM_PREFIX}${s.id}`);
            if (raw) {
              const parsed = JSON.parse(raw) as SavedBookProject;
              if (parsed?.id) memoryVault.set(parsed.id, parsed);
            }
          } catch {
            /* ignore */
          }
        }
      }
    }
    if (memoryVault.size > 0) {
      const byId = new Map<string, SavedBookSummary>();
      for (const s of listSavedBookSummaries()) byId.set(s.id, s);
      for (const b of memoryVault.values()) byId.set(b.id, toSavedBookSummary(b));
      writeSummaryIndex(Array.from(byId.values()));
      notifyVaultListeners();
    }

    if (hasWindow()) {
      if (!focusListenerAttached) {
        focusListenerAttached = true;
        window.addEventListener("focus", () => {
          const now = Date.now();
          if (now - lastFocusSyncMs > 15_000) {
            lastFocusSyncMs = now;
            void syncBookVaultWithCloud();
          }
        });
      }
      void syncBookVaultWithCloud();
    }
  })();
  return hydratePromise;
}

export function loadSavedBookSync(id: string | null | undefined): SavedBookProject | null {
  if (!id) return null;
  const mem = memoryVault.get(id);
  if (mem) return mem;
  if (hasWindow()) {
    try {
      const raw = window.localStorage.getItem(`${FALLBACK_ITEM_PREFIX}${id}`);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedBookProject;
        if (parsed?.id) {
          memoryVault.set(parsed.id, parsed);
          return parsed;
        }
      }
    } catch {
      /* ignore */
    }
  }
  return null;
}

export async function loadSavedBook(id: string | null | undefined): Promise<SavedBookProject | null> {
  if (!id) return null;
  const sync = loadSavedBookSync(id);
  if (sync) return sync;
  await ensureBookVaultHydrated();
  const afterHydrate = memoryVault.get(id);
  if (afterHydrate) return afterHydrate;
  const fromIdb = await idbGetBook(id);
  if (fromIdb) {
    memoryVault.set(fromIdb.id, fromIdb);
    return fromIdb;
  }
  if (hasWindow() && typeof fetch === "function") {
    try {
      const res = await fetch(`/api/books/${encodeURIComponent(id)}`, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as { book?: SavedBookProject };
        if (data?.book?.id) {
          const saved = saveBookLocalOnlySync(data.book);
          notifyVaultListeners();
          return saved;
        }
      }
    } catch {
      /* offline fallback */
    }
  }
  return null;
}

export function getActiveBookId(scope: string): string | null {
  if (!hasWindow()) return null;
  try {
    return window.localStorage.getItem(`${ACTIVE_BOOK_PREFIX}${scope}`);
  } catch {
    return null;
  }
}

export function setActiveBookId(scope: string, bookId: string | null): void {
  if (!hasWindow()) return;
  try {
    if (bookId) window.localStorage.setItem(`${ACTIVE_BOOK_PREFIX}${scope}`, bookId);
    else window.localStorage.removeItem(`${ACTIVE_BOOK_PREFIX}${scope}`);
  } catch {
    /* ignore */
  }
  notifyVaultListeners();
}

export function savedBookToCoverContext(
  book: SavedBookProject,
  volumeIndex = 0,
): CoverBookContext {
  const toolKind: ToolKind = MODULE_KIND_META[book.moduleKind]?.toolKind ?? "word-search";
  const pages =
    book.volumePages && book.volumePages.length > 0
      ? book.volumePages.map(clampKdpPageCount)
      : [clampKdpPageCount(book.pageCount)];
  const safeVol = Math.max(0, Math.min(volumeIndex, pages.length - 1));
  return {
    tool: toolKind,
    trim: TRIM_SIZES[book.trim] ? book.trim : "8.5x11",
    volumePages: pages,
    volumeIndex: safeVol,
    itemCount: Math.max(1, book.itemCount || book.themes.length || 1),
    itemNoun: book.itemNoun || MODULE_KIND_META[book.moduleKind]?.itemNoun || "section",
    themes: book.themes,
    frontMatter: book.frontMatter,
    interiorDesign: book.design ?? defaultDesignForModule(book.moduleKind),
    lang: book.lang,
    fileBase: book.fileBase || slugifyFileBase(book.frontMatter.title),
    samplePuzzles: book.samplePuzzles ?? [],
  };
}

export function buildInitialCoverForBook(
  book: SavedBookProject,
  preferredPresetId?: string,
): SavedBookCoverState {
  const ctx = savedBookToCoverContext(book, 0);
  const stock: PaperStockKey = PAPER_STOCKS[book.paperStock] ? book.paperStock : "bw-white";
  const copy = buildDefaultCoverCopy(ctx);
  if (book.frontMatter.title?.trim()) copy.title = book.frontMatter.title.trim();
  if (book.frontMatter.subtitle?.trim()) copy.subtitle = book.frontMatter.subtitle.trim();
  if (book.frontMatter.author?.trim()) copy.author = book.frontMatter.author.trim();
  if (copy.title) copy.spineTitle = copy.title;

  const suggestions = generateCoverSuggestions(ctx, stock, copy);
  const targetPreset = preferredPresetId || defaultPresetForBook(book);
  const picked = suggestions.find((s) => s.doc.presetId === targetPreset) ?? suggestions[0];
  const spec = makeKdpCoverSpec(ctx.trim, ctx.volumePages[0] ?? 100, stock);
  const syncedDoc = autoFixCoverMargins(applyCopyToCoverDocument(picked.doc, copy, spec), spec);
  return {
    paperStock: stock,
    selectedPresetId: picked.doc.presetId,
    copy,
    doc: syncedDoc,
    updatedAt: new Date().toISOString(),
  };
}

export function ensureSavedBookCover(book: SavedBookProject): SavedBookCoverState {
  if (book.cover?.doc && Array.isArray(book.cover.doc.layers)) {
    const stock: PaperStockKey = PAPER_STOCKS[book.cover.paperStock]
      ? book.cover.paperStock
      : PAPER_STOCKS[book.paperStock]
        ? book.paperStock
        : "bw-white";
    const spec = makeKdpCoverSpec(book.trim, clampKdpPageCount(book.pageCount), stock);
    return {
      ...book.cover,
      paperStock: stock,
      doc: {
        ...book.cover.doc,
        paperStock: stock,
        layers: book.cover.doc.layers.map((l) =>
          l.role === "spine-title"
            ? { ...l, visible: spec.spineAllowed && Boolean((book.cover!.copy.spineTitle || book.cover!.copy.title).trim()) }
            : l,
        ),
      },
    };
  }
  return buildInitialCoverForBook(book);
}

export function upsertSavedBookSync(book: SavedBookProject): SavedBookProject {
  const now = new Date().toISOString();
  const saved = saveBookLocalOnlySync({
    ...book,
    createdAt: book.createdAt || now,
    updatedAt: now,
  });
  scheduleCloudPushForBook(saved);
  notifyVaultListeners();
  return saved;
}

export async function upsertSavedBook(book: SavedBookProject): Promise<SavedBookProject> {
  const saved = upsertSavedBookSync(book);
  await idbPutBook(saved);
  return saved;
}

export async function deleteSavedBook(id: string): Promise<void> {
  const pending = pendingCloudPushTimers.get(id);
  if (pending) {
    clearTimeout(pending);
    pendingCloudPushTimers.delete(id);
  }
  await deleteBookLocalOnly(id);
  notifyVaultListeners();

  if (hasWindow() && typeof fetch === "function") {
    setCloudSyncSnapshot({ status: "syncing" });
    void fetch(`/api/books/${encodeURIComponent(id)}`, {
      method: "DELETE",
      credentials: "same-origin",
    })
      .then((res) => {
        setCloudSyncSnapshot({
          status: res.ok ? "synced" : "local-only",
          lastSyncedAt: res.ok ? new Date().toISOString() : cloudSyncSnapshot.lastSyncedAt,
        });
      })
      .catch(() => {
        setCloudSyncSnapshot({ status: "local-only" });
      });
  }
}

export async function togglePinSavedBook(id: string): Promise<SavedBookProject | null> {
  const book = await loadSavedBook(id);
  if (!book) return null;
  return upsertSavedBook({ ...book, pinned: !book.pinned });
}

export interface BookDetailsPatch {
  title?: string;
  subtitle?: string;
  author?: string;
  imprint?: string;
  isbn?: string;
  dedication?: string;
  seriesName?: string;
  volumeNumber?: number;
  contentTier?: BookContentTier;
  moduleKind?: BookModuleKind;
  status?: BookLifecycleStatus;
  lang?: WordsLang;
  trim?: TrimKey;
  pageCount?: number;
  paperStock?: PaperStockKey;
  notes?: string;
  tags?: string[];
  syncCoverCopy?: boolean;
}

function rescaleCoverDocumentForSpecChange(
  doc: CoverDocument,
  prevTrim: TrimKey,
  prevPages: number,
  prevStock: PaperStockKey,
  nextTrim: TrimKey,
  nextPages: number,
  nextStock: PaperStockKey,
): CoverDocument {
  if (prevTrim === nextTrim) return { ...doc, paperStock: nextStock };
  const prevSpec = makeKdpCoverSpec(prevTrim, prevPages, prevStock);
  const nextSpec = makeKdpCoverSpec(nextTrim, nextPages, nextStock);
  const sx = nextSpec.trimWidth / Math.max(1, prevSpec.trimWidth);
  const sy = nextSpec.trimHeight / Math.max(1, prevSpec.trimHeight);
  const fontScale = Math.min(sx, sy);
  const spreadSx = nextSpec.fullWidth / Math.max(1, prevSpec.fullWidth);
  const spreadSy = nextSpec.fullHeight / Math.max(1, prevSpec.fullHeight);

  return {
    ...doc,
    paperStock: nextStock,
    layers: doc.layers.map((layer) => {
      if (layer.anchor === "spine") {
        return {
          ...layer,
          y: Number((layer.y * sy).toFixed(3)),
          h: Number((layer.h * sy).toFixed(3)),
        };
      }
      const rx = layer.anchor === "spread" ? spreadSx : sx;
      const ry = layer.anchor === "spread" ? spreadSy : sy;
      const scaled = {
        ...layer,
        x: Number((layer.x * rx).toFixed(3)),
        y: Number((layer.y * ry).toFixed(3)),
        w: Number((layer.w * rx).toFixed(3)),
        h: Number((layer.h * ry).toFixed(3)),
      };
      if (scaled.kind === "text" || scaled.kind === "badge") {
        return {
          ...scaled,
          fontSizePt: Math.max(7, Math.round(scaled.fontSizePt * fontScale)),
        };
      }
      return scaled;
    }),
  };
}

/**
 * Updates book metadata, KDP format specs, and automatically synchronizes
 * the book's saved CoverDocument (title, subtitle, author, spine text, paper stock, safe zones).
 */
export async function updateSavedBookDetails(
  id: string,
  patch: BookDetailsPatch,
): Promise<SavedBookProject | null> {
  const book = await loadSavedBook(id);
  if (!book) return null;

  const nextFm: FrontMatter = {
    ...book.frontMatter,
    ...(patch.title !== undefined ? { title: patch.title } : {}),
    ...(patch.subtitle !== undefined ? { subtitle: patch.subtitle } : {}),
    ...(patch.author !== undefined ? { author: patch.author } : {}),
    ...(patch.imprint !== undefined ? { imprint: patch.imprint } : {}),
    ...(patch.isbn !== undefined ? { isbn: patch.isbn } : {}),
    ...(patch.dedication !== undefined ? { dedication: patch.dedication } : {}),
  };

  const nextTrim: TrimKey = patch.trim && TRIM_SIZES[patch.trim] ? patch.trim : book.trim;
  const nextPages = patch.pageCount !== undefined ? clampKdpPageCount(patch.pageCount) : book.pageCount;
  const nextStock: PaperStockKey =
    patch.paperStock && PAPER_STOCKS[patch.paperStock] ? patch.paperStock : book.paperStock;

  let nextCover = book.cover;
  if (nextCover?.doc) {
    const syncCopy = patch.syncCoverCopy !== false;
    const prevCopy = nextCover.copy;
    const nextCopy: CoverCopyFields = syncCopy
      ? {
          ...prevCopy,
          ...(patch.title !== undefined
            ? {
                title: patch.title,
                spineTitle:
                  !prevCopy.spineTitle || prevCopy.spineTitle === prevCopy.title
                    ? patch.title
                    : prevCopy.spineTitle,
              }
            : {}),
          ...(patch.subtitle !== undefined ? { subtitle: patch.subtitle } : {}),
          ...(patch.author !== undefined ? { author: patch.author } : {}),
        }
      : prevCopy;

    const rescaledDoc = rescaleCoverDocumentForSpecChange(
      nextCover.doc,
      book.trim,
      book.pageCount,
      nextCover.paperStock,
      nextTrim,
      nextPages,
      nextStock,
    );
    const nextSpec = makeKdpCoverSpec(nextTrim, nextPages, nextStock);
    const updatedDoc = autoFixCoverMargins(
      applyCopyToCoverDocument(rescaledDoc, nextCopy, nextSpec),
      nextSpec,
    );
    // Keep every alternative cover sample page in sync with the new trim / page count too.
    const rescaledPages = nextCover.pages?.map((p) =>
      p.id === nextCover?.activePageId
        ? { ...p, doc: updatedDoc }
        : {
            ...p,
            doc: autoFixCoverMargins(
              rescaleCoverDocumentForSpecChange(
                p.doc,
                book.trim,
                book.pageCount,
                nextCover!.paperStock,
                nextTrim,
                nextPages,
                nextStock,
              ),
              nextSpec,
            ),
          },
    );
    nextCover = {
      ...nextCover,
      paperStock: nextStock,
      copy: nextCopy,
      doc: updatedDoc,
      ...(rescaledPages ? { pages: rescaledPages } : {}),
      updatedAt: new Date().toISOString(),
    };
  }

  return upsertSavedBook({
    ...book,
    frontMatter: nextFm,
    seriesName: patch.seriesName !== undefined ? patch.seriesName : book.seriesName,
    volumeNumber: patch.volumeNumber !== undefined ? patch.volumeNumber : book.volumeNumber,
    contentTier: patch.contentTier ?? book.contentTier,
    moduleKind: patch.moduleKind ?? book.moduleKind,
    status: patch.status ?? book.status,
    lang: patch.lang ?? book.lang,
    trim: nextTrim,
    pageCount: nextPages,
    volumePages: [nextPages, ...book.volumePages.slice(1)],
    paperStock: nextStock,
    notes: patch.notes !== undefined ? patch.notes : book.notes,
    tags: patch.tags !== undefined ? patch.tags : book.tags,
    fileBase: patch.title ? slugifyFileBase(patch.title, book.fileBase) : book.fileBase,
    cover: nextCover,
  });
}

export async function saveBookCoverState(
  id: string,
  cover: Omit<SavedBookCoverState, "updatedAt">,
): Promise<SavedBookProject | null> {
  const book = await loadSavedBook(id);
  if (!book) return null;
  const nextFm: FrontMatter = {
    ...book.frontMatter,
    title: cover.copy.title?.trim() || book.frontMatter.title,
    subtitle: cover.copy.subtitle?.trim() || book.frontMatter.subtitle,
    author: cover.copy.author?.trim() || book.frontMatter.author,
  };
  const nextStatus: BookLifecycleStatus =
    book.status === "draft" || book.status === "interior-ready" ? "cover-ready" : book.status;

  return upsertSavedBook({
    ...book,
    paperStock: cover.paperStock,
    frontMatter: nextFm,
    status: nextStatus,
    cover: {
      ...cover,
      updatedAt: new Date().toISOString(),
    },
  });
}

function recomputePuzzleMetrics(
  book: SavedBookProject,
  interior: SavedBookInteriorPayload,
): Pick<SavedBookProject, "themes" | "itemCount" | "pageCount" | "volumePages" | "samplePuzzles"> {
  if (interior.kind === "word-search") {
    const finished = interior.puzzles.filter((p) => p.grid);
    const themes = Array.from(
      new Set(
        [
          ...interior.entries.map((e) => (e.theme ?? "").trim()),
          ...finished.map((p) => (p.theme ?? p.title ?? "").trim()),
        ].filter(Boolean),
      ),
    );
    const itemCount = finished.length || interior.puzzles.length;
    const pages = clampKdpPageCount(
      estimatePages({
        items: Math.max(1, itemCount),
        layout: { perPage: 1, answersPerPage: interior.answersPerPage ?? 4, sectionCount: themes.length },
        frontMatter: book.frontMatter,
        extras: book.extras,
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
      : book.samplePuzzles;
    return { themes, itemCount, pageCount: pages, volumePages: [pages], samplePuzzles };
  }

  if (interior.kind === "crossword") {
    const usable = interior.puzzles.filter((p) => p.cw.placements.length > 1);
    const themes = Array.from(
      new Set(
        [
          ...interior.entries.map((e) => (e.theme ?? "").trim()),
          ...usable.map((p) => (p.theme ?? p.title ?? "").trim()),
        ].filter(Boolean),
      ),
    );
    const itemCount = usable.length || interior.puzzles.length;
    const pages = clampKdpPageCount(
      estimatePages({
        items: Math.max(1, itemCount),
        layout: { perPage: 1, answersPerPage: interior.answersPerPage ?? 2, sectionCount: themes.length },
        frontMatter: book.frontMatter,
        extras: book.extras,
        padForKdp: true,
      }),
    );
    const samplePuzzles = usable.length
      ? buildSamplePuzzleSnapshots({
          tool: "crossword",
          items: usable.slice(0, 3).map((p) => ({ cw: p.cw, title: p.title, theme: p.theme })),
        })
      : book.samplePuzzles;
    return { themes, itemCount, pageCount: pages, volumePages: [pages], samplePuzzles };
  }

  if (interior.kind === "sudoku") {
    const diffs = Array.from(
      new Set(interior.puzzles.map((p) => `${p.difficulty[0].toUpperCase()}${p.difficulty.slice(1)}`)),
    );
    const itemCount = interior.puzzles.length;
    const pages = clampKdpPageCount(
      estimatePages({
        items: Math.max(1, itemCount),
        layout: {
          perPage: interior.perPage ?? 2,
          answersPerPage: interior.answersPerPage ?? 6,
          sectionCount: Math.max(0, diffs.length - 1),
        },
        frontMatter: book.frontMatter,
        extras: book.extras,
        padForKdp: true,
      }),
    );
    const samplePuzzles = interior.puzzles.length
      ? buildSamplePuzzleSnapshots({ tool: "sudoku", items: interior.puzzles.slice(0, 3) })
      : book.samplePuzzles;
    return { themes: diffs, itemCount, pageCount: pages, volumePages: [pages], samplePuzzles };
  }

  const themes = interior.sections.map((s) => s.title.trim()).filter(Boolean);
  const sumPages = interior.sections.reduce((acc, s) => acc + Math.max(1, s.pageEstimate || 0), 0);
  const pages = sumPages > 0 ? clampKdpPageCount(sumPages + 6) : book.pageCount;
  return {
    themes,
    itemCount: Math.max(1, interior.sections.length),
    pageCount: pages,
    volumePages: [pages],
    samplePuzzles: book.samplePuzzles,
  };
}

/** Rename a theme or chapter directly on a saved book (syncing entries, puzzles, and sections). */
export async function renameSavedBookTheme(
  id: string,
  oldTheme: string,
  newTheme: string,
): Promise<SavedBookProject | null> {
  const book = await loadSavedBook(id);
  const cleanOld = oldTheme.trim();
  const cleanNew = newTheme.trim();
  if (!book || !cleanOld || !cleanNew || cleanOld === cleanNew) return book;

  let nextInterior: SavedBookInteriorPayload = book.interior;
  if (book.interior.kind === "word-search") {
    nextInterior = {
      ...book.interior,
      entries: book.interior.entries.map((e) =>
        (e.theme ?? "").trim() === cleanOld ? { ...e, theme: cleanNew } : e,
      ),
      puzzles: book.interior.puzzles.map((p) => {
        const matchesTheme = (p.theme ?? "").trim() === cleanOld;
        const nextTitle =
          p.title === cleanOld
            ? cleanNew
            : matchesTheme && p.title.startsWith(`${cleanOld} `)
              ? `${cleanNew}${p.title.slice(cleanOld.length)}`
              : p.title;
        return matchesTheme || p.title === cleanOld
          ? { ...p, theme: matchesTheme ? cleanNew : p.theme, title: nextTitle }
          : p;
      }),
    };
  } else if (book.interior.kind === "crossword") {
    nextInterior = {
      ...book.interior,
      entries: book.interior.entries.map((e) =>
        (e.theme ?? "").trim() === cleanOld ? { ...e, theme: cleanNew } : e,
      ),
      puzzles: book.interior.puzzles.map((p) => {
        const matchesTheme = (p.theme ?? "").trim() === cleanOld;
        const nextTitle =
          p.title === cleanOld
            ? cleanNew
            : matchesTheme && p.title.startsWith(`${cleanOld} `)
              ? `${cleanNew}${p.title.slice(cleanOld.length)}`
              : p.title;
        return matchesTheme || p.title === cleanOld
          ? {
              ...p,
              theme: matchesTheme ? cleanNew : p.theme,
              title: nextTitle,
              entries: p.entries.map((e) => ((e.theme ?? "").trim() === cleanOld ? { ...e, theme: cleanNew } : e)),
            }
          : p;
      }),
    };
  } else if (book.interior.kind === "structured-book") {
    nextInterior = {
      ...book.interior,
      sections: book.interior.sections.map((s) =>
        s.title.trim() === cleanOld ? { ...s, title: cleanNew } : s,
      ),
    };
  }

  const metrics = recomputePuzzleMetrics(book, nextInterior);
  const nextThemes =
    metrics.themes.length > 0
      ? metrics.themes
      : book.themes.map((t) => (t.trim() === cleanOld ? cleanNew : t));

  return upsertSavedBook({
    ...book,
    interior: nextInterior,
    ...metrics,
    themes: nextThemes,
  });
}

/** Remove a theme or chapter (and its items/puzzles) from a saved book. */
export async function removeSavedBookTheme(
  id: string,
  themeName: string,
): Promise<SavedBookProject | null> {
  const book = await loadSavedBook(id);
  const target = themeName.trim();
  if (!book || !target) return book;

  let nextInterior: SavedBookInteriorPayload = book.interior;
  if (book.interior.kind === "word-search") {
    nextInterior = {
      ...book.interior,
      entries: book.interior.entries.filter((e) => (e.theme ?? "").trim() !== target),
      puzzles: book.interior.puzzles.filter(
        (p) => (p.theme ?? "").trim() !== target && p.title.trim() !== target,
      ),
    };
  } else if (book.interior.kind === "crossword") {
    nextInterior = {
      ...book.interior,
      entries: book.interior.entries.filter((e) => (e.theme ?? "").trim() !== target),
      puzzles: book.interior.puzzles.filter(
        (p) => (p.theme ?? "").trim() !== target && p.title.trim() !== target,
      ),
    };
  } else if (book.interior.kind === "structured-book") {
    nextInterior = {
      ...book.interior,
      sections: book.interior.sections.filter((s) => s.title.trim() !== target),
    };
  }

  const metrics = recomputePuzzleMetrics(book, nextInterior);
  const remainingThemes =
    book.interior.kind === "sudoku"
      ? book.themes.filter((t) => t.trim() !== target)
      : metrics.themes;

  return upsertSavedBook({
    ...book,
    interior: nextInterior,
    ...metrics,
    themes: remainingThemes,
  });
}

export interface AddThemeOrSectionInput {
  name: string;
  /** Words (for Word Search), "WORD - clue" lines (for Crossword), or summary notes (for Structured books). */
  itemsText?: string;
  /** Page count for structured Low/Medium/High-Content chapters/sections, or puzzle count for Sudoku. */
  countOrPages?: number;
  sudokuDifficulty?: SudokuDifficulty;
}

/**
 * Adds a brand-new theme, puzzle batch, or chapter/section directly to a saved book
 * and builds its live puzzle grid immediately so the book and cover stay 100% ready.
 */
export async function addThemeOrSectionToSavedBook(
  id: string,
  input: AddThemeOrSectionInput,
): Promise<SavedBookProject | null> {
  const book = await loadSavedBook(id);
  const themeName = input.name.trim();
  if (!book || !themeName) return book;

  let nextInterior: SavedBookInteriorPayload = book.interior;

  if (book.interior.kind === "word-search") {
    const rawTokens = (input.itemsText || "")
      .split(/[\n,;]+/)
      .map((w) => w.trim().toUpperCase())
      .filter((w) => w.replace(/[^A-ZÑÁÉÍÓÚÜ]/gi, "").length >= 3);

    const defaultWords =
      book.lang === "es"
        ? ["OTOÑO", "BOSQUE", "LECTURA", "CALMA", "CAFÉ", "LLUVIA", "HOGAR", "MANTA", "LIBRO", "PASEO"]
        : ["AUTUMN", "FOREST", "READING", "COZY", "COFFEE", "BREEZE", "HARVEST", "LANTERN", "JOURNAL", "RELAX"];
    const words = rawTokens.length > 0 ? Array.from(new Set(rawTokens)) : defaultWords;
    const addedEntries: WordEntry[] = words.map((word) => ({ word, theme: themeName }));

    const settings = book.interior.settings;
    const preset = presetFor(settings.difficulty);
    const dirs = allowedDirections(settings.dirOpts);
    const specs = splitIntoPuzzles(addedEntries, {
      wordsPerPuzzle: settings.wordsPerPuzzle || 15,
      size: settings.sizeMode === "auto" ? "auto" : settings.gridSize,
      density: preset.density,
      groupByTheme: true,
      lang: book.lang,
    });
    let nextId = book.interior.puzzles.reduce((m, p) => Math.max(m, p.id), 0) + 1;
    const builtPuzzles: PuzzleModel[] = specs.map((spec, idx) => {
      const g = generateOneWordSearch(
        {
          title: spec.title || themeName,
          theme: themeName,
          words: spec.words,
          size: spec.size,
          shape: "square",
        },
        {
          dirs: dirs.length ? dirs : preset.dirs,
          overlapWeight: preset.overlapWeight,
          decoys: preset.decoys,
          lang: book.lang,
        },
        101 + nextId + idx,
      );
      return {
        id: nextId++,
        title: g.title || themeName,
        theme: themeName,
        size: g.size,
        baseSize: g.baseSize,
        words: g.words,
        placements: g.placements,
        grid: g.grid,
        unplaced: g.unplaced,
        warnings: g.warnings,
      };
    });

    nextInterior = {
      ...book.interior,
      entries: [...book.interior.entries, ...addedEntries],
      puzzles: [...book.interior.puzzles, ...builtPuzzles],
    };
  } else if (book.interior.kind === "crossword") {
    const lines = (input.itemsText || "")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    const parsedEntries: ClueEntry[] = [];
    for (const line of lines) {
      const r = parseClueLine(line, book.lang);
      if (!("error" in r)) {
        parsedEntries.push({ ...r, theme: themeName });
      } else {
        const cleanWord = line.replace(/[^A-Za-zÑñÁÉÍÓÚÜáéíóúü ]/g, "").trim().toUpperCase();
        if (cleanWord.length >= 3) {
          parsedEntries.push({
            answer: cleanWord,
            clue: book.lang === "es" ? `Pista de ${themeName}` : `${themeName} clue`,
            theme: themeName,
          });
        }
      }
    }
    if (parsedEntries.length < 2) {
      const fallback =
        book.lang === "es"
          ? [
              { answer: "LIBRO", clue: "Obra impresa con páginas", theme: themeName },
              { answer: "PLUMA", clue: "Instrumento clásico para escribir", theme: themeName },
              { answer: "LECTOR", clue: "Persona que disfruta leer", theme: themeName },
              { answer: "MENTE", clue: "Centro del pensamiento", theme: themeName },
            ]
          : [
              { answer: "NOVEL", clue: "Long work of fiction", theme: themeName },
              { answer: "PENCIL", clue: "Graphite writing tool", theme: themeName },
              { answer: "READER", clue: "Book lover", theme: themeName },
              { answer: "BRAIN", clue: "Puzzle-solving organ", theme: themeName },
            ];
      parsedEntries.push(...fallback);
    }
    const nextId = book.interior.puzzles.reduce((m, p) => Math.max(m, p.id), 0) + 1;
    const cw = generateCrossword(parsedEntries, mulberry32(41 + nextId), 40, "square");
    const addedPuzzle: SavedCrosswordPuzzle = {
      id: nextId,
      title: themeName,
      theme: themeName,
      entries: parsedEntries,
      cw,
    };
    nextInterior = {
      ...book.interior,
      entries: [...book.interior.entries, ...parsedEntries],
      puzzles: [...book.interior.puzzles, addedPuzzle],
    };
  } else if (book.interior.kind === "sudoku") {
    const diff: SudokuDifficulty = input.sudokuDifficulty ?? "medium";
    const addCount = Math.max(1, Math.min(50, Math.round(input.countOrPages ?? 4)));
    const added = Array.from({ length: addCount }, () => generateSudoku(diff));
    const nextMix: SudokuMix = {
      ...book.interior.mix,
      [diff]: (book.interior.mix[diff] ?? 0) + addCount,
    };
    nextInterior = {
      ...book.interior,
      mix: nextMix,
      puzzles: [...book.interior.puzzles, ...added],
    };
  } else {
    const addedSection: SavedBookSection = {
      id: makeBookId("sec"),
      title: themeName,
      summary: input.itemsText?.trim() || "",
      pageEstimate: Math.max(2, Math.round(input.countOrPages ?? 12)),
    };
    nextInterior = {
      ...book.interior,
      sections: [...book.interior.sections, addedSection],
    };
  }

  const metrics = recomputePuzzleMetrics(book, nextInterior);
  const mergedThemes = Array.from(new Set([...book.themes, ...metrics.themes, themeName]));

  return upsertSavedBook({
    ...book,
    interior: nextInterior,
    ...metrics,
    themes: mergedThemes,
  });
}

/** Duplicate a saved book (optionally incrementing Volume N -> Volume N + 1 for a series). */
export async function duplicateSavedBook(
  id: string,
  options?: { asNextVolume?: boolean },
): Promise<SavedBookProject | null> {
  const source = await loadSavedBook(id);
  if (!source) return null;

  const asNext = Boolean(options?.asNextVolume);
  const nextVol = asNext ? (source.volumeNumber ?? 1) + 1 : source.volumeNumber;
  const baseTitle = source.frontMatter.title?.trim() || "Untitled Book";
  const strippedTitle = baseTitle.replace(/\s*(?:·|-|:)?\s*(?:Vol(?:ume|\.)?|Tomo)\s*\d+\s*$/i, "").trim();
  const nextTitle = asNext
    ? source.lang === "es"
      ? `${strippedTitle} · Volumen ${nextVol}`
      : `${strippedTitle} · Volume ${nextVol}`
    : `${baseTitle} (Copy)`;

  const now = new Date().toISOString();
  const cloned: SavedBookProject = JSON.parse(JSON.stringify(source)) as SavedBookProject;
  cloned.id = makeBookId(source.moduleKind);
  cloned.createdAt = now;
  cloned.updatedAt = now;
  cloned.pinned = false;
  cloned.status = source.cover ? "cover-ready" : "draft";
  cloned.volumeNumber = nextVol;
  cloned.seriesName = source.seriesName || (asNext ? strippedTitle : "");
  cloned.frontMatter = {
    ...cloned.frontMatter,
    title: nextTitle,
    isbn: "",
  };
  cloned.fileBase = slugifyFileBase(nextTitle);

  if (cloned.cover?.doc) {
    const spec = makeKdpCoverSpec(cloned.trim, cloned.pageCount, cloned.cover.paperStock);
    const nextCopy: CoverCopyFields = {
      ...cloned.cover.copy,
      title: nextTitle,
      spineTitle: nextTitle,
    };
    cloned.cover = {
      ...cloned.cover,
      copy: nextCopy,
      doc: autoFixCoverMargins(applyCopyToCoverDocument(cloned.cover.doc, nextCopy, spec), spec),
      updatedAt: now,
    };
  }

  return upsertSavedBook(cloned);
}

export interface CreateStandaloneBookInput {
  title: string;
  subtitle?: string;
  author?: string;
  seriesName?: string;
  volumeNumber?: number;
  contentTier: BookContentTier;
  moduleKind: BookModuleKind;
  lang?: WordsLang;
  trim?: TrimKey;
  pageCount?: number;
  paperStock?: PaperStockKey;
  themes?: string[];
  preferredPresetId?: string;
}

/**
 * Creates a complete SavedBookProject for ANY Low, Medium, or High Content book
 * so the user can jump straight into the Cover Studio or edit themes/chapters immediately.
 */
export function buildStandaloneBookProject(input: CreateStandaloneBookInput): SavedBookProject {
  const now = new Date().toISOString();
  const lang: WordsLang = input.lang ?? "en";
  const trim: TrimKey = input.trim && TRIM_SIZES[input.trim] ? input.trim : input.contentTier === "high-content" ? "6x9" : "8.5x11";
  const paperStock: PaperStockKey =
    input.paperStock && PAPER_STOCKS[input.paperStock]
      ? input.paperStock
      : input.contentTier === "high-content"
        ? "bw-cream"
        : "bw-white";
  const pageCount = clampKdpPageCount(
    input.pageCount ?? (input.contentTier === "high-content" ? 180 : input.contentTier === "low-content" ? 110 : 100),
  );
  const title = input.title.trim() || (lang === "es" ? "Mi Nuevo Libro KDP" : "My New KDP Book");
  const subtitle =
    input.subtitle?.trim() ??
    (input.contentTier === "high-content"
      ? lang === "es"
        ? "Edición completa paso a paso"
        : "A Complete Step-by-Step Guide"
      : input.contentTier === "low-content"
        ? lang === "es"
          ? "Formato amplio y cómodo para uso diario"
          : "Spacious Daily Layout for Mindful Writing & Focus"
        : lang === "es"
          ? "Edición en letra grande con soluciones completas"
          : "Large-Print Edition with Complete Solutions");

  const rawThemes =
    input.themes && input.themes.length > 0
      ? input.themes.map((t) => t.trim()).filter(Boolean)
      : input.contentTier === "high-content"
        ? lang === "es"
          ? ["Capítulo 1: Fundamentos", "Capítulo 2: Estrategia Práctica", "Capítulo 3: Plan de Acción"]
          : ["Chapter 1: Foundations", "Chapter 2: Practical Framework", "Chapter 3: Action Blueprint"]
        : input.contentTier === "low-content" &&
            input.moduleKind !== "word-search" &&
            input.moduleKind !== "crossword" &&
            input.moduleKind !== "sudoku"
          ? lang === "es"
            ? ["Metas Semanales", "Páginas Diarias", "Notas y Reflexiones"]
            : ["Weekly Goals", "Daily Pages", "Notes & Reflections"]
          : lang === "es"
            ? ["Otoño Dorado", "Tardes de Café", "Naturaleza y Bosque"]
            : ["Autumn Harvest", "Cozy Coffeehouse", "Botanical Garden"];

  const frontMatter: FrontMatter = {
    ...DEFAULT_FRONT_MATTER,
    title,
    subtitle,
    author: input.author?.trim() || "",
    year: String(new Date().getFullYear()),
  };

  const design = defaultDesignForModule(input.moduleKind);
  let interior: SavedBookInteriorPayload;
  let samplePuzzles: SamplePuzzleSnapshot[] = [];
  let itemCount = rawThemes.length;
  const itemNoun = MODULE_KIND_META[input.moduleKind]?.itemNoun ?? "section";

  if (input.moduleKind === "word-search") {
    const themeWordBankEs: Record<number, string[]> = {
      0: ["OTOÑO", "HOJAS", "BOSQUE", "CALABAZA", "COSECHA", "BRISA", "CASTAÑA", "SENDERO", "ROBLE", "DORADO"],
      1: ["CAFÉ", "LECTURA", "MANTA", "LLUVIA", "LIBRO", "CALMA", "VELA", "HOGAR", "DESCANSO", "TARDES"],
      2: ["JARDÍN", "FLORES", "MONTAÑA", "RÍO", "SOL", "PINO", " ESTRELLA".trim(), "CIELO", "VALLE", "CAMPO"],
    };
    const themeWordBankEn: Record<number, string[]> = {
      0: ["AUTUMN", "HARVEST", "MAPLE", "PUMPKIN", "LANTERN", "ORCHARD", "ACORN", "BREEZE", "GOLDEN", "FOLIAGE"],
      1: ["COFFEE", "JOURNAL", "BLANKET", "CANDLE", "READING", "FIRESIDE", "RELAX", "TEACUP", "QUIET", "MORNING"],
      2: ["GARDEN", "BLOSSOM", "MEADOW", "FOREST", "SUNLIGHT", "STREAM", "WILLOW", "VALLEY", "PETAL", "NATURE"],
    };
    const entries: WordEntry[] = [];
    rawThemes.forEach((th, idx) => {
      const bank = (lang === "es" ? themeWordBankEs : themeWordBankEn)[idx % 3];
      bank.forEach((word) => entries.push({ word, theme: th }));
    });
    const settings: WsSettings = {
      difficulty: "medium",
      dirOpts: dirOptsFor("medium"),
      wordsPerPuzzle: 10,
      sizeMode: "auto",
      gridSize: 15,
      groupByTheme: true,
    };
    const preset = presetFor("medium");
    const specs = splitIntoPuzzles(entries, {
      wordsPerPuzzle: 10,
      size: "auto",
      density: preset.density,
      groupByTheme: true,
      lang,
    });
    const puzzles: PuzzleModel[] = specs.map((s, idx) => {
      const g = generateOneWordSearch(
        { title: s.title, theme: s.theme, words: s.words, size: s.size, shape: "square" },
        { dirs: preset.dirs, overlapWeight: preset.overlapWeight, decoys: preset.decoys, lang },
        17 + idx,
      );
      return {
        id: idx + 1,
        title: g.title,
        theme: s.theme || undefined,
        size: g.size,
        baseSize: g.baseSize,
        words: g.words,
        placements: g.placements,
        grid: g.grid,
        unplaced: g.unplaced,
        warnings: g.warnings,
      };
    });
    interior = { kind: "word-search", entries, settings, puzzles, answersPerPage: 4 };
    itemCount = puzzles.length;
    samplePuzzles = buildSamplePuzzleSnapshots({
      tool: "word-search",
      items: puzzles.slice(0, 3).map((p) => ({
        title: p.title,
        theme: p.theme,
        size: p.size,
        grid: p.grid!,
        words: listedWords(p),
        placements: p.placements,
      })),
    });
  } else if (input.moduleKind === "crossword") {
    const baseClues: ClueEntry[] =
      lang === "es"
        ? [
            { answer: "OTOÑO", clue: "Estación de hojas doradas", theme: rawThemes[0] },
            { answer: "BOSQUE", clue: "Lugar lleno de árboles", theme: rawThemes[0] },
            { answer: "LIBRO", clue: "Compañero de lectura", theme: rawThemes[0] },
            { answer: "CAFE", clue: "Bebida aromática caliente", theme: rawThemes[0] },
            { answer: "CALMA", clue: "Paz y tranquilidad", theme: rawThemes[0] },
            { answer: "LLUVIA", clue: "Gotas que caen del cielo", theme: rawThemes[0] },
          ]
        : [
            { answer: "AUTUMN", clue: "Season of golden leaves", theme: rawThemes[0] },
            { answer: "FOREST", clue: "Woodland full of trees", theme: rawThemes[0] },
            { answer: "NOVEL", clue: "Storybook to read", theme: rawThemes[0] },
            { answer: "COFFEE", clue: "Warm morning brew", theme: rawThemes[0] },
            { answer: "RELAX", clue: "Unwind and rest", theme: rawThemes[0] },
            { answer: "CANDLE", clue: "Cozy wax light", theme: rawThemes[0] },
          ];
    const cw = generateCrossword(baseClues, mulberry32(23), 40, "square");
    const puzzles: SavedCrosswordPuzzle[] = [
      { id: 1, title: rawThemes[0] || "Crossword 1", theme: rawThemes[0], entries: baseClues, cw },
    ];
    interior = { kind: "crossword", entries: baseClues, perPuzzle: 10, puzzles, answersPerPage: 2 };
    itemCount = puzzles.length;
    samplePuzzles = buildSamplePuzzleSnapshots({
      tool: "crossword",
      items: puzzles.map((p) => ({ cw: p.cw, title: p.title, theme: p.theme })),
    });
  } else if (input.moduleKind === "sudoku") {
    const mix: SudokuMix = { easy: 4, medium: 4, hard: 2, expert: 0 };
    const puzzles = [
      ...Array.from({ length: 4 }, () => generateSudoku("easy")),
      ...Array.from({ length: 4 }, () => generateSudoku("medium")),
      ...Array.from({ length: 2 }, () => generateSudoku("hard")),
    ];
    interior = { kind: "sudoku", mix, puzzles, perPage: 2, answersPerPage: 6 };
    itemCount = puzzles.length;
    samplePuzzles = buildSamplePuzzleSnapshots({ tool: "sudoku", items: puzzles.slice(0, 3) });
  } else {
    const perSection = Math.max(4, Math.floor((pageCount - 6) / Math.max(1, rawThemes.length)));
    const pageTemplate =
      input.moduleKind === "lined-journal"
        ? "lined"
        : input.moduleKind === "planner-logbook"
          ? "planner"
          : input.contentTier === "high-content"
            ? "manuscript"
            : "workbook";
    interior = {
      kind: "structured-book",
      pageTemplate,
      sections: rawThemes.map((t, idx) => ({
        id: `sec-${idx + 1}`,
        title: t,
        summary: "",
        pageEstimate: perSection,
      })),
    };
    itemCount = rawThemes.length;
  }

  const draft: SavedBookProject = {
    version: 1,
    id: makeBookId(input.moduleKind),
    createdAt: now,
    updatedAt: now,
    pinned: false,
    status: "cover-ready",
    contentTier: input.contentTier,
    moduleKind: input.moduleKind,
    seriesName: input.seriesName?.trim() || "",
    volumeNumber: input.volumeNumber,
    tags: [input.contentTier, input.moduleKind],
    notes: "",
    lang,
    trim,
    pageCount,
    volumePages: [pageCount],
    paperStock,
    bleed: false,
    padForKdp: true,
    frontMatter,
    extras: { ...DEFAULT_EXTRAS },
    themes: rawThemes,
    itemCount,
    itemNoun,
    fileBase: slugifyFileBase(title),
    design,
    samplePuzzles,
    interior,
  };

  draft.cover = buildInitialCoverForBook(draft, input.preferredPresetId);
  return draft;
}

export async function createStandaloneBookProject(
  input: CreateStandaloneBookInput,
): Promise<SavedBookProject> {
  const built = buildStandaloneBookProject(input);
  return upsertSavedBook(built);
}

/**
 * Recovers any pre-existing browser cover (`puzzle-generator.cover.v6.<tool>`)
 * into a saved Book Vault entry so work done before the Book Vault existed is preserved!
 */
export async function importLegacyBrowserCoversIfPresent(): Promise<number> {
  if (!hasWindow()) return 0;
  await ensureBookVaultHydrated();
  let imported = 0;
  const tools: { tool: "word-search" | "crossword" | "sudoku"; moduleKind: BookModuleKind }[] = [
    { tool: "word-search", moduleKind: "word-search" },
    { tool: "crossword", moduleKind: "crossword" },
    { tool: "sudoku", moduleKind: "sudoku" },
  ];

  for (const { tool, moduleKind } of tools) {
    const markerId = `recovered-${tool}-cover`;
    if (memoryVault.has(markerId) || listSavedBookSummaries().some((s) => s.id === markerId)) continue;
    try {
      const raw = window.localStorage.getItem(`puzzle-generator.cover.v6.${tool}`);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as {
        paperStock?: PaperStockKey;
        selectedPresetId?: string;
        copy?: CoverCopyFields;
        doc?: CoverDocument;
      };
      if (!parsed?.doc || !Array.isArray(parsed.doc.layers) || !parsed.copy) continue;
      const langRaw = window.localStorage.getItem(`puzzle-generator.book-language.v1.${tool}`);
      const lang: WordsLang = langRaw === "es" ? "es" : "en";
      const base = buildStandaloneBookProject({
        title: parsed.copy.title || bookCopy(lang).defaultTitle[tool],
        subtitle: parsed.copy.subtitle || bookCopy(lang).defaultSubtitle[tool],
        author: parsed.copy.author || "",
        contentTier: "low-content",
        moduleKind,
        lang,
        trim: "8.5x11",
        pageCount: 100,
        paperStock: parsed.paperStock && PAPER_STOCKS[parsed.paperStock] ? parsed.paperStock : "bw-white",
      });
      base.id = markerId;
      base.tags = ["recovered-session", base.contentTier, moduleKind];
      base.cover = {
        paperStock: parsed.paperStock && PAPER_STOCKS[parsed.paperStock] ? parsed.paperStock : "bw-white",
        selectedPresetId: parsed.selectedPresetId || parsed.doc.presetId || "amazon-power-words",
        copy: parsed.copy,
        doc: parsed.doc,
        updatedAt: new Date().toISOString(),
      };
      await upsertSavedBook(base);
      imported++;
    } catch {
      /* ignore malformed legacy storage */
    }
  }
  return imported;
}

export type StarterBookPresetKey =
  | "low-wordsearch-es"
  | "low-journal-en"
  | "medium-workbook-en"
  | "high-nonfiction-en";

export const STARTER_BOOK_PRESETS: {
  key: StarterBookPresetKey;
  badge: string;
  input: CreateStandaloneBookInput;
}[] = [
  {
    key: "low-wordsearch-es",
    badge: "Low Content · ES Puzzle",
    input: {
      title: "Sopa de Letras de Otoño",
      subtitle: "Pasatiempos en Letra Grande para Relajarse",
      author: "Editorial Booktol",
      seriesName: "Colección Mente Activa",
      volumeNumber: 1,
      contentTier: "low-content",
      moduleKind: "word-search",
      lang: "es",
      trim: "8.5x11",
      pageCount: 104,
      paperStock: "bw-white",
      themes: ["Otoño Dorado", "Tardes de Café", "Bosque y Montaña"],
      preferredPresetId: "amazon-power-words",
    },
  },
  {
    key: "low-journal-en",
    badge: "Low Content · 6×9 Journal",
    input: {
      title: "Daily Gratitude & Reflection Journal",
      subtitle: "A 90-Day Mindful Writing & Habit Notebook",
      author: "Booktol Press",
      contentTier: "low-content",
      moduleKind: "lined-journal",
      lang: "en",
      trim: "6x9",
      pageCount: 120,
      paperStock: "bw-cream",
      themes: ["Morning Intentions", "Daily Gratitude Prompts", "Weekly Reflections", "Free Notes"],
      preferredPresetId: "amazon-cozy-script",
    },
  },
  {
    key: "medium-workbook-en",
    badge: "Medium Content · Crossword",
    input: {
      title: "Cozy Cafe Crossword Collection",
      subtitle: "Clever Themed Puzzles with Complete Solutions",
      author: "Booktol Puzzles",
      seriesName: "Brain Break Series",
      volumeNumber: 1,
      contentTier: "medium-content",
      moduleKind: "crossword",
      lang: "en",
      trim: "8.5x11",
      pageCount: 110,
      paperStock: "bw-white",
      themes: ["Coffeehouse Classics", "Sunday Bookshop", "Travel & Landmarks"],
      preferredPresetId: "amazon-crossword-pencil",
    },
  },
  {
    key: "high-nonfiction-en",
    badge: "High Content · 6×9 Book",
    input: {
      title: "The Independent Author Blueprint",
      subtitle: "How to Design, Publish, and Scale Print Books on Amazon KDP",
      author: "L. Castillo",
      contentTier: "high-content",
      moduleKind: "nonfiction-book",
      lang: "en",
      trim: "6x9",
      pageCount: 196,
      paperStock: "bw-cream",
      themes: [
        "Chapter 1: Market Positioning",
        "Chapter 2: Interior Craftsmanship",
        "Chapter 3: High-Converting Cover Design",
        "Chapter 4: Launch & Series Strategy",
      ],
      preferredPresetId: "luxury-foil",
    },
  },
];

export async function createStarterBookFromPreset(
  presetKey: StarterBookPresetKey,
): Promise<SavedBookProject> {
  const found = STARTER_BOOK_PRESETS.find((p) => p.key === presetKey) ?? STARTER_BOOK_PRESETS[0];
  return createStandaloneBookProject(found.input);
}

/** Export one or all saved books as portable JSON backup. */
export async function exportBooksVaultJson(bookIds?: string[]): Promise<string> {
  await ensureBookVaultHydrated();
  const summaries = listSavedBookSummaries();
  const targetIds = bookIds && bookIds.length > 0 ? bookIds : summaries.map((s) => s.id);
  const books: SavedBookProject[] = [];
  for (const id of targetIds) {
    const b = await loadSavedBook(id);
    if (b) books.push(b);
  }
  return JSON.stringify(
    {
      format: "booktol-book-vault",
      version: 1,
      exportedAt: new Date().toISOString(),
      books,
    },
    null,
    2,
  );
}

/** Import books from a `.json` backup exported by Book Vault. */
export async function importBooksVaultJson(rawJson: string): Promise<SavedBookProject[]> {
  const parsed = JSON.parse(rawJson) as
    | SavedBookProject
    | { books?: SavedBookProject[] };
  const incoming: SavedBookProject[] = Array.isArray((parsed as { books?: SavedBookProject[] }).books)
    ? ((parsed as { books: SavedBookProject[] }).books)
    : (parsed as SavedBookProject)?.id
      ? [parsed as SavedBookProject]
      : [];

  const imported: SavedBookProject[] = [];
  for (const b of incoming) {
    if (!b || typeof b !== "object" || !b.frontMatter) continue;
    const withId: SavedBookProject = {
      ...b,
      version: 1,
      id: b.id || makeBookId(b.moduleKind || "book"),
    };
    imported.push(await upsertSavedBook(withId));
  }
  return imported;
}

/** Test-only helper to clear memoryVault + storage between unit tests. */
export function resetBookVaultForTests(): void {
  for (const timer of pendingCloudPushTimers.values()) clearTimeout(timer);
  pendingCloudPushTimers.clear();
  memoryVault.clear();
  hydratePromise = null;
  activeCloudSyncPromise = null;
  cloudSyncSnapshot = { ...SERVER_CLOUD_SNAPSHOT };
  summarySnapshotCache = { raw: "[]", list: [] };
  if (hasWindow()) {
    try {
      window.localStorage.removeItem(SUMMARY_INDEX_KEY);
      window.localStorage.removeItem(ACCOUNT_KEY_STORAGE);
    } catch {
      /* ignore */
    }
  }
  notifyVaultListeners();
}
