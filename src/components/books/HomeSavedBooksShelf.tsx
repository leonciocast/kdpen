"use client";
import Link from "next/link";
import React from "react";
import {
  TbArrowRight,
  TbBooks,
  TbEdit,
  TbPalette,
} from "react-icons/tb";
import { CONTENT_TIER_META, MODULE_KIND_META } from "@/lib/books/types";
import { TRIM_SIZES } from "@/lib/print/kdp";
import BookCoverThumbnail from "./BookCoverThumbnail";
import { useSavedBooks } from "./useSavedBooks";

export default function HomeSavedBooksShelf() {
  const { books } = useSavedBooks();
  const recent = books.slice(0, 3);

  return (
    <section className="mb-5" aria-labelledby="saved-books-home-title" data-testid="home-saved-books-shelf">
      <div className="mdz-home-shelf">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-3">
          <div>
            <span className="mdz-overline">Low · Medium · High Content</span>
            <h2 id="saved-books-home-title" className="h5 fw-bold mt-1 mb-1">
              {books.length > 0
                ? `Recent Saved Books (${books.length})`
                : "My Books & Standalone KDP Cover Studio"}
            </h2>
            <p className="small text-muted mb-0">
              Re-open any book to edit its 300-DPI wraparound cover, rename or add themes, or spin up a new series volume.
            </p>
          </div>
          <div className="d-flex flex-wrap gap-2">
            <Link href="/cover-studio" className="mdz-btn mdz-btn-white">
              <TbPalette size={17} /> Cover Studio
            </Link>
            <Link href="/books" className="mdz-btn mdz-btn-primary">
              <TbBooks size={17} /> My Books ({books.length}) <TbArrowRight size={16} />
            </Link>
          </div>
        </div>

        {recent.length > 0 && (
          <div className="row g-3 mt-2">
            {recent.map((b) => {
              const editorHref = MODULE_KIND_META[b.moduleKind]?.editorHref;
              const trimInfo = TRIM_SIZES[b.trim] ?? TRIM_SIZES["8.5x11"];
              return (
                <div className="col-md-4" key={b.id}>
                  <div className="mdz-home-mini-card">
                    <Link href={`/cover-studio?bookId=${encodeURIComponent(b.id)}`} className="mdz-home-mini-thumb">
                      <BookCoverThumbnail bookId={b.id} updatedAt={b.updatedAt} pxPerIn={18} />
                    </Link>
                    <div className="min-w-0 flex-grow-1">
                      <span className={`mdz-badge tier-${b.contentTier} mb-1`}>
                        {CONTENT_TIER_META[b.contentTier].shortLabel} Content
                      </span>
                      <div className="fw-semibold text-dark text-truncate" title={b.title}>
                        {b.title}
                      </div>
                      <div className="text-muted mb-2" style={{ fontSize: 12 }}>
                        {trimInfo.width}&quot;×{trimInfo.height}&quot; · {b.pageCount}p
                      </div>
                      <div className="d-flex align-items-center gap-1">
                        <Link
                          href={`/cover-studio?bookId=${encodeURIComponent(b.id)}`}
                          className="mdz-btn mdz-btn-primary mdz-btn-xs"
                        >
                          <TbPalette size={14} /> Cover
                        </Link>
                        {editorHref ? (
                          <Link
                            href={`${editorHref}?bookId=${encodeURIComponent(b.id)}&step=words`}
                            className="mdz-btn mdz-btn-soft mdz-btn-xs"
                          >
                            <TbEdit size={14} /> Interior
                          </Link>
                        ) : (
                          <Link href="/books" className="mdz-btn mdz-btn-soft mdz-btn-xs">
                            Manage
                          </Link>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
