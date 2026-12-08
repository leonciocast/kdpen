"use client";
import Link from "next/link";
import React, { useState } from "react";
import {
  TbAdjustmentsHorizontal,
  TbBook,
  TbBooks,
  TbCircleCheckFilled,
  TbDeviceFloppy,
  TbPalette,
  TbPlus,
} from "react-icons/tb";
import {
  CONTENT_TIER_META,
  type BookModuleKind,
  type SavedBookSummary,
} from "@/lib/books/types";
import { BookProjectEditorModal } from "./BookManagerModal";
import { useSavedBooks } from "./useSavedBooks";

interface Props {
  moduleKind: BookModuleKind;
  activeBookId: string | null;
  hasContent: boolean;
  onSaveNow: () => void;
  onSelectSavedBook: (bookId: string) => void;
  onStartFreshBook: () => void;
  onJumpToCoverStep?: () => void;
}

export default function ActiveBookSessionBar({
  moduleKind,
  activeBookId,
  hasContent,
  onSaveNow,
  onSelectSavedBook,
  onStartFreshBook,
  onJumpToCoverStep,
}: Props) {
  const { books } = useSavedBooks(moduleKind);
  const [editingDetailsId, setEditingDetailsId] = useState<string | null>(null);

  const matchingBooks: SavedBookSummary[] = books.filter(
    (b) => b.moduleKind === moduleKind,
  );
  const activeBook = activeBookId
    ? books.find((b) => b.id === activeBookId) ?? null
    : null;

  return (
    <>
      <div className="mdz-session-strip no-print" data-testid="active-book-session-bar">
        <div className="mdz-session-left">
          <span className={`mdz-session-dot ${activeBook ? "saved" : ""}`}>
            {activeBook ? <TbCircleCheckFilled size={17} /> : <TbBook size={17} />}
          </span>

          {activeBook ? (
            <div className="d-flex flex-wrap align-items-center gap-2">
              <span className="mdz-session-label">Active Book:</span>
              <strong className="mdz-session-title" data-testid="active-session-title">
                {activeBook.title}
              </strong>
              <span className={`mdz-badge tier-${activeBook.contentTier}`}>
                {CONTENT_TIER_META[activeBook.contentTier].shortLabel}
              </span>
            </div>
          ) : (
            <span className="mdz-session-label">
              Unsaved draft — auto-saves to <strong>My Books</strong> once puzzles are built
            </span>
          )}

          {matchingBooks.length > 0 && (
            <select
              className="mdz-select mdz-select-sm"
              value={activeBookId ?? ""}
              onChange={(e) => {
                const val = e.target.value;
                if (val) onSelectSavedBook(val);
              }}
              aria-label="Switch saved book in this generator"
              data-testid="generator-book-switcher"
            >
              {!activeBookId && <option value="">Switch to saved book…</option>}
              {matchingBooks.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title} ({b.itemCount} {b.itemNoun}
                  {b.itemCount === 1 ? "" : "s"})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="mdz-session-right">
          {(hasContent || activeBook) && (
            <button
              type="button"
              className="mdz-btn mdz-btn-soft mdz-btn-sm"
              onClick={onSaveNow}
              data-testid="save-book-session-btn"
            >
              <TbDeviceFloppy size={15} /> {activeBook ? "Save" : "Save Draft"}
            </button>
          )}

          {activeBook && (
            <>
              <button
                type="button"
                className="mdz-btn mdz-btn-soft mdz-btn-sm"
                onClick={() => setEditingDetailsId(activeBook.id)}
                data-testid="session-edit-details-btn"
              >
                <TbAdjustmentsHorizontal size={15} /> Specs &amp; Themes
              </button>
              <Link
                href={`/cover-studio?bookId=${encodeURIComponent(activeBook.id)}`}
                className="mdz-btn mdz-btn-primary mdz-btn-sm"
                data-testid="session-open-cover-studio"
              >
                <TbPalette size={15} /> Cover Studio
              </Link>
            </>
          )}

          {!activeBook && onJumpToCoverStep && hasContent && (
            <button
              type="button"
              className="mdz-btn mdz-btn-soft-primary mdz-btn-sm"
              onClick={onJumpToCoverStep}
            >
              <TbPalette size={15} /> Book Cover
            </button>
          )}

          {(activeBook || hasContent) && (
            <button
              type="button"
              className="mdz-btn mdz-btn-ghost-sm"
              onClick={onStartFreshBook}
              title="Start a brand-new book without overwriting your saved book"
              data-testid="start-fresh-book-btn"
            >
              <TbPlus size={15} /> New
            </button>
          )}

          <Link
            href="/books"
            className="mdz-btn mdz-btn-ghost-sm"
            data-testid="session-go-my-books"
          >
            <TbBooks size={15} /> Library ({books.length})
          </Link>
        </div>
      </div>

      <BookProjectEditorModal
        bookId={editingDetailsId}
        initialTab="details"
        onClose={() => setEditingDetailsId(null)}
      />
    </>
  );
}
