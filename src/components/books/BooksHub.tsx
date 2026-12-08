"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  TbAdjustmentsHorizontal,
  TbArrowsSort,
  TbBooks,
  TbCheck,
  TbChevronDown,
  TbCloudCheck,
  TbCloudOff,
  TbCopy,
  TbDots,
  TbDownload,
  TbEdit,
  TbFileTypePdf,
  TbFolders,
  TbLayoutGrid,
  TbList,
  TbPalette,
  TbPlus,
  TbRefresh,
  TbSearch,
  TbSparkles,
  TbStar,
  TbStarFilled,
  TbTrash,
  TbUpload,
  TbX,
} from "react-icons/tb";
import { toast } from "react-toastify";
import {
  type BooksHubSortBy,
  type BooksHubStatusFilter,
  type BooksHubTierFilter,
  type BooksHubViewMode,
  getBooksHubPrefsServerSnapshot,
  getBooksHubPrefsSnapshot,
  subscribeBooksHubPrefs,
  updateBooksHubPrefs,
} from "@/lib/books/prefs";
import {
  STARTER_BOOK_PRESETS,
  type StarterBookPresetKey,
  createStarterBookFromPreset,
  deleteSavedBook,
  duplicateSavedBook,
  ensureSavedBookCover,
  exportBooksVaultJson,
  importBooksVaultJson,
  loadSavedBook,
  togglePinSavedBook,
} from "@/lib/books/store";
import {
  BOOK_STATUS_META,
  type BookLifecycleStatus,
  CONTENT_TIER_META,
  MODULE_KIND_META,
  type SavedBookSummary,
} from "@/lib/books/types";
import { exportKdpCoverFiles } from "@/lib/cover/exportPdf";
import { makeKdpCoverSpec } from "@/lib/cover/kdpCover";
import type { PaperStockKey } from "@/lib/cover/types";
import { TRIM_SIZES } from "@/lib/print/kdp";
import BookCoverThumbnail from "./BookCoverThumbnail";
import { BookProjectEditorModal, CreateBookProjectModal } from "./BookManagerModal";
import { useSavedBooks } from "./useSavedBooks";

function hexToRgbTuple(hex: string): string {
  const clean = String(hex || "").replace("#", "").trim();
  if (clean.length === 6) {
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return `${r}, ${g}, ${b}`;
    }
  }
  return "93, 135, 255";
}

function shortPaperName(stock: PaperStockKey): string {
  if (stock === "bw-cream") return "Cream";
  if (stock === "color-premium") return "Prem. Color";
  if (stock === "color-standard") return "Color";
  return "White";
}

function cleanModuleLabel(kind: SavedBookSummary["moduleKind"]): string {
  if (kind === "nonfiction-book") return "Non-Fiction";
  if (kind === "fiction-novel") return "Fiction";
  if (kind === "activity-workbook") return "Workbook";
  if (kind === "planner-logbook") return "Planner";
  if (kind === "lined-journal") return "Journal";
  const raw = MODULE_KIND_META[kind]?.label ?? kind;
  return raw.replace(/\s+Book$/i, "");
}

interface CardProps {
  book: SavedBookSummary;
  menuOpen: boolean;
  exportingCover: boolean;
  onToggleMenu: () => void;
  onEditDetails: () => void;
  onEditThemes: () => void;
  onCloneNextVolume: () => void;
  onDownloadCoverPdf: () => void;
  onExportJson: () => void;
  onDelete: () => void;
}

