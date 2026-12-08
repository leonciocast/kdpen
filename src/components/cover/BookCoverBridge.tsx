"use client";
import React, { useMemo, useState } from "react";
import type { Design, ToolKind } from "@/lib/design/types";
import type { BuildItems } from "@/lib/jobs/types";
import { DEFAULT_EXTRAS, type BookExtras } from "@/lib/print/book";
import { estimatePages, planVolumes } from "@/lib/print/estimate";
import { EXTRAS_STORAGE_KEY, type FrontMatter } from "@/lib/print/frontMatter";
import type { TrimKey } from "@/lib/print/kdp";
import { LIMITS } from "@/lib/limits";
import { localizeThankYou } from "@/lib/bookCopy";
import type { FlowCtl } from "@/components/ui/Flow";
import { useFrontMatter } from "@/components/ui/useFrontMatter";
import { useWordsLanguage } from "@/components/ui/WordsLanguage";
import { buildSamplePuzzleSnapshots } from "@/lib/cover/suggestions";
import type { CoverBookContext } from "@/lib/cover/types";
import { loadSavedBookSync, saveBookCoverState } from "@/lib/books/store";
import CoverStep from "./CoverStep";

export interface CoverInteriorSyncSnapshot {
  trim: TrimKey;
  volumePages: number[];
}

const interiorSnapshots = new Map<string, CoverInteriorSyncSnapshot>();

export function recordCoverInteriorSnapshot(tool: ToolKind, snap: CoverInteriorSyncSnapshot) {
  interiorSnapshots.set(tool, snap);
}

export function getCoverInteriorSnapshot(tool: ToolKind): CoverInteriorSyncSnapshot | null {
  return interiorSnapshots.get(tool) ?? null;
}

function loadStoredExtras(tool: string): BookExtras {
  if (typeof window === "undefined") return DEFAULT_EXTRAS;
  try {
    const raw = localStorage.getItem(`${EXTRAS_STORAGE_KEY}.${tool}`);
    return raw ? { ...DEFAULT_EXTRAS, ...JSON.parse(raw) } : DEFAULT_EXTRAS;
  } catch {
    return DEFAULT_EXTRAS;
  }
}

interface Props {
  tool: ToolKind;
  toolDefaults: Partial<FrontMatter>;
  itemNoun: string;
  itemCount: number;
  sectionCount: number;
  themes?: string[];
  design: Design;
  items: () => BuildItems;
  fileBase: string;
  disabledReason?: string;
  defaultAnswersPerPage?: 1 | 2 | 4 | 6;
  flow: FlowCtl;
  bookId?: string;
}

export default function BookCoverBridge({
  tool,
  toolDefaults,
  itemNoun,
  itemCount,
  sectionCount,
  themes = [],
  design,
  items,
  fileBase,
  disabledReason,
  defaultAnswersPerPage = 4,
  flow,
  bookId,
}: Props) {
  const { lang } = useWordsLanguage(tool);
  const { fm } = useFrontMatter(tool, toolDefaults, lang);
  const [volumeIndex, setVolumeIndex] = useState(0);

  const synced = getCoverInteriorSnapshot(tool);

  const fallbackVolumePages = useMemo(() => {
    if (synced && synced.volumePages.length > 0) return synced.volumePages;
    if (itemCount <= 0) return [74];
    const extras = loadStoredExtras(tool);
    const extrasForBook = { ...extras, thankYouText: localizeThankYou(extras.thankYouText, lang) };
    const layout = { perPage: 1 as const, answersPerPage: defaultAnswersPerPage, sectionCount };
    const pagesFor = (n: number) =>
      estimatePages({ items: n, layout, frontMatter: fm, extras: extrasForBook, padForKdp: true });
    const single = pagesFor(itemCount);
    if (single > LIMITS.kdpMaxPages) {
      try {
        const planned = planVolumes(itemCount, pagesFor);
        if (planned.pages.length > 0) return planned.pages;
      } catch {
        /* fallback below */
      }
    }
    return [single];
  }, [defaultAnswersPerPage, fm, itemCount, lang, sectionCount, synced, tool]);

  const samplePuzzles = useMemo(() => {
    if (disabledReason || itemCount <= 0) return [];
    try {
      return buildSamplePuzzleSnapshots(items());
    } catch {
      return [];
    }
  }, [disabledReason, itemCount, items]);

  const safeVolIdx = Math.max(0, Math.min(volumeIndex, fallbackVolumePages.length - 1));

  const bookCtx: CoverBookContext = useMemo(
    () => ({
      tool,
      trim: synced?.trim ?? "8.5x11",
      volumePages: fallbackVolumePages,
      volumeIndex: safeVolIdx,
      itemCount,
      itemNoun,
      themes,
      frontMatter: fm,
      interiorDesign: design,
      lang,
      fileBase,
      samplePuzzles,
    }),
    [design, fallbackVolumePages, fileBase, fm, itemCount, itemNoun, lang, safeVolIdx, samplePuzzles, synced?.trim, themes, tool],
  );

  const savedBook = bookId ? loadSavedBookSync(bookId) : null;

  return (
    <CoverStep
      key={bookId || tool}
      bookCtx={bookCtx}
      onSelectVolume={setVolumeIndex}
      flow={flow}
      disabledReason={disabledReason}
      bookId={bookId}
      initialSavedCover={savedBook?.cover ?? null}
      onSaveBookCover={
        bookId
          ? (coverState) => {
              void saveBookCoverState(bookId, coverState);
            }
          : undefined
      }
    />
  );
}
