"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import React, { useEffect, useMemo, useState } from "react";
import {
  TbAdjustmentsHorizontal,
  TbArrowLeft,
  TbCircleCheckFilled,
  TbEdit,
  TbFileDescription,
  TbFileTypePdf,
  TbLayersSubtract,
  TbPalette,
  TbPlus,
  TbSparkles,
} from "react-icons/tb";
import CoverStep from "@/components/cover/CoverStep";
import type { FlowCtl } from "@/components/ui/Flow";
import {
  createStarterBookFromPreset,
  ensureBookVaultHydrated,
  getActiveBookId,
  importLegacyBrowserCoversIfPresent,
  listSavedBookSummaries,
  loadSavedBook,
  saveBookCoverState,
  savedBookToCoverContext,
  setActiveBookId,
} from "@/lib/books/store";
import {
  CONTENT_TIER_META,
  MODULE_KIND_META,
  type SavedBookProject,
} from "@/lib/books/types";
import { TRIM_SIZES } from "@/lib/print/kdp";
import { BookProjectEditorModal, CreateBookProjectModal } from "./BookManagerModal";
import { useSavedBooks } from "./useSavedBooks";

type StudioSubStep = "specs" | "copy" | "design" | "editor" | "export";

const STUDIO_TABS: { key: StudioSubStep; label: string; icon: React.ReactNode }[] = [
  { key: "editor", label: "Cover Editor", icon: <TbPalette size={15} /> },
  { key: "design", label: "Templates", icon: <TbSparkles size={15} /> },
  { key: "copy", label: "Cover Copy", icon: <TbFileDescription size={15} /> },
  { key: "specs", label: "Paper & KDP Spec", icon: <TbAdjustmentsHorizontal size={15} /> },
  { key: "export", label: "Export PDF", icon: <TbFileTypePdf size={15} /> },
];

