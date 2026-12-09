"use client";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BsCheck2, BsChevronDown, BsChevronRight, BsSearch, BsX } from "react-icons/bs";
import {
  COVER_FONTS,
  COVER_FONT_CATEGORY_LABELS,
  COVER_FONT_ORDER,
  type CoverFontCategory,
  type CoverFontKey,
} from "@/lib/cover/coverFonts";
import { ensureAllCoverFontsLoaded } from "@/lib/cover/renderCanvas";

const CATEGORY_ORDER: CoverFontCategory[] = ["display", "serif", "sans", "script", "handwritten", "retro"];

/** Mood words → categories so "describe your font" style searches (e.g. "elegant", "bold", "fun") work. */
const MOOD_HINTS: Record<string, CoverFontCategory[]> = {
  bold: ["display"],
  heavy: ["display"],
  impact: ["display"],
  poster: ["display"],
  title: ["display", "serif"],
  elegant: ["script", "serif"],
  wedding: ["script"],
  romantic: ["script"],
  cursive: ["script", "handwritten"],
  luxury: ["serif", "script"],
  classic: ["serif"],
  book: ["serif"],
  modern: ["sans"],
  clean: ["sans"],
  minimal: ["sans"],
  fun: ["handwritten", "display"],
  kids: ["handwritten", "display"],
  playful: ["handwritten"],
  hand: ["handwritten", "script"],
  vintage: ["retro", "serif"],
  western: ["retro"],
  typewriter: ["retro"],
  mystery: ["retro", "serif"],
  neon: ["retro"],
};

interface Props {
  value: CoverFontKey;
  onChange: (next: CoverFontKey) => void;
  /** Text rendered in each font row (defaults to "Title"). */
  sampleText?: string;
  /** Fonts surfaced at the top as large "Recommended" cards. */
  recommended?: CoverFontKey[];
  /** Fonts already used on this cover. */
  usedOnCover?: CoverFontKey[];
  size?: "sm" | "md";
  testId?: string;
}

