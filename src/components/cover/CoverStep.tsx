"use client";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BsBook,
  BsBoxArrowUpRight,
  BsCheckCircleFill,
  BsDownload,
  BsExclamationTriangleFill,
  BsFileEarmarkImage,
  BsFilePdf,
  BsJournalRichtext,
  BsMagic,
  BsPalette,
  BsStars,
} from "react-icons/bs";
import { toast } from "react-toastify";
import { ChoiceCards, type FlowCtl, type Question, QuestionFlow } from "@/components/ui/Flow";
import { Panel } from "@/components/ui/Panel";
import Callout from "@/components/ui/Callout";
import {
  PAPER_STOCKS,
  PAPER_STOCK_ORDER,
  SPINE_TEXT_MIN_PAGES,
  autoFixCoverMargins,
  makeKdpCoverSpec,
  validateCoverPreflight,
} from "@/lib/cover/kdpCover";
import {
  applyCopyToCoverDocument,
  buildDefaultCoverCopy,
  buildRetailTitleSuggestions,
  generateCoverSuggestions,
} from "@/lib/cover/suggestions";
import {
  ensureBrowserCoverFontsLoaded,
  preloadDocumentImages,
  renderCoverToCanvas,
} from "@/lib/cover/renderCanvas";
import { exportKdpCoverFiles } from "@/lib/cover/exportPdf";
import type {
  CoverBookContext,
  CoverCopyFields,
  CoverDesignPage,
  CoverDocument,
  CoverSuggestion,
  PaperStockKey,
} from "@/lib/cover/types";
import CoverEditor from "./CoverEditor";

const COVER_STORAGE_PREFIX = "puzzle-generator.cover.v6";

interface StoredCoverState {
  paperStock: PaperStockKey;
  selectedPresetId: string;
  copy: CoverCopyFields;
  doc: CoverDocument;
  pages?: CoverDesignPage[];
  activePageId?: string;
}

