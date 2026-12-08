"use client";
import Link from "next/link";
import React, { useEffect, useState } from "react";
import {
  TbAdjustmentsHorizontal,
  TbBook,
  TbCheck,
  TbEdit,
  TbLayersSubtract,
  TbPalette,
  TbPlus,
  TbTrash,
  TbX,
} from "react-icons/tb";
import { toast } from "react-toastify";
import {
  addThemeOrSectionToSavedBook,
  clampKdpPageCount,
  createStandaloneBookProject,
  loadSavedBook,
  removeSavedBookTheme,
  renameSavedBookTheme,
  updateSavedBookDetails,
} from "@/lib/books/store";
import {
  BOOK_STATUS_META,
  type BookContentTier,
  type BookLifecycleStatus,
  type BookModuleKind,
  CONTENT_TIER_META,
  MODULE_KIND_META,
  type SavedBookProject,
} from "@/lib/books/types";
import { PAPER_STOCKS, PAPER_STOCK_ORDER, makeKdpCoverSpec } from "@/lib/cover/kdpCover";
import type { PaperStockKey } from "@/lib/cover/types";
import { TRIM_SIZES, type TrimKey } from "@/lib/print/kdp";
import type { SudokuDifficulty } from "@/lib/sudoku";
import type { WordsLang } from "@/lib/wordsLang";

interface CreateModalProps {
  open: boolean;
  defaultTier?: BookContentTier;
  onClose: () => void;
  onCreated: (book: SavedBookProject, destination: "cover" | "hub" | "interior") => void;
}

const TIER_MODULE_OPTIONS: Record<BookContentTier, BookModuleKind[]> = {
  "low-content": ["word-search", "crossword", "sudoku", "lined-journal", "planner-logbook"],
  "medium-content": ["activity-workbook", "word-search", "crossword", "sudoku", "custom-book"],
  "high-content": ["nonfiction-book", "fiction-novel", "custom-book"],
};

