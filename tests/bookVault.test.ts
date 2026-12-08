import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  BOOKS_HUB_PREFS_KEY,
  DEFAULT_BOOKS_HUB_PREFS,
  getBooksHubPrefsSnapshot,
  resetBooksHubPrefsCacheForTests,
  updateBooksHubPrefs,
} from "../src/lib/books/prefs";
import {
  ServerBookVault,
  accountFingerprint,
  isValidBookId,
  vaultMemberKey,
} from "../src/lib/books/serverVault";
import {
  addThemeOrSectionToSavedBook,
  buildStandaloneBookProject,
  createStandaloneBookProject,
  createStarterBookFromPreset,
  deleteSavedBook,
  duplicateSavedBook,
  exportBooksVaultJson,
  importBooksVaultJson,
  listSavedBookSummaries,
  loadSavedBook,
  removeSavedBookTheme,
  renameSavedBookTheme,
  resetBookVaultForTests,
  savedBookToCoverContext,
  syncBookVaultWithCloud,
  togglePinSavedBook,
  updateSavedBookDetails,
} from "../src/lib/books/store";
import { makeKdpCoverSpec, validateCoverPreflight } from "../src/lib/cover/kdpCover";

describe("Content-Tier-Independent Book Vault & KDP Session Store", () => {
  beforeEach(() => {
    resetBookVaultForTests();
  });

  it("creates Low, Medium, and High Content book projects with KDP-ready covers", async () => {
    const low = await createStarterBookFromPreset("low-wordsearch-es");
    const medium = await createStarterBookFromPreset("medium-workbook-en");
    const high = await createStarterBookFromPreset("high-nonfiction-en");

    const list = listSavedBookSummaries();
    expect(list).toHaveLength(3);
    expect(list.map((b) => b.contentTier).sort()).toEqual([
      "high-content",
      "low-content",
      "medium-content",
    ]);

    for (const book of [low, medium, high]) {
      expect(book.cover?.doc).toBeDefined();
      const spec = makeKdpCoverSpec(book.trim, book.pageCount, book.cover!.paperStock);
      const errors = validateCoverPreflight(book.cover!.doc, spec);
      expect(errors).toEqual([]);
      const ctx = savedBookToCoverContext(book);
      expect(ctx.frontMatter.title).toBe(book.frontMatter.title);
      expect(ctx.themes.length).toBeGreaterThan(0);
    }
  });

  it("synchronizes CoverDocument copy, spine visibility, and KDP safe margins when book details change", async () => {
    const book = await createStandaloneBookProject({
      title: "Sopa de Letras de Otoño",
      subtitle: "Pasatiempos relajantes",
      author: "Editorial Booktol",
      contentTier: "low-content",
      moduleKind: "word-search",
      lang: "es",
      trim: "8.5x11",
      pageCount: 60, // < 80 pages -> blank spine initially
      paperStock: "bw-white",
      themes: ["Otoño Dorado", "Tardes de Café"],
    });

    const updated = await updateSavedBookDetails(book.id, {
      title: "Gran Libro de Sopa de Letras: Edición Invierno",
      subtitle: "120 Retos en Letra Grande",
      author: "L. Castillo",
      contentTier: "medium-content",
      trim: "6x9",
      pageCount: 140, // >= 80 pages -> spine title enabled!
      paperStock: "bw-cream",
    });

    expect(updated).not.toBeNull();
    expect(updated!.contentTier).toBe("medium-content");
    expect(updated!.trim).toBe("6x9");
    expect(updated!.pageCount).toBe(140);
    expect(updated!.paperStock).toBe("bw-cream");
    expect(updated!.cover?.copy.title).toBe("Gran Libro de Sopa de Letras: Edición Invierno");
    expect(updated!.cover?.copy.author).toBe("L. Castillo");

    const spineLayer = updated!.cover!.doc.layers.find((l) => l.role === "spine-title");
    expect(spineLayer?.visible).toBe(true);

    const spec = makeKdpCoverSpec(updated!.trim, updated!.pageCount, updated!.paperStock);
    expect(validateCoverPreflight(updated!.cover!.doc, spec)).toEqual([]);
  });

  it("renames, adds, and removes themes & live puzzle grids on a saved Word Search book", async () => {
    const book = await createStarterBookFromPreset("low-wordsearch-es");
    expect(book.interior.kind).toBe("word-search");
    expect(book.themes).toContain("Otoño Dorado");
    const initialCount = book.itemCount;

    // 1. Rename an existing theme
    const renamed = await renameSavedBookTheme(book.id, "Otoño Dorado", "Bosque Encantado");
    expect(renamed!.themes).toContain("Bosque Encantado");
    expect(renamed!.themes).not.toContain("Otoño Dorado");
    if (renamed!.interior.kind === "word-search") {
      expect(renamed!.interior.entries.some((e) => e.theme === "Bosque Encantado")).toBe(true);
      expect(renamed!.interior.puzzles.some((p) => p.theme === "Bosque Encantado")).toBe(true);
    }

    // 2. Add a brand-new theme with custom words (auto-builds its grid!)
    const withAdded = await addThemeOrSectionToSavedBook(book.id, {
      name: "Noche Estrellada",
      itemsText: "ESTRELLA, LUNA, GALAXIA, COMETA, PLANETA, COSMOS, CIELO, ORBITA",
    });
    expect(withAdded!.themes).toContain("Noche Estrellada");
    expect(withAdded!.itemCount).toBe(initialCount + 1);
    if (withAdded!.interior.kind === "word-search") {
      const addedPuzzle = withAdded!.interior.puzzles.find((p) => p.theme === "Noche Estrellada");
      expect(addedPuzzle).toBeDefined();
      expect(addedPuzzle?.grid).not.toBeNull();
    }

    // 3. Remove a theme
    const afterRemove = await removeSavedBookTheme(book.id, "Tardes de Café");
    expect(afterRemove!.themes).not.toContain("Tardes de Café");
    expect(afterRemove!.itemCount).toBe(initialCount);
  });

  it("manages chapters on a High-Content book and clones Volume N+1 for series", async () => {
    const high = await createStarterBookFromPreset("high-nonfiction-en");
    const withCh5 = await addThemeOrSectionToSavedBook(high.id, {
      name: "Chapter 5: International Marketplaces",
      itemsText: "Expanding print books across UK, ES, DE, and CA.",
      countOrPages: 24,
    });
    expect(withCh5!.themes).toContain("Chapter 5: International Marketplaces");

    const pinned = await togglePinSavedBook(high.id);
    expect(pinned!.pinned).toBe(true);

    const vol2 = await duplicateSavedBook(high.id, { asNextVolume: true });
    expect(vol2).not.toBeNull();
    expect(vol2!.id).not.toBe(high.id);
    expect(vol2!.volumeNumber).toBe(2);
    expect(vol2!.frontMatter.title).toContain("Volume 2");
    expect(vol2!.cover?.copy.title).toContain("Volume 2");
  });

  it("exports and re-imports the Book Vault JSON backup cleanly", async () => {
    const original = await createStarterBookFromPreset("low-journal-en");
    const json = await exportBooksVaultJson([original.id]);
    await deleteSavedBook(original.id);
    expect(await loadSavedBook(original.id)).toBeNull();

    const imported = await importBooksVaultJson(json);
    expect(imported).toHaveLength(1);
    expect(imported[0].frontMatter.title).toBe(original.frontMatter.title);
    expect(listSavedBookSummaries()).toHaveLength(1);
  });
});

