/**
 * Amazon KDP Paperback Wraparound Cover Dimension, Coordinate & Preflight Engine.
 *
 * Implements Amazon KDP's official Print Cover Calculator formulas:
 *   - Outer bleed: 0.125" on all 4 outer edges (top, bottom, left, right)
 *   - Spine width: pageCount * paperMultiplierIn
 *   - Full cover width: (2 * trimWidth) + spineWidth + 0.25"
 *   - Full cover height: trimHeight + 0.25"
 *   - Spine text rule: allowed ONLY when pageCount > 79 (80+ even pages), with 0.0625" margin per side
 *   - Safe zone: 0.25" inside trim edges and 0.25" clear of spine fold hinges
 *   - Back-cover KDP barcode box: 2.0" wide x 1.2" tall, 0.25" from bottom trim and 0.25" left of spine fold
 */
import { KDP_MAX_PAGES, KDP_MIN_PAGES, PT, TRIM_SIZES, type TrimKey, paddedPageCount } from "../print/kdp";
import { COVER_FONTS, type CoverFontKey } from "./coverFonts";
import type {
  CoverDocument,
  CoverLayer,
  CoverPanelAnchor,
  CoverTextLayer,
  PaperStockKey,
} from "./types";

export interface RectIn {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PaperStockSpec {
  key: PaperStockKey;
  label: string;
  shortLabel: string;
  multiplierIn: number;
  badge?: string;
  description: string;
  minPages: number;
  maxPages: number;
}

export const PAPER_STOCKS: Record<PaperStockKey, PaperStockSpec> = {
  "bw-white": {
    key: "bw-white",
    label: "Black & white on white paper",
    shortLabel: "White paper (B&W)",
    multiplierIn: 0.002252,
    badge: "Recommended",
    description: "Crisp white paper — the most popular choice and lowest printing cost for puzzle books.",
    minPages: 24,
    maxPages: 828,
  },
  "bw-cream": {
    key: "bw-cream",
    label: "Black & white on cream paper",
    shortLabel: "Cream paper (B&W)",
    multiplierIn: 0.0025,
    description: "Warm off-white paper with a slightly thicker spine.",
    minPages: 24,
    maxPages: 828,
  },
  "color-standard": {
    key: "color-standard",
    label: "Standard color on white paper",
    shortLabel: "Standard color",
    multiplierIn: 0.002252,
    description: "Color interior ink on standard white paper (KDP requires at least 72 pages for Standard Color).",
    minPages: 72,
    maxPages: 600,
  },
  "color-premium": {
    key: "color-premium",
    label: "Premium color on white paper",
    shortLabel: "Premium color",
    multiplierIn: 0.002347,
    description: "Heavier white stock for vivid color interiors.",
    minPages: 24,
    maxPages: 828,
  },
};

export const PAPER_STOCK_ORDER: PaperStockKey[] = ["bw-white", "bw-cream", "color-standard", "color-premium"];

export const COVER_BLEED_IN = 0.125;
export const COVER_SAFE_MARGIN_IN = 0.25;
export const COVER_SPINE_HINGE_SAFE_IN = 0.25;
export const SPINE_TEXT_MIN_PAGES = 80; // Strictly > 79 pages on Amazon KDP
export const SPINE_SAFE_MARGIN_IN = 0.0625; // 1.6 mm on each side of spine
export const BARCODE_WIDTH_IN = 2.0;
export const BARCODE_HEIGHT_IN = 1.2;
export const BARCODE_MARGIN_BOTTOM_IN = 0.25;
export const BARCODE_MARGIN_SPINE_IN = 0.25;
export const COVER_PRINT_DPI = 300;

export interface KdpCoverSpec {
  trim: TrimKey;
  trimLabel: string;
  paperStock: PaperStockKey;
  paperLabel: string;
  pageCount: number;
  trimWidth: number;
  trimHeight: number;
  bleed: number;
  spineWidth: number;
  fullWidth: number;
  fullHeight: number;
  pixelWidth: number;
  pixelHeight: number;
  ptWidth: number;
  ptHeight: number;
  spineAllowed: boolean;
  /** Full trim area excluding outer 0.125" bleed. */
  trimBox: RectIn;
  /** Back cover trim area (left side of spread). */
  backTrim: RectIn;
  /** Back cover safe live area (0.25" inside trim & 0.25" clear of spine fold). */
  backSafe: RectIn;
  /** Spine strip between back and front covers. */
  spineBox: RectIn;
  /** Safe printable strip inside the spine (0.0625" inset on left/right, 0.25" top/bottom). */
  spineSafe: RectIn;
  /** Front cover trim area (right side of spread). */
  frontTrim: RectIn;
  /** Front cover safe live area (0.25" inside trim & 0.25" clear of spine fold). */
  frontSafe: RectIn;
  /** Mandatory 2.0" x 1.2" barcode reserve box on lower-right Back Cover. */
  barcodeBox: RectIn;
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

export function normalizeKdpCoverPages(rawPages: number): number {
  const clamped = Math.max(KDP_MIN_PAGES, Math.min(KDP_MAX_PAGES, Math.round(Number(rawPages) || KDP_MIN_PAGES)));
  return paddedPageCount(Math.min(clamped, KDP_MAX_PAGES - (clamped % 2)));
}

export function makeKdpCoverSpec(trim: TrimKey, rawPageCount: number, paperStock: PaperStockKey = "bw-white"): KdpCoverSpec {
  const t = TRIM_SIZES[trim];
  if (!t) throw new Error(`Unknown KDP trim size: ${trim}`);
  const stock = PAPER_STOCKS[paperStock] ?? PAPER_STOCKS["bw-white"];
  const pageCount = normalizeKdpCoverPages(rawPageCount);
  const bleed = COVER_BLEED_IN;
  const spineWidth = round6(pageCount * stock.multiplierIn);
  const fullWidth = round6(2 * t.width + spineWidth + 2 * bleed);
  const fullHeight = round6(t.height + 2 * bleed);

  const backTrim: RectIn = { x: bleed, y: bleed, w: t.width, h: t.height };
  const backSafe: RectIn = {
    x: round6(bleed + COVER_SAFE_MARGIN_IN),
    y: round6(bleed + COVER_SAFE_MARGIN_IN),
    w: round6(t.width - COVER_SAFE_MARGIN_IN - COVER_SPINE_HINGE_SAFE_IN),
    h: round6(t.height - 2 * COVER_SAFE_MARGIN_IN),
  };

  const spineBox: RectIn = {
    x: round6(bleed + t.width),
    y: bleed,
    w: spineWidth,
    h: t.height,
  };
  const spineInnerW = Math.max(0, round6(spineWidth - 2 * SPINE_SAFE_MARGIN_IN));
  const spineAllowed = pageCount >= SPINE_TEXT_MIN_PAGES && spineInnerW >= 0.05;
  const spineSafe: RectIn = {
    x: round6(spineBox.x + SPINE_SAFE_MARGIN_IN),
    y: round6(bleed + COVER_SAFE_MARGIN_IN),
    w: spineInnerW,
    h: round6(t.height - 2 * COVER_SAFE_MARGIN_IN),
  };

  const frontTrim: RectIn = {
    x: round6(bleed + t.width + spineWidth),
    y: bleed,
    w: t.width,
    h: t.height,
  };
  const frontSafe: RectIn = {
    x: round6(frontTrim.x + COVER_SPINE_HINGE_SAFE_IN),
    y: round6(bleed + COVER_SAFE_MARGIN_IN),
    w: round6(t.width - COVER_SAFE_MARGIN_IN - COVER_SPINE_HINGE_SAFE_IN),
    h: round6(t.height - 2 * COVER_SAFE_MARGIN_IN),
  };

  const barcodeBox: RectIn = {
    x: round6(spineBox.x - BARCODE_MARGIN_SPINE_IN - BARCODE_WIDTH_IN),
    y: round6(bleed + t.height - BARCODE_MARGIN_BOTTOM_IN - BARCODE_HEIGHT_IN),
    w: BARCODE_WIDTH_IN,
    h: BARCODE_HEIGHT_IN,
  };

  return {
    trim,
    trimLabel: t.label,
    paperStock: stock.key,
    paperLabel: stock.shortLabel,
    pageCount,
    trimWidth: t.width,
    trimHeight: t.height,
    bleed,
    spineWidth,
    fullWidth,
    fullHeight,
    pixelWidth: Math.round(fullWidth * COVER_PRINT_DPI),
    pixelHeight: Math.round(fullHeight * COVER_PRINT_DPI),
    ptWidth: round6(fullWidth * PT),
    ptHeight: round6(fullHeight * PT),
    spineAllowed,
    trimBox: { x: bleed, y: bleed, w: round6(fullWidth - 2 * bleed), h: t.height },
    backTrim,
    backSafe,
    spineBox,
    spineSafe,
    frontTrim,
    frontSafe,
    barcodeBox,
  };
}

/** Origin box (in full-spread inches) for a layer's anchor panel. */
export function anchorOriginBox(anchor: CoverPanelAnchor, spec: KdpCoverSpec): RectIn {
  if (anchor === "front") return spec.frontTrim;
  if (anchor === "back") return spec.backTrim;
  if (anchor === "spine") return spec.spineBox;
  return { x: 0, y: 0, w: spec.fullWidth, h: spec.fullHeight };
}

/** Convert a layer's panel-relative `{ x, y, w, h }` into full-spread inches. */
export function layerSpreadRect(layer: Pick<CoverLayer, "anchor" | "x" | "y" | "w" | "h">, spec: KdpCoverSpec): RectIn {
  const base = anchorOriginBox(layer.anchor, spec);
  return {
    x: round6(base.x + layer.x),
    y: round6(base.y + layer.y),
    w: round6(layer.w),
    h: round6(layer.h),
  };
}

/** Convert a full-spread rectangle back into panel-relative coordinates for `anchor`. */
export function spreadRectToPanel(rect: RectIn, anchor: CoverPanelAnchor, spec: KdpCoverSpec): RectIn {
  const base = anchorOriginBox(anchor, spec);
  return {
    x: round6(rect.x - base.x),
    y: round6(rect.y - base.y),
    w: round6(rect.w),
    h: round6(rect.h),
  };
}

/** Axis-aligned bounding box of a rotated rectangle (in full-spread inches). */
export function rotatedAabb(rect: RectIn, rotationDeg: number): RectIn {
  const rad = ((rotationDeg % 360) * Math.PI) / 180;
  if (Math.abs(rad) < 1e-4) return rect;
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const nw = rect.w * cos + rect.h * sin;
  const nh = rect.w * sin + rect.h * cos;
  return { x: cx - nw / 2, y: cy - nh / 2, w: nw, h: nh };
}

/** Axis-aligned bounding box of `rect` rotated by `rotationDeg` around an explicit `pivot` center. */
export function rotatedRectAroundPivot(
  rect: RectIn,
  pivot: { cx: number; cy: number },
  rotationDeg: number,
): RectIn {
  const rad = ((rotationDeg % 360) * Math.PI) / 180;
  if (Math.abs(rad) < 1e-4) return rect;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const corners = [
    [rect.x, rect.y],
    [rect.x + rect.w, rect.y],
    [rect.x + rect.w, rect.y + rect.h],
    [rect.x, rect.y + rect.h],
  ] as const;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [px, py] of corners) {
    const dx = px - pivot.cx;
    const dy = py - pivot.cy;
    const rx = pivot.cx + dx * cos - dy * sin;
    const ry = pivot.cy + dx * sin + dy * cos;
    if (rx < minX) minX = rx;
    if (rx > maxX) maxX = rx;
    if (ry < minY) minY = ry;
    if (ry > maxY) maxY = ry;
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

let sharedTextMeasureCtx: CanvasRenderingContext2D | null | undefined;

function getBrowserMeasureCtx(): CanvasRenderingContext2D | null {
  if (sharedTextMeasureCtx !== undefined) return sharedTextMeasureCtx;
  if (typeof document === "undefined") {
    sharedTextMeasureCtx = null;
    return null;
  }
  try {
    const c = document.createElement("canvas");
    c.width = 8;
    c.height = 8;
    sharedTextMeasureCtx = c.getContext("2d");
  } catch {
    sharedTextMeasureCtx = null;
  }
  return sharedTextMeasureCtx;
}

const FALLBACK_FONT_EM_WIDTH: Partial<Record<CoverFontKey, number>> = {
  condensed: 0.43,
  poster: 0.47,
  chunky: 0.56,
  script: 0.5,
  vintageScript: 0.49,
  editorial: 0.54,
  slab: 0.63,
  display: 0.55,
  sans: 0.53,
  legible: 0.53,
  serif: 0.52,
  mono: 0.6,
};

function estimateSingleGlyphPx(
  ctx: CanvasRenderingContext2D | null,
  ch: string,
  font: CoverFontKey,
  bold: boolean,
  fontPx: number,
): number {
  if (ctx) {
    const w = ctx.measureText(ch).width;
    if (Number.isFinite(w) && w > 0) return w;
  }
  if (ch === " ") return fontPx * 0.25;
  if (/[I1l|!.,:;'"`]/u.test(ch)) return fontPx * 0.24;
  if (/[MW@#%&]/u.test(ch)) return fontPx * 0.72;
  const baseEm = FALLBACK_FONT_EM_WIDTH[font] ?? 0.53;
  const isUpper = ch === ch.toUpperCase() && ch !== ch.toLowerCase();
  const caseMul = isUpper ? 1 : 0.86;
  const boldMul = bold ? 1.04 : 1;
  return fontPx * baseEm * caseMul * boldMul;
}

function measureStyledRunWidthPx(
  ctx: CanvasRenderingContext2D | null,
  text: string,
  font: CoverFontKey,
  bold: boolean,
  fontPx: number,
  letterSpacingPx: number,
  wordSpacingPx: number,
  scaleX: number,
): number {
  const chars = Array.from(text);
  if (!chars.length) return 0;
  let total = 0;
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    total += estimateSingleGlyphPx(ctx, ch, font, bold, fontPx) * scaleX;
    if (ch === " ") total += wordSpacingPx;
    if (i < chars.length - 1) total += letterSpacingPx;
  }
  return total;
}

function wrapMeasuredTextLines(
  ctx: CanvasRenderingContext2D | null,
  rawText: string,
  maxWidthPx: number,
  font: CoverFontKey,
  bold: boolean,
  fontPx: number,
  letterSpacingPx: number,
  wordSpacingPx: number,
  scaleX: number,
  verticalStack: boolean,
): string[] {
  if (verticalStack) {
    const clean = rawText.replace(/\r?\n/g, " ").trim();
    const out: string[] = [];
    for (const ch of Array.from(clean)) {
      if (ch === " ") {
        if (out[out.length - 1] !== "") out.push("");
      } else {
        out.push(ch);
      }
    }
    return out.length ? out : [""];
  }

  const paragraphs = rawText.split(/\r?\n/);
  const lines: string[] = [];
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push("");
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = words[0] ?? "";
    for (let i = 1; i < words.length; i += 1) {
      const candidate = `${current} ${words[i]}`;
      const candW = measureStyledRunWidthPx(
        ctx,
        candidate,
        font,
        bold,
        fontPx,
        letterSpacingPx,
        wordSpacingPx,
        scaleX,
      );
      if (candW <= maxWidthPx || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

/**
 * Computes the actual rendered ink bounding box (in full-spread inches) of a `CoverTextLayer`
 * rather than its empty outer text-box frame — matching `paintTextLayer` in `renderCanvas.ts`
 * (alignment, wrapping, auto-shrink, letter/word spacing, width/height stretch, 3D extrusion,
 * outlines/halos, letter tiles, warps, backing plates, and rotation).
 *
 * Returns `null` when the text layer contains no visible text and no visible backing plate.
 */
export function measureTextInkSpreadBounds(
  layer: CoverTextLayer,
  spec: KdpCoverSpec,
): RectIn | null {
  const spreadRect = layerSpreadRect(layer, spec);
  const raw = layer.uppercase ? layer.text.toUpperCase() : layer.text;
  const hasBackingPlate = Boolean(layer.plateColor) && (layer.plateOpacity ?? 1) > 0.02;
  const pivot = {
    cx: spreadRect.x + spreadRect.w / 2,
    cy: spreadRect.y + spreadRect.h / 2,
  };

  if (!raw.trim()) {
    return hasBackingPlate ? rotatedRectAroundPivot(spreadRect, pivot, layer.rotationDeg) : null;
  }

  const PX_PER_IN = 100;
  const xPx = spreadRect.x * PX_PER_IN;
  const yPx = spreadRect.y * PX_PER_IN;
  const wPx = Math.max(4, spreadRect.w * PX_PER_IN);
  const hPx = Math.max(4, spreadRect.h * PX_PER_IN);
  const scaleX = Math.max(0.55, Math.min(1.65, layer.letterScaleX ?? 1));
  const scaleY = Math.max(0.55, Math.min(1.65, layer.letterScaleY ?? 1));
  const lineHFactor = layer.lineHeight || (layer.verticalStack ? 1.02 : 1.1);
  const extraTileGapEm =
    layer.letterPlateMode && layer.letterPlateMode !== "none"
      ? Math.max(layer.letterSpacingEm || 0, 0.24)
      : layer.letterSpacingEm || 0;

  const ctx = getBrowserMeasureCtx();
  const applyCtxFont = (sizePx: number) => {
    if (!ctx) return;
    const fSpec = COVER_FONTS[layer.font] ?? COVER_FONTS.display;
    ctx.font = `${layer.bold ? 700 : 400} ${sizePx.toFixed(2)}px ${fSpec.css}`;
  };

  let activeFontPx = (layer.fontSizePt / PT) * PX_PER_IN;
  applyCtxFont(activeFontPx);
  let letterSpacingPx = extraTileGapEm * activeFontPx;
  let wordSpacingPx = (layer.wordSpacingEm || 0) * activeFontPx;
  const wrapWidthPx = Math.max(24, wPx * 0.96);

  let lines = wrapMeasuredTextLines(
    ctx,
    raw,
    wrapWidthPx,
    layer.font,
    layer.bold,
    activeFontPx,
    letterSpacingPx,
    wordSpacingPx,
    scaleX,
    Boolean(layer.verticalStack),
  );

  if (!layer.disableAutoShrink && !layer.verticalStack) {
    const minFontPx = (8 / PT) * PX_PER_IN;
    while (lines.length * activeFontPx * scaleY * lineHFactor > hPx * 1.16 && activeFontPx > minFontPx) {
      activeFontPx *= 0.92;
      applyCtxFont(activeFontPx);
      letterSpacingPx = extraTileGapEm * activeFontPx;
      wordSpacingPx = (layer.wordSpacingEm || 0) * activeFontPx;
      lines = wrapMeasuredTextLines(
        ctx,
        raw,
        wrapWidthPx,
        layer.font,
        layer.bold,
        activeFontPx,
        letterSpacingPx,
        wordSpacingPx,
        scaleX,
        false,
      );
    }
  }

  const lineStep = activeFontPx * scaleY * lineHFactor;
  const totalBlockH = lines.length * lineStep;
  const startY = yPx + (hPx - totalBlockH) / 2 + lineStep / 2;
  const effectiveAlign = layer.verticalStack ? "center" : layer.align;
  const anchorX =
    effectiveAlign === "left" ? xPx + wPx * 0.02 : effectiveAlign === "right" ? xPx + wPx * 0.98 : xPx + wPx / 2;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let maxLineW = 0;
  const hasTiles = Boolean(layer.letterPlateMode && layer.letterPlateMode !== "none");
  const glyphHalfH = activeFontPx * scaleY * (hasTiles ? 0.56 : 0.42);

  lines.forEach((ln, idx) => {
    if (!ln.trim()) return;
    const lw = measureStyledRunWidthPx(
      ctx,
      ln,
      layer.font,
      layer.bold,
      activeFontPx,
      letterSpacingPx,
      wordSpacingPx,
      scaleX,
    );
    if (lw <= 0) return;
    if (lw > maxLineW) maxLineW = lw;
    const ly = startY + idx * lineStep;
    const lx0 =
      effectiveAlign === "left" ? anchorX : effectiveAlign === "right" ? anchorX - lw : xPx + wPx / 2 - lw / 2;
    const lx1 = lx0 + lw;
    if (lx0 < minX) minX = lx0;
    if (lx1 > maxX) maxX = lx1;
    if (ly - glyphHalfH < minY) minY = ly - glyphHalfH;
    let lineBottom = ly + glyphHalfH;
    if (layer.decorLine === "underline" || layer.decorLine === "double-underline") {
      lineBottom = Math.max(lineBottom, ly + activeFontPx * scaleY * 0.66);
    }
    if (lineBottom > maxY) maxY = lineBottom;
  });

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    return hasBackingPlate ? rotatedRectAroundPivot(spreadRect, pivot, layer.rotationDeg) : null;
  }

  if (layer.decorLine === "top-bottom-bars" && lines.length > 0) {
    const barW = Math.min(wPx * 0.96, Math.max(maxLineW * 1.08, wPx * 0.5));
    const bx0 =
      effectiveAlign === "left" ? anchorX : effectiveAlign === "right" ? anchorX - barW : xPx + (wPx - barW) / 2;
    minX = Math.min(minX, bx0);
    maxX = Math.max(maxX, bx0 + barW);
    minY = Math.min(minY, startY - activeFontPx * scaleY * 0.72);
    maxY = Math.max(maxY, startY + (lines.length - 1) * lineStep + activeFontPx * scaleY * 0.72);
  }

  // Account for arch / wave / bounce vertical warp deflection
  const activeWarp = layer.verticalStack
    ? "none"
    : layer.textWarp ?? (Math.abs(layer.curveStrength ?? 0) >= 4 ? "arch" : "none");
  const warpStrength = Math.abs(layer.curveStrength ?? 0);
  if (activeWarp !== "none" && warpStrength >= 4) {
    const warpPadY = (warpStrength / 100) * Math.max(12, Math.min(wPx, maxLineW * 1.15) * 0.14);
    minY -= warpPadY;
    maxY += warpPadY;
  }

  // Account for stroke, die-cut sticker halo, 3D block extrusion & italic slant ink
  const totalStrokePt = layer.outerStrokeWidthPt
    ? layer.outerStrokeWidthPt + (layer.strokeWidthPt || 0)
    : layer.strokeWidthPt || 0;
  const strokeHalfPx = ((totalStrokePt / PT) * PX_PER_IN) * 0.5;
  const extrudePx = ((layer.extrudeDepthPt || 0) / PT) * PX_PER_IN;
  const extRad = (((layer.extrudeAngleDeg ?? 52) * Math.PI) / 180);
  const extDx = Math.cos(extRad) * extrudePx;
  const extDy = Math.sin(extRad) * extrudePx;
  const italicPadPx = layer.italic ? activeFontPx * scaleY * 0.08 : 0;

  minX -= strokeHalfPx + Math.max(0, -extDx) + italicPadPx;
  maxX += strokeHalfPx + Math.max(0, extDx) + italicPadPx;
  minY -= strokeHalfPx + Math.max(0, -extDy);
  maxY += strokeHalfPx + Math.max(0, extDy);

  // If the text layer paints a visible colored backing plate (pill / ribbon bar), union with the plate
  if (hasBackingPlate) {
    minX = Math.min(minX, xPx);
    maxX = Math.max(maxX, xPx + wPx);
    minY = Math.min(minY, yPx);
    maxY = Math.max(maxY, yPx + hPx);
  }

  const inkRectIn: RectIn = {
    x: round6(minX / PX_PER_IN),
    y: round6(minY / PX_PER_IN),
    w: round6(Math.max(0.02, (maxX - minX) / PX_PER_IN)),
    h: round6(Math.max(0.02, (maxY - minY) / PX_PER_IN)),
  };
  return rotatedRectAroundPivot(inkRectIn, pivot, layer.rotationDeg);
}

export function rectsIntersect(a: RectIn, b: RectIn, pad = 0): boolean {
  return (
    a.x < b.x + b.w + pad &&
    a.x + a.w > b.x - pad &&
    a.y < b.y + b.h + pad &&
    a.y + a.h > b.y - pad
  );
}

export function rectInside(inner: RectIn, outer: RectIn, eps = 0.004): boolean {
  return (
    inner.x >= outer.x - eps &&
    inner.y >= outer.y - eps &&
    inner.x + inner.w <= outer.x + outer.w + eps &&
    inner.y + inner.h <= outer.y + outer.h + eps
  );
}

export type CoverPreflightSeverity = "error" | "warn";

export interface CoverPreflightIssue {
  id: string;
  layerId?: string;
  code:
    | "paper-page-range"
    | "spine-under-80"
    | "spine-overflow"
    | "outside-safe-zone"
    | "barcode-overlap"
    | "low-dpi"
    | "missing-title";
  severity: CoverPreflightSeverity;
  message: string;
  autoFixable: boolean;
}

function isDecorativeBleedLayer(layer: CoverLayer): boolean {
  if (layer.kind === "image") return Boolean(layer.allowBleed || layer.mask === "full-bleed");
  if (layer.kind === "shape") return Boolean(layer.allowBleed);
  return false;
}

export function validateCoverPreflight(doc: CoverDocument, spec: KdpCoverSpec): CoverPreflightIssue[] {
  const issues: CoverPreflightIssue[] = [];
  const stock = PAPER_STOCKS[spec.paperStock];

  if (spec.pageCount < stock.minPages || spec.pageCount > stock.maxPages) {
    issues.push({
      id: "paper-page-range",
      code: "paper-page-range",
      severity: "warn",
      message: `${stock.shortLabel} on Amazon KDP supports ${stock.minPages}–${stock.maxPages} pages (this interior has ${spec.pageCount} pages).`,
      autoFixable: false,
    });
  }

  let hasFrontTitle = false;

  for (const layer of doc.layers) {
    if (!layer.visible) continue;
    if (layer.kind === "text" && layer.anchor === "front" && layer.text.trim().length > 0 && layer.fontSizePt >= 18) {
      hasFrontTitle = true;
    }

    // 1. Spine rules (79-page threshold & 0.0625" clearance)
    if (layer.anchor === "spine") {
      const hasSpineInk =
        (layer.kind === "text" && layer.text.trim().length > 0) ||
        layer.kind === "badge" ||
        layer.kind === "image";
      if (!hasSpineInk) continue;
      if (!spec.spineAllowed) {
        issues.push({
          id: `spine-under-80-${layer.id}`,
          layerId: layer.id,
          code: "spine-under-80",
          severity: "error",
          message: `Books under ${SPINE_TEXT_MIN_PAGES} pages (${spec.pageCount} pages) must have a blank spine on Amazon KDP.`,
          autoFixable: true,
        });
        continue;
      }
      if (layer.kind === "text") {
        // Spine text is rotated 90 deg clockwise: thickness across the spine is roughly fontSizePt / 72 inches
        const textThicknessIn = (layer.fontSizePt / PT) * 1.05;
        if (textThicknessIn > spec.spineSafe.w + 0.005) {
          issues.push({
            id: `spine-overflow-${layer.id}`,
            layerId: layer.id,
            code: "spine-overflow",
            severity: "error",
            message: `Spine text is too tall (${layer.fontSizePt}pt) for a ${spec.spineWidth.toFixed(3)}" spine with KDP's 0.0625" fold margins.`,
            autoFixable: true,
          });
        }
      }
      continue;
    }

    const spreadRect = layerSpreadRect(layer, spec);
    let bounds: RectIn;
    if (layer.kind === "text") {
      const textInk = measureTextInkSpreadBounds(layer, spec);
      if (!textInk) continue;
      bounds = textInk;
    } else {
      bounds = rotatedAabb(spreadRect, layer.rotationDeg);
    }

    // 2. Barcode Keep-Out Zone on Back Cover (unless user provides their own barcode)
    if (!doc.includeCustomBarcode && !isDecorativeBleedLayer(layer) && rectsIntersect(bounds, spec.barcodeBox, 0.04)) {
      issues.push({
        id: `barcode-${layer.id}`,
        layerId: layer.id,
        code: "barcode-overlap",
        severity: "error",
        message: `“${layer.name}” overlaps Amazon KDP's 2.0" × 1.2" back-cover ISBN barcode space.`,
        autoFixable: true,
      });
    }

    // 3. Safe Zone checks for Front & Back essential layers
    if (!isDecorativeBleedLayer(layer)) {
      const targetSafe =
        layer.anchor === "front"
          ? spec.frontSafe
          : layer.anchor === "back"
            ? spec.backSafe
            : {
                x: spec.bleed + COVER_SAFE_MARGIN_IN,
                y: spec.bleed + COVER_SAFE_MARGIN_IN,
                w: spec.fullWidth - 2 * (spec.bleed + COVER_SAFE_MARGIN_IN),
                h: spec.trimHeight - 2 * COVER_SAFE_MARGIN_IN,
              };
      if (!rectInside(bounds, targetSafe)) {
        issues.push({
          id: `safe-${layer.id}`,
          layerId: layer.id,
          code: "outside-safe-zone",
          severity: "error",
          message: `“${layer.name}” extends past KDP's 0.25" safe margin (risk of trim clipping or hinge crease).`,
          autoFixable: true,
        });
      }
    }

    // 4. Print DPI check for uploaded/raster images
    if (layer.kind === "image" && layer.src && layer.naturalWidth && layer.naturalHeight && spreadRect.w > 0 && spreadRect.h > 0) {
      const effDpiX = layer.naturalWidth / spreadRect.w;
      const effDpiY = layer.naturalHeight / spreadRect.h;
      const minDpi = Math.round(Math.min(effDpiX, effDpiY));
      if (minDpi < COVER_PRINT_DPI) {
        issues.push({
          id: `dpi-${layer.id}`,
          layerId: layer.id,
          code: "low-dpi",
          severity: "warn",
          message: `“${layer.name}” is ${minDpi} DPI at this size (Amazon KDP recommends 300 DPI or higher).`,
          autoFixable: false,
        });
      }
    }
  }

  if (!hasFrontTitle) {
    issues.push({
      id: "missing-title",
      code: "missing-title",
      severity: "warn",
      message: "Add a visible book title on the Front Cover matching your KDP book details.",
      autoFixable: false,
    });
  }

  return issues;
}

/** Gently snap any out-of-bounds layers back inside KDP's safe zones, spine clearances, and clear of the barcode box. */
export function autoFixCoverMargins(doc: CoverDocument, spec: KdpCoverSpec): CoverDocument {
  const nextLayers = doc.layers.map((layer): CoverLayer => {
    if (!layer.visible) return layer;

    if (layer.anchor === "spine") {
      if (!spec.spineAllowed) {
        return { ...layer, visible: false };
      }
      if (layer.kind === "text") {
        const maxPt = Math.max(6, Math.floor(spec.spineSafe.w * PT * 0.86));
        return {
          ...layer,
          fontSizePt: Math.min(layer.fontSizePt, maxPt),
          x: 0,
          y: COVER_SAFE_MARGIN_IN,
          w: spec.spineWidth,
          h: spec.spineSafe.h,
        };
      }
      return layer;
    }

    if (isDecorativeBleedLayer(layer)) return layer;

    const safeBox =
      layer.anchor === "front"
        ? spec.frontSafe
        : layer.anchor === "back"
          ? spec.backSafe
          : {
              x: spec.bleed + COVER_SAFE_MARGIN_IN,
              y: spec.bleed + COVER_SAFE_MARGIN_IN,
              w: spec.fullWidth - 2 * (spec.bleed + COVER_SAFE_MARGIN_IN),
              h: spec.trimHeight - 2 * COVER_SAFE_MARGIN_IN,
            };

    const cur = layerSpreadRect(layer, spec);

    // For text layers without a colored backing plate, snap based on the actual rendered text ink —
    // never shrink or shift a text box whose letters are already safely inside KDP's 0.25" margins!
    if (layer.kind === "text" && !(Boolean(layer.plateColor) && (layer.plateOpacity ?? 1) > 0.02)) {
      let working: CoverTextLayer = layer;
      let ink = measureTextInkSpreadBounds(working, spec);
      if (!ink) return layer;

      const clearOfBarcode =
        doc.includeCustomBarcode ||
        working.anchor !== "back" ||
        !rectsIntersect(ink, spec.barcodeBox, 0.06);
      if (rectInside(ink, safeBox) && clearOfBarcode) {
        return layer;
      }

      // If a multi-word paragraph is wider than safeBox because its wrap box is wider than safeBox, narrow wrap box first
      if (ink.w > safeBox.w && working.w > safeBox.w && working.text.trim().includes(" ")) {
        const clampedBoxW = safeBox.w;
        const centeredSpreadX = cur.x + (cur.w - clampedBoxW) / 2;
        const relBox = spreadRectToPanel(
          { x: centeredSpreadX, y: cur.y, w: clampedBoxW, h: cur.h },
          working.anchor,
          spec,
        );
        working = { ...working, ...relBox };
        ink = measureTextInkSpreadBounds(working, spec) ?? ink;
      }

      // If a single line / giant display font still exceeds safeBox width or height, scale font down proportionally
      if ((ink.w > safeBox.w || ink.h > safeBox.h) && Math.abs(working.rotationDeg) > 0) {
        working = { ...working, rotationDeg: 0 };
        ink = measureTextInkSpreadBounds(working, spec) ?? ink;
      }
      if (ink.w > safeBox.w || ink.h > safeBox.h) {
        const ratio = Math.min(safeBox.w / Math.max(0.1, ink.w), safeBox.h / Math.max(0.1, ink.h)) * 0.96;
        working = {
          ...working,
          fontSizePt: Math.max(8, Math.floor(working.fontSizePt * ratio)),
        };
        ink = measureTextInkSpreadBounds(working, spec) ?? ink;
      }

      let dx = 0;
      let dy = 0;
      if (ink.x < safeBox.x) dx = safeBox.x - ink.x;
      else if (ink.x + ink.w > safeBox.x + safeBox.w) dx = safeBox.x + safeBox.w - (ink.x + ink.w);

      if (ink.y < safeBox.y) dy = safeBox.y - ink.y;
      else if (ink.y + ink.h > safeBox.y + safeBox.h) dy = safeBox.y + safeBox.h - (ink.y + ink.h);

      let shiftedInk: RectIn = { x: ink.x + dx, y: ink.y + dy, w: ink.w, h: ink.h };
      if (!doc.includeCustomBarcode && working.anchor === "back" && rectsIntersect(shiftedInk, spec.barcodeBox, 0.06)) {
        const maxBottomAboveBarcode = spec.barcodeBox.y - 0.08;
        if (maxBottomAboveBarcode - safeBox.y >= shiftedInk.h) {
          dy += maxBottomAboveBarcode - (shiftedInk.y + shiftedInk.h);
          shiftedInk = { ...shiftedInk, y: ink.y + dy };
        } else {
          const maxRightLeftOfBarcode = spec.barcodeBox.x - 0.08;
          if (maxRightLeftOfBarcode - safeBox.x >= shiftedInk.w) {
            dx += maxRightLeftOfBarcode - (shiftedInk.x + shiftedInk.w);
          } else {
            const fitW = Math.max(0.8, maxRightLeftOfBarcode - safeBox.x);
            const relLeft = spreadRectToPanel(
              { x: safeBox.x, y: Math.max(safeBox.y, cur.y), w: fitW, h: Math.min(cur.h, safeBox.h) },
              working.anchor,
              spec,
            );
            return { ...working, ...relLeft, rotationDeg: 0 };
          }
        }
      }

      return {
        ...working,
        x: round6(working.x + dx),
        y: round6(working.y + dy),
      };
    }

    const w = Math.min(cur.w, safeBox.w);
    let h = Math.min(cur.h, safeBox.h);
    let x = Math.max(safeBox.x, Math.min(safeBox.x + safeBox.w - w, cur.x));
    let y = Math.max(safeBox.y, Math.min(safeBox.y + safeBox.h - h, cur.y));

    // Keep back-cover elements clear of the 2.0" x 1.2" KDP barcode box
    if (!doc.includeCustomBarcode && layer.anchor === "back" && rectsIntersect({ x, y, w, h }, spec.barcodeBox, 0.06)) {
      const maxBottomAboveBarcode = spec.barcodeBox.y - 0.08;
      if (y + h > maxBottomAboveBarcode) {
        if (maxBottomAboveBarcode - safeBox.y >= Math.min(h, 0.55)) {
          y = Math.max(safeBox.y, maxBottomAboveBarcode - h);
          if (y + h > maxBottomAboveBarcode) {
            h = Math.max(0.4, maxBottomAboveBarcode - y);
          }
        } else {
          // Shift to the left of the barcode box
          const maxRightLeftOfBarcode = spec.barcodeBox.x - 0.08;
          const fitW = Math.max(0.8, Math.min(w, maxRightLeftOfBarcode - safeBox.x));
          x = Math.max(safeBox.x, Math.min(x, maxRightLeftOfBarcode - fitW));
          const rel = spreadRectToPanel({ x, y, w: fitW, h }, layer.anchor, spec);
          return { ...layer, ...rel, rotationDeg: 0 };
        }
      }
    }

    const rel = spreadRectToPanel({ x, y, w, h }, layer.anchor, spec);
    return { ...layer, ...rel, rotationDeg: Math.abs(layer.rotationDeg) > 0 && !rectInside(rotatedAabb({ x, y, w, h }, layer.rotationDeg), safeBox) ? 0 : layer.rotationDeg };
  });

  return { ...doc, layers: nextLayers };
}

export function formatInches(v: number, digits = 3): string {
  return `${v.toFixed(digits).replace(/\.?0+$/, (m) => (digits === 2 ? m : ""))}"`;
}

/**
 * Reorders `layers` (bottom-to-top paint array) from a drag-and-drop operation
 * in the top-to-bottom visual Layers panel (`visual = [...layers].reverse()`).
 */
export function reorderLayersFromVisualDrop<T extends { id: string } = CoverLayer>(
  layers: T[],
  dragId: string,
  overId: string,
  position: "before" | "after",
): T[] {
  if (!dragId || !overId || dragId === overId) return layers;
  const visual = [...layers].reverse();
  const fromIdx = visual.findIndex((l) => l.id === dragId);
  const targetIdx = visual.findIndex((l) => l.id === overId);
  if (fromIdx < 0 || targetIdx < 0) return layers;

  const [moved] = visual.splice(fromIdx, 1);
  const nextTargetIdx = visual.findIndex((l) => l.id === overId);
  if (nextTargetIdx < 0) return layers;
  const insertAt = position === "before" ? nextTargetIdx : nextTargetIdx + 1;
  visual.splice(insertAt, 0, moved);
  return visual.reverse();
}