export function CreateBookProjectModal({
  open,
  defaultTier = "low-content",
  onClose,
  onCreated,
}: CreateModalProps) {
  const [tier, setTier] = useState<BookContentTier>(defaultTier);
  const [moduleKind, setModuleKind] = useState<BookModuleKind>("word-search");
  const [lang, setLang] = useState<WordsLang>("en");
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [author, setAuthor] = useState("");
  const [seriesName, setSeriesName] = useState("");
  const [volumeNumber, setVolumeNumber] = useState<string>("1");
  const [trim, setTrim] = useState<TrimKey>("8.5x11");
  const [pageCount, setPageCount] = useState<number>(104);
  const [paperStock, setPaperStock] = useState<PaperStockKey>("bw-white");
  const [themesText, setThemesText] = useState("");
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const selectTier = (nextTier: BookContentTier) => {
    setTier(nextTier);
    const allowed = TIER_MODULE_OPTIONS[nextTier];
    if (!allowed.includes(moduleKind)) {
      setModuleKind(allowed[0]);
    }
    if (nextTier === "high-content") {
      setTrim("6x9");
      setPaperStock("bw-cream");
      setPageCount(180);
    } else if (nextTier === "low-content" && moduleKind === "lined-journal") {
      setTrim("6x9");
      setPageCount(120);
    } else {
      setTrim("8.5x11");
      setPaperStock("bw-white");
      setPageCount(104);
    }
  };

  const liveSpec = makeKdpCoverSpec(trim, clampKdpPageCount(pageCount), paperStock);

  const handleCreate = async (destination: "cover" | "hub" | "interior") => {
    setBusy(true);
    try {
      const themes = themesText
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const vol = Number.parseInt(volumeNumber, 10);
      const created = await createStandaloneBookProject({
        title:
          title.trim() ||
          (lang === "es"
            ? `${MODULE_KIND_META[moduleKind].label} KDP`
            : `My ${MODULE_KIND_META[moduleKind].label}`),
        subtitle: subtitle.trim() || undefined,
        author: author.trim() || undefined,
        seriesName: seriesName.trim() || undefined,
        volumeNumber: Number.isFinite(vol) && vol > 0 ? vol : undefined,
        contentTier: tier,
        moduleKind,
        lang,
        trim,
        pageCount: clampKdpPageCount(pageCount),
        paperStock,
        themes: themes.length > 0 ? themes : undefined,
      });
      toast.success(`Saved "${created.frontMatter.title}" to My Books.`);
      onCreated(created, destination);
    } finally {
      setBusy(false);
    }
  };

  const hasInteriorGenerator = Boolean(MODULE_KIND_META[moduleKind].editorHref);

  return (
    <div className="mdz-modal-backdrop" role="dialog" aria-modal="true" aria-label="Create book project">
      <div className="mdz-modal" data-testid="create-book-modal">
        <div className="mdz-modal-header">
          <div>
            <span className="mdz-overline">New KDP Book Project</span>
            <h3 className="mdz-modal-title">Create Book Session</h3>
          </div>
          <button type="button" className="mdz-btn mdz-btn-soft-icon" onClick={onClose} aria-label="Close">
            <TbX size={18} />
          </button>
        </div>

        <div className="mdz-modal-body">
          <div className="mb-3">
            <label className="mdz-label">Content Tier</label>
            <div className="mdz-tier-selector">
              {(Object.keys(CONTENT_TIER_META) as BookContentTier[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`mdz-tier-option ${tier === t ? "active" : ""}`}
                  onClick={() => selectTier(t)}
                  data-testid={`pick-tier-${t}`}
                >
                  <span className="mdz-tier-option-title">{CONTENT_TIER_META[t].label}</span>
                  <span className="mdz-tier-option-desc">{CONTENT_TIER_META[t].description}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="row g-3 mb-3">
            <div className="col-md-6">
              <label className="mdz-label" htmlFor="newBookModule">
                Book Format / Type
              </label>
              <select
                id="newBookModule"
                className="mdz-input"
                value={moduleKind}
                onChange={(e) => setModuleKind(e.target.value as BookModuleKind)}
              >
                {TIER_MODULE_OPTIONS[tier].map((k) => (
                  <option key={k} value={k}>
                    {MODULE_KIND_META[k].label}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-md-6">
              <label className="mdz-label" htmlFor="newBookLang">
                Book Language
              </label>
              <select
                id="newBookLang"
                className="mdz-input"
                value={lang}
                onChange={(e) => setLang(e.target.value as WordsLang)}
              >
                <option value="en">English</option>
                <option value="es">Spanish (Español)</option>
              </select>
            </div>
          </div>

          <div className="row g-3 mb-3">
            <div className="col-md-7">
              <label className="mdz-label" htmlFor="newBookTitle">
                Book Title
              </label>
              <input
                id="newBookTitle"
                className="mdz-input"
                placeholder={lang === "es" ? "Ej. Sopa de Letras de Otoño" : "e.g. Cozy Autumn Word Search"}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                data-testid="new-book-title-input"
              />
            </div>
            <div className="col-md-5">
              <label className="mdz-label" htmlFor="newBookAuthor">
                Author / Pen Name
              </label>
              <input
                id="newBookAuthor"
                className="mdz-input"
                placeholder="e.g. Editorial Booktol"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
              />
            </div>
          </div>

          <div className="row g-3 mb-3">
            <div className="col-md-8">
              <label className="mdz-label" htmlFor="newBookSubtitle">
                Subtitle
              </label>
              <input
                id="newBookSubtitle"
                className="mdz-input"
                placeholder={
                  tier === "high-content"
                    ? "A Practical Guide from Idea to Published Paperback"
                    : "Large-Print Edition for Adults & Seniors"
                }
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
              />
            </div>
            <div className="col-md-4">
              <div className="row g-2">
                <div className="col-8">
                  <label className="mdz-label" htmlFor="newBookSeries">
                    Series
                  </label>
                  <input
                    id="newBookSeries"
                    className="mdz-input"
                    placeholder="Optional"
                    value={seriesName}
                    onChange={(e) => setSeriesName(e.target.value)}
                  />
                </div>
                <div className="col-4">
                  <label className="mdz-label" htmlFor="newBookVol">
                    Vol #
                  </label>
                  <input
                    id="newBookVol"
                    type="number"
                    min={1}
                    className="mdz-input"
                    value={volumeNumber}
                    onChange={(e) => setVolumeNumber(e.target.value)}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="row g-3 mb-3">
            <div className="col-md-4">
              <label className="mdz-label" htmlFor="newBookTrim">
                KDP Trim Size
              </label>
              <select
                id="newBookTrim"
                className="mdz-input"
                value={trim}
                onChange={(e) => setTrim(e.target.value as TrimKey)}
              >
                {(Object.keys(TRIM_SIZES) as TrimKey[]).map((k) => (
                  <option key={k} value={k}>
                    {TRIM_SIZES[k].label}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-md-3">
              <label className="mdz-label" htmlFor="newBookPages">
                Page Count
              </label>
              <input
                id="newBookPages"
                type="number"
                min={24}
                max={828}
                step={2}
                className="mdz-input"
                value={pageCount}
                onChange={(e) => setPageCount(Number(e.target.value) || 100)}
              />
            </div>
            <div className="col-md-5">
              <label className="mdz-label" htmlFor="newBookPaper">
                KDP Paper &amp; Ink
              </label>
              <select
                id="newBookPaper"
                className="mdz-input"
                value={paperStock}
                onChange={(e) => setPaperStock(e.target.value as PaperStockKey)}
              >
                {PAPER_STOCK_ORDER.map((k) => (
                  <option key={k} value={k}>
                    {PAPER_STOCKS[k].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mdz-info-banner mb-3">
            <strong>KDP Full Wrap:</strong> {liveSpec.fullWidth.toFixed(3)}&quot; × {liveSpec.fullHeight.toFixed(3)}&quot; ({liveSpec.pixelWidth.toLocaleString()} × {liveSpec.pixelHeight.toLocaleString()} px · 300 DPI) · Spine <strong>{liveSpec.spineWidth.toFixed(3)}&quot;</strong>
          </div>

          <div>
            <label className="mdz-label" htmlFor="newBookThemes">
              {tier === "high-content" ? "Chapters / Outline (optional)" : "Themes / Sections (optional)"}
            </label>
            <textarea
              id="newBookThemes"
              rows={2}
              className="mdz-input"
              placeholder={
                tier === "high-content"
                  ? "Chapter 1: Foundations, Chapter 2: Core Strategy, Chapter 3: Execution"
                  : lang === "es"
                    ? "Otoño Dorado, Tardes de Café, Naturaleza y Bosque"
                    : "Autumn Harvest, Cozy Coffeehouse, Botanical Garden"
              }
              value={themesText}
              onChange={(e) => setThemesText(e.target.value)}
            />
          </div>
        </div>

        <div className="mdz-modal-footer">
          <button type="button" className="mdz-btn mdz-btn-ghost-sm" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <div className="d-flex flex-wrap gap-2">
            <button
              type="button"
              className="mdz-btn mdz-btn-soft"
              disabled={busy}
              onClick={() => void handleCreate("hub")}
            >
              Save to Library
            </button>
            {hasInteriorGenerator && (
              <button
                type="button"
                className="mdz-btn mdz-btn-soft-primary"
                disabled={busy}
                onClick={() => void handleCreate("interior")}
              >
                <TbLayersSubtract size={16} /> Edit Interior
              </button>
            )}
            <button
              type="button"
              className="mdz-btn mdz-btn-primary"
              disabled={busy}
              onClick={() => void handleCreate("cover")}
              data-testid="create-and-open-cover-btn"
            >
              <TbPalette size={17} /> Open Cover Studio
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface EditDrawerProps {
  bookId: string | null;
  initialTab?: "details" | "themes";
  onClose: () => void;
  onUpdated?: (book: SavedBookProject) => void;
}

export function BookProjectEditorModal({
  bookId,
  initialTab = "details",
  onClose,
  onUpdated,
}: EditDrawerProps) {
  if (!bookId) return null;
  return (
    <BookProjectEditorModalBody
      key={`${bookId}:${initialTab}`}
      bookId={bookId}
      initialTab={initialTab}
      onClose={onClose}
      onUpdated={onUpdated}
    />
  );
}

function BookProjectEditorModalBody({
  bookId,
  initialTab,
  onClose,
  onUpdated,
}: {
  bookId: string;
  initialTab: "details" | "themes";
  onClose: () => void;
  onUpdated?: (book: SavedBookProject) => void;
}) {
  const [tab, setTab] = useState<"details" | "themes">(initialTab);
  const [book, setBook] = useState<SavedBookProject | null>(null);
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [author, setAuthor] = useState("");
  const [imprint, setImprint] = useState("");
  const [isbn, setIsbn] = useState("");
  const [seriesName, setSeriesName] = useState("");
  const [volumeNumber, setVolumeNumber] = useState("");
  const [contentTier, setContentTier] = useState<BookContentTier>("low-content");
  const [status, setStatus] = useState<BookLifecycleStatus>("cover-ready");
  const [lang, setLang] = useState<WordsLang>("en");
  const [trim, setTrim] = useState<TrimKey>("8.5x11");
  const [pageCount, setPageCount] = useState<number>(100);
  const [paperStock, setPaperStock] = useState<PaperStockKey>("bw-white");
  const [notes, setNotes] = useState("");

  const [renamingTheme, setRenamingTheme] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [newThemeName, setNewThemeName] = useState("");
  const [newThemeItems, setNewThemeItems] = useState("");
  const [newThemePages, setNewThemePages] = useState<number>(12);
  const [sudokuDiff, setSudokuDiff] = useState<SudokuDifficulty>("medium");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    void loadSavedBook(bookId).then((loaded) => {
      if (!alive || !loaded) return;
      setBook(loaded);
      setTitle(loaded.frontMatter.title || "");
      setSubtitle(loaded.frontMatter.subtitle || "");
      setAuthor(loaded.frontMatter.author || "");
      setImprint(loaded.frontMatter.imprint || "");
      setIsbn(loaded.frontMatter.isbn || "");
      setSeriesName(loaded.seriesName || "");
      setVolumeNumber(loaded.volumeNumber ? String(loaded.volumeNumber) : "");
      setContentTier(loaded.contentTier);
      setStatus(loaded.status);
      setLang(loaded.lang);
      setTrim(loaded.trim);
      setPageCount(loaded.pageCount);
      setPaperStock(loaded.paperStock);
      setNotes(loaded.notes || "");
    });
    return () => {
      alive = false;
    };
  }, [bookId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  if (!book) return null;

  const liveSpec = makeKdpCoverSpec(trim, clampKdpPageCount(pageCount), paperStock);
  const generatorHref = MODULE_KIND_META[book.moduleKind]?.editorHref;

  const handleSaveDetails = async () => {
    setSaving(true);
    try {
      const vol = Number.parseInt(volumeNumber, 10);
      const updated = await updateSavedBookDetails(book.id, {
        title: title.trim() || book.frontMatter.title,
        subtitle: subtitle.trim(),
        author: author.trim(),
        imprint: imprint.trim(),
        isbn: isbn.trim(),
        seriesName: seriesName.trim(),
        volumeNumber: Number.isFinite(vol) && vol > 0 ? vol : undefined,
        contentTier,
        status,
        lang,
        trim,
        pageCount: clampKdpPageCount(pageCount),
        paperStock,
        notes,
        syncCoverCopy: true,
      });
      if (updated) {
        setBook(updated);
        onUpdated?.(updated);
        toast.success("Updated book details & synchronized KDP cover.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmRenameTheme = async (oldName: string) => {
    const clean = renameValue.trim();
    if (!clean || clean === oldName) {
      setRenamingTheme(null);
      return;
    }
    const updated = await renameSavedBookTheme(book.id, oldName, clean);
    if (updated) {
      setBook(updated);
      setPageCount(updated.pageCount);
      onUpdated?.(updated);
      toast.success(`Renamed "${oldName}" → "${clean}".`);
    }
    setRenamingTheme(null);
  };

  const handleDeleteTheme = async (themeName: string) => {
    const updated = await removeSavedBookTheme(book.id, themeName);
    if (updated) {
      setBook(updated);
      setPageCount(updated.pageCount);
      onUpdated?.(updated);
      toast.info(`Removed "${themeName}" from book.`);
    }
  };

  const handleAddTheme = async () => {
    const cleanName =
      newThemeName.trim() ||
      (book.interior.kind === "sudoku" ? `${sudokuDiff[0].toUpperCase()}${sudokuDiff.slice(1)} Batch` : "");
    if (!cleanName) {
      toast.error("Enter a theme or chapter name first.");
      return;
    }
    setSaving(true);
    try {
      const updated = await addThemeOrSectionToSavedBook(book.id, {
        name: cleanName,
        itemsText: newThemeItems,
        countOrPages: newThemePages,
        sudokuDifficulty: sudokuDiff,
      });
      if (updated) {
        setBook(updated);
        setPageCount(updated.pageCount);
        setNewThemeName("");
        setNewThemeItems("");
        onUpdated?.(updated);
        toast.success(`Added "${cleanName}" to "${updated.frontMatter.title}".`);
      }
    } finally {
      setSaving(false);
    }
  };

  const themeNounLabel =
    book.contentTier === "high-content"
      ? "Chapters & Outline"
      : book.interior.kind === "structured-book"
        ? "Sections & Tabs"
        : "Themes & Puzzles";

  return (
    <div
      className="lux-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Edit saved book"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="lux-drawer-panel" data-testid="edit-book-modal">
        <div className="mdz-modal-header">
          <div className="min-w-0 flex-grow-1">
            <span className={`lux-tier-tag tier-${book.contentTier}`}>
              <i />
              {CONTENT_TIER_META[book.contentTier].label} · {MODULE_KIND_META[book.moduleKind].label}
            </span>
            <h3 className="mdz-modal-title text-truncate">{book.frontMatter.title || "Untitled Book"}</h3>
          </div>
          <div className="d-flex align-items-center gap-2 flex-shrink-0">
            {generatorHref && (
              <Link
                href={`${generatorHref}?bookId=${encodeURIComponent(book.id)}&step=words`}
                className="mdz-btn mdz-btn-soft mdz-btn-sm"
                onClick={onClose}
              >
                <TbEdit size={15} /> Interior
              </Link>
            )}
            <Link
              href={`/cover-studio?bookId=${encodeURIComponent(book.id)}`}
              className="mdz-btn mdz-btn-primary mdz-btn-sm"
              onClick={onClose}
            >
              <TbPalette size={15} /> Studio
            </Link>
            <button type="button" className="mdz-btn mdz-btn-soft-icon" onClick={onClose} aria-label="Close">
              <TbX size={18} />
            </button>
          </div>
        </div>

        <div className="mdz-modal-tabs">
          <button
            type="button"
            className={`mdz-modal-tab ${tab === "details" ? "active" : ""}`}
            onClick={() => setTab("details")}
            data-testid="edit-tab-details"
          >
            <TbAdjustmentsHorizontal size={16} /> Title &amp; Print Specs
          </button>
          <button
            type="button"
            className={`mdz-modal-tab ${tab === "themes" ? "active" : ""}`}
            onClick={() => setTab("themes")}
            data-testid="edit-tab-themes"
          >
            <TbBook size={16} /> {themeNounLabel} ({book.themes.length})
          </button>
        </div>

        <div className="mdz-modal-body">
          {tab === "details" ? (
            <>
              <div className="row g-3 mb-3">
                <div className="col-md-7">
                  <label className="mdz-label" htmlFor="editBookTitle">
                    Book Title (auto-syncs to Front Cover &amp; Spine)
                  </label>
                  <input
                    id="editBookTitle"
                    className="mdz-input"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    data-testid="edit-book-title-input"
                  />
                </div>
                <div className="col-md-5">
                  <label className="mdz-label" htmlFor="editBookAuthor">
                    Author / Pen Name
                  </label>
                  <input
                    id="editBookAuthor"
                    className="mdz-input"
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                  />
                </div>
              </div>

              <div className="row g-3 mb-3">
                <div className="col-md-8">
                  <label className="mdz-label" htmlFor="editBookSubtitle">
                    Subtitle
                  </label>
                  <input
                    id="editBookSubtitle"
                    className="mdz-input"
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                  />
                </div>
                <div className="col-md-4">
                  <label className="mdz-label" htmlFor="editBookStatus">
                    Status
                  </label>
                  <select
                    id="editBookStatus"
                    className="mdz-input"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as BookLifecycleStatus)}
                  >
                    {(Object.keys(BOOK_STATUS_META) as BookLifecycleStatus[]).map((k) => (
                      <option key={k} value={k}>
                        {BOOK_STATUS_META[k].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="row g-3 mb-3">
                <div className="col-md-4">
                  <label className="mdz-label" htmlFor="editBookTier">
                    Content Tier
                  </label>
                  <select
                    id="editBookTier"
                    className="mdz-input"
                    value={contentTier}
                    onChange={(e) => setContentTier(e.target.value as BookContentTier)}
                  >
                    {(Object.keys(CONTENT_TIER_META) as BookContentTier[]).map((t) => (
                      <option key={t} value={t}>
                        {CONTENT_TIER_META[t].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-md-3">
                  <label className="mdz-label" htmlFor="editBookLang">
                    Language
                  </label>
                  <select
                    id="editBookLang"
                    className="mdz-input"
                    value={lang}
                    onChange={(e) => setLang(e.target.value as WordsLang)}
                  >
                    <option value="en">English</option>
                    <option value="es">Spanish (Español)</option>
                  </select>
                </div>
                <div className="col-md-3">
                  <label className="mdz-label" htmlFor="editBookSeries">
                    Series Name
                  </label>
                  <input
                    id="editBookSeries"
                    className="mdz-input"
                    value={seriesName}
                    onChange={(e) => setSeriesName(e.target.value)}
                    placeholder="Optional"
                  />
                </div>
                <div className="col-md-2">
                  <label className="mdz-label" htmlFor="editBookVol">
                    Vol #
                  </label>
                  <input
                    id="editBookVol"
                    type="number"
                    min={1}
                    className="mdz-input"
                    value={volumeNumber}
                    onChange={(e) => setVolumeNumber(e.target.value)}
                  />
                </div>
              </div>

              <div className="row g-3 mb-3">
                <div className="col-md-4">
                  <label className="mdz-label" htmlFor="editBookTrim">
                    KDP Trim Size
                  </label>
                  <select
                    id="editBookTrim"
                    className="mdz-input"
                    value={trim}
                    onChange={(e) => setTrim(e.target.value as TrimKey)}
                  >
                    {(Object.keys(TRIM_SIZES) as TrimKey[]).map((k) => (
                      <option key={k} value={k}>
                        {TRIM_SIZES[k].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-md-3">
                  <label className="mdz-label" htmlFor="editBookPages">
                    Page Count (even)
                  </label>
                  <input
                    id="editBookPages"
                    type="number"
                    min={24}
                    max={828}
                    step={2}
                    className="mdz-input"
                    value={pageCount}
                    onChange={(e) => setPageCount(Number(e.target.value) || 100)}
                  />
                </div>
                <div className="col-md-5">
                  <label className="mdz-label" htmlFor="editBookPaper">
                    KDP Paper &amp; Ink Stock
                  </label>
                  <select
                    id="editBookPaper"
                    className="mdz-input"
                    value={paperStock}
                    onChange={(e) => setPaperStock(e.target.value as PaperStockKey)}
                  >
                    {PAPER_STOCK_ORDER.map((k) => (
                      <option key={k} value={k}>
                        {PAPER_STOCKS[k].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="mdz-info-banner mb-3">
                <strong>Synchronized KDP Cover:</strong> {liveSpec.fullWidth.toFixed(3)}&quot; ×{" "}
                {liveSpec.fullHeight.toFixed(3)}&quot; · Spine <strong>{liveSpec.spineWidth.toFixed(3)}&quot;</strong> (
                {liveSpec.spineAllowed ? "Spine title enabled" : "<80 pages — blank spine per KDP"})
              </div>

              <div className="row g-3">
                <div className="col-md-4">
                  <label className="mdz-label" htmlFor="editBookImprint">
                    Publisher / Imprint
                  </label>
                  <input
                    id="editBookImprint"
                    className="mdz-input"
                    value={imprint}
                    onChange={(e) => setImprint(e.target.value)}
                    placeholder="Optional"
                  />
                </div>
                <div className="col-md-4">
                  <label className="mdz-label" htmlFor="editBookIsbn">
                    ISBN
                  </label>
                  <input
                    id="editBookIsbn"
                    className="mdz-input"
                    value={isbn}
                    onChange={(e) => setIsbn(e.target.value)}
                    placeholder="Leave blank for free KDP ISBN"
                  />
                </div>
                <div className="col-md-4">
                  <label className="mdz-label" htmlFor="editBookNotes">
                    Creator Notes
                  </label>
                  <input
                    id="editBookNotes"
                    className="mdz-input"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Target niche, ad notes…"
                  />
                </div>
              </div>
            </>
          ) : (
            <div>
              <p className="small text-muted mb-3">
                Rename, remove, or add {themeNounLabel.toLowerCase()} directly. Changes update your interior items, page count, and cover context automatically.
              </p>

              {book.themes.length === 0 ? (
                <div className="mdz-empty-inline mb-3">
                  No themes or chapters listed yet. Add your first one below.
                </div>
              ) : (
                <div className="mdz-theme-list mb-4" data-testid="book-themes-list">
                  {book.themes.map((th) => {
                    const isRenaming = renamingTheme === th;
                    const itemCountInTheme =
                      book.interior.kind === "word-search"
                        ? book.interior.entries.filter((e) => (e.theme ?? "").trim() === th).length
                        : book.interior.kind === "crossword"
                          ? book.interior.entries.filter((e) => (e.theme ?? "").trim() === th).length
                          : null;
                    return (
                      <div key={th} className="mdz-theme-item">
                        {isRenaming ? (
                          <div className="d-flex align-items-center gap-2 flex-grow-1">
                            <input
                              className="mdz-input mdz-input-sm"
                              value={renameValue}
                              onChange={(e) => setRenameValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") void handleConfirmRenameTheme(th);
                                if (e.key === "Escape") setRenamingTheme(null);
                              }}
                              autoFocus
                              data-testid="rename-theme-input"
                            />
                            <button
                              type="button"
                              className="mdz-btn mdz-btn-primary mdz-btn-sm"
                              onClick={() => void handleConfirmRenameTheme(th)}
                              data-testid="confirm-rename-theme"
                            >
                              <TbCheck size={15} /> Save
                            </button>
                            <button
                              type="button"
                              className="mdz-btn mdz-btn-soft mdz-btn-sm"
                              onClick={() => setRenamingTheme(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="d-flex align-items-center gap-2 flex-grow-1">
                              <span className="fw-semibold text-dark">{th}</span>
                              {itemCountInTheme !== null && itemCountInTheme > 0 && (
                                <span className="mdz-count-pill">
                                  {itemCountInTheme} {book.interior.kind === "crossword" ? "clues" : "words"}
                                </span>
                              )}
                            </div>
                            <div className="d-flex align-items-center gap-1">
                              <button
                                type="button"
                                className="mdz-btn mdz-btn-soft mdz-btn-sm"
                                onClick={() => {
                                  setRenamingTheme(th);
                                  setRenameValue(th);
                                }}
                                data-testid={`start-rename-${th}`}
                              >
                                <TbEdit size={14} /> Rename
                              </button>
                              <button
                                type="button"
                                className="mdz-btn mdz-btn-danger-icon"
                                onClick={() => void handleDeleteTheme(th)}
                                aria-label={`Remove ${th}`}
                              >
                                <TbTrash size={15} />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="mdz-add-theme-card">
                <h4 className="mdz-add-theme-title">
                  <TbPlus size={16} />
                  {book.contentTier === "high-content"
                    ? "Add Chapter / Part"
                    : book.interior.kind === "sudoku"
                      ? "Add Sudoku Difficulty Batch"
                      : "Add New Theme"}
                </h4>

                {book.interior.kind === "sudoku" ? (
                  <div className="row g-2 align-items-end">
                    <div className="col-md-5">
                      <label className="mdz-label">Difficulty</label>
                      <select
                        className="mdz-input mdz-input-sm"
                        value={sudokuDiff}
                        onChange={(e) => setSudokuDiff(e.target.value as SudokuDifficulty)}
                      >
                        <option value="easy">Easy</option>
                        <option value="medium">Medium</option>
                        <option value="hard">Hard</option>
                        <option value="expert">Expert</option>
                      </select>
                    </div>
                    <div className="col-md-4">
                      <label className="mdz-label">Puzzles to Add</label>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        className="mdz-input mdz-input-sm"
                        value={newThemePages}
                        onChange={(e) => setNewThemePages(Number(e.target.value) || 4)}
                      />
                    </div>
                    <div className="col-md-3">
                      <button
                        type="button"
                        className="mdz-btn mdz-btn-primary mdz-btn-sm w-100"
                        disabled={saving}
                        onClick={() => void handleAddTheme()}
                      >
                        <TbPlus size={15} /> Add
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="row g-2 mb-2">
                      <div className={book.interior.kind === "structured-book" ? "col-md-8" : "col-md-12"}>
                        <input
                          className="mdz-input mdz-input-sm"
                          placeholder={
                            book.contentTier === "high-content"
                              ? "e.g. Chapter 5: Scaling Your Book Series"
                              : book.lang === "es"
                                ? "Ej. Jardín de Primavera"
                                : "e.g. Coastal Summer"
                          }
                          value={newThemeName}
                          onChange={(e) => setNewThemeName(e.target.value)}
                          data-testid="add-theme-name-input"
                        />
                      </div>
                      {book.interior.kind === "structured-book" && (
                        <div className="col-md-4">
                          <input
                            type="number"
                            min={2}
                            max={200}
                            className="mdz-input mdz-input-sm"
                            placeholder="Pages"
                            value={newThemePages}
                            onChange={(e) => setNewThemePages(Number(e.target.value) || 12)}
                          />
                        </div>
                      )}
                    </div>
                    <textarea
                      rows={2}
                      className="mdz-input mdz-input-sm mb-2"
                      placeholder={
                        book.interior.kind === "word-search"
                          ? "Words for this theme (comma or newline separated — or leave blank for starter words)"
                          : book.interior.kind === "crossword"
                            ? "WORD - Clue lines (one per line)"
                            : "Optional section summary or chapter notes"
                      }
                      value={newThemeItems}
                      onChange={(e) => setNewThemeItems(e.target.value)}
                      data-testid="add-theme-items-input"
                    />
                    <button
                      type="button"
                      className="mdz-btn mdz-btn-primary mdz-btn-sm"
                      disabled={saving}
                      onClick={() => void handleAddTheme()}
                      data-testid="add-theme-submit-btn"
                    >
                      <TbPlus size={15} /> Add to Book
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="mdz-modal-footer">
          <span className="small text-muted">
            {book.itemCount} {book.itemNoun}
            {book.itemCount === 1 ? "" : "s"} · {book.pageCount} KDP pages
          </span>
          <div className="d-flex gap-2">
            <button type="button" className="mdz-btn mdz-btn-ghost-sm" onClick={onClose}>
              Close
            </button>
            {tab === "details" && (
              <button
                type="button"
                className="mdz-btn mdz-btn-primary"
                disabled={saving}
                onClick={() => void handleSaveDetails()}
                data-testid="save-book-details-btn"
              >
                <TbCheck size={16} /> Save &amp; Sync Cover
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