function makePageId(): string {
  return `page-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function isValidPageList(pages: unknown): pages is CoverDesignPage[] {
  return (
    Array.isArray(pages) &&
    pages.length > 0 &&
    pages.every(
      (p) =>
        p &&
        typeof (p as CoverDesignPage).id === "string" &&
        Array.isArray((p as CoverDesignPage).doc?.layers),
    )
  );
}

/** Build the initial page strip: saved sample pages, with the active page mirroring the hydrated doc. */
function buildInitialPages(initial: StoredCoverState): { pages: CoverDesignPage[]; activeId: string } {
  if (isValidPageList(initial.pages)) {
    const activeId =
      initial.activePageId && initial.pages.some((p) => p.id === initial.activePageId)
        ? initial.activePageId
        : initial.pages[0].id;
    return {
      pages: initial.pages.map((p, i) => ({
        ...p,
        name: p.name || `Cover ${i + 1}`,
        doc: p.id === activeId ? initial.doc : p.doc,
      })),
      activeId,
    };
  }
  const id = makePageId();
  return { pages: [{ id, name: "Cover 1", doc: initial.doc }], activeId: id };
}

function SuggestionPreviewCard({
  suggestion,
  spec,
  bookCtx,
  selected,
  onChoose,
}: {
  suggestion: CoverSuggestion;
  spec: ReturnType<typeof makeKdpCoverSpec>;
  bookCtx: CoverBookContext;
  selected: boolean;
  onChoose: () => void;
}) {
  const frontRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let alive = true;
    void Promise.all([
      ensureBrowserCoverFontsLoaded(suggestion.doc),
      preloadDocumentImages(suggestion.doc),
    ]).then(([, imgs]) => {
      if (!alive) return;
      if (frontRef.current) {
        renderCoverToCanvas(frontRef.current, suggestion.doc, spec, {
          pxPerIn: 46,
          samples: bookCtx.samplePuzzles,
          loadedImages: imgs,
          frontOnly: true,
        });
      }
      if (wrapRef.current) {
        renderCoverToCanvas(wrapRef.current, suggestion.doc, spec, {
          pxPerIn: 24,
          samples: bookCtx.samplePuzzles,
          loadedImages: imgs,
          frontOnly: false,
        });
      }
    });
    return () => {
      alive = false;
    };
  }, [bookCtx.samplePuzzles, spec, suggestion.doc]);

  return (
    <button
      type="button"
      onClick={onChoose}
      className={`pg-cover-suggest-card ${selected ? "selected" : ""}`}
      data-testid={`cover-suggest-${suggestion.doc.presetId}`}
    >
      <div className="d-flex justify-content-between align-items-center w-100 mb-2">
        <span className="fw-bold text-dark">{suggestion.name}</span>
        {selected ? (
          <span className="pg-choice-check">
            <BsCheckCircleFill /> Selected
          </span>
        ) : suggestion.badge ? (
          <span className="pg-rec-badge">{suggestion.badge}</span>
        ) : null}
      </div>

      <div className="pg-cover-suggest-previews">
        <div className="pg-cover-suggest-front shadow-sm">
          <canvas ref={frontRef} style={{ width: "100%", height: "auto", display: "block" }} />
        </div>
        <div className="pg-cover-suggest-wrap">
          <div className="text-muted mb-1" style={{ fontSize: "0.72rem" }}>
            Full wrap (Back + Spine + Front)
          </div>
          <div className="shadow-sm rounded overflow-hidden border">
            <canvas ref={wrapRef} style={{ width: "100%", height: "auto", display: "block" }} />
          </div>
        </div>
      </div>

      <p className="small text-muted text-start mt-2 mb-2">{suggestion.tagline}</p>
      <span className="pg-cta mt-auto">Customize in editor →</span>
    </button>
  );
}

interface ExportedUrls {
  pdfName: string;
  pdfUrl: string;
  pdfSize: number;
  pngName: string;
  pngUrl: string | null;
  pixelWidth: number;
  pixelHeight: number;
  frontPixelWidth: number;
  frontPixelHeight: number;
}

interface Props {
  bookCtx: CoverBookContext;
  onSelectVolume?: (volIdx: number) => void;
  flow: FlowCtl;
  disabledReason?: string;
  /** Optional saved Book Vault project ID so each book keeps its own cover document & syncs back automatically. */
  bookId?: string;
  /** Optional pre-loaded saved cover state from Book Vault. */
  initialSavedCover?: StoredCoverState | null;
  /** Called whenever paperStock, preset, copy, or CoverDocument changes for this saved book. */
  onSaveBookCover?: (state: StoredCoverState) => void;
}

function defaultPresetForTool(tool: CoverBookContext["tool"]): string {
  if (tool === "crossword") return "amazon-crossword-pencil";
  if (tool === "mystery") return "amazon-crime-dossier";
  return "amazon-power-words";
}

function hydrateCoverStateFromStored(
  parsed: Partial<StoredCoverState>,
  bookCtx: CoverBookContext,
): StoredCoverState | null {
  const defaultCopy = buildDefaultCoverCopy(bookCtx);
  const fallbackPreset = defaultPresetForTool(bookCtx.tool);
  const pageCount = bookCtx.volumePages[bookCtx.volumeIndex] ?? bookCtx.volumePages[0] ?? 74;
  const stock: PaperStockKey =
    parsed.paperStock && PAPER_STOCKS[parsed.paperStock] ? parsed.paperStock : "bw-white";
  if (parsed.copy && parsed.doc && Array.isArray(parsed.doc.layers)) {
    const mergedCopy: CoverCopyFields = {
      ...defaultCopy,
      ...parsed.copy,
      title: bookCtx.frontMatter.title?.trim() || parsed.copy.title || defaultCopy.title,
      subtitle: bookCtx.frontMatter.subtitle?.trim() || parsed.copy.subtitle || defaultCopy.subtitle,
      author: bookCtx.frontMatter.author?.trim() || parsed.copy.author || defaultCopy.author,
    };
    const loadedSpec = makeKdpCoverSpec(bookCtx.trim, pageCount, stock);
    return {
      paperStock: stock,
      selectedPresetId: parsed.selectedPresetId || parsed.doc.presetId || fallbackPreset,
      copy: mergedCopy,
      doc: autoFixCoverMargins(applyCopyToCoverDocument(parsed.doc, mergedCopy, loadedSpec), loadedSpec),
      pages: isValidPageList(parsed.pages) ? parsed.pages : undefined,
      activePageId: parsed.activePageId,
    };
  }
  return null;
}

function loadInitialCoverState(
  storageKey: string,
  bookCtx: CoverBookContext,
  initialSavedCover?: StoredCoverState | null,
): StoredCoverState {
  if (initialSavedCover) {
    const hydrated = hydrateCoverStateFromStored(initialSavedCover, bookCtx);
    if (hydrated) return hydrated;
  }
  const defaultCopy = buildDefaultCoverCopy(bookCtx);
  const fallbackPreset = defaultPresetForTool(bookCtx.tool);
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StoredCoverState>;
        const hydrated = hydrateCoverStateFromStored(parsed, bookCtx);
        if (hydrated) return hydrated;
      }
    } catch {
      /* ignore corrupted local storage */
    }
  }
  const allSuggestions = generateCoverSuggestions(bookCtx, "bw-white", defaultCopy);
  const picked = allSuggestions.find((s) => s.doc.presetId === fallbackPreset) ?? allSuggestions[0];
  return {
    paperStock: "bw-white",
    selectedPresetId: picked.doc.presetId,
    copy: defaultCopy,
    doc: picked.doc,
  };
}

export default function CoverStep({
  bookCtx,
  onSelectVolume,
  flow,
  disabledReason,
  bookId,
  initialSavedCover,
  onSaveBookCover,
}: Props) {
  const storageKey = bookId
    ? `${COVER_STORAGE_PREFIX}.book.${bookId}`
    : `${COVER_STORAGE_PREFIX}.${bookCtx.tool}`;
  const [initial] = useState<StoredCoverState>(() =>
    loadInitialCoverState(storageKey, bookCtx, initialSavedCover),
  );

  const [paperStock, setPaperStock] = useState<PaperStockKey>(initial.paperStock);
  const [copy, setCopy] = useState<CoverCopyFields>(initial.copy);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(initial.selectedPresetId);
  const [rawDoc, setDoc] = useState<CoverDocument>(initial.doc);
  const [initialPages] = useState(() => buildInitialPages(initial));
  const [pages, setPages] = useState<CoverDesignPage[]>(initialPages.pages);
  const [activePageId, setActivePageId] = useState<string>(initialPages.activeId);
  const [aiCopyBusy, setAiCopyBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [exported, setExported] = useState<ExportedUrls | null>(null);
  const exportedRef = useRef<ExportedUrls | null>(null);

  const pageCount = bookCtx.volumePages[bookCtx.volumeIndex] ?? bookCtx.volumePages[0] ?? 74;
  const spec = useMemo(
    () => makeKdpCoverSpec(bookCtx.trim, pageCount, paperStock),
    [bookCtx.trim, pageCount, paperStock],
  );

  const doc = useMemo<CoverDocument>(
    () => ({
      ...rawDoc,
      paperStock,
      layers: rawDoc.layers.map((l) =>
        l.role === "spine-title"
          ? { ...l, visible: spec.spineAllowed && (copy.spineTitle || copy.title).trim().length > 0 }
          : l,
      ),
    }),
    [copy.spineTitle, copy.title, paperStock, rawDoc, spec.spineAllowed],
  );

  const onSaveBookCoverRef = useRef(onSaveBookCover);
  useEffect(() => {
    onSaveBookCoverRef.current = onSaveBookCover;
  }, [onSaveBookCover]);

  // Persist cover progress locally & back into the active SavedBookProject
  const livePages = useMemo<CoverDesignPage[]>(
    () => pages.map((p) => (p.id === activePageId ? { ...p, doc: rawDoc } : p)),
    [activePageId, pages, rawDoc],
  );

  useEffect(() => {
    const payload: StoredCoverState = {
      paperStock,
      selectedPresetId,
      copy,
      doc,
      pages: livePages,
      activePageId,
    };
    try {
      localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      /* storage quota exceeded (e.g. huge uploaded photo) — IndexedDB Book Vault still saves it below */
    }
    const timer = window.setTimeout(() => {
      onSaveBookCoverRef.current?.(payload);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [activePageId, copy, doc, livePages, paperStock, selectedPresetId, storageKey]);

  // ---- Adobe Express-style cover sample pages ----
  const selectPage = (id: string) => {
    if (id === activePageId) return;
    const target = livePages.find((p) => p.id === id);
    if (!target) return;
    setPages(livePages);
    setActivePageId(id);
    setDoc(target.doc);
    setSelectedPresetId(target.doc.presetId);
  };

  const addPage = (nextDoc: CoverDocument, name?: string) => {
    const id = makePageId();
    const idx = livePages.findIndex((p) => p.id === activePageId);
    const page: CoverDesignPage = { id, name: name || `Cover ${livePages.length + 1}`, doc: nextDoc };
    const next = [...livePages];
    next.splice(idx < 0 ? next.length : idx + 1, 0, page);
    setPages(next);
    setActivePageId(id);
    setDoc(nextDoc);
    setSelectedPresetId(nextDoc.presetId);
  };

  const deletePage = (id: string) => {
    if (livePages.length <= 1) return;
    const idx = livePages.findIndex((p) => p.id === id);
    const next = livePages.filter((p) => p.id !== id);
    setPages(next);
    if (id === activePageId) {
      const fallback = next[Math.max(0, Math.min(next.length - 1, idx - 1))];
      setActivePageId(fallback.id);
      setDoc(fallback.doc);
      setSelectedPresetId(fallback.doc.presetId);
    }
  };

  const renamePage = (id: string, name: string) => {
    setPages(livePages.map((p) => (p.id === id ? { ...p, name: name.trim() || p.name } : p)));
  };

  const movePage = (id: string, dir: -1 | 1) => {
    const idx = livePages.findIndex((p) => p.id === id);
    const to = idx + dir;
    if (idx < 0 || to < 0 || to >= livePages.length) return;
    const next = [...livePages];
    const [moved] = next.splice(idx, 1);
    next.splice(to, 0, moved);
    setPages(next);
  };

  // Revoke object URLs on unmount
  useEffect(
    () => () => {
      if (exportedRef.current) {
        URL.revokeObjectURL(exportedRef.current.pdfUrl);
        if (exportedRef.current.pngUrl) URL.revokeObjectURL(exportedRef.current.pngUrl);
      }
    },
    [],
  );

  const suggestions = useMemo(
    () => generateCoverSuggestions(bookCtx, paperStock, copy),
    [bookCtx, copy, paperStock],
  );

  const retailTitleIdeas = useMemo(
    () => buildRetailTitleSuggestions(bookCtx),
    [bookCtx],
  );

  const updateCopyField = <K extends keyof CoverCopyFields>(key: K, value: CoverCopyFields[K]) => {
    const nextCopy = { ...copy, [key]: value };
    if (key === "title" && copy.spineTitle === copy.title) {
      nextCopy.spineTitle = String(value);
    }
    setCopy(nextCopy);
    setDoc((prev) => applyCopyToCoverDocument(prev, nextCopy, spec));
  };

  const generateAiBackCopy = async () => {
    setAiCopyBusy(true);
    try {
      const res = await fetch("/api/ai/cover/copy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tool: bookCtx.tool,
          title: copy.title,
          subtitle: copy.subtitle,
          themes: bookCtx.themes.slice(0, 10),
          puzzleCount: Math.max(1, bookCtx.itemCount),
          largePrint: bookCtx.trim === "8.5x11" || bookCtx.interiorDesign.template === "largeprint",
          bookLanguage: bookCtx.lang,
          regenerate: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        copy?: { kicker?: string; backHeadline?: string; backBlurb?: string; backBullets?: string[]; artSubject?: string };
      };
      if (res.ok && data.copy) {
        const nextCopy: CoverCopyFields = {
          ...copy,
          kicker: data.copy.kicker || copy.kicker,
          backHeadline: data.copy.backHeadline || copy.backHeadline,
          backBlurb: data.copy.backBlurb || copy.backBlurb,
          backBullets: data.copy.backBullets?.length ? data.copy.backBullets : copy.backBullets,
        };
        setCopy(nextCopy);
        setDoc((prev) => {
          const synced = applyCopyToCoverDocument(prev, nextCopy, spec);
          if (!data.copy?.artSubject) return synced;
          return {
            ...synced,
            layers: synced.layers.map((l) =>
              l.kind === "image" && l.role === "front-art" ? { ...l, aiPrompt: data.copy!.artSubject } : l,
            ),
          };
        });
        toast.success("Updated cover copy with AI suggestions.");
      } else {
        const refreshed = buildDefaultCoverCopy(bookCtx);
        setCopy(refreshed);
        setDoc((prev) => applyCopyToCoverDocument(prev, refreshed, spec));
        toast.success("Refreshed cover copy from your book details.");
      }
    } catch {
      const refreshed = buildDefaultCoverCopy(bookCtx);
      setCopy(refreshed);
      setDoc((prev) => applyCopyToCoverDocument(prev, refreshed, spec));
      toast.info("Refreshed cover copy from your book details.");
    } finally {
      setAiCopyBusy(false);
    }
  };

  const triggerDownload = (url: string, filename: string) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleBuildCover = async () => {
    setExportBusy(true);
    try {
      const volSuffix = bookCtx.volumePages.length > 1 ? `-vol-${bookCtx.volumeIndex + 1}` : "";
      const out = await exportKdpCoverFiles(doc, spec, bookCtx.samplePuzzles, bookCtx.fileBase, volSuffix);
      if (exportedRef.current) {
        URL.revokeObjectURL(exportedRef.current.pdfUrl);
        if (exportedRef.current.pngUrl) URL.revokeObjectURL(exportedRef.current.pngUrl);
      }
      const pdfUrl = URL.createObjectURL(new Blob([out.pdfBytes], { type: "application/pdf" }));
      const pngUrl = out.pngBlob ? URL.createObjectURL(out.pngBlob) : null;
      const built: ExportedUrls = {
        pdfName: out.pdfName,
        pdfUrl,
        pdfSize: out.pdfSize,
        pngName: out.pngName,
        pngUrl,
        pixelWidth: out.pixelWidth,
        pixelHeight: out.pixelHeight,
        frontPixelWidth: out.frontPixelWidth,
        frontPixelHeight: out.frontPixelHeight,
      };
      exportedRef.current = built;
      setExported(built);
      triggerDownload(pdfUrl, out.pdfName);
      toast.success("Your print-ready KDP wraparound cover PDF is ready!");
    } catch (err) {
      toast.error(`Sorry, the cover PDF couldn't be created: ${(err as Error).message}`);
    } finally {
      setExportBusy(false);
    }
  };

  const preflightIssues = useMemo(() => validateCoverPreflight(doc, spec), [doc, spec]);
  const preflightErrors = preflightIssues.filter((i) => i.severity === "error");

  if (disabledReason) {
    return (
      <div className="pg-card-body">
        <Callout tone="warn">{disabledReason}</Callout>
      </div>
    );
  }

  // ---- QUESTION 1 OF 5: Paper & Ink Stock + Live KDP Dimensions ----
  const specsQ: Question = {
    key: "specs",
    wide: true,
    title: "What paper & ink will you pick on Amazon KDP?",
    lead: "Your cover size and spine width come directly from your finished interior and the paper you pick on KDP.",
    hint: `${spec.fullWidth.toFixed(3)}" × ${spec.fullHeight.toFixed(3)}" wrap`,
    body: (
      <div className="d-grid gap-4">
        {bookCtx.volumePages.length > 1 && onSelectVolume && (
          <div className="d-flex flex-wrap align-items-center gap-2 p-3 rounded border bg-light">
            <span className="fw-semibold small">Building cover for volume:</span>
            {bookCtx.volumePages.map((vp, idx) => (
              <button
                key={idx}
                type="button"
                className={`btn btn-sm ${bookCtx.volumeIndex === idx ? "btn-primary" : "btn-light"}`}
                onClick={() => onSelectVolume(idx)}
              >
                Volume {idx + 1} ({vp} pages)
              </button>
            ))}
          </div>
        )}

        <ChoiceCards
          label="Amazon KDP paper and ink stock"
          cols={2}
          value={paperStock}
          onPick={(val) => {
            setPaperStock(val);
          }}
          options={PAPER_STOCK_ORDER.map((k) => {
            const st = PAPER_STOCKS[k];
            const outOfRange = pageCount < st.minPages || pageCount > st.maxPages;
            return {
              value: k,
              title: st.label,
              text: outOfRange
                ? `${st.description} (Requires ${st.minPages}–${st.maxPages} pages; your interior has ${pageCount}.)`
                : st.description,
              icon: k.startsWith("color") ? <BsPalette /> : <BsJournalRichtext />,
              badge: st.badge,
              cta: "Select paper",
              testId: `cover-paper-${k}`,
            };
          })}
        />

        <Panel tone="summary" title="Exact Amazon KDP Cover Blueprint for This Book" icon={<BsBook />} testId="kdp-cover-blueprint">
          <div className="row g-3 small">
            <div className="col-md-6">
              <ul className="list-unstyled mb-0 d-grid gap-2">
                <li className="pg-stat">
                  <span className="text-muted">Interior trim size</span>
                  <span className="fw-semibold">{spec.trimWidth}&quot; × {spec.trimHeight}&quot;</span>
                </li>
                <li className="pg-stat">
                  <span className="text-muted">Exact interior page count</span>
                  <span className="fw-semibold">{spec.pageCount} pages</span>
                </li>
                <li className="pg-stat">
                  <span className="text-muted">Calculated spine width</span>
                  <span className="fw-semibold">{spec.spineWidth.toFixed(3)}&quot; ({(spec.spineWidth * 25.4).toFixed(2)} mm)</span>
                </li>
              </ul>
            </div>
            <div className="col-md-6">
              <ul className="list-unstyled mb-0 d-grid gap-2">
                <li className="pg-stat">
                  <span className="text-muted">Full PDF size (with 0.125&quot; bleed)</span>
                  <span className="fw-semibold" data-testid="cover-full-dimensions">
                    {spec.fullWidth.toFixed(3)}&quot; × {spec.fullHeight.toFixed(3)}&quot;
                  </span>
                </li>
                <li className="pg-stat">
                  <span className="text-muted">Print resolution (300 DPI)</span>
                  <span className="fw-semibold">{spec.pixelWidth.toLocaleString()} × {spec.pixelHeight.toLocaleString()} px</span>
                </li>
                <li className="pg-stat">
                  <span className="text-muted">KDP 79-page spine text rule</span>
                  <span className="fw-semibold">
                    {spec.spineAllowed
                      ? "Spine text enabled (0.0625\" margin)"
                      : `Blank spine required (${spec.pageCount} < ${SPINE_TEXT_MIN_PAGES} pages)`}
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </Panel>
      </div>
    ),
  };

  // ---- QUESTION 2 OF 5: Cover Copy & Back Hook ----
  const copyQ: Question = {
    key: "copy",
    wide: true,
    title: "What should your front and back cover say?",
    lead: "We pre-filled everything from your interior title page and puzzle count. Make sure your cover title matches what you enter on Amazon KDP.",
    canNext: copy.title.trim().length > 0,
    blockedHint: "Enter your book title",
    body: (
      <div className="row g-4">
        <div className="col-lg-6">
          <Panel tone="action" title="Front Cover & Spine Text" icon={<BsBook />}>
            <div className="d-grid gap-3">
              <div>
                <label className="form-label fw-semibold" htmlFor="covKicker">
                  Top edition ribbon (optional)
                </label>
                <input
                  id="covKicker"
                  type="text"
                  className="form-control"
                  value={copy.kicker}
                  onChange={(e) => updateCopyField("kicker", e.target.value)}
                />
              </div>
              <div>
                <label className="form-label fw-semibold" htmlFor="covTitle">
                  Book title (required by KDP)
                </label>
                <input
                  id="covTitle"
                  type="text"
                  className="form-control"
                  value={copy.title}
                  onChange={(e) => updateCopyField("title", e.target.value)}
                  data-testid="cover-title-input"
                />
                <div className="mt-2">
                  <div className="small fw-semibold text-muted mb-1 d-flex align-items-center gap-1">
                    <BsStars className="text-primary" /> 1-Click Amazon Bestseller Title Formulas:
                  </div>
                  <div className="pg-title-idea-grid" data-testid="retail-title-ideas">
                    {retailTitleIdeas.map((idea) => (
                      <button
                        key={idea.id}
                        type="button"
                        className={`pg-title-idea-btn ${copy.title === idea.title ? "active" : ""}`}
                        onClick={() => {
                          const nextCopy: CoverCopyFields = {
                            ...copy,
                            title: idea.title,
                            subtitle: idea.subtitle,
                            kicker: idea.kicker,
                            spineTitle: idea.title,
                          };
                          setCopy(nextCopy);
                          setDoc((prev) => applyCopyToCoverDocument(prev, nextCopy, spec));
                          toast.success(`Applied "${idea.title}"`);
                        }}
                      >
                        <span className="pg-title-idea-badge">{idea.badge}</span>
                        <span className="pg-title-idea-text">{idea.title}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div>
                <label className="form-label fw-semibold" htmlFor="covSubtitle">
                  Subtitle
                </label>
                <input
                  id="covSubtitle"
                  type="text"
                  className="form-control"
                  value={copy.subtitle}
                  onChange={(e) => updateCopyField("subtitle", e.target.value)}
                />
              </div>
              <div className="row g-2">
                <div className="col-sm-6">
                  <label className="form-label fw-semibold" htmlFor="covAuthor">
                    Author / Pen name
                  </label>
                  <input
                    id="covAuthor"
                    type="text"
                    className="form-control"
                    placeholder="e.g. Studio Sol Press"
                    value={copy.author}
                    onChange={(e) => updateCopyField("author", e.target.value)}
                  />
                </div>
                <div className="col-sm-6">
                  <label className="form-label fw-semibold" htmlFor="covBadge">
                    Puzzle count seal
                  </label>
                  <input
                    id="covBadge"
                    type="text"
                    className="form-control"
                    value={copy.badgeText}
                    onChange={(e) => updateCopyField("badgeText", e.target.value)}
                  />
                </div>
              </div>
              {spec.spineAllowed ? (
                <div>
                  <label className="form-label fw-semibold" htmlFor="covSpine">
                    Spine title (80+ pages)
                  </label>
                  <input
                    id="covSpine"
                    type="text"
                    className="form-control"
                    value={copy.spineTitle}
                    onChange={(e) => updateCopyField("spineTitle", e.target.value)}
                  />
                </div>
              ) : (
                <div className="small text-muted p-2 rounded border bg-light">
                  <strong>Spine text automatically turned off:</strong> Amazon KDP only allows spine text on books with {SPINE_TEXT_MIN_PAGES}+ pages (this interior is {spec.pageCount} pages).
                </div>
              )}
            </div>
          </Panel>
        </div>

        <div className="col-lg-6">
          <Panel tone="result" title="Back Cover Hook & Shopper Bullets" icon={<BsStars />}>
            <div className="d-grid gap-3">
              <div className="d-flex justify-content-between align-items-center">
                <span className="small text-muted">Shown above your real interior puzzle preview &amp; KDP barcode box.</span>
                <button
                  type="button"
                  className="btn btn-outline-primary btn-sm flex-shrink-0"
                  disabled={aiCopyBusy}
                  onClick={() => void generateAiBackCopy()}
                >
                  <BsStars /> {aiCopyBusy ? "Writing…" : "Polish with AI"}
                </button>
              </div>
              <div>
                <label className="form-label fw-semibold" htmlFor="covBackHead">
                  Back-cover headline
                </label>
                <input
                  id="covBackHead"
                  type="text"
                  className="form-control"
                  value={copy.backHeadline}
                  onChange={(e) => updateCopyField("backHeadline", e.target.value)}
                />
              </div>
              <div>
                <label className="form-label fw-semibold" htmlFor="covBackBlurb">
                  Short description
                </label>
                <textarea
                  id="covBackBlurb"
                  className="form-control"
                  rows={3}
                  value={copy.backBlurb}
                  onChange={(e) => updateCopyField("backBlurb", e.target.value)}
                />
              </div>
              <div>
                <label className="form-label fw-semibold" htmlFor="covBackBullets">
                  Feature bullets (one per line)
                </label>
                <textarea
                  id="covBackBullets"
                  className="form-control"
                  rows={4}
                  value={copy.backBullets.join("\n")}
                  onChange={(e) => updateCopyField("backBullets", e.target.value.split(/\r?\n/))}
                />
              </div>
            </div>
          </Panel>
        </div>
      </div>
    ),
  };

  // ---- QUESTION 3 OF 5: Suggested Cover Designs ----
  const suggestQ: Question = {
    key: "suggest",
    wide: true,
    title: "Pick a suggested KDP cover design to start from",
    lead: "Every suggestion is sized to your exact book, pre-checked against Amazon KDP rules, and completely editable in the next step.",
    nextLabel: "Open in Image Editor",
    body: (
      <div className="pg-cover-suggest-grid">
        {suggestions.map((s) => (
          <SuggestionPreviewCard
            key={s.id}
            suggestion={s}
            spec={spec}
            bookCtx={bookCtx}
            selected={selectedPresetId === s.doc.presetId}
            onChoose={() => {
              setSelectedPresetId(s.doc.presetId);
              setDoc(s.doc);
              flow.setSub("editor");
            }}
          />
        ))}
      </div>
    ),
  };

  // ---- QUESTION 4 OF 5: Interactive Cover Image Editor ----
  const editorQ: Question = {
    key: "editor",
    wide: true,
    enter: false,
    title: "Design your cover in the Cover Studio",
    lead: "Drag corners to resize fonts & art, double-click text to edit directly on the cover, drop images from your computer, or switch designs live.",
    nextLabel: "Continue to KDP Export",
    canNext: preflightErrors.length === 0,
    blockedHint: "Click 'Snap into KDP safe zones' below the cover first",
    body: (
      <CoverEditor
        doc={doc}
        onChange={setDoc}
        spec={spec}
        bookCtx={bookCtx}
        suggestions={suggestions}
        selectedPresetId={selectedPresetId}
        onSelectSuggestion={(s) => {
          setSelectedPresetId(s.doc.presetId);
          setDoc(s.doc);
        }}
        copy={copy}
        onUpdateCopy={(nextCopy) => {
          setCopy(nextCopy);
          setDoc((prev) => applyCopyToCoverDocument(prev, nextCopy, spec));
        }}
        onBackStep={() => flow.setSub("design")}
        onJumpToExport={() => flow.setSub("export")}
        pages={livePages}
        activePageId={activePageId}
        onSelectPage={selectPage}
        onAddPage={addPage}
        onDeletePage={deletePage}
        onRenamePage={renamePage}
        onMovePage={movePage}
      />
    ),
  };

  // ---- QUESTION 5 OF 5: KDP Preflight & Export ----
  const exportQ: Question = {
    key: "export",
    title: exported ? "Your KDP cover is ready" : "Download your print-ready KDP cover",
    lead: exported
      ? "Upload the wraparound PDF to Amazon KDP under 'Upload a cover you already have'."
      : "Everything fits Amazon KDP's exact dimensions, bleed, spine, and barcode rules for this book.",
    hideNext: true,
    body: (
      <>
        {exported && !exportBusy && (
          <div className="pg-next-tip mb-3 mt-0">
            <BsCheckCircleFill />
            <span>
              Done! Your 300 DPI wraparound cover PDF was downloaded. Upload it right alongside your interior PDF on Amazon KDP.
            </span>
          </div>
        )}

        <Panel tone="summary" title="Your KDP Paperback Cover" icon={<BsBook />} testId="cover-export-summary">
          <ul className="list-unstyled small mb-3 d-grid gap-2">
            <li className="pg-stat">
              <span className="text-muted">Full wraparound PDF size</span>
              <span className="fw-semibold">
                {spec.fullWidth.toFixed(3)}&quot; × {spec.fullHeight.toFixed(3)}&quot; ({spec.pixelWidth.toLocaleString()} × {spec.pixelHeight.toLocaleString()} px · 300 DPI)
              </span>
            </li>
            <li className="pg-stat">
              <span className="text-muted">Matches interior</span>
              <span className="fw-semibold">
                {spec.trimWidth}&quot; × {spec.trimHeight}&quot; · {spec.pageCount} pages · {spec.paperLabel}
              </span>
            </li>
            <li className="pg-stat">
              <span className="text-muted">Spine width</span>
              <span className="fw-semibold">
                {spec.spineWidth.toFixed(3)}&quot; ({spec.spineAllowed ? "Spine title centered" : "Blank spine per KDP <80-page rule"})
              </span>
            </li>
            <li className="pg-stat">
              <span className="text-muted">Back-cover ISBN barcode</span>
              <span className="fw-semibold">
                {doc.includeCustomBarcode ? "Using your own barcode" : "2.0\" × 1.2\" white zone reserved for KDP"}
              </span>
            </li>
          </ul>

          <div className="form-check mb-3 small">
            <input
              id="customBarcodeToggle"
              type="checkbox"
              className="form-check-input"
              checked={doc.includeCustomBarcode}
              onChange={(e) => setDoc({ ...doc, includeCustomBarcode: e.target.checked })}
            />
            <label htmlFor="customBarcodeToggle" className="form-check-label text-muted">
              I am placing my own ISBN barcode image (don&apos;t draw KDP&apos;s blank white 2.0&quot; × 1.2&quot; box)
            </label>
          </div>

          {preflightErrors.length > 0 ? (
            <Callout tone="warn" className="mb-3">
              <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                <span>
                  <BsExclamationTriangleFill className="me-1" /> {preflightErrors[0].message}
                </span>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setDoc(autoFixCoverMargins(doc, spec))}
                >
                  <BsMagic /> Snap into KDP safe zones
                </button>
              </div>
            </Callout>
          ) : (
            <div className="small d-grid gap-1 mb-3 text-muted">
              {[
                "Exact KDP wraparound bleed (0.125\" on all four outer edges)",
                "All live text & badges inside KDP's 0.25\" safe zones",
                spec.spineAllowed ? "Spine text respects 0.0625\" fold clearances" : "Spine kept blank for <80-page KDP rule",
                "300 DPI print-ready output + high-res Front Cover PNG",
              ].map((line) => (
                <span key={line}>
                  <BsCheckCircleFill className="text-success me-1" /> {line}
                </span>
              ))}
            </div>
          )}

          <div className="d-grid gap-2">
            <button
              type="button"
              className={`btn btn-lg ${exported ? "btn-outline-primary" : "btn-primary pg-create-btn"}`}
              disabled={exportBusy || preflightErrors.length > 0}
              onClick={() => void handleBuildCover()}
              data-testid="download-cover-pdf"
            >
              <BsFilePdf /> {exportBusy ? "Building 300 DPI KDP Cover…" : exported ? "Build & download Cover PDF again" : "Create & download KDP Cover PDF"}
            </button>
          </div>

          {exported && (
            <div className="mt-3 d-grid gap-2" data-testid="built-cover-files">
              <div className="d-flex align-items-center gap-2 small p-2 rounded border bg-white">
                <BsFilePdf className="text-danger flex-shrink-0" size={18} />
                <span className="flex-grow-1 text-truncate" title={exported.pdfName}>
                  <span className="fw-semibold">{exported.pdfName}</span>
                  <span className="text-muted d-block">
                    Full KDP Wrap PDF · {(exported.pdfSize / 1024 / 1024).toFixed(1)} MB
                  </span>
                </span>
                <button type="button" className="btn btn-light btn-sm" onClick={() => triggerDownload(exported.pdfUrl, exported.pdfName)}>
                  <BsDownload /> Download PDF
                </button>
                <a className="btn btn-ghost btn-sm" href={exported.pdfUrl} target="_blank" rel="noreferrer">
                  <BsBoxArrowUpRight /> Open
                </a>
              </div>

              {exported.pngUrl && (
                <div className="d-flex align-items-center gap-2 small p-2 rounded border bg-white">
                  <BsFileEarmarkImage className="text-primary flex-shrink-0" size={18} />
                  <span className="flex-grow-1 text-truncate" title={exported.pngName}>
                    <span className="fw-semibold">{exported.pngName}</span>
                    <span className="text-muted d-block">
                      Front Cover PNG · {exported.frontPixelWidth.toLocaleString()} × {exported.frontPixelHeight.toLocaleString()} px (300 DPI)
                    </span>
                  </span>
                  <button type="button" className="btn btn-light btn-sm" onClick={() => triggerDownload(exported.pngUrl!, exported.pngName)}>
                    <BsDownload /> Download PNG
                  </button>
                </div>
              )}
            </div>
          )}
        </Panel>
      </>
    ),
  };

  return <QuestionFlow flow={flow} questions={[specsQ, copyQ, suggestQ, editorQ, exportQ]} />;
}