describe("Per-Account ServerBookVault & Bidirectional Cloud Sync", () => {
  let tempDir = "";

  beforeEach(() => {
    resetBookVaultForTests();
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "book-vault-test-"));
  });

  afterEach(() => {
    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("isolates books per Booktol account sub, hashes member directories, and enforces Last-Write-Wins + tombstones", () => {
    const vault = new ServerBookVault(tempDir);
    const userA = "cognito-sub-alpha-123";
    const userB = "cognito-sub-beta-456";

    expect(vaultMemberKey(userA)).not.toContain("alpha");
    expect(vaultMemberKey(userA)).not.toBe(vaultMemberKey(userB));
    expect(isValidBookId("../etc/passwd")).toBe(false);
    expect(isValidBookId("word-search-abc-123")).toBe(true);

    const bookA = buildStandaloneBookProject({
      title: "Alpha High-Content Guide",
      contentTier: "high-content",
      moduleKind: "nonfiction-book",
      trim: "6x9",
      pageCount: 160,
    });
    bookA.updatedAt = "2026-12-08T15:00:00.000Z";

    const res1 = vault.upsertBook(userA, bookA);
    expect(res1.status).toBe("saved");

    // User B cannot see User A's books
    expect(vault.readIndex(userB).summaries).toHaveLength(0);
    expect(vault.getBook(userB, bookA.id)).toBeNull();
    expect(vault.readIndex(userA).summaries).toHaveLength(1);

    // Stale older edit is rejected without clobbering newer version
    const staleCopy = {
      ...bookA,
      frontMatter: { ...bookA.frontMatter, title: "Stale Older Title" },
      updatedAt: "2026-12-08T14:00:00.000Z",
    };
    const resStale = vault.upsertBook(userA, staleCopy);
    expect(resStale.status).toBe("skipped-stale");
    expect(vault.getBook(userA, bookA.id)?.frontMatter.title).toBe("Alpha High-Content Guide");

    // Deletion records tombstone and blocks older offline push
    const del = vault.deleteBook(userA, bookA.id);
    expect(del.deleted).toBe(true);
    expect(vault.getBook(userA, bookA.id)).toBeNull();
    expect(vault.readIndex(userA).deleted[bookA.id]).toBeTruthy();

    const resAfterDelete = vault.upsertBook(userA, bookA);
    expect(resAfterDelete.status).toBe("skipped-deleted");
  });

  it("bidirectionally syncs books and deletions between client Book Vault and ServerBookVault", async () => {
    const vault = new ServerBookVault(tempDir);
    const sub = "cognito-member-leoncio";
    const email = "leonciocast@gmail.com";

    // Mock fetch routing directly to ServerBookVault
    const mockFetch: typeof fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = (init?.method || "GET").toUpperCase();
      const jsonRes = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        });

      if (url === "/api/books" && method === "GET") {
        const idx = vault.readIndex(sub);
        return jsonRes({
          accountKey: accountFingerprint(sub),
          email,
          summaries: idx.summaries,
          deleted: idx.deleted,
        });
      }
      if (url === "/api/books" && method === "POST") {
        const parsed = JSON.parse(String(init?.body || "{}")) as { books?: ReturnType<typeof buildStandaloneBookProject>[] };
        for (const b of parsed.books ?? []) {
          vault.upsertBook(sub, b);
        }
        const idx = vault.readIndex(sub);
        return jsonRes({ accountKey: accountFingerprint(sub), summaries: idx.summaries, deleted: idx.deleted });
      }
      const itemMatch = url.match(/^\/api\/books\/([^/?]+)$/);
      if (itemMatch) {
        const bookId = decodeURIComponent(itemMatch[1]);
        if (method === "GET") {
          const found = vault.getBook(sub, bookId);
          return found ? jsonRes({ book: found }) : jsonRes({ error: "Not found" }, 404);
        }
        if (method === "PUT") {
          const parsed = JSON.parse(String(init?.body || "{}"));
          const r = vault.upsertBook(sub, parsed.book ?? parsed);
          return jsonRes({ accountKey: accountFingerprint(sub), status: r.status, summary: r.summary });
        }
        if (method === "DELETE") {
          const r = vault.deleteBook(sub, bookId);
          return jsonRes({ ok: true, ...r });
        }
      }
      return jsonRes({ error: "Unhandled" }, 404);
    }) as typeof fetch;

    // 1. Device A creates a book locally and syncs -> pushes to ServerBookVault
    const createdLocal = await createStarterBookFromPreset("low-wordsearch-es");
    const snap1 = await syncBookVaultWithCloud({ fetchImpl: mockFetch });
    expect(snap1.status).toBe("synced");
    expect(snap1.accountEmail).toBe(email);
    expect(vault.readIndex(sub).summaries).toHaveLength(1);
    expect(vault.getBook(sub, createdLocal.id)?.frontMatter.title).toBe(createdLocal.frontMatter.title);

    // 2. Simulate Device B (fresh empty local cache) syncing -> pulls full book from ServerBookVault
    resetBookVaultForTests();
    expect(listSavedBookSummaries()).toHaveLength(0);

    const snap2 = await syncBookVaultWithCloud({ fetchImpl: mockFetch });
    expect(snap2.status).toBe("synced");
    expect(listSavedBookSummaries()).toHaveLength(1);
    const pulled = await loadSavedBook(createdLocal.id);
    expect(pulled).not.toBeNull();
    expect(pulled?.frontMatter.title).toBe(createdLocal.frontMatter.title);
    expect(pulled?.cover?.doc.layers.length).toBeGreaterThan(0);

    // 3. Server deletes the book (e.g. from Device A) -> Device B syncs and removes local copy via tombstone
    vault.deleteBook(sub, createdLocal.id);
    await syncBookVaultWithCloud({ fetchImpl: mockFetch });
    expect(listSavedBookSummaries()).toHaveLength(0);
  });

  it("persists and restores My Books view, sort, tier, status, and templates preferences", () => {
    const store = new Map<string, string>();
    const prevStorage = (globalThis as { localStorage?: unknown }).localStorage;
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };

    try {
      resetBooksHubPrefsCacheForTests();

      const initial = getBooksHubPrefsSnapshot();
      expect(initial).toEqual(DEFAULT_BOOKS_HUB_PREFS);
      expect(getBooksHubPrefsSnapshot()).toBe(initial);

      updateBooksHubPrefs({ viewMode: "table" });
      updateBooksHubPrefs({
        sortBy: "title",
        tierFilter: "low-content",
        statusFilter: "cover-ready",
        showStarters: true,
      });

      // Simulate a full page reload by clearing the in-memory snapshot cache
      resetBooksHubPrefsCacheForTests();
      const restored = getBooksHubPrefsSnapshot();
      expect(restored).toEqual({
        viewMode: "table",
        sortBy: "title",
        tierFilter: "low-content",
        statusFilter: "cover-ready",
        showStarters: true,
      });
      // Referential stability for useSyncExternalStore
      expect(getBooksHubPrefsSnapshot()).toBe(restored);

      // Corrupt storage values fall back safely to valid defaults
      store.set(
        BOOKS_HUB_PREFS_KEY,
        JSON.stringify({ viewMode: "unknown", sortBy: "pages", tierFilter: "bogus" }),
      );
      resetBooksHubPrefsCacheForTests();
      expect(getBooksHubPrefsSnapshot()).toEqual({
        ...DEFAULT_BOOKS_HUB_PREFS,
        sortBy: "pages",
      });
    } finally {
      resetBooksHubPrefsCacheForTests();
      if (prevStorage === undefined) {
        delete (globalThis as { localStorage?: unknown }).localStorage;
      } else {
        (globalThis as { localStorage?: unknown }).localStorage = prevStorage;
      }
    }
  });
});