function BookShowcaseCard({
  book: b,
  menuOpen,
  exportingCover,
  onToggleMenu,
  onEditDetails,
  onEditThemes,
  onCloneNextVolume,
  onDownloadCoverPdf,
  onExportJson,
  onDelete,
}: CardProps) {
  const [auraRgb, setAuraRgb] = useState<string>("93, 135, 255");

  const handleDominantColors = useCallback((colors: { primary: string }) => {
    setAuraRgb(hexToRgbTuple(colors.primary));
  }, []);

  const tierMeta = CONTENT_TIER_META[b.contentTier];
  const modMeta = MODULE_KIND_META[b.moduleKind];
  const trimInfo = TRIM_SIZES[b.trim] ?? TRIM_SIZES["8.5x11"];
  const editorHref = modMeta?.editorHref;
  const isCompactTrim = b.trim === "6x9";
  const isCream = b.paperStock === "bw-cream";
  const pageDepthClass = b.pageCount >= 160 ? "thick" : b.pageCount >= 90 ? "medium" : "slim";
  const outlineNoun = b.contentTier === "high-content" ? "chapters" : "themes";

  return (
    <article
      className={`lux-book-card ${menuOpen ? "menu-open" : ""}`}
      data-testid={`book-card-${b.id}`}
      style={{ "--book-aura-rgb": auraRgb } as React.CSSProperties}
    >
      {/* 1. Quiet Museum-Lit 3D Book Gallery Stage (Zero Visual Clutter) */}
      <div className="lux-book-stage">
        <div className="lux-book-aura" aria-hidden="true" />
        <div className="lux-book-pedestal-line" aria-hidden="true" />

        {/* Pinned star shows quietly at rest; hover reveals full quick-controls */}
        <div className={`lux-stage-controls ${b.pinned ? "has-pin" : ""}`}>
          <button
            type="button"
            className={`lux-icon-pill ${b.pinned ? "pinned" : ""}`}
            onClick={() => void togglePinSavedBook(b.id)}
            aria-label={b.pinned ? "Unpin book" : "Pin book"}
            title={b.pinned ? "Pinned to top" : "Pin to top"}
          >
            {b.pinned ? <TbStarFilled size={14} /> : <TbStar size={14} />}
          </button>

          <div className="mdz-card-menu-wrap">
            <button
              type="button"
              className={`lux-icon-pill ${menuOpen ? "active" : ""}`}
              onClick={onToggleMenu}
              aria-label="Book options"
              aria-expanded={menuOpen}
              data-testid={`book-menu-${b.id}`}
            >
              <TbDots size={16} />
            </button>

            {menuOpen && (
              <div className="mdz-dropdown-menu right">
                <button
                  type="button"
                  className="mdz-dropdown-item"
                  onClick={onEditDetails}
                  data-testid={`edit-details-${b.id}`}
                >
                  <TbAdjustmentsHorizontal size={16} />
                  Title &amp; KDP Print Specs
                </button>
                <button
                  type="button"
                  className="mdz-dropdown-item"
                  onClick={onEditThemes}
                  data-testid={`manage-themes-${b.id}`}
                >
                  <TbFolders size={16} />
                  Edit {b.contentTier === "high-content" ? "Chapters" : "Themes"} ({b.themes.length})
                </button>
                <button
                  type="button"
                  className="mdz-dropdown-item"
                  onClick={onCloneNextVolume}
                  data-testid={`clone-vol-${b.id}`}
                >
                  <TbCopy size={16} />
                  Duplicate as Vol. {(b.volumeNumber ?? 1) + 1}
                </button>
                <button
                  type="button"
                  className="mdz-dropdown-item"
                  disabled={exportingCover}
                  onClick={onDownloadCoverPdf}
                >
                  <TbFileTypePdf size={16} />
                  {exportingCover ? "Building PDF…" : "Download 300-DPI Cover PDF"}
                </button>
                <button type="button" className="mdz-dropdown-item" onClick={onExportJson}>
                  <TbDownload size={16} />
                  Export Backup (.json)
                </button>
                <div className="mdz-dropdown-divider" />
                <button type="button" className="mdz-dropdown-item danger" onClick={onDelete}>
                  <TbTrash size={16} />
                  Delete Book
                </button>
              </div>
            )}
          </div>
        </div>

        <Link
          href={`/cover-studio?bookId=${encodeURIComponent(b.id)}`}
          className="lux-cover-link"
          title={`Design cover for "${b.title}"`}
        >
          <div className="lux-book-3d-wrap">
            <div
              className={`lux-book-3d ${isCompactTrim ? "trim-6x9" : "trim-wide"} ${isCream ? "paper-cream" : "paper-white"} depth-${pageDepthClass}`}
            >
              <BookCoverThumbnail
                bookId={b.id}
                updatedAt={b.updatedAt}
                pxPerIn={48}
                onDominantColors={handleDominantColors}
              />
            </div>
            <div className="lux-book-shadow" aria-hidden="true" />
          </div>
        </Link>
      </div>

      {/* 2. Pure Editorial Typography — Zero Stacked Gray Boxes */}
      <div className="lux-book-details">
        <div className="lux-book-eyebrow">
          <span className={`lux-tier-tag tier-${b.contentTier}`}>
            <i />
            {tierMeta.shortLabel} Content · {cleanModuleLabel(b.moduleKind)}
          </span>
          <span className="lux-lang-label">{b.lang.toUpperCase()}</span>
        </div>

        <h2 className="lux-book-title" title={b.title}>
          <Link href={`/cover-studio?bookId=${encodeURIComponent(b.id)}`}>
            {b.title}
          </Link>
        </h2>

        <div className="lux-book-specs-line">
          <button
            type="button"
            className="lux-inline-meta-btn"
            onClick={onEditDetails}
            title="Click to edit trim size, page count, paper stock, or title"
          >
            {trimInfo.width}&quot;×{trimInfo.height}&quot; · {b.pageCount} pages
          </button>
          <span className="lux-meta-dot" aria-hidden="true">·</span>
          <button
            type="button"
            className="lux-inline-meta-btn accent"
            onClick={onEditThemes}
            title={`Click to add, rename, or remove ${outlineNoun}`}
          >
            {b.themes.length} {b.themes.length === 1 ? outlineNoun.slice(0, -1) : outlineNoun}
          </button>
        </div>

        {/* 3. Calm, Confident 2-Action Footer */}
        <div className="lux-book-actions">
          <Link
            href={`/cover-studio?bookId=${encodeURIComponent(b.id)}`}
            className="lux-btn-primary"
            data-testid={`open-cover-${b.id}`}
          >
            <TbPalette size={16} strokeWidth={1.9} />
            Cover Studio
          </Link>

          {editorHref ? (
            <Link
              href={`${editorHref}?bookId=${encodeURIComponent(b.id)}&step=words`}
              className="lux-btn-secondary"
              data-testid={`open-interior-${b.id}`}
            >
              <TbEdit size={15} strokeWidth={1.8} />
              Interior
            </Link>
          ) : (
            <button
              type="button"
              className="lux-btn-secondary"
              onClick={onEditThemes}
              data-testid={`open-sections-${b.id}`}
            >
              <TbEdit size={15} strokeWidth={1.8} />
              Chapters
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export default function BooksHub() {
  const router = useRouter();
  const { books, cloudSync, syncNow } = useSavedBooks();

  const prefs = useSyncExternalStore(
    subscribeBooksHubPrefs,
    getBooksHubPrefsSnapshot,
    getBooksHubPrefsServerSnapshot,
  );
  const { tierFilter, statusFilter, viewMode, sortBy, showStarters } = prefs;

  const setTierFilter = useCallback((next: BooksHubTierFilter) => {
    updateBooksHubPrefs({ tierFilter: next });
  }, []);
  const setStatusFilter = useCallback((next: BooksHubStatusFilter) => {
    updateBooksHubPrefs({ statusFilter: next });
  }, []);
  const setViewMode = useCallback((next: BooksHubViewMode) => {
    updateBooksHubPrefs({ viewMode: next });
  }, []);
  const setSortBy = useCallback((next: BooksHubSortBy) => {
    updateBooksHubPrefs({ sortBy: next });
  }, []);
  const setShowStarters = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === "function" ? next(getBooksHubPrefsSnapshot().showStarters) : next;
    updateBooksHubPrefs({ showStarters: resolved });
  }, []);

  const [query, setQuery] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [openFilterMenu, setOpenFilterMenu] = useState<"status" | "sort" | null>(null);
  const [openCardMenuId, setOpenCardMenuId] = useState<string | null>(null);
  const [editingBook, setEditingBook] = useState<{ id: string; tab: "details" | "themes" } | null>(null);
  const [exportingCoverId, setExportingCoverId] = useState<string | null>(null);

  const importInputRef = useRef<HTMLInputElement | null>(null);
  const toolsMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (toolsMenuRef.current && target && !toolsMenuRef.current.contains(target)) {
        setToolsMenuOpen(false);
      }
      if (target && !target.closest(".mdz-card-menu-wrap")) {
        setOpenCardMenuId(null);
      }
      if (target && !target.closest(".mdz-filter-dropdown")) {
        setOpenFilterMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setToolsMenuOpen(false);
        setOpenCardMenuId(null);
        setOpenFilterMenu(null);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const stats = useMemo(() => {
    let low = 0;
    let medium = 0;
    let high = 0;
    for (const b of books) {
      if (b.contentTier === "low-content") low++;
      else if (b.contentTier === "medium-content") medium++;
      else if (b.contentTier === "high-content") high++;
    }
    return {
      all: books.length,
      "low-content": low,
      "medium-content": medium,
      "high-content": high,
    };
  }, [books]);

  const filteredBooks = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matching = books.filter((b) => {
      if (tierFilter !== "all" && b.contentTier !== tierFilter) return false;
      if (statusFilter !== "all" && b.status !== statusFilter) return false;
      if (!q) return true;
      const hay = [
        b.title,
        b.subtitle,
        b.author,
        b.seriesName,
        MODULE_KIND_META[b.moduleKind]?.label,
        ...b.themes,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });

    return [...matching].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (sortBy === "title") return a.title.localeCompare(b.title);
      if (sortBy === "pages") return b.pageCount - a.pageCount;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [books, query, sortBy, statusFilter, tierFilter]);

  const handleQuickStarter = async (key: StarterBookPresetKey, openCover: boolean) => {
    const created = await createStarterBookFromPreset(key);
    toast.success(`Created "${created.frontMatter.title}".`);
    if (openCover) {
      router.push(`/cover-studio?bookId=${encodeURIComponent(created.id)}`);
    }
  };

  const handleCloneNextVolume = async (summary: SavedBookSummary) => {
    setOpenCardMenuId(null);
    const cloned = await duplicateSavedBook(summary.id, { asNextVolume: true });
    if (cloned) {
      toast.success(`Created "${cloned.frontMatter.title}".`);
    }
  };

  const handleDownloadCoverPdf = async (summary: SavedBookSummary) => {
    setOpenCardMenuId(null);
    setExportingCoverId(summary.id);
    try {
      const book = await loadSavedBook(summary.id);
      if (!book) return;
      const cover = ensureSavedBookCover(book);
      const spec = makeKdpCoverSpec(book.trim, book.pageCount, cover.paperStock);
      const out = await exportKdpCoverFiles(cover.doc, spec, book.samplePuzzles, book.fileBase, "");
      const url = URL.createObjectURL(new Blob([out.pdfBytes], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = out.pdfName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast.success(`Downloaded ${out.pdfName}`);
    } catch (err) {
      toast.error(`Could not export cover PDF: ${(err as Error).message}`);
    } finally {
      setExportingCoverId(null);
    }
  };

  const handleExportVault = async (bookIds?: string[]) => {
    setToolsMenuOpen(false);
    setOpenCardMenuId(null);
    const json = await exportBooksVaultJson(bookIds);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download =
      bookIds && bookIds.length === 1
        ? `booktol-book-${bookIds[0]}.json`
        : `booktol-my-books-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const imported = await importBooksVaultJson(text);
      if (imported.length > 0) {
        toast.success(`Imported ${imported.length} book${imported.length === 1 ? "" : "s"} into My Books.`);
      } else {
        toast.warning("No valid book projects found in that JSON file.");
      }
    } catch {
      toast.error("Invalid book backup JSON file.");
    }
  };

  const formatUpdatedDate = (iso: string) => {
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return "Saved";
      return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    } catch {
      return "Saved";
    }
  };

  const hasActiveFilter = tierFilter !== "all" || statusFilter !== "all" || query.trim().length > 0;

  return (
    <div className="lux-books-page" data-testid="books-hub">
      <div className="container">
        {/* 1. Clean Editorial Header Row (Zero Heavy Stacked Boxes) */}
        <header className="lux-page-header no-print">
          <div className="lux-page-header-left">
            <div className="d-flex flex-wrap align-items-center gap-2">
              <h1 className="lux-page-title">My Books</h1>
              <button
                type="button"
                className={`lux-sync-pill ${cloudSync.status}`}
                onClick={() => void syncNow()}
                title={
                  cloudSync.accountEmail
                    ? `Synced with ${cloudSync.accountEmail} — click to sync now`
                    : "Click to sync saved books with your Booktol account"
                }
                data-testid="cloud-sync-badge"
              >
                {cloudSync.status === "syncing" ? (
                  <>
                    <TbRefresh size={13} className="bt-spin" /> Syncing…
                  </>
                ) : cloudSync.status === "synced" ? (
                  <>
                    <TbCloudCheck size={14} /> Synced
                  </>
                ) : cloudSync.status === "local-only" ? (
                  <>
                    <TbCloudOff size={14} /> Local Vault
                  </>
                ) : (
                  <>
                    <TbCloudCheck size={14} /> Cloud Ready
                  </>
                )}
              </button>
            </div>
            <p className="lux-page-subtitle">
              Your Low, Medium, and High Content KDP bookshelf — open any cover in one click or update interiors &amp; themes anytime.
            </p>
          </div>

          <div className="lux-page-header-actions">
            <button
              type="button"
              className={`mdz-btn mdz-btn-ghost-sm ${showStarters ? "bg-white border" : ""}`}
              onClick={() => setShowStarters((s) => !s)}
              data-testid="toggle-starter-books"
            >
              <TbSparkles size={16} /> Templates
            </button>

            <Link
              href="/cover-studio"
              className="mdz-btn mdz-btn-white"
              data-testid="hub-open-cover-studio"
            >
              <TbPalette size={17} strokeWidth={1.8} />
              Cover Studio
            </Link>

            <button
              type="button"
              className="mdz-btn mdz-btn-primary"
              onClick={() => setCreateOpen(true)}
              data-testid="open-create-book-btn"
            >
              <TbPlus size={18} strokeWidth={2} />
              New Book
            </button>

            <div className="mdz-dropdown-wrap" ref={toolsMenuRef}>
              <button
                type="button"
                className="mdz-btn mdz-btn-icon-white"
                onClick={() => setToolsMenuOpen((v) => !v)}
                aria-label="More workspace options"
                aria-expanded={toolsMenuOpen}
                data-testid="hub-more-tools-btn"
              >
                <TbDots size={18} strokeWidth={1.8} />
              </button>
              {toolsMenuOpen && (
                <div className="mdz-dropdown-menu right">
                  <button
                    type="button"
                    className="mdz-dropdown-item"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      importInputRef.current?.click();
                    }}
                  >
                    <TbUpload size={16} />
                    Import Backup (.json)
                  </button>
                  {books.length > 0 && (
                    <button
                      type="button"
                      className="mdz-dropdown-item"
                      onClick={() => void handleExportVault()}
                    >
                      <TbDownload size={16} />
                      Export All Books (.json)
                    </button>
                  )}
                </div>
              )}
            </div>

            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              className="d-none"
              onChange={(e) => void handleImportFile(e)}
            />
          </div>
        </header>

        {/* Optional 1-Click Starter Templates Shelf */}
        {(books.length === 0 || showStarters) && (
          <section className="mdz-surface-card mdz-starters-card mb-4" data-testid="starter-books-panel">
            <div className="mdz-starters-head">
              <div>
                <h2 className="mdz-section-heading">
                  <TbSparkles size={18} className="text-primary" />
                  Quick-Start Book Templates
                </h2>
                <p className="mdz-section-sub">
                  Launch a pre-configured Low, Medium, or High Content KDP book directly in the Cover Studio with one click.
                </p>
              </div>
              {books.length > 0 && (
                <button
                  type="button"
                  className="mdz-btn mdz-btn-ghost-sm"
                  onClick={() => setShowStarters(false)}
                >
                  Dismiss
                </button>
              )}
            </div>

            <div className="mdz-starters-grid">
              {STARTER_BOOK_PRESETS.map((p) => {
                const trimObj = TRIM_SIZES[p.input.trim ?? "8.5x11"];
                return (
                  <div className="mdz-starter-item" key={p.key}>
                    <div className="d-flex align-items-center justify-content-between gap-2 mb-2">
                      <span className={`lux-tier-tag tier-${p.input.contentTier}`}>
                        <i />
                        {CONTENT_TIER_META[p.input.contentTier].label}
                      </span>
                      <span className="mdz-micro-spec">
                        {trimObj.width}&quot;×{trimObj.height}&quot; · {p.input.pageCount}p
                      </span>
                    </div>
                    <h3 className="mdz-starter-title">{p.input.title}</h3>
                    <p className="mdz-starter-sub">{p.input.subtitle}</p>
                    <div className="d-flex align-items-center gap-2 mt-auto pt-2">
                      <button
                        type="button"
                        className="mdz-btn mdz-btn-soft-primary flex-grow-1"
                        onClick={() => void handleQuickStarter(p.key, true)}
                        data-testid={`starter-cover-${p.key}`}
                      >
                        <TbPalette size={16} /> Open in Studio
                      </button>
                      <button
                        type="button"
                        className="mdz-btn mdz-btn-soft-icon"
                        onClick={() => void handleQuickStarter(p.key, false)}
                        title="Save to My Books"
                        data-testid={`starter-save-${p.key}`}
                      >
                        <TbPlus size={16} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 2. Single Unified Filter & Search Bar */}
        <div className="lux-filter-bar no-print">
          <div className="lux-filter-pills" role="tablist" aria-label="Filter books by content tier">
            {(
              [
                { key: "all", label: "All Books", count: stats.all, dotClass: "" },
                { key: "low-content", label: "Low Content", count: stats["low-content"], dotClass: "dot-low" },
                { key: "medium-content", label: "Medium Content", count: stats["medium-content"], dotClass: "dot-medium" },
                { key: "high-content", label: "High Content", count: stats["high-content"], dotClass: "dot-high" },
              ] as const
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tierFilter === t.key}
                className={`lux-filter-pill ${tierFilter === t.key ? "active" : ""}`}
                onClick={() => setTierFilter(t.key)}
                data-testid={`tier-tab-${t.key}`}
              >
                {t.dotClass && <i className={t.dotClass} />}
                <span>{t.label}</span>
                <span className="lux-pill-count">{t.count}</span>
              </button>
            ))}

            {hasActiveFilter && (
              <button
                type="button"
                className="mdz-clear-filter-btn ms-1"
                onClick={() => {
                  setTierFilter("all");
                  setStatusFilter("all");
                  setQuery("");
                }}
              >
                <TbX size={13} /> Reset
              </button>
            )}
          </div>

          <div className="mdz-toolbar-controls">
            <div className="mdz-search-box">
              <TbSearch size={16} className="mdz-search-icon" />
              <input
                type="search"
                className="mdz-search-input"
                placeholder="Search books…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search saved books"
                data-testid="search-saved-books"
              />
            </div>

            <div className="mdz-dropdown-wrap mdz-filter-dropdown">
              <button
                type="button"
                className="mdz-filter-btn"
                onClick={() => setOpenFilterMenu((m) => (m === "status" ? null : "status"))}
                aria-label="Filter by status"
                aria-expanded={openFilterMenu === "status"}
                data-testid="filter-status-btn"
              >
                <span>
                  {statusFilter === "all" ? "Status" : BOOK_STATUS_META[statusFilter].label}
                </span>
                <TbChevronDown size={14} className="text-muted" />
              </button>
              {openFilterMenu === "status" && (
                <div className="mdz-dropdown-menu right">
                  <button
                    type="button"
                    className="mdz-dropdown-item justify-content-between"
                    onClick={() => {
                      setStatusFilter("all");
                      setOpenFilterMenu(null);
                    }}
                  >
                    <span>All Statuses</span>
                    {statusFilter === "all" && <TbCheck size={15} className="text-primary" />}
                  </button>
                  {(Object.keys(BOOK_STATUS_META) as BookLifecycleStatus[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      className="mdz-dropdown-item justify-content-between"
                      onClick={() => {
                        setStatusFilter(s);
                        setOpenFilterMenu(null);
                      }}
                    >
                      <span>{BOOK_STATUS_META[s].label}</span>
                      {statusFilter === s && <TbCheck size={15} className="text-primary" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="mdz-dropdown-wrap mdz-filter-dropdown">
              <button
                type="button"
                className="mdz-filter-btn"
                onClick={() => setOpenFilterMenu((m) => (m === "sort" ? null : "sort"))}
                aria-label="Sort books"
                aria-expanded={openFilterMenu === "sort"}
                data-testid="filter-sort-btn"
              >
                <TbArrowsSort size={14} className="text-muted" />
                <span>
                  {sortBy === "recent" ? "Recent" : sortBy === "title" ? "Title" : "Pages"}
                </span>
                <TbChevronDown size={14} className="text-muted" />
              </button>
              {openFilterMenu === "sort" && (
                <div className="mdz-dropdown-menu right">
                  {(
                    [
                      { key: "recent", label: "Recently Updated" },
                      { key: "title", label: "Title (A–Z)" },
                      { key: "pages", label: "Page Count" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      className="mdz-dropdown-item justify-content-between"
                      onClick={() => {
                        setSortBy(opt.key);
                        setOpenFilterMenu(null);
                      }}
                    >
                      <span>{opt.label}</span>
                      {sortBy === opt.key && <TbCheck size={15} className="text-primary" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="mdz-view-toggle" role="group" aria-label="View mode">
              <button
                type="button"
                className={viewMode === "grid" ? "active" : ""}
                onClick={() => setViewMode("grid")}
                title="Bookshelf Gallery"
                aria-label="Grid view"
                data-testid="view-mode-grid"
              >
                <TbLayoutGrid size={16} />
              </button>
              <button
                type="button"
                className={viewMode === "table" ? "active" : ""}
                onClick={() => setViewMode("table")}
                title="List View"
                aria-label="Table view"
                data-testid="view-mode-table"
              >
                <TbList size={16} />
              </button>
            </div>
          </div>
        </div>

        {/* 3. 4-Column Portrait Bookshelf Gallery OR Clean Modernize List */}
        {filteredBooks.length === 0 ? (
          <div className="mdz-surface-card mdz-empty-state" data-testid="empty-books-state">
            <div className="mdz-empty-icon">
              <TbBooks size={28} strokeWidth={1.6} />
            </div>
            <h2 className="mdz-empty-title">
              {books.length === 0 ? "Your bookshelf is ready" : "No books match this filter"}
            </h2>
            <p className="mdz-empty-text">
              {books.length === 0
                ? "Create a Low, Medium, or High Content book project to open the KDP Cover Studio immediately, or build a puzzle interior and it will save here automatically."
                : "Try selecting All Books or clearing the search query above."}
            </p>
            <div className="d-flex justify-content-center flex-wrap gap-2">
              {books.length === 0 ? (
                <>
                  <button
                    type="button"
                    className="mdz-btn mdz-btn-primary"
                    onClick={() => setCreateOpen(true)}
                  >
                    <TbPlus size={18} /> New Book
                  </button>
                  <button
                    type="button"
                    className="mdz-btn mdz-btn-soft"
                    onClick={() => setShowStarters(true)}
                  >
                    <TbSparkles size={17} /> Browse Templates
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="mdz-btn mdz-btn-soft"
                  onClick={() => {
                    setTierFilter("all");
                    setStatusFilter("all");
                    setQuery("");
                  }}
                >
                  Reset Filters
                </button>
              )}
            </div>
          </div>
        ) : viewMode === "grid" ? (
          <div className="lux-bookshelf-grid" data-testid="saved-books-grid">
            {filteredBooks.map((b) => (
              <BookShowcaseCard
                key={b.id}
                book={b}
                menuOpen={openCardMenuId === b.id}
                exportingCover={exportingCoverId === b.id}
                onToggleMenu={() => setOpenCardMenuId(openCardMenuId === b.id ? null : b.id)}
                onEditDetails={() => {
                  setOpenCardMenuId(null);
                  setEditingBook({ id: b.id, tab: "details" });
                }}
                onEditThemes={() => {
                  setOpenCardMenuId(null);
                  setEditingBook({ id: b.id, tab: "themes" });
                }}
                onCloneNextVolume={() => void handleCloneNextVolume(b)}
                onDownloadCoverPdf={() => void handleDownloadCoverPdf(b)}
                onExportJson={() => void handleExportVault([b.id])}
                onDelete={() => {
                  setOpenCardMenuId(null);
                  if (window.confirm(`Delete "${b.title}" from My Books?`)) {
                    void deleteSavedBook(b.id);
                    toast.info(`Removed "${b.title}".`);
                  }
                }}
              />
            ))}
          </div>
        ) : (
          <div className="lux-table-card" data-testid="saved-books-table">
            <div className="lux-table-scroll">
              <table className="lux-table">
                <colgroup>
                  <col className="col-book" />
                  <col className="col-tier" />
                  <col className="col-spec" />
                  <col className="col-outline" />
                  <col className="col-status" />
                  <col className="col-updated" />
                  <col className="col-actions" />
                </colgroup>
                <thead>
                  <tr>
                    <th>
                      <button
                        type="button"
                        className={`lux-th-sort ${sortBy === "title" ? "active" : ""}`}
                        onClick={() => setSortBy("title")}
                        title="Sort by title (A–Z)"
                      >
                        <span>Book</span>
                        <TbArrowsSort size={13} />
                      </button>
                    </th>
                    <th>Content Tier</th>
                    <th>
                      <button
                        type="button"
                        className={`lux-th-sort ${sortBy === "pages" ? "active" : ""}`}
                        onClick={() => setSortBy("pages")}
                        title="Sort by page count"
                      >
                        <span>KDP Print Spec</span>
                        <TbArrowsSort size={13} />
                      </button>
                    </th>
                    <th>Outline</th>
                    <th>Status</th>
                    <th>
                      <button
                        type="button"
                        className={`lux-th-sort ${sortBy === "recent" ? "active" : ""}`}
                        onClick={() => setSortBy("recent")}
                        title="Sort by recently updated"
                      >
                        <span>Updated</span>
                        <TbArrowsSort size={13} />
                      </button>
                    </th>
                    <th className="th-actions">
                      <div className="lux-table-actions-rail">Actions</div>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBooks.map((b, rowIdx) => {
                    const tierMeta = CONTENT_TIER_META[b.contentTier];
                    const modMeta = MODULE_KIND_META[b.moduleKind];
                    const statusMeta = BOOK_STATUS_META[b.status];
                    const trimInfo = TRIM_SIZES[b.trim] ?? TRIM_SIZES["8.5x11"];
                    const spec = makeKdpCoverSpec(b.trim, b.pageCount, b.paperStock);
                    const editorHref = modMeta?.editorHref;
                    const menuOpen = openCardMenuId === b.id;
                    const dropUp = filteredBooks.length >= 3 && rowIdx >= filteredBooks.length - 2;
                    const exportingCover = exportingCoverId === b.id;
                    const outlineNoun = b.contentTier === "high-content" ? "chapters" : "themes";
                    const isCream = b.paperStock === "bw-cream";

                    return (
                      <tr key={b.id} className={menuOpen ? "row-menu-open" : ""}>
                        <td>
                          <div className="lux-table-book-cell">
                            <button
                              type="button"
                              className={`lux-table-pin-btn ${b.pinned ? "pinned" : ""}`}
                              onClick={() => void togglePinSavedBook(b.id)}
                              aria-label={b.pinned ? "Unpin book" : "Pin book"}
                              title={b.pinned ? "Pinned to top" : "Pin to top"}
                            >
                              {b.pinned ? <TbStarFilled size={14} /> : <TbStar size={14} />}
                            </button>

                            <Link
                              href={`/cover-studio?bookId=${encodeURIComponent(b.id)}`}
                              className={`lux-table-thumb ${isCream ? "paper-cream" : "paper-white"}`}
                              title={`Design cover for "${b.title}"`}
                            >
                              <BookCoverThumbnail bookId={b.id} updatedAt={b.updatedAt} pxPerIn={24} />
                            </Link>

                            <div className="lux-table-book-copy">
                              <Link
                                href={`/cover-studio?bookId=${encodeURIComponent(b.id)}`}
                                className="lux-table-book-title"
                                title={b.title}
                              >
                                {b.title}
                              </Link>
                              <div className="lux-table-book-sub">
                                {b.author ? `${b.author} · ` : ""}
                                {cleanModuleLabel(b.moduleKind)} · {b.lang.toUpperCase()}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td>
                          <span className={`lux-table-tier-pill tier-${b.contentTier}`}>
                            <i />
                            {tierMeta.label}
                          </span>
                        </td>

                        <td>
                          <button
                            type="button"
                            className="lux-table-spec-btn"
                            onClick={() => setEditingBook({ id: b.id, tab: "details" })}
                            title="Click to edit trim size, page count, or paper stock"
                          >
                            <span className="lux-table-spec-main">
                              {trimInfo.width}&quot;×{trimInfo.height}&quot; · {b.pageCount} pp
                            </span>
                            <span className="lux-table-spec-sub">
                              {shortPaperName(b.paperStock)} · {spec.spineWidth.toFixed(3)}&quot; spine
                            </span>
                          </button>
                        </td>

                        <td>
                          <button
                            type="button"
                            className="lux-table-outline-btn"
                            onClick={() => setEditingBook({ id: b.id, tab: "themes" })}
                            title={`Click to manage ${outlineNoun}`}
                          >
                            <TbFolders size={14} />
                            <span>
                              {b.themes.length} {b.themes.length === 1 ? outlineNoun.slice(0, -1) : outlineNoun}
                            </span>
                          </button>
                        </td>

                        <td>
                          <span className={`lux-status-badge tone-${statusMeta.tone}`}>
                            <i />
                            {statusMeta.label}
                          </span>
                        </td>

                        <td className="lux-table-date">{formatUpdatedDate(b.updatedAt)}</td>

                        <td className="td-actions">
                          <div className="lux-table-actions-rail">
                            <Link
                              href={`/cover-studio?bookId=${encodeURIComponent(b.id)}`}
                              className="lux-table-btn-primary"
                            >
                              <TbPalette size={14} strokeWidth={1.9} />
                              Cover
                            </Link>

                            {editorHref ? (
                              <Link
                                href={`${editorHref}?bookId=${encodeURIComponent(b.id)}&step=words`}
                                className="lux-table-btn-secondary"
                              >
                                Interior
                              </Link>
                            ) : (
                              <button
                                type="button"
                                className="lux-table-btn-secondary"
                                onClick={() => setEditingBook({ id: b.id, tab: "themes" })}
                              >
                                Chapters
                              </button>
                            )}

                            <div className="mdz-card-menu-wrap">
                              <button
                                type="button"
                                className={`lux-table-btn-icon ${menuOpen ? "active" : ""}`}
                                onClick={() => setOpenCardMenuId(menuOpen ? null : b.id)}
                                aria-label="Book options"
                                aria-expanded={menuOpen}
                              >
                                <TbDots size={16} />
                              </button>

                              {menuOpen && (
                                <div className={`mdz-dropdown-menu right ${dropUp ? "drop-up" : ""}`}>
                                  <button
                                    type="button"
                                    className="mdz-dropdown-item"
                                    onClick={() => {
                                      setOpenCardMenuId(null);
                                      setEditingBook({ id: b.id, tab: "details" });
                                    }}
                                  >
                                    <TbAdjustmentsHorizontal size={16} />
                                    Title &amp; KDP Print Specs
                                  </button>
                                  <button
                                    type="button"
                                    className="mdz-dropdown-item"
                                    onClick={() => {
                                      setOpenCardMenuId(null);
                                      setEditingBook({ id: b.id, tab: "themes" });
                                    }}
                                  >
                                    <TbFolders size={16} />
                                    Edit {b.contentTier === "high-content" ? "Chapters" : "Themes"} ({b.themes.length})
                                  </button>
                                  <button
                                    type="button"
                                    className="mdz-dropdown-item"
                                    onClick={() => void handleCloneNextVolume(b)}
                                  >
                                    <TbCopy size={16} />
                                    Duplicate as Vol. {(b.volumeNumber ?? 1) + 1}
                                  </button>
                                  <button
                                    type="button"
                                    className="mdz-dropdown-item"
                                    disabled={exportingCover}
                                    onClick={() => void handleDownloadCoverPdf(b)}
                                  >
                                    <TbFileTypePdf size={16} />
                                    {exportingCover ? "Building PDF…" : "Download 300-DPI Cover PDF"}
                                  </button>
                                  <button
                                    type="button"
                                    className="mdz-dropdown-item"
                                    onClick={() => void handleExportVault([b.id])}
                                  >
                                    <TbDownload size={16} />
                                    Export Backup (.json)
                                  </button>
                                  <div className="mdz-dropdown-divider" />
                                  <button
                                    type="button"
                                    className="mdz-dropdown-item danger"
                                    onClick={() => {
                                      setOpenCardMenuId(null);
                                      if (window.confirm(`Delete "${b.title}" from My Books?`)) {
                                        void deleteSavedBook(b.id);
                                        toast.info(`Removed "${b.title}".`);
                                      }
                                    }}
                                  >
                                    <TbTrash size={16} />
                                    Delete Book
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <CreateBookProjectModal
        open={createOpen}
        defaultTier={tierFilter === "all" ? "low-content" : tierFilter}
        onClose={() => setCreateOpen(false)}
        onCreated={(created, destination) => {
          setCreateOpen(false);
          if (destination === "cover") {
            router.push(`/cover-studio?bookId=${encodeURIComponent(created.id)}`);
          } else if (destination === "interior") {
            const href = MODULE_KIND_META[created.moduleKind]?.editorHref;
            if (href) {
              router.push(`${href}?bookId=${encodeURIComponent(created.id)}&step=words`);
            }
          }
        }}
      />

      <BookProjectEditorModal
        bookId={editingBook?.id ?? null}
        initialTab={editingBook?.tab ?? "details"}
        onClose={() => setEditingBook(null)}
      />
    </div>
  );
}