export default function StandaloneCoverStudio() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlBookId = searchParams.get("bookId");
  const urlTab = searchParams.get("tab") as StudioSubStep | null;

  const { books } = useSavedBooks("cover-studio");
  const [activeBook, setActiveBook] = useState<SavedBookProject | null>(null);
  const [volumeIndex, setVolumeIndex] = useState(0);
  const [sub, setSub] = useState<StudioSubStep>(
    urlTab && STUDIO_TABS.some((t) => t.key === urlTab) ? urlTab : "editor",
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [editModalTab, setEditModalTab] = useState<"details" | "themes" | null>(null);
  const [bookRevision, setBookRevision] = useState(0);

  useEffect(() => {
    let alive = true;
    void (async () => {
      await ensureBookVaultHydrated();
      await importLegacyBrowserCoversIfPresent();

      const summaries = listSavedBookSummaries();
      const targetId =
        urlBookId ||
        getActiveBookId("cover-studio") ||
        summaries[0]?.id ||
        null;

      let loaded = targetId ? await loadSavedBook(targetId) : null;
      if (!loaded && summaries.length > 0) {
        loaded = await loadSavedBook(summaries[0].id);
      }
      if (!loaded) {
        loaded = await createStarterBookFromPreset("low-wordsearch-es");
      }
      if (!alive || !loaded) return;
      setActiveBookId("cover-studio", loaded.id);
      setActiveBook(loaded);
    })();
    return () => {
      alive = false;
    };
  }, [urlBookId]);

  const handleSelectBookId = async (nextId: string) => {
    const loaded = await loadSavedBook(nextId);
    if (!loaded) return;
    setActiveBookId("cover-studio", loaded.id);
    setActiveBook(loaded);
    setVolumeIndex(0);
    setBookRevision((r) => r + 1);
    router.replace(`/cover-studio?bookId=${encodeURIComponent(loaded.id)}`);
  };

  const flow: FlowCtl = useMemo(
    () => ({
      stage: 1,
      sub,
      setSub: (next) => {
        if (STUDIO_TABS.some((t) => t.key === next)) {
          setSub(next as StudioSubStep);
        }
      },
      onFinish: () => setSub("export"),
    }),
    [sub],
  );

  const bookCtx = useMemo(
    () => (activeBook ? savedBookToCoverContext(activeBook, volumeIndex) : null),
    [activeBook, volumeIndex],
  );

  if (!activeBook || !bookCtx) {
    return (
      <div className="container py-5 text-center" aria-busy="true">
        <p className="text-muted mb-0">Loading KDP Cover Studio…</p>
      </div>
    );
  }

  const tierMeta = CONTENT_TIER_META[activeBook.contentTier];
  const modMeta = MODULE_KIND_META[activeBook.moduleKind];
  const trimInfo = TRIM_SIZES[activeBook.trim] ?? TRIM_SIZES["8.5x11"];
  const editorHref = modMeta?.editorHref;

  return (
    <div className="container-fluid px-3 px-xl-4 pb-5" data-testid="standalone-cover-studio">
      <div className="mdz-studio-bar no-print" data-testid="studio-session-bar">
        <div className="d-flex flex-wrap align-items-center gap-2">
          <Link href="/books" className="mdz-btn mdz-btn-soft mdz-btn-sm" data-testid="back-to-my-books">
            <TbArrowLeft size={16} /> My Books
          </Link>

          <select
            className="mdz-select mdz-select-book"
            value={activeBook.id}
            onChange={(e) => void handleSelectBookId(e.target.value)}
            aria-label="Active book project"
            data-testid="studio-book-switcher"
          >
            {books.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title} ({CONTENT_TIER_META[b.contentTier].shortLabel} · {TRIM_SIZES[b.trim]?.width}×{TRIM_SIZES[b.trim]?.height} · {b.pageCount}p)
              </option>
            ))}
          </select>

          <span className={`mdz-badge tier-${activeBook.contentTier}`}>{tierMeta.label}</span>

          <span className="mdz-studio-saved d-none d-xl-inline-flex">
            <TbCircleCheckFilled size={15} />
            {trimInfo.width}&quot;×{trimInfo.height}&quot; · {activeBook.pageCount}p · Saved
          </span>
        </div>

        <div className="mdz-studio-tabs" role="tablist" aria-label="Cover Studio view">
          {STUDIO_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={sub === t.key}
              className={`mdz-studio-tab ${sub === t.key ? "active" : ""}`}
              onClick={() => setSub(t.key)}
              data-testid={`studio-tab-${t.key}`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        <div className="d-flex flex-wrap align-items-center gap-2">
          <button
            type="button"
            className="mdz-btn mdz-btn-soft mdz-btn-sm"
            onClick={() => setEditModalTab("details")}
            data-testid="studio-edit-book-details"
          >
            <TbAdjustmentsHorizontal size={15} /> Specs
          </button>
          <button
            type="button"
            className="mdz-btn mdz-btn-soft mdz-btn-sm"
            onClick={() => setEditModalTab("themes")}
            data-testid="studio-edit-book-themes"
          >
            <TbLayersSubtract size={15} /> {activeBook.contentTier === "high-content" ? "Chapters" : "Themes"} ({activeBook.themes.length})
          </button>
          {editorHref && (
            <Link
              href={`${editorHref}?bookId=${encodeURIComponent(activeBook.id)}&step=words`}
              className="mdz-btn mdz-btn-soft-primary mdz-btn-sm"
              data-testid="studio-open-interior"
            >
              <TbEdit size={15} /> Interior
            </Link>
          )}
          <button
            type="button"
            className="mdz-btn mdz-btn-ghost-sm"
            onClick={() => setCreateOpen(true)}
            data-testid="studio-new-book-btn"
          >
            <TbPlus size={15} /> New
          </button>
        </div>
      </div>

      <div className="pg-card pg-wizard-card mt-3">
        <CoverStep
          key={`${activeBook.id}:${bookRevision}`}
          bookCtx={bookCtx}
          onSelectVolume={setVolumeIndex}
          flow={flow}
          bookId={activeBook.id}
          initialSavedCover={activeBook.cover ?? null}
          onSaveBookCover={(coverState) => {
            void saveBookCoverState(activeBook.id, coverState).then((updated) => {
              if (updated) {
                setActiveBook(updated);
              }
            });
          }}
        />
      </div>

      <CreateBookProjectModal
        open={createOpen}
        defaultTier={activeBook.contentTier}
        onClose={() => setCreateOpen(false)}
        onCreated={(created, destination) => {
          setCreateOpen(false);
          if (destination === "interior") {
            const href = MODULE_KIND_META[created.moduleKind]?.editorHref;
            if (href) {
              router.push(`${href}?bookId=${encodeURIComponent(created.id)}&step=words`);
              return;
            }
          }
          setActiveBookId("cover-studio", created.id);
          setActiveBook(created);
          setSub("editor");
          setBookRevision((r) => r + 1);
          router.replace(`/cover-studio?bookId=${encodeURIComponent(created.id)}`);
        }}
      />

      <BookProjectEditorModal
        bookId={editModalTab ? activeBook.id : null}
        initialTab={editModalTab ?? "details"}
        onClose={() => setEditModalTab(null)}
        onUpdated={(updated) => {
          setActiveBook(updated);
          setBookRevision((r) => r + 1);
        }}
      />
    </div>
  );
}
