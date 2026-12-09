"use client";
import React, { useEffect, useRef } from "react";
import { ensureSavedBookCover, loadSavedBook } from "@/lib/books/store";
import { makeKdpCoverSpec } from "@/lib/cover/kdpCover";
import {
  ensureBrowserCoverFontsLoaded,
  preloadDocumentImages,
  renderCoverToCanvas,
} from "@/lib/cover/renderCanvas";

export default function BookCoverThumbnail({
  bookId,
  updatedAt,
  pxPerIn = 46,
  className = "",
  onDominantColors,
}: {
  bookId: string;
  /** Pass summary.updatedAt so thumbnail re-renders immediately after title/cover edits. */
  updatedAt?: string;
  pxPerIn?: number;
  className?: string;
  /** Optional callback providing the cover's primary & secondary hex colors for ambient studio lighting. */
  onDominantColors?: (colors: { primary: string; secondary: string; paperStock: string }) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const colorCbRef = useRef(onDominantColors);

  useEffect(() => {
    colorCbRef.current = onDominantColors;
  }, [onDominantColors]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const book = await loadSavedBook(bookId);
      if (!alive || !book || !canvasRef.current) return;
      const cover = ensureSavedBookCover(book);
      colorCbRef.current?.({
        primary: cover.doc.background.primaryColor || "#355ce0",
        secondary: cover.doc.background.secondaryColor || cover.doc.background.primaryColor || "#1e293b",
        paperStock: cover.paperStock,
      });
      const spec = makeKdpCoverSpec(book.trim, book.pageCount, cover.paperStock);
      const [, imgs] = await Promise.all([
        ensureBrowserCoverFontsLoaded(cover.doc),
        preloadDocumentImages(cover.doc),
      ]);
      if (!alive || !canvasRef.current) return;
      renderCoverToCanvas(canvasRef.current, cover.doc, spec, {
        pxPerIn,
        samples: book.samplePuzzles,
        loadedImages: imgs,
        frontOnly: true,
      });
    })();
    return () => {
      alive = false;
    };
  }, [bookId, pxPerIn, updatedAt]);

  return (
    <div className={`bt-book-thumb ${className}`}>
      <canvas
        ref={canvasRef}
        width={280}
        height={364}
        className="bt-book-thumb-canvas"
        aria-label="Book cover preview"
      />
    </div>
  );
}