export default function FontFamilyPicker({
  value,
  onChange,
  sampleText = "Title",
  recommended = [],
  usedOnCover = [],
  size = "md",
  testId = "font-family-picker",
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [fontsTick, setFontsTick] = useState(0);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [pos, setPos] = useState<{ top: number; left: number; width: number; maxH: number }>({
    top: 0,
    left: 0,
    width: 320,
    maxH: 460,
  });
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const current = COVER_FONTS[value] ?? COVER_FONTS.display;
  const sample = (sampleText || "Title").trim().split(/\s+/).slice(0, 2).join(" ").slice(0, 16) || "Title";

  const place = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const width = Math.max(300, Math.min(360, r.width + 60));
    const spaceBelow = window.innerHeight - r.bottom - 12;
    const spaceAbove = r.top - 12;
    const below = spaceBelow >= 320 || spaceBelow >= spaceAbove;
    const maxH = Math.max(240, Math.min(520, below ? spaceBelow : spaceAbove));
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, r.left));
    const top = below ? r.bottom + 6 : Math.max(8, r.top - 6 - maxH);
    setPos({ top, left, width, maxH });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    const onWin = () => place();
    window.addEventListener("resize", onWin);
    window.addEventListener("scroll", onWin, true);
    return () => {
      window.removeEventListener("resize", onWin);
      window.removeEventListener("scroll", onWin, true);
    };
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void ensureAllCoverFontsLoaded().then(() => {
      if (alive) setFontsTick((n) => n + 1);
    });
    const t = window.setTimeout(() => searchRef.current?.focus(), 30);
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      alive = false;
      window.clearTimeout(t);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const q = query.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!q) return COVER_FONT_ORDER;
    const moodCats = Object.entries(MOOD_HINTS)
      .filter(([word]) => word.includes(q) || q.includes(word))
      .flatMap(([, cats]) => cats);
    return COVER_FONT_ORDER.filter((k) => {
      const f = COVER_FONTS[k];
      const cat = f.category ?? "sans";
      return (
        f.familyName.toLowerCase().includes(q) ||
        f.label.toLowerCase().includes(q) ||
        COVER_FONT_CATEGORY_LABELS[cat].toLowerCase().includes(q) ||
        moodCats.includes(cat)
      );
    });
  }, [q]);

  const pick = (k: CoverFontKey) => {
    onChange(k);
    setOpen(false);
    setQuery("");
  };

  const recos = Array.from(new Set(recommended.filter((k) => COVER_FONTS[k]))).slice(0, 6);
  const used = Array.from(new Set(usedOnCover.filter((k) => COVER_FONTS[k] && k !== value)));

  const row = (k: CoverFontKey) => {
    const f = COVER_FONTS[k];
    const active = k === value;
    return (
      <button
        key={k}
        type="button"
        role="option"
        aria-selected={active}
        className={`pg-fontpick-row ${active ? "active" : ""}`}
        onClick={() => pick(k)}
        data-testid={`font-option-${k}`}
        title={f.label}
      >
        <span className="pg-fontpick-row-name">{f.familyName}</span>
        <span className="pg-fontpick-row-sample" style={{ fontFamily: f.css }}>
          {sample}
        </span>
        <span className="pg-fontpick-row-check">{active ? <BsCheck2 /> : null}</span>
      </button>
    );
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`pg-fontpick-trigger ${size === "sm" ? "is-sm" : ""} ${open ? "open" : ""}`}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Font family"
        title={`Font family: ${current.familyName}`}
        data-testid={testId}
      >
        <BsSearch className="pg-fontpick-trigger-icon" />
        <span className="pg-fontpick-trigger-name" style={{ fontFamily: current.css }}>
          {current.familyName}
        </span>
        <BsChevronDown className="pg-fontpick-trigger-caret" />
      </button>

      {open && (
        <div
          ref={popRef}
          className="pg-fontpick-pop"
          style={{ top: pos.top, left: pos.left, width: pos.width, maxHeight: pos.maxH }}
          role="listbox"
          aria-label="Choose a font family"
          data-testid={`${testId}-popover`}
          data-fonts-tick={fontsTick}
        >
          <div className="pg-fontpick-search">
            <BsSearch />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search fonts or a mood (bold, elegant, fun…)"
              aria-label="Search fonts"
              data-testid={`${testId}-search`}
            />
            {query && (
              <button type="button" aria-label="Clear search" onClick={() => setQuery("")}>
                <BsX />
              </button>
            )}
          </div>

          <div className="pg-fontpick-scroll">
            {!q && recos.length > 0 && (
              <div className="pg-fontpick-section">
                <div className="pg-fontpick-section-title">Recommended for this cover</div>
                <div className="pg-fontpick-reco-row">
                  {recos.map((k) => (
                    <button
                      key={k}
                      type="button"
                      className={`pg-fontpick-reco ${k === value ? "active" : ""}`}
                      onClick={() => pick(k)}
                      title={COVER_FONTS[k].label}
                    >
                      <span style={{ fontFamily: COVER_FONTS[k].css }}>{sample}</span>
                      <small>{COVER_FONTS[k].familyName}</small>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {!q && (
              <div className="pg-fontpick-section">
                <div className="pg-fontpick-section-title">Current font</div>
                {row(value)}
                {used.length > 0 && (
                  <>
                    <div className="pg-fontpick-section-title mt-2">Used on this cover</div>
                    {used.map(row)}
                  </>
                )}
              </div>
            )}

            {q ? (
              <div className="pg-fontpick-section">
                <div className="pg-fontpick-section-title">
                  {matches.length} {matches.length === 1 ? "font" : "fonts"}
                </div>
                {matches.length === 0 ? (
                  <div className="pg-fontpick-empty">No fonts match “{query}”. Try “bold”, “script” or “serif”.</div>
                ) : (
                  matches.map(row)
                )}
              </div>
            ) : (
              CATEGORY_ORDER.map((cat) => {
                const keys = COVER_FONT_ORDER.filter((k) => (COVER_FONTS[k].category ?? "sans") === cat);
                if (!keys.length) return null;
                const isCollapsed = collapsed[cat] ?? false;
                return (
                  <div key={cat} className="pg-fontpick-section">
                    <button
                      type="button"
                      className="pg-fontpick-cat-toggle"
                      onClick={() => setCollapsed((c) => ({ ...c, [cat]: !isCollapsed }))}
                      aria-expanded={!isCollapsed}
                    >
                      {isCollapsed ? <BsChevronRight /> : <BsChevronDown />}
                      <span>{COVER_FONT_CATEGORY_LABELS[cat]}</span>
                      <em>{keys.length}</em>
                    </button>
                    {!isCollapsed && keys.map(row)}
                  </div>
                );
              })
            )}
          </div>
          <div className="pg-fontpick-foot">
            {COVER_FONT_ORDER.length} print-licensed fonts · embedded in your KDP PDF
          </div>
        </div>
      )}
    </>
  );
}
