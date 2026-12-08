"use client";
import { useEffect, useSyncExternalStore } from "react";
import {
  ensureBookVaultHydrated,
  getActiveBookId,
  getBookCloudSyncSnapshot,
  getServerBookCloudSyncSnapshot,
  importLegacyBrowserCoversIfPresent,
  listSavedBookSummaries,
  setActiveBookId,
  subscribeSavedBooks,
  syncBookVaultWithCloud,
} from "@/lib/books/store";
import type { SavedBookSummary } from "@/lib/books/types";

const SERVER_EMPTY_BOOKS: SavedBookSummary[] = [];

/**
 * Live reactive hook over the independent Book Vault (`Low`, `Medium`, and `High Content`)
 * with automatic bidirectional Booktol Account Cloud Sync.
 */
export function useSavedBooks(activeScope?: string) {
  const summaries = useSyncExternalStore(
    subscribeSavedBooks,
    listSavedBookSummaries,
    () => SERVER_EMPTY_BOOKS,
  );

  const activeBookId = useSyncExternalStore(
    subscribeSavedBooks,
    () => (activeScope ? getActiveBookId(activeScope) : null),
    () => null,
  );

  const cloudSync = useSyncExternalStore(
    subscribeSavedBooks,
    getBookCloudSyncSnapshot,
    getServerBookCloudSyncSnapshot,
  );

  useEffect(() => {
    void ensureBookVaultHydrated().then(async () => {
      const recovered = await importLegacyBrowserCoversIfPresent();
      if (recovered > 0) {
        void syncBookVaultWithCloud();
      }
    });
  }, []);

  const activeSummary = activeBookId
    ? summaries.find((b) => b.id === activeBookId) ?? null
    : null;

  return {
    books: summaries,
    count: summaries.length,
    activeBookId,
    activeSummary,
    cloudSync,
    syncNow: () => syncBookVaultWithCloud(),
    setActiveBook: (bookId: string | null) => {
      if (activeScope) setActiveBookId(activeScope, bookId);
    },
  };
}
