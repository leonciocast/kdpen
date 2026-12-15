"use client";
import Link from "next/link";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BsAlignBottom,
  BsAlignCenter,
  BsAlignEnd,
  BsAlignMiddle,
  BsAlignStart,
  BsAlignTop,
  BsArrowsAngleContract,
  BsArrowsAngleExpand,
  BsArrowCounterclockwise,
  BsArrowClockwise,
  BsArrowLeft,
  BsArrowRepeat,
  BsArrowRight,
  BsArrowUp,
  BsArrowDown,
  BsBook,
  BsCheckCircleFill,
  BsCopy,
  BsDash,
  BsExclamationTriangleFill,
  BsEye,
  BsEyeSlash,
  BsGrid1X2,
  BsGrid3X3Gap,
  BsHexagon,
  BsImage,
  BsLayers,
  BsLock,
  BsMagic,
  BsPalette,
  BsPatchCheck,
  BsPencilSquare,
  BsPlus,
  BsPuzzle,
  BsSliders,
  BsSymmetryHorizontal,
  BsSymmetryVertical,
  BsStars,
  BsTrash,
  BsType,
  BsUnlock,
  BsUpload,
} from "react-icons/bs";
import { toast } from "react-toastify";
import {
  TITLE_EFFECT_PRESETS,
  getCoverFontSpec,
  hasCoverFontSpec,
  type CoverFontKey,
  type TitleEffectPreset,
} from "@/lib/cover/coverFonts";
import { subscribeCustomCoverFonts } from "@/lib/cover/customFonts";
import {
  anchorOriginBox,
  autoFixCoverMargins,
  layerSpreadRect,
  reorderLayersFromVisualDrop,
  spreadRectToPanel,
  validateCoverPreflight,
  type KdpCoverSpec,
  type RectIn,
} from "@/lib/cover/kdpCover";
import {
  clamp01,
  resolveGradientStops,
  type UniversalGradientKind,
} from "@/lib/cover/gradients";
import GradientStopEditor from "./GradientStopEditor";
import FontFamilyPicker from "./FontFamilyPicker";
import { COVER_PALETTES, type CoverPalettePreset } from "@/lib/cover/palettes";
import {
  PROP_COLOR_THEMES,
  PROP_KIT_OPTIONS,
  PUZZLE_PROP_CATALOG,
  PUZZLE_PROP_CATEGORY_OPTIONS,
  SHAPE_FIGURE_CATALOG,
  SHAPE_FIGURE_CATEGORY_OPTIONS,
  VECTOR_FIGURE_CATALOG,
  VECTOR_FIGURE_CATEGORY_OPTIONS,
  buildPropKitLayers,
  defaultVisibleLabelForShape,
  deriveContextualPropLabel,
  isSplittableCompositeShape,
  isVectorFigureShape,
  puzzlePropSupportsLabel,
  splitCompositeShapeLayer,
  type PropKitId,
  type PuzzlePropCategory,
  type ShapeFigureCategory,
  type VectorFigureCategory,
} from "@/lib/cover/puzzleProps";
import {
  defaultPuzzlePropColors,
  ensureBrowserCoverFontsLoaded,
  ensureCoverFontsLoaded,
  isPuzzleVectorShape,
  loadCoverImageElement,
  preloadDocumentImages,
  renderBackgroundThumbnail,
  renderCoverToCanvas,
  renderShapeThumbnail,
} from "@/lib/cover/renderCanvas";
import {
  BUNDLED_HD_COVER_PHOTOS,
  STOCK_PHOTO_QUICK_CHIPS,
  STUDIO_HD_PROPS,
  instantBundledPhotosForQuery,
  type StudioHdPropItem,
} from "@/lib/cover/studioImages";
import { buildRetailTitleSuggestions } from "@/lib/cover/suggestions";
import {
  defaultLineCapsForShape,
  isLinePresetShape,
  isOpenLineLayer,
  shapeToEditablePoints,
  simplifyFreehandPoints,
  spreadPointsToNormalizedLayer,
} from "@/lib/cover/vectorPaths";
import type {
  CoverBackground,
  CoverBackgroundMode,
  CoverBadgeLayer,
  CoverBadgeStyle,
  CoverBlendMode,
  CoverBookContext,
  CoverBorderDecor,
  CoverCopyFields,
  CoverDesignPage,
  CoverDocument,
  CoverGradientStop,
  CoverIllustrationMotif,
  CoverImageLayer,
  CoverLayer,
  CoverLetterPlateMode,
  CoverLightEffect,
  CoverLineCapMarker,
  CoverMaskShape,
  CoverPanelAnchor,
  CoverPathPoint,
  CoverPatternKind,
  CoverPuzzleCardLayer,
  CoverShapeFillMode,
  CoverShapeKind,
  CoverShapeLayer,
  CoverStrokeStyle,
  CoverSuggestion,
  CoverTextDecorLine,
  CoverTextFillMode,
  CoverTextLayer,
  CoverTextPlateShape,
  CoverTextWarp,
} from "@/lib/cover/types";

type EditorViewMode = "front" | "spread" | "back" | "thumbnail";
type StudioTool = "designs" | "text" | "shapes" | "vectors" | "puzzles" | "images" | "colors" | "layers";
type DrawToolMode = "none" | "line" | "pen" | "freehand";
type TextSubTab = "edit" | "spacing" | "effects" | "tiles";
type ImageSubTab = "stock" | "cutouts" | "upload";
type BgSubTab = "presets" | "colors" | "fx" | "photo";

interface StockPhotoCardHit {
  id: string;
  title: string;
  width: number;
  height: number;
  thumbUrl: string;
  proxyUrl: string;
  license: "cc0" | "pdm";
  bundled?: boolean;
}
type DesignFilter = "all" | "amazon" | "puzzle" | "illustrated";
type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "move" | "rotate";

interface DragState {
  layerId: string;
  kind: CoverLayer["kind"];
  handle: ResizeHandle;
  startSpreadX: number;
  startSpreadY: number;
  origSpread: RectIn;
  origRotation: number;
  origFontSizePt: number;
  origExtrudeDepthPt: number;
  origStrokeWidthPt: number;
  origOuterStrokeWidthPt: number;
  anchor: CoverLayer["anchor"];
  moved: boolean;
}

interface SnapGuide {
  axis: "x" | "y";
  posIn: number;
  label: string;
}

const MOTIF_OPTIONS: { value: CoverIllustrationMotif; label: string; colors: [string, string, string, string] }[] = [
  { value: "autumn-harvest", label: "Autumn Harvest", colors: ["#9a3412", "#431407", "#f59e0b", "#fde68a"] },
  { value: "botanical-garden", label: "Botanical Garden", colors: ["#166534", "#064e3b", "#f59e0b", "#fef9c3"] },
  { value: "coastal-travel", label: "Coastal & Travel", colors: ["#0d9488", "#115e59", "#fb7185", "#fef08a"] },
  { value: "cozy-cottage", label: "Cozy Sunset", colors: ["#7e22ce", "#3b0764", "#fbbf24", "#fbcfe8"] },
  { value: "classic-library", label: "Classic Library", colors: ["#1e3a8a", "#0f172a", "#fbbf24", "#fef3c7"] },
  { value: "playful-animals", label: "Bright & Sunny", colors: ["#0284c7", "#0369a1", "#fb923c", "#fde047"] },
  { value: "celestial-night", label: "Celestial Night", colors: ["#3730a3", "#1e1b4b", "#f472b6", "#fde68a"] },
  { value: "sunny-citrus", label: "Warm Meadow", colors: ["#b45309", "#78350f", "#fbbf24", "#fef3c7"] },
  { value: "sudoku-zen", label: "Sudoku Zen", colors: ["#047857", "#064e3b", "#fbbf24", "#fef3c7"] },
  { value: "crossword-cafe", label: "Crossword Classic", colors: ["#1d4ed8", "#1e293b", "#f59e0b", "#e0f2fe"] },
  { value: "mystery-noir", label: "Mystery Noir", colors: ["#27272a", "#09090b", "#ef4444", "#fbbf24"] },
];

const SHAPE_CATEGORY_HEADINGS: Record<Exclude<ShapeFigureCategory, "all">, string> = {
  lines: "Lines, Arrows & Curves",
  basic: "Basic & Geometric Shapes",
  symbols: "Stars, Hearts & Symbols",
  banners: "Banners, Ribbons, Tags & Bubbles",
  plaques: "Title Plaques, Shields & Signboards",
  frames: "Decorative Frames & Ornamental Rules",
};

const LINE_CAP_OPTIONS: { value: CoverLineCapMarker; label: string }[] = [
  { value: "none", label: "None" },
  { value: "arrow", label: "Arrow →" },
  { value: "dot", label: "• Round Dot" },
  { value: "diamond", label: "◆ Diamond" },
];

const VECTOR_CATEGORY_HEADINGS: Record<Exclude<VectorFigureCategory, "all">, string> = {
  nature: "Nature, Leaves & Flowers",
  animals: "Animals, Birds & Pets",
  travel: "Travel, Coastal & Weather",
  brain: "Brain, Logic & Mystery",
  cozy: "Cozy, Retro & Royal",
};

const PROP_CATEGORY_HEADINGS: Record<Exclude<PuzzlePropCategory, "all">, string> = {
  vectors: "Vector Figures & Illustrations",
  pencils: "Pencils, Sharpeners & Desk",
  grids: "Individual Paper Grids & Notes",
  boosters: "Amazon Sales & Gift Boosters",
  scenes: "Scene Combos (Click ✂ Split to Ungroup)",
};

const MASK_OPTIONS: { value: CoverMaskShape; label: string }[] = [
  { value: "arch", label: "Arch window" },
  { value: "rounded", label: "Rounded card" },
  { value: "circle", label: "Circle medallion" },
  { value: "shield", label: "Heraldic shield" },
  { value: "hexagon", label: "Hexagon" },
  { value: "oval", label: "Oval frame" },
  { value: "diamond", label: "Diamond" },
  { value: "rect", label: "Sharp rectangle" },
  { value: "full-bleed", label: "Full-bleed art" },
];

const BADGE_STYLES: { value: CoverBadgeStyle; label: string }[] = [
  { value: "starburst", label: "Starburst seal" },
  { value: "seal", label: "Gold scallop seal" },
  { value: "ribbon", label: "Ribbon banner" },
  { value: "pill", label: "Rounded pill" },
  { value: "banner", label: "Soft banner" },
  { value: "outline-pill", label: "Outline pill" },
];

const PATTERNS: { value: CoverPatternKind; label: string }[] = [
  { value: "none", label: "None (clean)" },
  { value: "letter-grid", label: "Word Search Wallpaper" },
  { value: "crossword-blocks", label: "Crossword Tile Pattern" },
  { value: "jigsaw-mosaic", label: "3D Jigsaw Mosaic" },
  { value: "sudoku-matrix", label: "Sudoku Logic Matrix" },
  { value: "halftone-pop", label: "Halftone Pop Dots" },
  { value: "marble-veins", label: "Luxury Marble Veins" },
  { value: "tartan-plaid", label: "Cozy Woven Plaid" },
  { value: "sunburst", label: "Soft Sunburst Rays" },
  { value: "frame-deco", label: "Art-Deco Filigree" },
  { value: "botanical", label: "Botanical Leaves" },
  { value: "geometric", label: "Diamond Grid" },
  { value: "dots", label: "Polka Dots" },
  { value: "confetti", label: "Playful Confetti" },
  { value: "linen", label: "Warm Kraft Linen" },
];

const BG_MODES: { value: CoverBackgroundMode; label: string }[] = [
  { value: "radial", label: "Radial Spotlight (Ball in Middle)" },
  { value: "reflected", label: "Center Band (Linear in Middle)" },
  { value: "linear", label: "Linear Gradient (360°)" },
  { value: "diamond", label: "Diamond Burst (4-Way Middle)" },
  { value: "conic", label: "Conic Sweep (360° Wheel)" },
  { value: "conic-burst", label: "Starburst Sun-Rays" },
  { value: "split-duotone", label: "Split Color-Block" },
  { value: "solid", label: "Solid Color" },
];

const LIGHT_EFFECT_OPTIONS: { value: CoverLightEffect; label: string }[] = [
  { value: "none", label: "No Light FX" },
  { value: "bokeh-orbs", label: "Dreamy Bokeh Orbs" },
  { value: "gold-stardust", label: "Golden Stardust & Stars" },
  { value: "god-rays", label: "Top Spotlight God-Rays" },
  { value: "prism-leak", label: "Cinema Prism Light Leak" },
  { value: "stage-spotlight", label: "Center Stage Spotlight" },
  { value: "watercolor-wash", label: "Soft Watercolor Clouds" },
  { value: "noir-grunge", label: "Vintage Noir Distress" },
];

const BACKGROUND_FX_PRESETS: { id: string; label: string; bg: CoverBackground }[] = [
  {
    id: "gold-stardust-royal",
    label: "Gold Stardust Royal",
    bg: {
      mode: "radial",
      primaryColor: "#1e3a8a",
      midColor: "#172554",
      secondaryColor: "#060913",
      accentColor: "#fde047",
      angleDeg: 145,
      pattern: "none",
      patternOpacity: 0.14,
      lightEffect: "gold-stardust",
      lightColor: "#fde047",
      lightIntensity: 0.82,
      vignetteStrength: 0.42,
      borderDecor: "gold-filigree",
    },
  },
  {
    id: "crimson-god-rays",
    label: "Crimson God-Rays",
    bg: {
      mode: "radial",
      primaryColor: "#991b1b",
      midColor: "#7f1d1d",
      secondaryColor: "#290505",
      accentColor: "#fde047",
      angleDeg: 145,
      pattern: "sunburst",
      patternOpacity: 0.12,
      lightEffect: "god-rays",
      lightColor: "#fde047",
      lightIntensity: 0.68,
      vignetteStrength: 0.38,
      borderDecor: "none",
    },
  },
  {
    id: "emerald-bokeh",
    label: "Emerald Bokeh Glow",
    bg: {
      mode: "linear",
      primaryColor: "#0f766e",
      midColor: "#065f46",
      secondaryColor: "#022c22",
      accentColor: "#6ee7b7",
      angleDeg: 155,
      pattern: "none",
      patternOpacity: 0.15,
      lightEffect: "bokeh-orbs",
      lightColor: "#6ee7b7",
      lightIntensity: 0.76,
      vignetteStrength: 0.36,
      borderDecor: "botanical-vines",
    },
  },
  {
    id: "neon-prism-night",
    label: "Cinema Prism Leak",
    bg: {
      mode: "linear",
      primaryColor: "#312e81",
      midColor: "#1e1b4b",
      secondaryColor: "#09090b",
      accentColor: "#38bdf8",
      angleDeg: 135,
      pattern: "geometric",
      patternOpacity: 0.1,
      lightEffect: "prism-leak",
      lightColor: "#f59e0b",
      lightIntensity: 0.8,
      vignetteStrength: 0.34,
      borderDecor: "celestial-stars",
    },
  },
  {
    id: "wordsearch-wallpaper",
    label: "Word-Search Grid",
    bg: {
      mode: "linear",
      primaryColor: "#f8fafc",
      secondaryColor: "#e2e8f0",
      accentColor: "#334155",
      angleDeg: 180,
      pattern: "letter-grid",
      patternOpacity: 0.48,
      lightEffect: "none",
      vignetteStrength: 0.1,
      borderDecor: "none",
    },
  },
  {
    id: "crossword-turquoise",
    label: "Crossword Matrix",
    bg: {
      mode: "linear",
      primaryColor: "#0d9488",
      midColor: "#0f766e",
      secondaryColor: "#064e3b",
      accentColor: "#99f6e4",
      angleDeg: 150,
      pattern: "crossword-blocks",
      patternOpacity: 0.32,
      lightEffect: "stage-spotlight",
      lightColor: "#ccfbf1",
      lightIntensity: 0.42,
      vignetteStrength: 0.3,
      borderDecor: "none",
    },
  },
  {
    id: "jigsaw-mosaic-plum",
    label: "3D Jigsaw Mosaic",
    bg: {
      mode: "radial",
      primaryColor: "#5b21b6",
      midColor: "#3b0764",
      secondaryColor: "#170529",
      accentColor: "#fde047",
      angleDeg: 145,
      pattern: "jigsaw-mosaic",
      patternOpacity: 0.3,
      lightEffect: "bokeh-orbs",
      lightColor: "#f472b6",
      lightIntensity: 0.55,
      vignetteStrength: 0.38,
      borderDecor: "none",
    },
  },
  {
    id: "sudoku-logic-matrix",
    label: "Sudoku Matrix",
    bg: {
      mode: "linear",
      primaryColor: "#0f4c5c",
      secondaryColor: "#082f49",
      accentColor: "#38bdf8",
      angleDeg: 150,
      pattern: "sudoku-matrix",
      patternOpacity: 0.32,
      lightEffect: "stage-spotlight",
      lightColor: "#7dd3fc",
      lightIntensity: 0.48,
      vignetteStrength: 0.34,
      borderDecor: "brain-grid",
    },
  },
  {
    id: "cozy-watercolor",
    label: "Cozy Watercolor",
    bg: {
      mode: "linear",
      primaryColor: "#fffbeb",
      midColor: "#fef3c7",
      secondaryColor: "#fde68a",
      accentColor: "#be123c",
      angleDeg: 160,
      pattern: "none",
      patternOpacity: 0,
      lightEffect: "watercolor-wash",
      lightColor: "#fda4af",
      lightIntensity: 0.78,
      paperGrain: 0.16,
      vignetteStrength: 0.08,
      borderDecor: "autumn-foliage",
    },
  },
  {
    id: "retro-conic-burst",
    label: "Retro Starburst",
    bg: {
      mode: "conic-burst",
      primaryColor: "#b45309",
      midColor: "#d97706",
      secondaryColor: "#78350f",
      accentColor: "#fef08a",
      angleDeg: 15,
      pattern: "halftone-pop",
      patternOpacity: 0.22,
      lightEffect: "stage-spotlight",
      lightColor: "#fef08a",
      lightIntensity: 0.5,
      vignetteStrength: 0.42,
      borderDecor: "none",
    },
  },
  {
    id: "luxury-marble-gold",
    label: "Gold Vein Marble",
    bg: {
      mode: "linear",
      primaryColor: "#fafaf9",
      secondaryColor: "#e7e5e4",
      accentColor: "#d97706",
      angleDeg: 135,
      pattern: "marble-veins",
      patternOpacity: 0.42,
      lightEffect: "none",
      paperGrain: 0.12,
      vignetteStrength: 0.08,
      borderDecor: "gold-filigree",
    },
  },
  {
    id: "noir-detective-kraft",
    label: "Aged Noir Dossier",
    bg: {
      mode: "linear",
      primaryColor: "#f2ead9",
      midColor: "#e2d4ba",
      secondaryColor: "#c8b698",
      accentColor: "#991b1b",
      angleDeg: 170,
      pattern: "linen",
      patternOpacity: 0.24,
      lightEffect: "noir-grunge",
      lightIntensity: 0.72,
      paperGrain: 0.26,
      vignetteStrength: 0.34,
      borderDecor: "none",
    },
  },
];

const BORDER_DECOR_OPTIONS: { value: CoverBorderDecor; label: string }[] = [
  { value: "none", label: "None (minimal)" },
  { value: "spiral-binding", label: "Wire-O Spiral Binding" },
  { value: "autumn-foliage", label: "Autumn Maple Foliage" },
  { value: "botanical-vines", label: "Lush Botanical Vines" },
  { value: "gold-filigree", label: "Gold Foil Filigree" },
  { value: "coastal-waves", label: "Coastal Waves" },
  { value: "celestial-stars", label: "Celestial Stars" },
  { value: "brain-grid", label: "Modern Corner Brackets" },
];

const TEXT_FILL_OPTIONS: { value: CoverTextFillMode; label: string }[] = [
  { value: "solid", label: "Solid Color" },
  { value: "gold-foil", label: "Gold Foil" },
  { value: "sunset-gold", label: "Autumn Sunset" },
  { value: "ivory-sheen", label: "Ivory Sheen" },
  { value: "silver-foil", label: "Silver Foil" },
  { value: "coral-pop", label: "Coral Pop" },
  { value: "emerald-gold", label: "Emerald Gold" },
  { value: "custom-gradient", label: "Multi-Stop Gradient" },
];

const SHAPE_FILL_MODES: { value: CoverShapeFillMode; label: string }[] = [
  { value: "solid", label: "Solid Fill" },
  { value: "linear", label: "Linear Gradient" },
  { value: "reflected", label: "Center Band (Linear in Middle)" },
  { value: "radial", label: "Radial Ball (Spotlight)" },
  { value: "diamond", label: "Diamond Burst (Middle)" },
  { value: "conic", label: "Conic 360° Sweep" },
  { value: "gold-foil", label: "Metallic Gold Foil" },
];

const BADGE_FILL_MODES: { value: NonNullable<CoverBadgeLayer["fillMode"]>; label: string }[] = [
  { value: "solid", label: "Solid Color" },
  { value: "gold-foil", label: "Metallic Gold Foil" },
  { value: "crimson-ribbon", label: "Crimson Ribbon Preset" },
  { value: "royal-ribbon", label: "Royal Blue Preset" },
  { value: "linear", label: "Custom Linear Gradient" },
  { value: "reflected", label: "Center Band (Linear in Middle)" },
  { value: "radial", label: "Radial Ball (Middle)" },
  { value: "diamond", label: "Diamond Burst (Middle)" },
  { value: "conic", label: "Conic 360° Sweep" },
];

const TEXT_GRADIENT_KIND_OPTIONS: { value: UniversalGradientKind; label: string }[] = [
  { value: "linear", label: "Linear Gradient" },
  { value: "reflected", label: "Center Band (Linear in Middle)" },
  { value: "radial", label: "Radial Ball (Middle)" },
  { value: "diamond", label: "Diamond Burst (Middle)" },
  { value: "conic", label: "Conic 360° Sweep" },
];

const BLEND_MODE_OPTIONS: { value: CoverBlendMode; label: string }[] = [
  { value: "source-over", label: "Normal" },
  { value: "multiply", label: "Multiply" },
  { value: "screen", label: "Screen" },
  { value: "overlay", label: "Overlay" },
  { value: "soft-light", label: "Soft Light" },
];

const QUICK_KDP_SWATCHES = [
  "#ffffff",
  "#fffbeb",
  "#fde047",
  "#f59e0b",
  "#ea580c",
  "#dc2626",
  "#991b1b",
  "#be123c",
  "#a3e635",
  "#10b981",
  "#0d9488",
  "#38bdf8",
  "#2563eb",
  "#1e3a8a",
  "#1e293b",
  "#090d16",
];

const TEXT_WARP_OPTIONS: { value: CoverTextWarp; label: string }[] = [
  { value: "none", label: "Straight" },
  { value: "arch", label: "Curved Arch" },
  { value: "wave", label: "Banner Wave" },
  { value: "rise", label: "Diagonal Rise" },
  { value: "bounce", label: "Puzzle Bounce" },
];

const LETTER_PLATE_OPTIONS: { value: CoverLetterPlateMode; label: string }[] = [
  { value: "none", label: "None (Plain Letters)" },
  { value: "scrabble-tiles", label: "3D Scrabble Tiles" },
  { value: "crossword-squares", label: "Crossword Squares" },
  { value: "circle-pills", label: "Circle Letter Badges" },
];

const TEXT_DECOR_LINES: { value: CoverTextDecorLine; label: string }[] = [
  { value: "none", label: "No Line Rule" },
  { value: "underline", label: "Single Underline" },
  { value: "double-underline", label: "Double Underline" },
  { value: "top-bottom-bars", label: "Top & Bottom Bars" },
];

const TEXT_PLATE_SHAPES: { value: CoverTextPlateShape; label: string }[] = [
  { value: "rounded", label: "Rounded Box" },
  { value: "pill", label: "Capsule Pill" },
  { value: "ribbon-notch", label: "Swallowtail Ribbon" },
  { value: "slanted-tag", label: "Slanted Speed Tag" },
  { value: "double-border", label: "Double-Keyline Plaque" },
];

function toTitleCaseWords(s: string): string {
  return s.replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

/** Fonts tailored to the selected text's role and the book type (Adobe Express "Tailored for your design"). */
function recommendedFontsForLayer(layer: CoverTextLayer, tool: CoverBookContext["tool"]): CoverFontKey[] {
  const role = layer.role ?? "custom";
  let picks: CoverFontKey[];
  if (role === "front-title" || role === "front-title-accent" || role === "spine-title" || layer.fontSizePt >= 30) {
    picks =
      tool === "mystery"
        ? ["specialElite", "blackOps", "rye", "condensed", "bevan", "staatliches"]
        : ["poster", "archivoBlack", "luckiestGuy", "condensed", "titanOne", "bungee"];
  } else if (role === "front-kicker") {
    picks = ["script", "greatVibes", "kaushan", "satisfy", "vintageScript", "courgette"];
  } else if (role === "back-body" || role === "back-bullets" || layer.fontSizePt <= 15) {
    picks = ["legible", "display", "sans", "serif", "prata", "russoOne"];
  } else {
    picks = ["display", "francoisOne", "dmSerif", "editorial", "passionOne", "patuaOne"];
  }
  return picks.filter((k) => hasCoverFontSpec(k));
}

function makeLayerId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

function hexLuminance(hex: string): number {
  const clean = String(hex || "#000000").replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.padEnd(6, "0");
  const num = parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(num)) return 0.2;
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function isPuzzleVectorKind(shape: CoverShapeKind): boolean {
  return isPuzzleVectorShape(shape);
}

/** Auto-adjust subtitle, author & back-cover text contrast when user switches between dark & light backdrops! */
function adaptLayersForBackdropContrast(layers: CoverLayer[], primaryHex: string, accentHex: string): CoverLayer[] {
  const isLightBg = hexLuminance(primaryHex) > 0.58;
  return layers.map((l): CoverLayer => {
    if (l.kind === "text") {
      if (l.role === "front-subtitle") {
        return isLightBg
          ? { ...l, color: "#1e293b", strokeWidthPt: 0, shadow: false }
          : { ...l, color: "#fef3c7", strokeColor: "#090d16", strokeWidthPt: 1.5, shadow: true };
      }
      if (l.role === "front-author") {
        return isLightBg
          ? { ...l, color: "#0f172a", shadow: false }
          : { ...l, color: "#fffbeb", shadow: true };
      }
      if (l.role === "back-headline") {
        return { ...l, color: isLightBg ? "#0f172a" : "#fef3c7", shadow: !isLightBg };
      }
      if (l.role === "back-body") {
        return { ...l, color: isLightBg ? "#334155" : "#f1f5f9" };
      }
      if (l.role === "back-bullets") {
        return { ...l, color: isLightBg ? "#0f172a" : "#ffffff" };
      }
    }
    if (l.role === "front-badge" && l.kind === "badge") {
      const darkFill = hexLuminance(accentHex) < 0.48;
      return { ...l, fillColor: accentHex, textColor: darkFill ? "#ffffff" : "#0f172a" };
    }
    return l;
  });
}

function BackgroundPresetThumb({ bg }: { bg: CoverBackground }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (ref.current) {
      renderBackgroundThumbnail(ref.current, bg, 142, 88);
    }
  }, [bg]);
  return <canvas ref={ref} className="pg-motif-thumb-canvas" />;
}

function ShapeCardThumb({
  shape,
  fillColor,
  strokeColor,
  labelText,
}: {
  shape: CoverShapeKind;
  fillColor?: string;
  strokeColor?: string;
  labelText?: string;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (ref.current) {
      renderShapeThumbnail(ref.current, shape, {
        fillColor,
        strokeColor,
        labelText,
        width: 132,
        height: 82,
      });
    }
  }, [fillColor, labelText, shape, strokeColor]);
  return <canvas ref={ref} className="pg-shape-thumb-canvas" />;
}

function MiniSuggestionThumb({
  suggestion,
  spec,
  bookCtx,
}: {
  suggestion: CoverSuggestion;
  spec: KdpCoverSpec;
  bookCtx: CoverBookContext;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    let alive = true;
    void Promise.all([
      ensureBrowserCoverFontsLoaded(suggestion.doc),
      preloadDocumentImages(suggestion.doc),
    ]).then(([, imgs]) => {
      if (!alive || !ref.current) return;
      renderCoverToCanvas(ref.current, suggestion.doc, spec, {
        pxPerIn: 28,
        samples: bookCtx.samplePuzzles,
        loadedImages: imgs,
        frontOnly: true,
      });
    });
    return () => {
      alive = false;
    };
  }, [bookCtx.samplePuzzles, spec, suggestion.doc]);
  return <canvas ref={ref} style={{ width: "100%", height: "auto", display: "block" }} />;
}

interface Props {
  doc: CoverDocument;
  onChange: (next: CoverDocument) => void;
  spec: KdpCoverSpec;
  bookCtx: CoverBookContext;
  suggestions?: CoverSuggestion[];
  selectedPresetId?: string;
  onSelectSuggestion?: (s: CoverSuggestion) => void;
  copy?: CoverCopyFields;
  onUpdateCopy?: (nextCopy: CoverCopyFields) => void;
  onBackStep?: () => void;
  onJumpToExport?: () => void;
  /** Adobe Express-style cover sample pages (alternative designs for the same book). */
  pages?: CoverDesignPage[];
  activePageId?: string;
  onSelectPage?: (id: string) => void;
  onAddPage?: (doc: CoverDocument, name?: string) => void;
  onDeletePage?: (id: string) => void;
  onRenamePage?: (id: string, name: string) => void;
  onMovePage?: (id: string, dir: -1 | 1) => void;
}

/** Live front-cover thumbnail for the pages strip & grid (immediate on mount, debounced on rapid edits). */
function PageThumb({
  doc,
  spec,
  samples,
  pxPerIn,
}: {
  doc: CoverDocument;
  spec: KdpCoverSpec;
  samples: CoverBookContext["samplePuzzles"];
  pxPerIn: number;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const renderedOnceRef = useRef(false);
  useEffect(() => {
    let alive = true;
    const draw = () => {
      void Promise.all([ensureBrowserCoverFontsLoaded(doc), preloadDocumentImages(doc)]).then(([, imgs]) => {
        if (!alive || !ref.current) return;
        renderCoverToCanvas(ref.current, doc, spec, {
          pxPerIn,
          samples,
          loadedImages: imgs,
          frontOnly: true,
        });
        renderedOnceRef.current = true;
      });
    };
    if (!renderedOnceRef.current) {
      draw();
      return () => {
        alive = false;
      };
    }
    const t = window.setTimeout(draw, 180);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [doc, pxPerIn, samples, spec]);
  return <canvas ref={ref} className="pg-ae-page-canvas" />;
}

function makeBlankCoverDoc(base: CoverDocument): CoverDocument {
  return {
    ...base,
    id: makeLayerId("doc"),
    presetId: "blank-page",
    presetName: "Blank cover",
    background: {
      mode: "solid",
      primaryColor: "#ffffff",
      secondaryColor: "#f1f5f9",
      accentColor: base.background.accentColor || "#f59e0b",
      angleDeg: 135,
      pattern: "none",
      patternOpacity: 0,
      lightEffect: "none",
      borderDecor: "none",
      vignetteStrength: 0,
    },
    layers: [],
  };
}

function cloneCoverDoc(base: CoverDocument): CoverDocument {
  const copy: CoverDocument =
    typeof structuredClone === "function" ? structuredClone(base) : (JSON.parse(JSON.stringify(base)) as CoverDocument);
  return { ...copy, id: makeLayerId("doc") };
}

export default function CoverEditor({
  doc,
  onChange,
  spec,
  bookCtx,
  suggestions = [],
  selectedPresetId,
  onSelectSuggestion,
  copy,
  onUpdateCopy,
  onBackStep,
  onJumpToExport,
  pages = [],
  activePageId,
  onSelectPage,
  onAddPage,
  onDeletePage,
  onRenamePage,
  onMovePage,
}: Props) {
  const [viewMode, setViewMode] = useState<EditorViewMode>("front");
  const [zoomFactor, setZoomFactor] = useState<number>(1);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(true);
  const [showGuides, setShowGuides] = useState<boolean>(true);
  const [activeTool, setActiveTool] = useState<StudioTool>("designs");
  const [designFilter, setDesignFilter] = useState<DesignFilter>("all");
  const [shapeCategory, setShapeCategory] = useState<ShapeFigureCategory>("all");
  const [shapeSearch, setShapeSearch] = useState<string>("");
  const [vectorCategory, setVectorCategory] = useState<VectorFigureCategory>("all");
  const [vectorSearch, setVectorSearch] = useState<string>("");
  const [propCategory, setPropCategory] = useState<PuzzlePropCategory>("all");
  const [propSearch, setPropSearch] = useState<string>("");
  const [textSubTab, setTextSubTab] = useState<TextSubTab>("edit");
  const [textPanelMode, setTextPanelMode] = useState<"edit" | "add">("edit");
  const [imageSubTab, setImageSubTab] = useState<ImageSubTab>("stock");
  const [stockQuery, setStockQuery] = useState<string>("");
  const [stockBusy, setStockBusy] = useState<boolean>(false);
  const [brokenStockIds, setBrokenStockIds] = useState<Record<string, boolean>>({});
  const [stockResults, setStockResults] = useState<StockPhotoCardHit[]>(() =>
    BUNDLED_HD_COVER_PHOTOS.map((p) => ({
      id: `bundled-${p.id}`,
      title: p.label,
      width: p.width,
      height: p.height,
      thumbUrl: p.src,
      proxyUrl: p.src,
      license: "cc0",
      bundled: true,
    })),
  );
  const stockCacheRef = useRef<Map<string, StockPhotoCardHit[]>>(new Map());
  const stockAbortRef = useRef<AbortController | null>(null);
  const stockPrefetchedRef = useRef<boolean>(false);
  const [copiedTextStyle, setCopiedTextStyle] = useState<Partial<CoverTextLayer> | null>(null);
  const [bgSubTab, setBgSubTab] = useState<BgSubTab>("presets");
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [drawerWide, setDrawerWide] = useState<boolean>(false);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(false);
  const [inspectorTab, setInspectorTab] = useState<"style" | "effects" | "arrange">("style");
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; layerId: string } | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const title = doc.layers.find((l) => l.role === "front-title");
    return title?.id ?? null;
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pointEditId, setPointEditId] = useState<string | null>(null);
  const [selectedPointIdx, setSelectedPointIdx] = useState<number | null>(null);
  const [drawMode, setDrawMode] = useState<DrawToolMode>("none");
  const [drawStrokeWidthPt, setDrawStrokeWidthPt] = useState<number>(4);
  const [drawStrokeColor, setDrawStrokeColor] = useState<string>(doc.background.accentColor || "#fde047");
  const [drawEndCap, setDrawEndCap] = useState<CoverLineCapMarker>("none");
  const [lineDraft, setLineDraft] = useState<{ start: CoverPathPoint; end: CoverPathPoint } | null>(null);
  const [penDraftPoints, setPenDraftPoints] = useState<CoverPathPoint[]>([]);
  const [penHoverPt, setPenHoverPt] = useState<CoverPathPoint | null>(null);
  const [freehandDraft, setFreehandDraft] = useState<CoverPathPoint[]>([]);
  const [activeGradStopIdx, setActiveGradStopIdx] = useState<number>(0);
  const [showCanvasGradBall, setShowCanvasGradBall] = useState<boolean>(false);
  const [draggingLayerId, setDraggingLayerId] = useState<string | null>(null);
  const [layerDropTarget, setLayerDropTarget] = useState<{
    overId: string;
    position: "before" | "after";
  } | null>(null);
  const [liveHud, setLiveHud] = useState<string | null>(null);
  const [isDropOver, setIsDropOver] = useState<boolean>(false);
  const [pageMenuId, setPageMenuId] = useState<string | null>(null);
  const [pageMenuPos, setPageMenuPos] = useState<{ left: number; bottom: number }>({ left: 0, bottom: 0 });
  const [addPageMenuOpen, setAddPageMenuOpen] = useState<boolean>(false);
  const [pagesGridOpen, setPagesGridOpen] = useState<boolean>(false);
  const [pagesStripCollapsed, setPagesStripCollapsed] = useState<boolean>(false);

  const [past, setPast] = useState<CoverDocument[]>([]);
  const [future, setFuture] = useState<CoverDocument[]>([]);
  const [loadedImages, setLoadedImages] = useState<Map<string, HTMLImageElement>>(new Map());
  const [fontsReadyTick, setFontsReadyTick] = useState(0);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [aiBusy, setAiBusy] = useState(false);
  const [stageAvail, setStageAvail] = useState<{ w: number; h: number }>({ w: 680, h: 560 });

  const stageViewportRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inlineInputRef = useRef<HTMLTextAreaElement | null>(null);
  const thumbCanvasSmallRef = useRef<HTMLCanvasElement | null>(null);
  const thumbCanvasMedRef = useRef<HTMLCanvasElement | null>(null);
  const mockup3dCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceFileInputRef = useRef<HTMLInputElement | null>(null);
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const dragSnapshotRef = useRef<CoverDocument | null>(null);
  const pointDragRef = useRef<{
    layerId: string;
    pointIdx: number;
    anchor: CoverPanelAnchor;
    origSpreadPts: CoverPathPoint[];
    snapshot: CoverDocument;
    moved: boolean;
  } | null>(null);
  const lineDraftRef = useRef<{
    start: CoverPathPoint;
    end: CoverPathPoint;
    anchor: "front" | "back";
  } | null>(null);
  const freehandDraftRef = useRef<{
    pts: CoverPathPoint[];
    anchor: "front" | "back";
  } | null>(null);
  const gradBallDragRef = useRef<{
    target: "background" | "shape" | "badge";
    layerId?: string;
    handle: "center" | "spread";
    box: RectIn;
    snapshot: CoverDocument;
    moved: boolean;
  } | null>(null);
  const layerListRef = useRef<HTMLDivElement | null>(null);
  const layerReorderRef = useRef<{
    dragId: string;
    startY: number;
    active: boolean;
    overId: string | null;
    position: "before" | "after";
  } | null>(null);
  const suppressLayerClickRef = useRef<boolean>(false);
  const latestDocRef = useRef<CoverDocument>(doc);
  useEffect(() => {
    latestDocRef.current = doc;
  }, [doc]);

  const ensureLiveCanvasView = useCallback(
    (preferredPanel?: "front" | "back") => {
      if (viewMode === "thumbnail") {
        setViewMode(preferredPanel ?? "front");
      } else if (preferredPanel === "back" && viewMode === "front") {
        setViewMode("back");
      } else if (preferredPanel === "front" && viewMode === "back") {
        setViewMode("front");
      }
    },
    [viewMode],
  );

  const commitDoc = useCallback(
    (next: CoverDocument, recordHistory = true) => {
      if (recordHistory) {
        setPast((p) => [...p.slice(-39), latestDocRef.current]);
        setFuture([]);
      }
      onChange(next);
    },
    [onChange],
  );

  const undo = useCallback(() => {
    if (!past.length) return;
    const prev = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [latestDocRef.current, ...f.slice(0, 39)]);
    onChange(prev);
  }, [onChange, past]);

  const redo = useCallback(() => {
    if (!future.length) return;
    const nxt = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [...p.slice(-39), latestDocRef.current]);
    onChange(nxt);
  }, [future, onChange]);

  // Load core fonts + any extra families used on this cover; re-render once each new family arrives.
  const usedFontSig = useMemo(
    () =>
      Array.from(
        new Set(
          doc.layers.flatMap((l) => (l.kind === "text" || l.kind === "badge" ? [l.font] : [])),
        ),
      )
        .sort()
        .join("|"),
    [doc.layers],
  );
  useEffect(() => {
    let alive = true;
    const keys = usedFontSig ? (usedFontSig.split("|") as CoverFontKey[]) : [];
    void Promise.all([ensureBrowserCoverFontsLoaded(), ensureCoverFontsLoaded(keys)]).then(() => {
      if (alive) setFontsReadyTick((n) => n + 1);
    });
    const unsubCustom = subscribeCustomCoverFonts(() => {
      if (alive) setFontsReadyTick((n) => n + 1);
    });
    return () => {
      alive = false;
      unsubCustom();
    };
  }, [usedFontSig]);

  useEffect(() => {
    let alive = true;
    void preloadDocumentImages(doc).then((map) => {
      if (alive) setLoadedImages(map);
    });
    return () => {
      alive = false;
    };
  }, [doc]);

  useEffect(() => {
    const el = stageViewportRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 40 && r.height > 40) {
        setStageAvail({ w: r.width, h: r.height });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [drawerOpen, inspectorOpen, isFullscreen, viewMode]);

  useEffect(() => {
    if (!contextMenu) return;
    const dismiss = () => setContextMenu(null);
    window.addEventListener("pointerdown", dismiss);
    return () => window.removeEventListener("pointerdown", dismiss);
  }, [contextMenu]);

  useEffect(() => {
    if (!isFullscreen) return;
    window.scrollTo(0, 0);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isFullscreen]);

  // Guard: never expose an unallowed <80p spine layer as selectedLayer!
  const selectedLayer = useMemo(() => {
    const found = doc.layers.find((l) => l.id === selectedId) ?? null;
    if (found && found.anchor === "spine" && !spec.spineAllowed) return null;
    return found;
  }, [doc.layers, selectedId, spec.spineAllowed]);

  const editingLayer = useMemo(
    () => (editingId ? doc.layers.find((l) => l.id === editingId) ?? null : null),
    [doc.layers, editingId],
  );

  const pointEditLayer = useMemo<CoverShapeLayer | null>(() => {
    if (!pointEditId || pointEditId !== selectedId || viewMode === "thumbnail") return null;
    const found = doc.layers.find((l) => l.id === pointEditId);
    if (!found || found.kind !== "shape" || found.locked || isPuzzleVectorKind(found.shape)) return null;
    return found;
  }, [doc.layers, pointEditId, selectedId, viewMode]);

  const activeImageLayer = useMemo<CoverImageLayer | null>(() => {
    if (selectedLayer?.kind === "image") return selectedLayer;
    return (doc.layers.find((l) => l.kind === "image" && l.visible && !l.isCutout) as CoverImageLayer | undefined) ?? null;
  }, [doc.layers, selectedLayer]);

  const usedCoverFonts = useMemo(
    () => (usedFontSig ? (usedFontSig.split("|") as CoverFontKey[]) : []),
    [usedFontSig],
  );

  // ---- Adobe Express-style cover sample pages ----
  const pagesEnabled = Boolean(onSelectPage && onAddPage && pages.length > 0);

  useEffect(() => {
    if (!pageMenuId && !addPageMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest(".pg-ae-page-menu, .pg-ae-page-menu-btn, .pg-ae-add-page-wrap")) return;
      setPageMenuId(null);
      setAddPageMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [addPageMenuOpen, pageMenuId]);

  const resetEditorForPageSwitch = () => {
    setPast([]);
    setFuture([]);
    setSelectedId(null);
    setEditingId(null);
    setPointEditId(null);
    setSelectedPointIdx(null);
    setDrawMode("none");
    setPageMenuId(null);
    setAddPageMenuOpen(false);
  };

  const goToPage = (id: string) => {
    if (!onSelectPage || id === activePageId) return;
    resetEditorForPageSwitch();
    onSelectPage(id);
  };

  const addCoverPage = (kind: "blank" | "duplicate" | "template") => {
    if (!onAddPage) return;
    resetEditorForPageSwitch();
    const n = pages.length + 1;
    if (kind === "blank") {
      onAddPage(makeBlankCoverDoc(doc), `Cover ${n}`);
      toast.info("Added a blank cover page — pick a template, backdrop or text to start.");
    } else if (kind === "duplicate") {
      const cur = pages.find((p) => p.id === activePageId);
      onAddPage(cloneCoverDoc(doc), `${cur?.name ?? "Cover"} copy`);
      toast.success("Duplicated this cover into a new page.");
    } else {
      const used = new Set(pages.map((p) => p.doc.presetId));
      const pool = suggestions.filter((s) => !used.has(s.doc.presetId));
      const pickS = pool[0] ?? suggestions[pages.length % Math.max(1, suggestions.length)];
      if (!pickS) {
        onAddPage(cloneCoverDoc(doc), `Cover ${n}`);
        return;
      }
      onAddPage(cloneCoverDoc(pickS.doc), pickS.name);
      toast.success(`Added a new cover sample: "${pickS.name}".`);
    }
  };

  const deleteCoverPage = (id: string) => {
    if (!onDeletePage || pages.length <= 1) return;
    const pg = pages.find((p) => p.id === id);
    if (!window.confirm(`Delete "${pg?.name ?? "this page"}"? This cover sample will be removed.`)) return;
    if (id === activePageId) resetEditorForPageSwitch();
    setPageMenuId(null);
    onDeletePage(id);
  };

  const renameCoverPage = (id: string) => {
    if (!onRenamePage) return;
    const pg = pages.find((p) => p.id === id);
    const next = window.prompt("Rename this cover page", pg?.name ?? "");
    setPageMenuId(null);
    if (next !== null && next.trim()) onRenamePage(id, next.trim().slice(0, 40));
  };

  const activeTextLayer = useMemo<CoverTextLayer | null>(() => {
    if (selectedLayer?.kind === "text") return selectedLayer;
    return (
      (doc.layers.find((l) => l.kind === "text" && l.role === "front-title") as CoverTextLayer | undefined) ??
      (doc.layers.find((l) => l.kind === "text" && l.visible && l.anchor !== "spine") as CoverTextLayer | undefined) ??
      null
    );
  }, [doc.layers, selectedLayer]);
  const showAddTextMode = !activeTextLayer || textPanelMode === "add";
  const activeTextWarp =
    activeTextLayer?.textWarp ?? (Math.abs(activeTextLayer?.curveStrength ?? 0) >= 4 ? "arch" : "none");

  useEffect(() => {
    if (editingId && inlineInputRef.current) {
      inlineInputRef.current.focus();
      inlineInputRef.current.select();
    }
  }, [editingId]);

  const updateLayer = useCallback(
    (id: string, patcher: (l: CoverLayer) => CoverLayer, recordHistory = true) => {
      const cur = latestDocRef.current;
      const targetBefore = cur.layers.find((l) => l.id === id);
      let nextLayers = cur.layers.map((l) => (l.id === id ? patcher(l) : l));
      const targetAfter = nextLayers.find((l) => l.id === id);

      // Keep unmodified contextual prop words (e.g. Open Book / Crossword / Highlighted Grid) automatically in sync
      // when the user edits the cover's hero title or accent title, while preserving any custom user-edited labels!
      if (
        targetBefore?.kind === "text" &&
        targetAfter?.kind === "text" &&
        targetBefore.text !== targetAfter.text &&
        (targetAfter.role === "front-title" ||
          targetAfter.role === "front-title-accent" ||
          targetAfter.role === "front-subtitle" ||
          targetAfter.anchor === "front")
      ) {
        const nextDocPreview = { ...cur, layers: nextLayers };
        nextLayers = nextLayers.map((l) => {
          if (l.kind !== "shape" || !isPuzzleVectorKind(l.shape)) return l;
          const prevAuto = deriveContextualPropLabel(l.shape, bookCtx.lang, cur, bookCtx);
          if (l.labelText === undefined || (prevAuto && l.labelText === prevAuto)) {
            const nextAuto = deriveContextualPropLabel(l.shape, bookCtx.lang, nextDocPreview, bookCtx);
            if (nextAuto && nextAuto !== l.labelText) {
              return { ...l, labelText: nextAuto };
            }
          }
          return l;
        });
      }

      commitDoc({ ...cur, layers: nextLayers }, recordHistory);
    },
    [bookCtx, commitDoc],
  );

  const canLayerTakeLabel = useCallback((layer: CoverLayer | null | undefined): boolean => {
    if (!layer || layer.locked) return false;
    if (layer.kind === "text" || layer.kind === "badge" || layer.kind === "puzzle-card") return true;
    if (layer.kind === "shape") {
      return !isOpenLineLayer(layer) && layer.shape !== "booster-spiral-strip";
    }
    return false;
  }, []);

  const getEffectiveShapeLabel = useCallback(
    (layer: CoverShapeLayer): string => {
      if (layer.labelText !== undefined) return layer.labelText;
      return defaultVisibleLabelForShape(layer.shape, bookCtx.lang, doc, bookCtx);
    },
    [bookCtx, doc],
  );

  const getLayerInlineEditValue = useCallback(
    (layer: CoverLayer): string => {
      if (layer.kind === "text") return layer.text;
      if (layer.kind === "badge") {
        return layer.subtext ? `${layer.text}\n${layer.subtext}` : layer.text;
      }
      if (layer.kind === "puzzle-card") return layer.caption;
      if (layer.kind === "shape") {
        return getEffectiveShapeLabel(layer).replace(/\|/g, "\n");
      }
      return "";
    },
    [getEffectiveShapeLabel],
  );

  const applyLayerInlineEditValue = useCallback(
    (layerId: string, rawVal: string) => {
      updateLayer(
        layerId,
        (l) => {
          if (l.kind === "text") return { ...l, text: rawVal };
          if (l.kind === "badge") {
            const parts = rawVal.split(/\r?\n/);
            const main = parts[0] ?? "";
            const sub = parts.length > 1 ? parts.slice(1).join(" ").trim() : l.subtext && !rawVal.includes("\n") ? "" : undefined;
            return { ...l, text: main, subtext: sub };
          }
          if (l.kind === "puzzle-card") {
            return { ...l, caption: rawVal.replace(/\r?\n/g, " ") };
          }
          if (l.kind === "shape") {
            return { ...l, labelText: rawVal.replace(/\r?\n/g, "|") };
          }
          return l;
        },
        false,
      );
    },
    [updateLayer],
  );

  const viewportIn: RectIn = useMemo(() => {
    if (viewMode === "front") {
      return {
        x: Math.max(0, spec.frontTrim.x - spec.bleed),
        y: 0,
        w: spec.trimWidth + spec.bleed * 2,
        h: spec.fullHeight,
      };
    }
    if (viewMode === "back") {
      return {
        x: 0,
        y: 0,
        w: spec.trimWidth + spec.bleed * 2,
        h: spec.fullHeight,
      };
    }
    return { x: 0, y: 0, w: spec.fullWidth, h: spec.fullHeight };
  }, [spec, viewMode]);

  const stagePixelSize = useMemo(() => {
    // Spacious Canva / Adobe Express pasteboard margin so the physical book frame, stacked pages & KDP measurements fit cleanly at 100% Fit
    const padW = Math.max(150, Math.min(stageAvail.w * 0.72, stageAvail.w - 224));
    const padH = Math.max(140, Math.min(stageAvail.h * 0.69, stageAvail.h - 194));
    const fitPxPerIn = Math.min(padW / viewportIn.w, padH / viewportIn.h);
    const effPxPerIn = fitPxPerIn * zoomFactor;
    return {
      w: Math.max(120, Math.round(viewportIn.w * effPxPerIn)),
      h: Math.max(120, Math.round(viewportIn.h * effPxPerIn)),
    };
  }, [stageAvail.h, stageAvail.w, viewportIn.h, viewportIn.w, zoomFactor]);

  // Paint main interactive canvas (or 3D Book Mockup & Amazon thumbnail canvases)
  useEffect(() => {
    if (viewMode === "thumbnail") {
      if (mockup3dCanvasRef.current) {
        renderCoverToCanvas(mockup3dCanvasRef.current, doc, spec, {
          pxPerIn: 84,
          samples: bookCtx.samplePuzzles,
          loadedImages,
          frontOnly: true,
        });
      }
      if (thumbCanvasSmallRef.current) {
        renderCoverToCanvas(thumbCanvasSmallRef.current, doc, spec, {
          pxPerIn: 48,
          samples: bookCtx.samplePuzzles,
          loadedImages,
          frontOnly: true,
        });
      }
      if (thumbCanvasMedRef.current) {
        renderCoverToCanvas(thumbCanvasMedRef.current, doc, spec, {
          pxPerIn: 84,
          samples: bookCtx.samplePuzzles,
          loadedImages,
          frontOnly: true,
        });
      }
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const pxPerIn = viewMode === "spread" ? 92 : 124;

    if (viewMode === "spread") {
      renderCoverToCanvas(canvas, doc, spec, {
        pxPerIn,
        samples: bookCtx.samplePuzzles,
        loadedImages,
        showGuides,
        frontOnly: false,
      });
    } else {
      const off = document.createElement("canvas");
      renderCoverToCanvas(off, doc, spec, {
        pxPerIn,
        samples: bookCtx.samplePuzzles,
        loadedImages,
        showGuides,
        frontOnly: false,
      });
      const cw = Math.round(viewportIn.w * pxPerIn);
      const ch = Math.round(viewportIn.h * pxPerIn);
      canvas.width = cw;
      canvas.height = ch;
      const c2d = canvas.getContext("2d");
      if (c2d) {
        c2d.clearRect(0, 0, cw, ch);
        c2d.drawImage(
          off,
          Math.round(viewportIn.x * pxPerIn),
          Math.round(viewportIn.y * pxPerIn),
          cw,
          ch,
          0,
          0,
          cw,
          ch,
        );
      }
    }
  }, [bookCtx.samplePuzzles, doc, fontsReadyTick, loadedImages, showGuides, spec, viewMode, viewportIn]);

  const clientToSpreadIn = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } | null => {
      const el = canvasRef.current;
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return null;
      const u = (clientX - r.left) / r.width;
      const v = (clientY - r.top) / r.height;
      return {
        x: viewportIn.x + u * viewportIn.w,
        y: viewportIn.y + v * viewportIn.h,
      };
    },
    [viewportIn],
  );

  const defaultNewAnchor = useCallback((): "front" | "back" => (viewMode === "back" ? "back" : "front"), [viewMode]);

  const focusToolForLayer = useCallback((layer: CoverLayer) => {
    if (layer.kind === "text") setActiveTool("text");
    else if (layer.kind === "image") setActiveTool("images");
    else if (layer.kind === "shape") {
      setActiveTool(
        isVectorFigureShape(layer.shape)
          ? "vectors"
          : isPuzzleVectorKind(layer.shape)
            ? "puzzles"
            : "shapes",
      );
    } else if (layer.kind === "puzzle-card" || layer.kind === "badge") {
      setActiveTool("puzzles");
    }
  }, []);

  /** Converts a shape layer's normalized vertices (or built-in shape contour) into spread-inch coordinates. */
  const layerCustomSpreadPoints = useCallback(
    (layer: CoverShapeLayer): CoverPathPoint[] => {
      const rect = layerSpreadRect(layer, spec);
      const rawPts =
        Array.isArray(layer.customPoints) && layer.customPoints.length >= 2
          ? layer.customPoints
          : shapeToEditablePoints(layer.shape).points;
      const cx = rect.x + rect.w / 2;
      const cy = rect.y + rect.h / 2;
      const rad = ((layer.rotationDeg || 0) * Math.PI) / 180;
      const cosA = Math.cos(rad);
      const sinA = Math.sin(rad);
      return rawPts.map((p) => {
        const ux = layer.flipX ? 1 - p.x : p.x;
        const uy = layer.flipY ? 1 - p.y : p.y;
        const lx = rect.x + ux * rect.w - cx;
        const ly = rect.y + uy * rect.h - cy;
        return {
          x: cx + lx * cosA - ly * sinA,
          y: cy + lx * sinA + ly * cosA,
        };
      });
    },
    [spec],
  );

  /** Enters live Vector Point / Node Edit Mode on any shape or line (double-click or Edit Points button). */
  const enterShapePointEditor = useCallback(
    (layer: CoverShapeLayer) => {
      if (layer.locked || isPuzzleVectorKind(layer.shape)) return;
      ensureLiveCanvasView(layer.anchor === "back" ? "back" : "front");
      setDrawMode("none");
      setPenDraftPoints([]);
      setEditingId(null);
      setSelectedId(layer.id);

      const hasCustom = Array.isArray(layer.customPoints) && layer.customPoints.length >= 2;
      const needsBakeTransform = Boolean(layer.rotationDeg || layer.flipX || layer.flipY);

      if (!hasCustom || needsBakeTransform) {
        const baseSpec = hasCustom
          ? {
              closed: layer.customClosed !== undefined ? layer.customClosed : !isLinePresetShape(layer.shape),
              smooth: Boolean(layer.customSmooth),
            }
          : shapeToEditablePoints(layer.shape);
        const spreadPts = layerCustomSpreadPoints(layer);
        const fitted = spreadPointsToNormalizedLayer(spreadPts, 0.16);
        const panelBox = spreadRectToPanel(fitted.rect, layer.anchor, spec);
        const defCaps = defaultLineCapsForShape(layer.shape);
        updateLayer(layer.id, (l) =>
          l.kind === "shape"
            ? {
                ...l,
                ...panelBox,
                rotationDeg: 0,
                flipX: false,
                flipY: false,
                shape: isLinePresetShape(l.shape) ? l.shape : "custom-path",
                customPoints: fitted.points,
                customClosed: baseSpec.closed,
                customSmooth: baseSpec.smooth,
                lineStartCap: l.lineStartCap ?? defCaps.start,
                lineEndCap: l.lineEndCap ?? defCaps.end,
              }
            : l,
        );
      }
      setPointEditId(layer.id);
      setSelectedPointIdx(0);
    },
    [ensureLiveCanvasView, layerCustomSpreadPoints, spec, updateLayer],
  );

  /** Removes vertex `idx` from a point-editable shape (minimum 3 points for closed figure, 2 for open line). */
  const removeShapePointAt = useCallback(
    (layer: CoverShapeLayer, idx: number) => {
      if (layer.locked) return;
      const closed = layer.customClosed !== undefined ? layer.customClosed : !isLinePresetShape(layer.shape);
      const minPts = closed ? 3 : 2;
      const spreadPts = layerCustomSpreadPoints(layer);
      if (spreadPts.length <= minPts) {
        toast.info(
          closed
            ? "A closed figure needs at least 3 points (switch to Open Line if you want a 2-point line)."
            : "A line needs at least 2 endpoints.",
        );
        return;
      }
      const nextSpread = spreadPts.filter((_, i) => i !== idx);
      const fitted = spreadPointsToNormalizedLayer(nextSpread, 0.16);
      const panelBox = spreadRectToPanel(fitted.rect, layer.anchor, spec);
      updateLayer(layer.id, (l) =>
        l.kind === "shape"
          ? {
              ...l,
              ...panelBox,
              rotationDeg: 0,
              flipX: false,
              flipY: false,
              shape: isLinePresetShape(l.shape) ? l.shape : "custom-path",
              customPoints: fitted.points,
              customClosed: closed,
            }
          : l,
      );
      setSelectedPointIdx(Math.max(0, Math.min(idx, nextSpread.length - 1)));
    },
    [layerCustomSpreadPoints, spec, updateLayer],
  );

  const pointEditOverlayData = useMemo(() => {
    if (!pointEditLayer) return null;
    const sPts = layerCustomSpreadPoints(pointEditLayer);
    const isClosed =
      pointEditLayer.customClosed !== undefined
        ? pointEditLayer.customClosed
        : !isLinePresetShape(pointEditLayer.shape);
    const polyStr = (isClosed ? [...sPts, sPts[0]] : sPts)
      .filter(Boolean)
      .map(
        (p) =>
          `${((p.x - viewportIn.x) / viewportIn.w) * 1000},${((p.y - viewportIn.y) / viewportIn.h) * 1000}`,
      )
      .join(" ");
    const segCount = isClosed ? sPts.length : Math.max(0, sPts.length - 1);
    const midpoints = Array.from({ length: segCount }, (_, segIdx) => {
      const a = sPts[segIdx];
      const b = sPts[(segIdx + 1) % sPts.length];
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      return {
        segIdx,
        mx,
        my,
        leftPct: ((mx - viewportIn.x) / viewportIn.w) * 100,
        topPct: ((my - viewportIn.y) / viewportIn.h) * 100,
      };
    });
    const vertices = sPts.map((pt, idx) => ({
      idx,
      pt,
      leftPct: ((pt.x - viewportIn.x) / viewportIn.w) * 100,
      topPct: ((pt.y - viewportIn.y) / viewportIn.h) * 100,
    }));
    return { layer: pointEditLayer, sPts, isClosed, polyStr, midpoints, vertices };
  }, [layerCustomSpreadPoints, pointEditLayer, viewportIn]);

  const startMidpointInsertDrag = (e: React.PointerEvent, segIdx: number) => {
    e.stopPropagation();
    e.preventDefault();
    if (!pointEditOverlayData) return;
    const { layer, sPts, isClosed, midpoints } = pointEditOverlayData;
    const mid = midpoints[segIdx];
    if (!mid) return;
    const insertIdx = segIdx + 1;
    const withMid = [...sPts.slice(0, insertIdx), { x: mid.mx, y: mid.my }, ...sPts.slice(insertIdx)];
    const beforeSnapshot = latestDocRef.current;
    const fitted = spreadPointsToNormalizedLayer(withMid, 0.16);
    const panelBox = spreadRectToPanel(fitted.rect, layer.anchor, spec);
    updateLayer(
      layer.id,
      (l) =>
        l.kind === "shape"
          ? {
              ...l,
              ...panelBox,
              rotationDeg: 0,
              flipX: false,
              flipY: false,
              shape: isLinePresetShape(l.shape) ? l.shape : "custom-path",
              customPoints: fitted.points,
              customClosed: isClosed,
            }
          : l,
      false,
    );
    setSelectedPointIdx(insertIdx);
    pointDragRef.current = {
      layerId: layer.id,
      pointIdx: insertIdx,
      anchor: layer.anchor,
      origSpreadPts: withMid,
      snapshot: beforeSnapshot,
      moved: true,
    };
  };

  const startVertexPointDrag = (e: React.PointerEvent, idx: number) => {
    e.stopPropagation();
    e.preventDefault();
    if (!pointEditOverlayData) return;
    const { layer, sPts } = pointEditOverlayData;
    if (e.altKey || e.button === 2) {
      removeShapePointAt(layer, idx);
      return;
    }
    setSelectedPointIdx(idx);
    pointDragRef.current = {
      layerId: layer.id,
      pointIdx: idx,
      anchor: layer.anchor,
      origSpreadPts: sPts,
      snapshot: latestDocRef.current,
      moved: false,
    };
  };

  /** Computes the on-canvas draggable "Ball in the Middle" gradient focal & spread handles. */
  const gradBallOverlayData = useMemo(() => {
    if (!showCanvasGradBall || viewMode === "thumbnail") return null;

    if (
      selectedLayer?.kind === "shape" &&
      !selectedLayer.locked &&
      !isPuzzleVectorKind(selectedLayer.shape) &&
      selectedLayer.fillOpacity > 0.01 &&
      (selectedLayer.fillMode === "linear" ||
        selectedLayer.fillMode === "reflected" ||
        selectedLayer.fillMode === "radial" ||
        selectedLayer.fillMode === "diamond" ||
        selectedLayer.fillMode === "conic")
    ) {
      const box = layerSpreadRect(selectedLayer, spec);
      const stops = resolveGradientStops(
        selectedLayer.gradientStops,
        selectedLayer.fillColor,
        selectedLayer.midColor,
        selectedLayer.secondaryColor || "#0f172a",
      );
      const cx01 = selectedLayer.gradientCenterX ?? 0.5;
      const cy01 = selectedLayer.gradientCenterY ?? 0.5;
      const fx = box.x + cx01 * box.w;
      const fy = box.y + cy01 * box.h;
      const angRad = (((selectedLayer.gradientAngleDeg ?? 135) * Math.PI) / 180);
      const armIn = Math.max(0.45, Math.min(box.w, box.h) * 0.34 * (selectedLayer.gradientRadius ?? 1));
      const sx = fx + Math.cos(angRad) * armIn;
      const sy = fy + Math.sin(angRad) * armIn;
      return {
        target: "shape" as const,
        layerId: selectedLayer.id,
        box,
        centerColor: stops[0]?.color || selectedLayer.fillColor,
        endColor: stops[stops.length - 1]?.color || "#0f172a",
        ballLeftPct: ((fx - viewportIn.x) / viewportIn.w) * 100,
        ballTopPct: ((fy - viewportIn.y) / viewportIn.h) * 100,
        spreadLeftPct: ((sx - viewportIn.x) / viewportIn.w) * 100,
        spreadTopPct: ((sy - viewportIn.y) / viewportIn.h) * 100,
      };
    }

    if (
      selectedLayer?.kind === "badge" &&
      !selectedLayer.locked &&
      (selectedLayer.fillMode === "linear" ||
        selectedLayer.fillMode === "reflected" ||
        selectedLayer.fillMode === "radial" ||
        selectedLayer.fillMode === "diamond" ||
        selectedLayer.fillMode === "conic")
    ) {
      const box = layerSpreadRect(selectedLayer, spec);
      const stops = resolveGradientStops(
        selectedLayer.gradientStops,
        selectedLayer.fillColor,
        undefined,
        selectedLayer.secondaryColor || "#0f172a",
      );
      const cx01 = selectedLayer.gradientCenterX ?? 0.5;
      const cy01 = selectedLayer.gradientCenterY ?? 0.5;
      const fx = box.x + cx01 * box.w;
      const fy = box.y + cy01 * box.h;
      const angRad = (((selectedLayer.gradientAngleDeg ?? 90) * Math.PI) / 180);
      const armIn = Math.max(0.35, Math.min(box.w, box.h) * 0.42 * (selectedLayer.gradientRadius ?? 1));
      const sx = fx + Math.cos(angRad) * armIn;
      const sy = fy + Math.sin(angRad) * armIn;
      return {
        target: "badge" as const,
        layerId: selectedLayer.id,
        box,
        centerColor: stops[0]?.color || selectedLayer.fillColor,
        endColor: stops[stops.length - 1]?.color || "#0f172a",
        ballLeftPct: ((fx - viewportIn.x) / viewportIn.w) * 100,
        ballTopPct: ((fy - viewportIn.y) / viewportIn.h) * 100,
        spreadLeftPct: ((sx - viewportIn.x) / viewportIn.w) * 100,
        spreadTopPct: ((sy - viewportIn.y) / viewportIn.h) * 100,
      };
    }

    if (!selectedLayer && doc.background.mode !== "solid") {
      const box = spec.frontTrim;
      const stops = resolveGradientStops(
        doc.background.gradientStops,
        doc.background.primaryColor,
        doc.background.midColor,
        doc.background.secondaryColor || doc.background.primaryColor,
      );
      const cx01 = doc.background.gradientCenterX ?? 0.5;
      const cy01 = doc.background.gradientCenterY ?? (doc.background.mode === "radial" ? 0.43 : 0.5);
      const fx = box.x + cx01 * box.w;
      const fy = box.y + cy01 * box.h;
      const angRad = (((doc.background.angleDeg ?? 135) * Math.PI) / 180);
      const armIn = Math.max(0.9, Math.min(box.w, box.h) * 0.32 * (doc.background.gradientRadius ?? 1));
      const sx = fx + Math.cos(angRad) * armIn;
      const sy = fy + Math.sin(angRad) * armIn;
      return {
        target: "background" as const,
        layerId: undefined,
        box,
        centerColor: stops[0]?.color || doc.background.primaryColor,
        endColor: stops[stops.length - 1]?.color || doc.background.secondaryColor,
        ballLeftPct: ((fx - viewportIn.x) / viewportIn.w) * 100,
        ballTopPct: ((fy - viewportIn.y) / viewportIn.h) * 100,
        spreadLeftPct: ((sx - viewportIn.x) / viewportIn.w) * 100,
        spreadTopPct: ((sy - viewportIn.y) / viewportIn.h) * 100,
      };
    }
    return null;
  }, [doc.background, selectedLayer, showCanvasGradBall, spec, viewMode, viewportIn]);

  const startGradBallDrag = (e: React.PointerEvent, handle: "center" | "spread") => {
    e.stopPropagation();
    e.preventDefault();
    if (!gradBallOverlayData) return;
    gradBallDragRef.current = {
      target: gradBallOverlayData.target,
      layerId: gradBallOverlayData.layerId,
      handle,
      box: gradBallOverlayData.box,
      snapshot: latestDocRef.current,
      moved: false,
    };
  };

  const startLayerRowPointerReorder = (e: React.PointerEvent, layerId: string) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest(".pg-layer-actions")) return;
    layerReorderRef.current = {
      dragId: layerId,
      startY: e.clientY,
      active: false,
      overId: null,
      position: "before",
    };
  };

  const handleLayerRowClick = (layer: CoverLayer, isLockedSpine: boolean) => {
    if (suppressLayerClickRef.current) return;
    if (isLockedSpine) {
      toast.info("Amazon KDP requires a blank spine on books under 80 pages.");
      return;
    }
    setSelectedId(layer.id);
    ensureLiveCanvasView(layer.anchor === "back" ? "back" : "front");
  };

  const handleBgGradientModeChange = (nextMode: CoverBackgroundMode) => {
    ensureLiveCanvasView();
    if (nextMode === "reflected" || nextMode === "radial" || nextMode === "diamond" || nextMode === "conic") {
      setShowCanvasGradBall(true);
    }
    commitDoc({
      ...doc,
      background: { ...doc.background, mode: nextMode },
    });
  };

  const handleBgGradientStopsChange = (nextStops: CoverGradientStop[], recordHistory = true) => {
    ensureLiveCanvasView();
    const firstColor = nextStops[0]?.color ?? doc.background.primaryColor;
    const lastColor = nextStops[nextStops.length - 1]?.color ?? doc.background.secondaryColor;
    commitDoc(
      {
        ...doc,
        background: {
          ...doc.background,
          primaryColor: firstColor,
          midColor: nextStops.length === 3 ? nextStops[1].color : undefined,
          secondaryColor: lastColor,
          gradientStops: nextStops,
        },
      },
      recordHistory,
    );
  };

  const handleShapeGradientStopsChange = (
    layerId: string,
    nextStops: CoverGradientStop[],
    recordHistory = true,
  ) => {
    ensureLiveCanvasView();
    updateLayer(
      layerId,
      (l) =>
        l.kind === "shape"
          ? {
              ...l,
              fillColor: nextStops[0]?.color ?? l.fillColor,
              midColor: nextStops.length === 3 ? nextStops[1].color : undefined,
              secondaryColor: nextStops[nextStops.length - 1]?.color ?? l.secondaryColor,
              gradientStops: nextStops,
            }
          : l,
      recordHistory,
    );
  };

  const handleBadgeGradientStopsChange = (
    layerId: string,
    nextStops: CoverGradientStop[],
    recordHistory = true,
  ) => {
    ensureLiveCanvasView();
    updateLayer(
      layerId,
      (l) =>
        l.kind === "badge"
          ? {
              ...l,
              fillColor: nextStops[0]?.color ?? l.fillColor,
              secondaryColor: nextStops[nextStops.length - 1]?.color ?? l.secondaryColor,
              gradientStops: nextStops,
            }
          : l,
      recordHistory,
    );
  };

  const handleTextGradientStopsChange = (
    layerId: string,
    nextStops: CoverGradientStop[],
    recordHistory = true,
  ) => {
    ensureLiveCanvasView();
    updateLayer(
      layerId,
      (l) =>
        l.kind === "text"
          ? {
              ...l,
              fillMode: "custom-gradient",
              color: nextStops[0]?.color ?? l.color,
              gradientMidColor: nextStops.length === 3 ? nextStops[1].color : undefined,
              gradientEndColor: nextStops[nextStops.length - 1]?.color ?? l.gradientEndColor,
              gradientStops: nextStops,
            }
          : l,
      recordHistory,
    );
  };

  /** Commits a newly drawn line, polygon figure, or freehand curve onto the cover. */
  const commitDrawnPointsLayer = useCallback(
    (
      spreadPts: CoverPathPoint[],
      opts: {
        anchor: "front" | "back";
        closed: boolean;
        smooth: boolean;
        name: string;
        shape: CoverShapeKind;
        endCap?: CoverLineCapMarker;
      },
    ) => {
      if (spreadPts.length < 2) return;
      const curDoc = latestDocRef.current;
      const fitted = spreadPointsToNormalizedLayer(spreadPts, 0.16);
      const panelBox = spreadRectToPanel(fitted.rect, opts.anchor, spec);
      const id = makeLayerId("line");
      const newLayer: CoverShapeLayer = {
        id,
        name: opts.name,
        kind: "shape",
        role: "custom",
        anchor: opts.anchor,
        ...panelBox,
        rotationDeg: 0,
        opacity: 1,
        visible: true,
        locked: false,
        shape: opts.shape,
        fillColor: drawStrokeColor,
        secondaryColor: "#0f172a",
        fillMode: "solid",
        fillOpacity: opts.closed ? 0.25 : 0,
        strokeColor: drawStrokeColor,
        strokeWidthPt: Math.max(0.5, drawStrokeWidthPt),
        strokeStyle: "solid",
        cornerRadiusIn: 0.12,
        shadow: false,
        customPoints: fitted.points,
        customClosed: opts.closed,
        customSmooth: opts.smooth,
        lineStartCap: "none",
        lineEndCap: opts.closed ? "none" : (opts.endCap ?? drawEndCap),
      };
      commitDoc({ ...curDoc, layers: [...curDoc.layers, newLayer] });
      setSelectedId(id);
      setActiveTool("shapes");
      setDrawMode("none");
      setLineDraft(null);
      setPenDraftPoints([]);
      setPenHoverPt(null);
      setFreehandDraft([]);
      setPointEditId(id);
      setSelectedPointIdx(fitted.points.length - 1);
    },
    [commitDoc, drawEndCap, drawStrokeColor, drawStrokeWidthPt, spec],
  );

  // Window-level pointermove / pointerup for butter-smooth resize, rotate, move, line drawing, point sculpting, gradient ball & layer reorder
  useEffect(() => {
    const onWinMove = (e: PointerEvent) => {
      // 0A. Smooth Drag-and-Drop Layer Reordering in the Layers Panel
      const lDrag = layerReorderRef.current;
      if (lDrag) {
        if (!lDrag.active && Math.abs(e.clientY - lDrag.startY) < 4) return;
        if (!lDrag.active) {
          lDrag.active = true;
          suppressLayerClickRef.current = true;
          setDraggingLayerId(lDrag.dragId);
        }
        const container = layerListRef.current;
        if (!container) return;
        const rowEls = Array.from(container.querySelectorAll<HTMLElement>("[data-layer-row-id]"));
        if (!rowEls.length) return;
        let chosenId: string | null = null;
        let chosenPos: "before" | "after" = "before";
        for (const rowEl of rowEls) {
          const rid = rowEl.getAttribute("data-layer-row-id");
          if (!rid) continue;
          const r = rowEl.getBoundingClientRect();
          if (e.clientY <= r.bottom) {
            chosenId = rid;
            chosenPos = e.clientY < r.top + r.height / 2 ? "before" : "after";
            break;
          }
          chosenId = rid;
          chosenPos = "after";
        }
        if (chosenId) {
          lDrag.overId = chosenId;
          lDrag.position = chosenPos;
          setLayerDropTarget({ overId: chosenId, position: chosenPos });
        }
        return;
      }

      // 0B. Live On-Canvas "Ball in the Middle" Gradient Focal & Angle/Spread Drag
      const gDrag = gradBallDragRef.current;
      if (gDrag) {
        const pt = clientToSpreadIn(e.clientX, e.clientY);
        if (!pt) return;
        gDrag.moved = true;
        const curDoc = latestDocRef.current;
        if (gDrag.handle === "center") {
          const rawCx = (pt.x - gDrag.box.x) / Math.max(0.1, gDrag.box.w);
          const rawCy = (pt.y - gDrag.box.y) / Math.max(0.1, gDrag.box.h);
          const cx = Number(Math.max(-1.2, Math.min(1.5, rawCx)).toFixed(3));
          const cy = Number(Math.max(-0.2, Math.min(1.2, rawCy)).toFixed(3));
          if (gDrag.target === "background") {
            commitDoc(
              {
                ...curDoc,
                background: { ...curDoc.background, gradientCenterX: cx, gradientCenterY: cy },
              },
              false,
            );
          } else if (gDrag.layerId) {
            const clampedX = Number(clamp01(rawCx).toFixed(3));
            const clampedY = Number(clamp01(rawCy).toFixed(3));
            updateLayer(
              gDrag.layerId,
              (l) =>
                l.kind === "shape" || l.kind === "badge"
                  ? { ...l, gradientCenterX: clampedX, gradientCenterY: clampedY }
                  : l,
              false,
            );
          }
        } else {
          // Angle + Spread satellite knob
          const curCx =
            gDrag.target === "background"
              ? gDrag.box.x + (curDoc.background.gradientCenterX ?? 0.5) * gDrag.box.w
              : (() => {
                  const fl = curDoc.layers.find((l) => l.id === gDrag.layerId);
                  const c01 = fl && (fl.kind === "shape" || fl.kind === "badge") ? (fl.gradientCenterX ?? 0.5) : 0.5;
                  return gDrag.box.x + c01 * gDrag.box.w;
                })();
          const curCy =
            gDrag.target === "background"
              ? gDrag.box.y + (curDoc.background.gradientCenterY ?? 0.5) * gDrag.box.h
              : (() => {
                  const fl = curDoc.layers.find((l) => l.id === gDrag.layerId);
                  const c01 = fl && (fl.kind === "shape" || fl.kind === "badge") ? (fl.gradientCenterY ?? 0.5) : 0.5;
                  return gDrag.box.y + c01 * gDrag.box.h;
                })();
          let deg = Math.round(((Math.atan2(pt.y - curCy, pt.x - curCx) * 180) / Math.PI + 360) % 360);
          if (e.shiftKey) deg = Math.round(deg / 15) * 15;
          const dist = Math.hypot(pt.x - curCx, pt.y - curCy);
          const baseArm = Math.max(0.35, Math.min(gDrag.box.w, gDrag.box.h) * 0.34);
          const radScale = Number(Math.max(0.2, Math.min(1.8, dist / baseArm)).toFixed(2));
          if (gDrag.target === "background") {
            commitDoc(
              {
                ...curDoc,
                background: { ...curDoc.background, angleDeg: deg, gradientRadius: radScale },
              },
              false,
            );
          } else if (gDrag.layerId) {
            updateLayer(
              gDrag.layerId,
              (l) =>
                l.kind === "shape" || l.kind === "badge"
                  ? { ...l, gradientAngleDeg: deg, gradientRadius: radScale }
                  : l,
              false,
            );
          }
        }
        return;
      }

      // 1. Live Interactive Straight Line Drawing
      if (lineDraftRef.current) {
        const pt = clientToSpreadIn(e.clientX, e.clientY);
        if (!pt) return;
        const s = lineDraftRef.current.start;
        let ex = Math.max(0.05, Math.min(spec.fullWidth - 0.05, pt.x));
        let ey = Math.max(0.05, Math.min(spec.fullHeight - 0.05, pt.y));
        if (e.shiftKey) {
          const dx = ex - s.x;
          const dy = ey - s.y;
          const len = Math.hypot(dx, dy);
          const snappedAng = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
          ex = s.x + Math.cos(snappedAng) * len;
          ey = s.y + Math.sin(snappedAng) * len;
        }
        const nextEnd = { x: ex, y: ey };
        lineDraftRef.current.end = nextEnd;
        setLineDraft({ start: s, end: nextEnd });
        return;
      }

      // 2. Live Interactive Freehand Curve Drawing
      if (freehandDraftRef.current) {
        const pt = clientToSpreadIn(e.clientX, e.clientY);
        if (!pt) return;
        const clamped = {
          x: Math.max(0.05, Math.min(spec.fullWidth - 0.05, pt.x)),
          y: Math.max(0.05, Math.min(spec.fullHeight - 0.05, pt.y)),
        };
        const arr = freehandDraftRef.current.pts;
        const last = arr[arr.length - 1];
        if (!last || Math.hypot(clamped.x - last.x, clamped.y - last.y) >= 0.04) {
          arr.push(clamped);
          setFreehandDraft([...arr]);
        }
        return;
      }

      // 3. Live Vector Point / Vertex Sculpting Drag
      const pDrag = pointDragRef.current;
      if (pDrag) {
        const pt = clientToSpreadIn(e.clientX, e.clientY);
        if (!pt) return;
        pDrag.moved = true;
        const clamped = {
          x: Math.max(0.05, Math.min(spec.fullWidth - 0.05, pt.x)),
          y: Math.max(0.05, Math.min(spec.fullHeight - 0.05, pt.y)),
        };
        const nextSpreadPts = pDrag.origSpreadPts.map((orig, idx) =>
          idx === pDrag.pointIdx ? clamped : orig,
        );
        const fitted = spreadPointsToNormalizedLayer(nextSpreadPts, 0.16);
        const panelBox = spreadRectToPanel(fitted.rect, pDrag.anchor, spec);
        setLiveHud(`Point #${pDrag.pointIdx + 1}`);
        updateLayer(
          pDrag.layerId,
          (l) =>
            l.kind === "shape"
              ? {
                  ...l,
                  ...panelBox,
                  rotationDeg: 0,
                  flipX: false,
                  flipY: false,
                  shape: isLinePresetShape(l.shape) ? l.shape : "custom-path",
                  customPoints: fitted.points,
                }
              : l,
          false,
        );
        return;
      }

      const drag = dragRef.current;
      if (!drag) return;
      const pt = clientToSpreadIn(e.clientX, e.clientY);
      if (!pt) return;

      const dx = pt.x - drag.startSpreadX;
      const dy = pt.y - drag.startSpreadY;
      if (!drag.moved && Math.hypot(dx, dy) < 0.015) return;
      drag.moved = true;

      const o = drag.origSpread;

      if (drag.handle === "rotate") {
        const cx = o.x + o.w / 2;
        const cy = o.y + o.h / 2;
        let deg = (Math.atan2(pt.y - cy, pt.x - cx) * 180) / Math.PI + 90;
        if (deg > 180) deg -= 360;
        if (e.shiftKey) deg = Math.round(deg / 15) * 15;
        else if (Math.abs(deg) < 3) deg = 0;
        else if (Math.abs(Math.abs(deg) - 90) < 3) deg = Math.sign(deg) * 90;
        const rounded = Math.round(deg * 10) / 10;
        setLiveHud(`${rounded}°`);
        updateLayer(drag.layerId, (l) => ({ ...l, rotationDeg: rounded }), false);
        return;
      }

      let nx = o.x;
      let ny = o.y;
      let nw = o.w;
      let nh = o.h;
      const minSize = 0.25;
      const activeGuides: SnapGuide[] = [];

      if (drag.handle === "move") {
        nx = o.x + dx;
        ny = o.y + dy;

        if (drag.anchor === "front" && nx < spec.frontTrim.x - 0.15) {
          if (nx > spec.frontTrim.x - 1.1) {
            nx = spec.frontTrim.x + 0.25;
          }
        } else if (drag.anchor === "back" && nx + nw > spec.spineBox.x + 0.15) {
          if (nx + nw < spec.spineBox.x + 1.1) {
            nx = spec.spineBox.x - 0.25 - nw;
          }
        }

        const snapTol = 0.09;
        const frontCx = spec.frontTrim.x + spec.frontTrim.w / 2;
        const backCx = spec.backTrim.x + spec.backTrim.w / 2;
        const midY = spec.trimBox.y + spec.trimBox.h / 2;
        const curCx = nx + nw / 2;
        const curCy = ny + nh / 2;

        if (Math.abs(curCx - frontCx) <= snapTol) {
          nx = frontCx - nw / 2;
          activeGuides.push({ axis: "x", posIn: frontCx, label: "Centered on Front" });
        } else if (Math.abs(curCx - backCx) <= snapTol) {
          nx = backCx - nw / 2;
          activeGuides.push({ axis: "x", posIn: backCx, label: "Centered on Back" });
        }
        if (Math.abs(curCy - midY) <= snapTol) {
          ny = midY - nh / 2;
          activeGuides.push({ axis: "y", posIn: midY, label: "Vertical Center" });
        }
        setLiveHud(activeGuides[0]?.label ?? null);
        setSnapGuides(activeGuides);
        const nextRel = spreadRectToPanel({ x: nx, y: ny, w: nw, h: nh }, drag.anchor, spec);
        updateLayer(drag.layerId, (l) => ({ ...l, ...nextRel }), false);
        return;
      }

      const isCorner = drag.handle.length === 2;
      if (isCorner) {
        const rawW = drag.handle.includes("e") ? o.w + dx : o.w - dx;
        const rawH = drag.handle.includes("s") ? o.h + dy : o.h - dy;
        const scaleW = rawW / Math.max(0.1, o.w);
        const scaleH = rawH / Math.max(0.1, o.h);
        const scale = Math.max(0.25, Math.min(3.6, (scaleW + scaleH) / 2));

        nw = Math.max(minSize, o.w * scale);
        nh = Math.max(minSize, o.h * scale);
        nx = drag.handle.includes("w") ? o.x + o.w - nw : o.x;
        ny = drag.handle.includes("n") ? o.y + o.h - nh : o.y;

        const nextRel = spreadRectToPanel({ x: nx, y: ny, w: nw, h: nh }, drag.anchor, spec);

        if (drag.kind === "text") {
          const nextPt = Math.max(8, Math.min(130, Math.round(drag.origFontSizePt * scale)));
          const fxScale = Math.sqrt(scale);
          setLiveHud(`Size: ${nextPt} pt`);
          updateLayer(
            drag.layerId,
            (l) =>
              l.kind === "text"
                ? {
                    ...l,
                    ...nextRel,
                    fontSizePt: nextPt,
                    extrudeDepthPt: drag.origExtrudeDepthPt
                      ? Math.round(drag.origExtrudeDepthPt * fxScale * 2) / 2
                      : l.extrudeDepthPt,
                    strokeWidthPt: drag.origStrokeWidthPt
                      ? Math.round(drag.origStrokeWidthPt * fxScale * 2) / 2
                      : l.strokeWidthPt,
                    outerStrokeWidthPt: drag.origOuterStrokeWidthPt
                      ? Math.round(drag.origOuterStrokeWidthPt * fxScale * 2) / 2
                      : l.outerStrokeWidthPt,
                  }
                : l,
            false,
          );
          return;
        }

        if (drag.kind === "badge") {
          const nextPt = Math.max(8, Math.min(44, Math.round(drag.origFontSizePt * scale)));
          setLiveHud(`Badge: ${nextPt} pt`);
          updateLayer(
            drag.layerId,
            (l) => (l.kind === "badge" ? { ...l, ...nextRel, fontSizePt: nextPt } : l),
            false,
          );
          return;
        }

        setLiveHud(`${nw.toFixed(1)}" × ${nh.toFixed(1)}"`);
        updateLayer(drag.layerId, (l) => ({ ...l, ...nextRel }), false);
        return;
      }

      if (drag.handle === "e") nw = Math.max(minSize, o.w + dx);
      if (drag.handle === "s") nh = Math.max(minSize, o.h + dy);
      if (drag.handle === "w") {
        const nextW = Math.max(minSize, o.w - dx);
        nx = o.x + (o.w - nextW);
        nw = nextW;
      }
      if (drag.handle === "n") {
        const nextH = Math.max(minSize, o.h - dy);
        ny = o.y + (o.h - nextH);
        nh = nextH;
      }
      setLiveHud(`${nw.toFixed(1)}" × ${nh.toFixed(1)}"`);
      const nextRel = spreadRectToPanel({ x: nx, y: ny, w: nw, h: nh }, drag.anchor, spec);
      updateLayer(drag.layerId, (l) => ({ ...l, ...nextRel }), false);
    };

    const onWinUp = () => {
      if (layerReorderRef.current) {
        const lDrag = layerReorderRef.current;
        layerReorderRef.current = null;
        setDraggingLayerId(null);
        setLayerDropTarget(null);
        if (lDrag.active && lDrag.overId && lDrag.overId !== lDrag.dragId) {
          const curDoc = latestDocRef.current;
          const nextLayers = reorderLayersFromVisualDrop(
            curDoc.layers,
            lDrag.dragId,
            lDrag.overId,
            lDrag.position,
          );
          if (nextLayers !== curDoc.layers) {
            commitDoc({ ...curDoc, layers: nextLayers }, true);
            setSelectedId(lDrag.dragId);
          }
        }
        if (lDrag.active) {
          window.setTimeout(() => {
            suppressLayerClickRef.current = false;
          }, 0);
        }
        return;
      }

      if (gradBallDragRef.current) {
        if (gradBallDragRef.current.moved) {
          const before = gradBallDragRef.current.snapshot;
          if (before !== latestDocRef.current) {
            setPast((p) => [...p.slice(-39), before]);
            setFuture([]);
          }
        }
        gradBallDragRef.current = null;
        return;
      }

      if (lineDraftRef.current) {
        const { start, end, anchor } = lineDraftRef.current;
        lineDraftRef.current = null;
        const dist = Math.hypot(end.x - start.x, end.y - start.y);
        const pts =
          dist >= 0.12
            ? [start, end]
            : [
                { x: Math.max(0.35, start.x - 1.3), y: start.y },
                { x: Math.min(spec.fullWidth - 0.35, start.x + 1.3), y: start.y },
              ];
        commitDrawnPointsLayer(pts, {
          anchor,
          closed: false,
          smooth: false,
          name: drawEndCap === "arrow" ? "Drawn Arrow Line" : "Drawn Line",
          shape: drawEndCap === "arrow" ? "line-arrow" : "line",
          endCap: drawEndCap,
        });
        return;
      }

      if (freehandDraftRef.current) {
        const { pts, anchor } = freehandDraftRef.current;
        freehandDraftRef.current = null;
        if (pts.length >= 2) {
          const simplified = simplifyFreehandPoints(pts, 0.035);
          commitDrawnPointsLayer(simplified, {
            anchor,
            closed: false,
            smooth: true,
            name: "Freehand Line",
            shape: "custom-path",
            endCap: drawEndCap,
          });
        } else {
          setFreehandDraft([]);
        }
        return;
      }

      if (pointDragRef.current) {
        if (pointDragRef.current.moved) {
          const before = pointDragRef.current.snapshot;
          if (before !== latestDocRef.current) {
            setPast((p) => [...p.slice(-39), before]);
            setFuture([]);
          }
        }
        pointDragRef.current = null;
        setLiveHud(null);
        return;
      }

      if (!dragRef.current) return;
      if (dragRef.current.moved && dragSnapshotRef.current) {
        const before = dragSnapshotRef.current;
        if (before !== latestDocRef.current) {
          setPast((p) => [...p.slice(-39), before]);
          setFuture([]);
        }
      }
      dragRef.current = null;
      dragSnapshotRef.current = null;
      setSnapGuides([]);
      setLiveHud(null);
    };

    window.addEventListener("pointermove", onWinMove);
    window.addEventListener("pointerup", onWinUp);
    window.addEventListener("pointercancel", onWinUp);
    return () => {
      window.removeEventListener("pointermove", onWinMove);
      window.removeEventListener("pointerup", onWinUp);
      window.removeEventListener("pointercancel", onWinUp);
    };
  }, [clientToSpreadIn, commitDoc, commitDrawnPointsLayer, drawEndCap, spec, updateLayer]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (pagesGridOpen) {
          e.preventDefault();
          setPagesGridOpen(false);
          return;
        }
        if (pageMenuId || addPageMenuOpen) {
          e.preventDefault();
          setPageMenuId(null);
          setAddPageMenuOpen(false);
          return;
        }
        if (drawMode !== "none") {
          setDrawMode("none");
          setLineDraft(null);
          setPenDraftPoints([]);
          setPenHoverPt(null);
          setFreehandDraft([]);
          return;
        }
        if (pointEditId) {
          setPointEditId(null);
          setSelectedPointIdx(null);
          return;
        }
        if (editingId) {
          setEditingId(null);
          return;
        }
        if (inspectorOpen) {
          setInspectorOpen(false);
          return;
        }
        if (drawerOpen) {
          setDrawerOpen(false);
          return;
        }
        if (isFullscreen) {
          setIsFullscreen(false);
          return;
        }
      }
      if (e.key === "Enter" && drawMode === "pen" && penDraftPoints.length >= 2) {
        e.preventDefault();
        const anchor = penDraftPoints[0].x < spec.spineBox.x ? "back" : defaultNewAnchor();
        commitDrawnPointsLayer(penDraftPoints, {
          anchor,
          closed: false,
          smooth: false,
          name: "Custom Drawn Path",
          shape: "custom-path",
        });
        return;
      }
      const target = e.target as HTMLElement | null;
      const inInput = target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        if (inInput) return;
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (inInput || !selectedLayer || selectedLayer.locked) return;

      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        if (pointEditLayer && pointEditLayer.id === selectedLayer.id && selectedPointIdx !== null) {
          removeShapePointAt(pointEditLayer, selectedPointIdx);
          return;
        }
        commitDoc({ ...doc, layers: doc.layers.filter((l) => l.id !== selectedLayer.id) });
        setSelectedId(null);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        const copyId = makeLayerId(selectedLayer.kind);
        const dup: CoverLayer = {
          ...selectedLayer,
          id: copyId,
          name: `${selectedLayer.name} copy`,
          role: "custom",
          x: selectedLayer.x + 0.22,
          y: selectedLayer.y + 0.22,
        };
        commitDoc({ ...doc, layers: [...doc.layers, dup] });
        setSelectedId(copyId);
        return;
      }
      const step = e.shiftKey ? 0.125 : 0.03;
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
        e.preventDefault();
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        updateLayer(selectedLayer.id, (l) => ({ ...l, x: l.x + dx, y: l.y + dy }));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    addPageMenuOpen,
    commitDoc,
    commitDrawnPointsLayer,
    defaultNewAnchor,
    doc,
    drawMode,
    drawerOpen,
    editingId,
    inspectorOpen,
    isFullscreen,
    pageMenuId,
    pagesGridOpen,
    penDraftPoints,
    pointEditId,
    pointEditLayer,
    redo,
    removeShapePointAt,
    selectedLayer,
    selectedPointIdx,
    spec.spineBox.x,
    undo,
    updateLayer,
  ]);

  const findLayerAtPoint = useCallback(
    (pt: { x: number; y: number }): CoverLayer | undefined => {
      const candidates = [...doc.layers]
        .reverse()
        .filter((l) => l.visible && (l.anchor !== "spine" || spec.spineAllowed));
      return candidates.find((layer) => {
        const rect = layerSpreadRect(layer, spec);
        return pt.x >= rect.x && pt.x <= rect.x + rect.w && pt.y >= rect.y && pt.y <= rect.y + rect.h;
      });
    },
    [doc.layers, spec],
  );

  const onStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (viewMode === "thumbnail") return;
    if ((e.target as HTMLElement).closest("[data-inline-editor],[data-floating-bar],[data-vector-handle]")) return;

    const pt = clientToSpreadIn(e.clientX, e.clientY);
    if (!pt) return;

    // Interactive Drawing Modes (Straight Line, Pen / Custom Polygon Figure, Freehand Curve)
    if (drawMode !== "none") {
      e.preventDefault();
      const drawAnchor: "front" | "back" = pt.x < spec.spineBox.x ? "back" : defaultNewAnchor();
      if (drawMode === "line") {
        lineDraftRef.current = { start: pt, end: pt, anchor: drawAnchor };
        setLineDraft({ start: pt, end: pt });
        return;
      }
      if (drawMode === "freehand") {
        freehandDraftRef.current = { pts: [pt], anchor: drawAnchor };
        setFreehandDraft([pt]);
        return;
      }
      if (drawMode === "pen") {
        if (
          penDraftPoints.length >= 3 &&
          Math.hypot(pt.x - penDraftPoints[0].x, pt.y - penDraftPoints[0].y) <= 0.24
        ) {
          commitDrawnPointsLayer(penDraftPoints, {
            anchor: penDraftPoints[0].x < spec.spineBox.x ? "back" : defaultNewAnchor(),
            closed: true,
            smooth: false,
            name: "Custom Polygon Figure",
            shape: "custom-path",
          });
          return;
        }
        setPenDraftPoints((prev) => [...prev, pt]);
        return;
      }
    }

    const hit = findLayerAtPoint(pt);
    if (!hit) {
      setEditingId(null);
      setPointEditId(null);
      setSelectedPointIdx(null);
      setSelectedId(null);
      if (drawerOpen && drawerWide) {
        setDrawerOpen(false);
      }
      return;
    }

    if (editingId && editingId !== hit.id) {
      setEditingId(null);
    }
    if (pointEditId && pointEditId !== hit.id) {
      setPointEditId(null);
      setSelectedPointIdx(null);
    }

    setSelectedId(hit.id);
    focusToolForLayer(hit);
    if (hit.locked || hit.anchor === "spine") return;

    const origSpread = layerSpreadRect(hit, spec);
    dragSnapshotRef.current = doc;
    dragRef.current = {
      layerId: hit.id,
      kind: hit.kind,
      handle: "move",
      startSpreadX: pt.x,
      startSpreadY: pt.y,
      origSpread,
      origRotation: hit.rotationDeg,
      origFontSizePt: hit.kind === "text" || hit.kind === "badge" ? hit.fontSizePt : 16,
      origExtrudeDepthPt: hit.kind === "text" ? hit.extrudeDepthPt ?? 0 : 0,
      origStrokeWidthPt: hit.kind === "text" ? hit.strokeWidthPt ?? 0 : 0,
      origOuterStrokeWidthPt: hit.kind === "text" ? hit.outerStrokeWidthPt ?? 0 : 0,
      anchor: hit.anchor,
      moved: false,
    };
  };

  const onStageDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (viewMode === "thumbnail") return;
    if ((e.target as HTMLElement).closest("[data-vector-handle]")) return;
    if (drawMode === "pen" && penDraftPoints.length >= 2) {
      const anchor = penDraftPoints[0].x < spec.spineBox.x ? "back" : defaultNewAnchor();
      commitDrawnPointsLayer(penDraftPoints, {
        anchor,
        closed: false,
        smooth: false,
        name: "Custom Drawn Line",
        shape: "custom-path",
      });
      return;
    }
    const pt = clientToSpreadIn(e.clientX, e.clientY);
    if (!pt) return;
    const hit = findLayerAtPoint(pt);
    if (!hit || hit.locked) return;
    if (hit.kind === "text" || hit.kind === "badge" || hit.kind === "puzzle-card") {
      setSelectedId(hit.id);
      setEditingId(hit.id);
      setPast((p) => [...p.slice(-39), doc]);
      return;
    }
    if (hit.kind === "shape") {
      if (!isPuzzleVectorKind(hit.shape)) {
        if (hit.labelText?.trim()) {
          setSelectedId(hit.id);
          setEditingId(hit.id);
          setPast((p) => [...p.slice(-39), doc]);
        } else {
          enterShapePointEditor(hit);
          toast.info("Editing shape points — drag any point, click + to add, or click '✎ Label' to type inside this shape!");
        }
      } else if (puzzlePropSupportsLabel(hit.shape) || Boolean(hit.labelText?.trim())) {
        setSelectedId(hit.id);
        setEditingId(hit.id);
        setPast((p) => [...p.slice(-39), doc]);
      } else if (isSplittableCompositeShape(hit.shape)) {
        splitSelectedCompositeProp(hit);
      } else {
        setSelectedId(hit.id);
        focusToolForLayer(hit);
      }
    }
  };

  const startHandleDrag = (e: React.PointerEvent, handle: ResizeHandle) => {
    e.stopPropagation();
    e.preventDefault();
    if (!selectedLayer || selectedLayer.locked) return;
    const pt = clientToSpreadIn(e.clientX, e.clientY);
    if (!pt) return;
    setEditingId(null);
    dragSnapshotRef.current = doc;
    dragRef.current = {
      layerId: selectedLayer.id,
      kind: selectedLayer.kind,
      handle,
      startSpreadX: pt.x,
      startSpreadY: pt.y,
      origSpread: layerSpreadRect(selectedLayer, spec),
      origRotation: selectedLayer.rotationDeg,
      origFontSizePt: selectedLayer.kind === "text" || selectedLayer.kind === "badge" ? selectedLayer.fontSizePt : 16,
      origExtrudeDepthPt: selectedLayer.kind === "text" ? selectedLayer.extrudeDepthPt ?? 0 : 0,
      origStrokeWidthPt: selectedLayer.kind === "text" ? selectedLayer.strokeWidthPt ?? 0 : 0,
      origOuterStrokeWidthPt: selectedLayer.kind === "text" ? selectedLayer.outerStrokeWidthPt ?? 0 : 0,
      anchor: selectedLayer.anchor,
      moved: false,
    };
  };

  // Prevent invisible stacking at identical (x, y) when inserting multiple elements!
  const avoidExactOverlap = (anchor: "front" | "back", x: number, y: number, w: number, h: number) => {
    let nx = x;
    let ny = y;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const collision = doc.layers.some(
        (l) => l.visible && l.anchor === anchor && Math.abs(l.x - nx) < 0.14 && Math.abs(l.y - ny) < 0.14,
      );
      if (!collision) break;
      nx = Math.min(spec.trimWidth - w - 0.3, nx + 0.24);
      ny = Math.min(spec.trimHeight - h - 0.3, ny + 0.24);
    }
    return { x: nx, y: ny };
  };

  const patchTextSpacingAndFit = useCallback(
    (layerId: string, patch: Partial<CoverTextLayer>, recordHistory = true) => {
      ensureLiveCanvasView();
      updateLayer(
        layerId,
        (l) => {
          if (l.kind !== "text") return l;
          const next: CoverTextLayer = { ...l, ...patch, disableAutoShrink: true };
          const scaleY = next.letterScaleY ?? 1;
          const lh = next.lineHeight || 1.1;

          // Auto-adapt bounding box when toggling Vertical Stack ON/OFF
          if (patch.verticalStack !== undefined && patch.verticalStack !== Boolean(l.verticalStack)) {
            const cx = l.x + l.w / 2;
            const cy = l.y + l.h / 2;
            if (patch.verticalStack) {
              const charCount = Math.max(2, l.text.replace(/\s+/g, "").length);
              const nw = Math.max(1.1, (next.fontSizePt / 72) * 2.1);
              const nh = Math.min(spec.trimHeight - 0.7, Math.max(2.0, charCount * (next.fontSizePt / 72) * lh * 1.08));
              return {
                ...next,
                w: nw,
                h: nh,
                x: Math.max(0.3, Math.min(spec.trimWidth - nw - 0.3, cx - nw / 2)),
                y: Math.max(0.3, Math.min(spec.trimHeight - nh - 0.3, cy - nh / 2)),
              };
            }
            const nw = Math.min(spec.trimWidth - 0.8, Math.max(3.6, l.h * 1.1));
            const nh = Math.max(0.9, (next.fontSizePt / 72) * lh * 2.1);
            return {
              ...next,
              w: nw,
              h: nh,
              x: Math.max(0.3, Math.min(spec.trimWidth - nw - 0.3, cx - nw / 2)),
              y: Math.max(0.3, Math.min(spec.trimHeight - nh - 0.3, cy - nh / 2)),
            };
          }

          // Auto-expand height when vertical line spacing or font size increases so lines truly separate
          const explicitLines = next.verticalStack
            ? Math.max(1, next.text.replace(/\s+/g, "").length)
            : Math.max(1, next.text.split(/\r?\n/).length, Math.ceil((next.text.length * (next.fontSizePt / 72) * 0.56) / Math.max(1, next.w)));
          const minNeededH = explicitLines * (next.fontSizePt / 72) * scaleY * lh * 1.06;
          if (minNeededH > next.h && next.anchor !== "spine") {
            const grownH = Math.min(spec.trimHeight - 0.6, Number(minNeededH.toFixed(2)));
            return { ...next, h: grownH };
          }
          return next;
        },
        recordHistory,
      );
    },
    [ensureLiveCanvasView, spec.trimHeight, spec.trimWidth, updateLayer],
  );

  const splitSelectedTextIntoLayers = (srcLayer?: CoverTextLayer) => {
    const target = srcLayer ?? activeTextLayer;
    if (!target || target.locked || target.anchor === "spine") return;
    ensureLiveCanvasView(target.anchor === "back" ? "back" : "front");

    const explicitLines = target.text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const parts =
      explicitLines.length >= 2
        ? explicitLines
        : target.text.trim().split(/\s+/).filter(Boolean);

    if (parts.length < 2) {
      toast.info("Type at least 2 words or lines first to split them into separate movable layers.");
      return;
    }

    const isByLine = explicitLines.length >= 2;
    const newLayers: CoverTextLayer[] = parts.map((chunk, idx) => {
      const id = makeLayerId("text");
      if (isByLine) {
        const stepH = Math.max(0.55, target.h / parts.length);
        return {
          ...target,
          id,
          name: `${chunk.slice(0, 18)}`,
          role: "custom",
          text: chunk,
          y: Math.min(spec.trimHeight - stepH - 0.3, target.y + idx * stepH),
          h: stepH * 1.1,
          disableAutoShrink: true,
        };
      }
      const segW = Math.max(1.2, target.w / parts.length);
      return {
        ...target,
        id,
        name: chunk.slice(0, 18),
        role: "custom",
        text: chunk,
        x: Math.max(0.3, Math.min(spec.trimWidth - segW - 0.3, target.x + idx * segW)),
        w: segW * 1.08,
        disableAutoShrink: true,
      };
    });

    const idx = doc.layers.findIndex((l) => l.id === target.id);
    const nextAll = [...doc.layers];
    nextAll.splice(idx, 1, ...newLayers);
    commitDoc({ ...doc, layers: nextAll });
    setSelectedId(newLayers[0].id);
    toast.success(`Split into ${newLayers.length} independent movable text layers!`);
  };

  const copyStyleFromText = (t: CoverTextLayer) => {
    setCopiedTextStyle({
      font: t.font,
      bold: t.bold,
      italic: t.italic,
      hollow: t.hollow,
      uppercase: t.uppercase,
      color: t.color,
      fillMode: t.fillMode,
      gradientMidColor: t.gradientMidColor,
      gradientEndColor: t.gradientEndColor,
      gradientAngleDeg: t.gradientAngleDeg,
      letterSpacingEm: t.letterSpacingEm,
      wordSpacingEm: t.wordSpacingEm,
      lineHeight: t.lineHeight,
      letterScaleX: t.letterScaleX,
      letterScaleY: t.letterScaleY,
      strokeColor: t.strokeColor,
      strokeWidthPt: t.strokeWidthPt,
      outerStrokeColor: t.outerStrokeColor,
      outerStrokeWidthPt: t.outerStrokeWidthPt,
      extrudeDepthPt: t.extrudeDepthPt,
      extrudeColor: t.extrudeColor,
      extrudeAngleDeg: t.extrudeAngleDeg,
      glowColor: t.glowColor,
      glowBlurPt: t.glowBlurPt,
      textWarp: t.textWarp,
      curveStrength: t.curveStrength,
      letterPlateMode: t.letterPlateMode,
      letterPlateColor: t.letterPlateColor,
      letterPlateBorderColor: t.letterPlateBorderColor,
      decorLine: t.decorLine,
      effectPresetId: t.effectPresetId,
    });
    toast.info("Copied text style — select any other text layer and click Paste Style!");
  };

  const addTextLayer = (
    variant: "hero" | "subtitle" | "ribbon" | "tiles" | "title" | "heading" | "body" = "hero",
    dropPt?: { x: number; y: number },
  ) => {
    const anchor = defaultNewAnchor();
    ensureLiveCanvasView(anchor);
    const tw = spec.trimWidth;
    const th = spec.trimHeight;
    const id = makeLayerId("text");
    const isEs = bookCtx.lang === "es";
    const lightBg = hexLuminance(doc.background.primaryColor) > 0.58;
    const plainInk = lightBg ? "#0f172a" : "#ffffff";

    let layer: CoverTextLayer;
    if (variant === "title" || variant === "heading" || variant === "body") {
      const cfg =
        variant === "title"
          ? { name: "Title", font: "archivoBlack" as CoverFontKey, size: 46, h: 1.1, w: 0.8, y: 0.2, upper: false, text: isEs ? "Título" : "Title" }
          : variant === "heading"
            ? { name: "Heading", font: "archivoBlack" as CoverFontKey, size: 28, h: 0.75, w: 0.76, y: 0.34, upper: false, text: isEs ? "Encabezado" : "Heading" }
            : {
                name: "Body Text",
                font: "legible" as CoverFontKey,
                size: 14,
                h: 0.9,
                w: 0.72,
                y: 0.5,
                upper: false,
                text: isEs ? "Escribe aquí tu texto" : "Add a little bit of body text",
              };
      const w = tw * cfg.w;
      const pos = avoidExactOverlap(anchor, (tw - w) / 2, th * cfg.y, w, cfg.h);
      layer = {
        id,
        name: cfg.name,
        kind: "text",
        role: "custom",
        anchor,
        ...pos,
        w,
        h: cfg.h,
        rotationDeg: 0,
        opacity: 1,
        visible: true,
        locked: false,
        text: cfg.text,
        font: cfg.font,
        fontSizePt: cfg.size,
        bold: variant !== "body",
        uppercase: cfg.upper,
        align: "center",
        color: plainInk,
        fillMode: "solid",
        strokeWidthPt: 0,
        letterSpacingEm: 0,
        lineHeight: variant === "body" ? 1.3 : 1.08,
        shadow: false,
      };
    } else if (variant === "subtitle") {
      const pos = avoidExactOverlap(anchor, tw * 0.14, th * 0.36, tw * 0.72, 0.65);
      layer = {
        id,
        name: "Subheading",
        kind: "text",
        role: "custom",
        anchor,
        ...pos,
        w: tw * 0.72,
        h: 0.65,
        rotationDeg: 0,
        opacity: 1,
        visible: true,
        locked: false,
        text: isEs ? "Pasatiempos relajantes en letra grande" : "Relaxing Large-Print Puzzles",
        font: "legible",
        fontSizePt: 18,
        bold: true,
        uppercase: false,
        align: "center",
        color: hexLuminance(doc.background.primaryColor) > 0.58 ? "#1e293b" : "#fef3c7",
        strokeColor: "#090d16",
        strokeWidthPt: hexLuminance(doc.background.primaryColor) > 0.58 ? 0 : 1.5,
        letterSpacingEm: 0.01,
        lineHeight: 1.2,
        shadow: hexLuminance(doc.background.primaryColor) <= 0.58,
      };
    } else if (variant === "ribbon") {
      const pos = avoidExactOverlap(anchor, tw * 0.14, th * 0.16, tw * 0.72, 0.85);
      layer = {
        id,
        name: "Arched Banner Text",
        kind: "text",
        role: "custom",
        anchor,
        ...pos,
        w: tw * 0.72,
        h: 0.85,
        rotationDeg: 0,
        opacity: 1,
        visible: true,
        locked: false,
        text: isEs ? "EDICIÓN ESPECIAL" : "COLLECTOR'S EDITION",
        font: "editorial",
        fontSizePt: 26,
        bold: true,
        uppercase: true,
        align: "center",
        color: "#fffbeb",
        fillMode: "ivory-sheen",
        strokeColor: "#090d16",
        strokeWidthPt: 2,
        extrudeDepthPt: 3,
        extrudeColor: "#090d16",
        curveStrength: 22,
        textWarp: "arch",
        letterSpacingEm: 0.04,
        lineHeight: 1.1,
        shadow: true,
      };
    } else if (variant === "tiles") {
      const pos = avoidExactOverlap(anchor, tw * 0.1, th * 0.28, tw * 0.8, 1.05);
      layer = {
        id,
        name: "3D Tile Word",
        kind: "text",
        role: "custom",
        anchor,
        ...pos,
        w: tw * 0.8,
        h: 1.05,
        rotationDeg: 0,
        opacity: 1,
        visible: true,
        locked: false,
        text: isEs ? "JUEGO" : "PUZZLE",
        font: "poster",
        fontSizePt: 34,
        bold: true,
        uppercase: true,
        align: "center",
        color: "#0f172a",
        fillMode: "solid",
        letterSpacingEm: 0.28,
        lineHeight: 1.25,
        letterPlateMode: "scrabble-tiles",
        letterPlateColor: "#fef3c7",
        letterPlateBorderColor: "#d97706",
        disableAutoShrink: true,
        shadow: true,
      };
    } else {
      const pos = avoidExactOverlap(anchor, tw * 0.12, th * 0.24, tw * 0.76, 1.15);
      layer = {
        id,
        name: "3D Hero Heading",
        kind: "text",
        role: "custom",
        anchor,
        ...pos,
        w: tw * 0.76,
        h: 1.15,
        rotationDeg: 0,
        opacity: 1,
        visible: true,
        locked: false,
        text: isEs ? "NUEVO TÍTULO" : "NEW HEADING",
        font: "poster",
        fontSizePt: 40,
        bold: true,
        uppercase: true,
        align: "center",
        color: "#fef08a",
        fillMode: "gold-foil",
        strokeColor: "#0f172a",
        strokeWidthPt: 2.6,
        outerStrokeColor: "#fffbeb",
        outerStrokeWidthPt: 5,
        extrudeDepthPt: 5,
        extrudeColor: "#090d16",
        effectPresetId: "gold-foil-3d",
        letterSpacingEm: 0.02,
        lineHeight: 1.05,
        shadow: true,
      };
    }

    if (dropPt) {
      const rel = spreadRectToPanel(
        { x: dropPt.x - layer.w / 2, y: dropPt.y - layer.h / 2, w: layer.w, h: layer.h },
        anchor,
        spec,
      );
      layer = { ...layer, ...rel };
    }

    commitDoc({ ...doc, layers: [...doc.layers, layer] });
    setSelectedId(id);
    setActiveTool("text");
    setTextPanelMode("edit");
    setTextSubTab("edit");
    setEditingId(id);
  };

  const addOrMorphShapeLayer = (
    shapeKind: CoverShapeKind,
    label: string,
    opts?: {
      wRatio?: number;
      hRatio?: number;
      rotationDeg?: number;
      labelText?: string;
      fillColor?: string;
      strokeColor?: string;
      forceInsert?: boolean;
      dropPt?: { x: number; y: number };
    },
  ) => {
    const anchor = defaultNewAnchor();
    ensureLiveCanvasView(anchor);
    setDrawMode("none");
    const isPuz = isPuzzleVectorKind(shapeKind);
    const isLine = isLinePresetShape(shapeKind);
    const resolvedContextualLabel =
      opts?.labelText ??
      (isPuz ? deriveContextualPropLabel(shapeKind, bookCtx.lang, doc, bookCtx) : undefined);

    // If a shape of the same category is currently selected and user didn't drag/force-insert, morph it cleanly!
    if (
      !opts?.forceInsert &&
      !opts?.dropPt &&
      selectedLayer?.kind === "shape" &&
      !selectedLayer.locked &&
      isPuzzleVectorKind(selectedLayer.shape) === isPuz &&
      selectedLayer.role !== "front-frame"
    ) {
      const nextCols = isPuz ? defaultPuzzlePropColors(shapeKind) : null;
      const defCaps = defaultLineCapsForShape(shapeKind);
      setPointEditId(null);
      setSelectedPointIdx(null);
      updateLayer(selectedLayer.id, (l) =>
        l.kind === "shape"
          ? {
              ...l,
              shape: shapeKind,
              name: label,
              customPoints: undefined,
              customClosed: isLine ? false : undefined,
              customSmooth: undefined,
              lineStartCap: isLine ? defCaps.start : undefined,
              lineEndCap: isLine ? defCaps.end : undefined,
              fillOpacity: isLine ? 0 : l.fillOpacity <= 0.01 && !isLinePresetShape(l.shape) ? l.fillOpacity : 0.95,
              strokeWidthPt: isLine ? Math.max(3, l.strokeWidthPt) : l.strokeWidthPt,
              fillColor: nextCols ? nextCols.fillColor : l.fillColor,
              secondaryColor: nextCols ? nextCols.secondaryColor : l.secondaryColor,
              strokeColor: nextCols ? nextCols.strokeColor : l.strokeColor,
              labelText: resolvedContextualLabel ?? l.labelText,
            }
          : l,
      );
      toast.info(`Changed shape to "${label}"`);
      return;
    }

    const tw = spec.trimWidth;
    const th = spec.trimHeight;
    const isFrame =
      shapeKind === "double-frame" ||
      shapeKind === "deco-frame" ||
      shapeKind === "filigree-frame" ||
      shapeKind === "stitch-frame" ||
      shapeKind === "arch-frame" ||
      shapeKind === "corner-flourish-frame";
    const isSpiralStrip = shapeKind === "booster-spiral-strip";
    const w = isFrame ? tw - 0.76 : tw * (opts?.wRatio ?? (isPuz ? 0.48 : 0.4));
    const h = isFrame
      ? th - 0.76
      : isLine
        ? Math.max(0.22, th * (opts?.hRatio ?? 0.06))
        : th * (opts?.hRatio ?? (isPuz ? 0.3 : 0.24));
    const baseX = isFrame ? 0.38 : isSpiralStrip ? 0.28 : (tw - w) / 2;
    const baseY = isFrame ? 0.38 : isSpiralStrip ? (th - h) / 2 : th * (isPuz ? 0.48 : isLine ? 0.38 : 0.42);
    const pos =
      isFrame || isSpiralStrip
        ? { x: baseX, y: baseY }
        : avoidExactOverlap(anchor, baseX, baseY, w, h);

    const propColors = isPuz ? defaultPuzzlePropColors(shapeKind) : null;
    const isCustomPropPalette =
      shapeKind.startsWith("prop-") || shapeKind.startsWith("fig-") || shapeKind.startsWith("booster-");
    const defLineCaps = defaultLineCapsForShape(shapeKind);
    const id = makeLayerId(isPuz ? "puzart" : isLine ? "line" : "shape");
    let layer: CoverShapeLayer = {
      id,
      name: label,
      kind: "shape",
      role: "custom",
      anchor,
      ...pos,
      w,
      h,
      rotationDeg: opts?.rotationDeg ?? 0,
      opacity: 1,
      visible: true,
      locked: false,
      shape: shapeKind,
      fillColor:
        opts?.fillColor ??
        (propColors ? propColors.fillColor : isFrame ? "#ffffff" : doc.background.accentColor || "#f59e0b"),
      secondaryColor: propColors ? propColors.secondaryColor : "#0f172a",
      fillMode: shapeKind === "starburst-16" || shapeKind === "seal-24" ? "gold-foil" : "solid",
      fillOpacity: isFrame || isLine ? 0 : isPuz ? 1 : 0.95,
      strokeColor:
        opts?.strokeColor ??
        (isLine
          ? doc.background.accentColor || "#fde047"
          : propColors && isCustomPropPalette
            ? propColors.strokeColor
            : isPuz
              ? doc.background.accentColor || "#f59e0b"
              : isFrame
                ? doc.background.accentColor || "#fbbf24"
                : "#ffffff"),
      strokeWidthPt: isLine ? 4 : isFrame ? 2.4 : 2.2,
      strokeStyle: "solid",
      cornerRadiusIn: 0.16,
      labelText: resolvedContextualLabel,
      shadow: !isFrame && !isLine,
      shadowBlurPt: isPuz ? 8 : undefined,
      shadowOffsetYPt: isPuz ? 4 : undefined,
      allowBleed: isFrame,
      customClosed: isLine ? false : undefined,
      lineStartCap: isLine ? defLineCaps.start : undefined,
      lineEndCap: isLine ? defLineCaps.end : undefined,
    };

    if (opts?.dropPt) {
      const rel = spreadRectToPanel(
        { x: opts.dropPt.x - w / 2, y: opts.dropPt.y - h / 2, w, h },
        anchor,
        spec,
      );
      layer = { ...layer, ...rel };
    }

    commitDoc({ ...doc, layers: [...doc.layers, layer] });
    setSelectedId(id);
    setActiveTool(isVectorFigureShape(shapeKind) ? "vectors" : isPuz ? "puzzles" : "shapes");
  };

  const splitSelectedCompositeProp = (targetShape?: CoverShapeLayer) => {
    const src = targetShape ?? (selectedLayer?.kind === "shape" ? selectedLayer : undefined);
    if (!src || src.locked) return;
    const pieces = splitCompositeShapeLayer(src, spec, bookCtx.lang, doc, bookCtx);
    if (!pieces || pieces.length === 0) return;
    ensureLiveCanvasView(src.anchor === "back" ? "back" : "front");
    const idx = doc.layers.findIndex((l) => l.id === src.id);
    if (idx < 0) return;
    const nextLayers = [...doc.layers];
    nextLayers.splice(idx, 1, ...pieces);
    commitDoc({ ...doc, layers: nextLayers });
    setSelectedId(pieces[pieces.length - 1].id);
    setActiveTool("puzzles");
    toast.success(`Split "${src.name}" into ${pieces.length} independent movable props!`);
  };

  const insertEditablePropKit = (kitId: PropKitId) => {
    const anchor = defaultNewAnchor();
    ensureLiveCanvasView(anchor);
    const kitLayers = buildPropKitLayers(kitId, spec, bookCtx.tool, bookCtx.lang, anchor, doc, bookCtx);
    if (!kitLayers.length) return;
    commitDoc({ ...doc, layers: [...doc.layers, ...kitLayers] });
    setSelectedId(kitLayers[kitLayers.length - 1].id);
    setActiveTool("puzzles");
    toast.success(`Added ${kitLayers.length} separate editable props — drag or rotate any piece individually!`);
  };

  const addOrMorphBadgeLayer = (
    style: CoverBadgeStyle = "starburst",
    opts?: { forceInsert?: boolean; dropPt?: { x: number; y: number } },
  ) => {
    const anchor = defaultNewAnchor();
    ensureLiveCanvasView(anchor);

    // Fix Bug #2: If a badge is already selected and user clicks a badge style card, morph that badge instead of piling duplicates!
    if (!opts?.forceInsert && !opts?.dropPt && selectedLayer?.kind === "badge" && !selectedLayer.locked) {
      const isBanner = style === "ribbon" || style === "pill" || style === "banner" || style === "outline-pill";
      const nextW = isBanner ? Math.max(selectedLayer.w, spec.trimWidth * 0.64) : Math.min(2.0, Math.max(1.5, selectedLayer.h));
      const nextH = isBanner ? 0.5 : nextW;
      updateLayer(selectedLayer.id, (l) =>
        l.kind === "badge"
          ? {
              ...l,
              style,
              w: nextW,
              h: nextH,
              x: Math.max(0.3, Math.min(spec.trimWidth - nextW - 0.3, l.x)),
              rotationDeg: isBanner ? 0 : l.rotationDeg,
            }
          : l,
      );
      return;
    }

    const id = makeLayerId("badge");
    const isBanner = style === "ribbon" || style === "pill" || style === "banner" || style === "outline-pill";
    const w = isBanner ? spec.trimWidth * 0.66 : 1.72;
    const h = isBanner ? 0.48 : 1.72;
    const pos = avoidExactOverlap(anchor, (spec.trimWidth - w) / 2, isBanner ? spec.trimHeight * 0.8 : spec.trimHeight * 0.64, w, h);

    let layer: CoverBadgeLayer = {
      id,
      name: isBanner ? "Ribbon Banner" : "Callout Seal",
      kind: "badge",
      role: "custom",
      anchor,
      ...pos,
      w,
      h,
      rotationDeg: isBanner ? 0 : -6,
      opacity: 1,
      visible: true,
      locked: false,
      text: bookCtx.lang === "es" ? "LETRA GRANDE" : "LARGE PRINT",
      subtext: isBanner ? undefined : bookCtx.lang === "es" ? "EDICIÓN KDP" : "EASY TO READ",
      style,
      font: "poster",
      fontSizePt: 13,
      fillColor: doc.background.accentColor || "#f59e0b",
      borderColor: "#ffffff",
      textColor: "#0f172a",
      shadow: true,
    };
    if (opts?.dropPt) {
      const rel = spreadRectToPanel({ x: opts.dropPt.x - w / 2, y: opts.dropPt.y - h / 2, w, h }, anchor, spec);
      layer = { ...layer, ...rel };
    }
    commitDoc({ ...doc, layers: [...doc.layers, layer] });
    setSelectedId(id);
    setActiveTool("puzzles");
  };

  const addPuzzleCardLayer = (stacked = true, dropPt?: { x: number; y: number }) => {
    const anchor = defaultNewAnchor();
    ensureLiveCanvasView(anchor);
    const id = makeLayerId("puzzle");
    const w = Math.min(3.3, spec.trimWidth * 0.52);
    const h = Math.min(3.6, spec.trimHeight * 0.35);
    const pos = avoidExactOverlap(anchor, (spec.trimWidth - w) / 2, spec.trimHeight * 0.46, w, h);
    let layer: CoverPuzzleCardLayer = {
      id,
      name: "Interior Puzzle Page",
      kind: "puzzle-card",
      role: "custom",
      anchor,
      ...pos,
      w,
      h,
      rotationDeg: stacked ? 2 : 0,
      opacity: 1,
      visible: true,
      locked: false,
      puzzleIndex: 0,
      caption: bookCtx.lang === "es" ? "¡MUESTRA REAL!" : "LOOK INSIDE!",
      cardBgColor: "#ffffff",
      accentColor: hexLuminance(doc.background.primaryColor) > 0.58 ? doc.background.accentColor : doc.background.primaryColor,
      inkColor: "#0f172a",
      showWordList: true,
      shadow: true,
      stacked3d: stacked,
    };
    if (dropPt) {
      const rel = spreadRectToPanel({ x: dropPt.x - w / 2, y: dropPt.y - h / 2, w, h }, anchor, spec);
      layer = { ...layer, ...rel };
    }
    commitDoc({ ...doc, layers: [...doc.layers, layer] });
    setSelectedId(id);
    setActiveTool("puzzles");
  };

  const applyOrInsertMotif = (
    motif: CoverIllustrationMotif,
    colors: [string, string, string, string],
    dropPt?: { x: number; y: number },
  ) => {
    ensureLiveCanvasView();
    if (dropPt) {
      const hit = findLayerAtPoint(dropPt);
      if (hit && hit.kind === "image") {
        updateLayer(hit.id, (l) => (l.kind === "image" ? { ...l, src: "", motif, motifPalette: colors } : l));
        setSelectedId(hit.id);
        return;
      }
    } else if (selectedLayer && selectedLayer.kind === "image") {
      updateLayer(selectedLayer.id, (l) => (l.kind === "image" ? { ...l, src: "", motif, motifPalette: colors } : l));
      return;
    } else {
      const frontArt = doc.layers.find((l) => l.kind === "image" && l.role === "front-art" && l.visible);
      if (frontArt && !dropPt && viewMode !== "back") {
        updateLayer(frontArt.id, (l) => (l.kind === "image" ? { ...l, src: "", motif, motifPalette: colors } : l));
        setSelectedId(frontArt.id);
        return;
      }
    }

    const anchor = defaultNewAnchor();
    const w = Math.min(3.8, spec.trimWidth * 0.54);
    const h = Math.min(3.6, spec.trimHeight * 0.34);
    const pos = avoidExactOverlap(anchor, (spec.trimWidth - w) / 2, spec.trimHeight * 0.45, w, h);
    const id = makeLayerId("art");
    let layer: CoverImageLayer = {
      id,
      name: "Theme Artwork",
      kind: "image",
      role: "custom",
      anchor,
      ...pos,
      w,
      h,
      rotationDeg: 0,
      opacity: 1,
      visible: true,
      locked: false,
      src: "",
      motif,
      motifPalette: colors,
      mask: "arch",
      cornerRadiusIn: 0.24,
      cropScale: 1,
      cropOffsetX: 0,
      cropOffsetY: 0,
      borderColor: doc.background.accentColor || "#fbbf24",
      borderWidthPt: 3,
      shadow: true,
      filters: { brightness: 100, contrast: 100, saturation: 100, blurPx: 0 },
    };
    if (dropPt) {
      const rel = spreadRectToPanel({ x: dropPt.x - w / 2, y: dropPt.y - h / 2, w, h }, anchor, spec);
      layer = { ...layer, ...rel };
    }
    commitDoc({ ...doc, layers: [...doc.layers, layer] });
    setSelectedId(id);
  };

  const handleImageUpload = async (file: File, targetLayerId?: string, dropPt?: { x: number; y: number }) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Please choose a PNG, JPG, WebP, or SVG image.");
      return;
    }
    ensureLiveCanvasView();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Could not read image"));
      reader.readAsDataURL(file);
    });
    const imgEl = await loadCoverImageElement(dataUrl);
    const natW = imgEl?.naturalWidth || 1200;
    const natH = imgEl?.naturalHeight || 1200;

    if (targetLayerId) {
      updateLayer(targetLayerId, (l) =>
        l.kind === "image"
          ? { ...l, src: dataUrl, naturalWidth: natW, naturalHeight: natH }
          : l,
      );
      setSelectedId(targetLayerId);
      toast.success("Replaced image on cover!");
      return;
    }

    const anchor = dropPt && dropPt.x < spec.spineBox.x ? "back" : defaultNewAnchor();
    const boxW = Math.min(spec.trimWidth * 0.65, Math.max(2.2, natW / 300));
    const aspect = natH / Math.max(1, natW);
    const boxH = Math.min(spec.trimHeight * 0.46, boxW * aspect);
    const pos = avoidExactOverlap(anchor, (spec.trimWidth - boxW) / 2, (spec.trimHeight - boxH) / 2, boxW, boxH);
    const id = makeLayerId("img");
    let layer: CoverImageLayer = {
      id,
      name: file.name.replace(/\.[^.]+$/, "").slice(0, 28) || "Uploaded Image",
      kind: "image",
      role: "custom",
      anchor,
      ...pos,
      w: boxW,
      h: boxH,
      rotationDeg: 0,
      opacity: 1,
      visible: true,
      locked: false,
      src: dataUrl,
      naturalWidth: natW,
      naturalHeight: natH,
      mask: "rounded",
      cornerRadiusIn: 0.2,
      cropScale: 1,
      cropOffsetX: 0,
      cropOffsetY: 0,
      borderColor: "#ffffff",
      borderWidthPt: 2.5,
      shadow: true,
      filters: { brightness: 100, contrast: 100, saturation: 100, blurPx: 0 },
    };
    if (dropPt) {
      const rel = spreadRectToPanel(
        { x: dropPt.x - boxW / 2, y: dropPt.y - boxH / 2, w: boxW, h: boxH },
        anchor,
        spec,
      );
      layer = { ...layer, ...rel };
    }
    commitDoc({ ...doc, layers: [...doc.layers, layer] });
    setSelectedId(id);
    setActiveTool("images");
    toast.success("Added image to cover!");
  };

  const runStockPhotoSearch = useCallback(async (q: string) => {
    const clean = q.trim();
    const cacheKey = clean.toLowerCase();
    stockAbortRef.current?.abort();

    if (!clean) {
      setStockBusy(false);
      setStockResults(instantBundledPhotosForQuery(""));
      return;
    }

    // 1. Instant 0ms client cache hit if already prefetched or visited!
    const cachedHits = stockCacheRef.current.get(cacheKey);
    if (cachedHits && cachedHits.length > 0) {
      setStockBusy(false);
      setStockResults(cachedHits);
      return;
    }

    // 2. Instant 0ms local category preview so the grid updates IMMEDIATELY without stalling!
    const instantLocal = instantBundledPhotosForQuery(clean);
    if (instantLocal.length > 0) {
      setStockResults(instantLocal);
    }

    const ctrl = new AbortController();
    stockAbortRef.current = ctrl;
    setStockBusy(true);
    try {
      const res = await fetch(`/api/cover/stock-photos?q=${encodeURIComponent(clean)}`, {
        signal: ctrl.signal,
      });
      const payload = (await res.json().catch(() => ({}))) as { results?: StockPhotoCardHit[] };
      if (ctrl.signal.aborted) return;
      if (Array.isArray(payload.results) && payload.results.length > 0) {
        stockCacheRef.current.set(cacheKey, payload.results);
        setStockResults(payload.results);
      } else if (instantLocal.length === 0) {
        toast.info("No exact CC0 photo match — try a broader keyword like 'autumn', 'flowers', or 'ocean'.");
      }
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
      if (instantLocal.length === 0) {
        setStockResults(instantBundledPhotosForQuery(""));
      }
    } finally {
      if (stockAbortRef.current === ctrl) {
        setStockBusy(false);
      }
    }
  }, []);

  // Quietly warm all quick-category chips in the background when the Photos drawer opens so every click is 0ms!
  useEffect(() => {
    if (!drawerOpen || activeTool !== "images" || stockPrefetchedRef.current) return;
    stockPrefetchedRef.current = true;
    let cancelled = false;
    const warmAll = async () => {
      for (const chip of STOCK_PHOTO_QUICK_CHIPS) {
        if (cancelled) break;
        const key = chip.query.trim().toLowerCase();
        if (!key || stockCacheRef.current.has(key)) continue;
        try {
          const res = await fetch(`/api/cover/stock-photos?q=${encodeURIComponent(chip.query)}`);
          const payload = (await res.json().catch(() => ({}))) as { results?: StockPhotoCardHit[] };
          if (!cancelled && Array.isArray(payload.results) && payload.results.length > 0) {
            stockCacheRef.current.set(key, payload.results);
          }
        } catch {
          // Ignore background prefetch errors
        }
      }
    };
    void warmAll();
    return () => {
      cancelled = true;
    };
  }, [activeTool, drawerOpen]);

  const insertHdCutoutProp = async (prop: StudioHdPropItem, dropPt?: { x: number; y: number }) => {
    const anchor = dropPt && dropPt.x < spec.spineBox.x ? "back" : defaultNewAnchor();
    ensureLiveCanvasView(anchor);
    const el = await loadCoverImageElement(prop.src);
    const natW = el?.naturalWidth || prop.width;
    const natH = el?.naturalHeight || prop.height;
    const boxW = Math.min(spec.trimWidth - 0.64, spec.trimWidth * prop.wRatio);
    const boxH = Math.min(spec.trimHeight - 0.64, boxW * (natH / Math.max(1, natW)));
    const baseX = Math.max(0.32, Math.min(spec.trimWidth - boxW - 0.32, (spec.trimWidth - boxW) / 2));
    const baseY = Math.max(0.32, Math.min(spec.trimHeight - boxH - 0.32, spec.trimHeight * 0.48));
    const pos = avoidExactOverlap(anchor, baseX, baseY, boxW, boxH);
    const id = makeLayerId("hdprop");
    let layer: CoverImageLayer = {
      id,
      name: prop.label,
      kind: "image",
      role: "custom",
      anchor,
      x: Math.max(0.3, Math.min(spec.trimWidth - boxW - 0.3, pos.x)),
      y: Math.max(0.3, Math.min(spec.trimHeight - boxH - 0.3, pos.y)),
      w: Number(boxW.toFixed(3)),
      h: Number(boxH.toFixed(3)),
      rotationDeg: 0,
      opacity: 1,
      visible: true,
      locked: false,
      src: prop.src,
      naturalWidth: natW,
      naturalHeight: natH,
      mask: "rect",
      cornerRadiusIn: 0,
      cropScale: 1,
      cropOffsetX: 0,
      cropOffsetY: 0,
      borderWidthPt: 0,
      shadow: true,
      shadowBlurPt: 6,
      shadowOffsetYPt: 3,
      isCutout: true,
      filters: { brightness: 100, contrast: 100, saturation: 100, blurPx: 0 },
    };
    if (dropPt) {
      const rel = spreadRectToPanel(
        { x: dropPt.x - boxW / 2, y: dropPt.y - boxH / 2, w: boxW, h: boxH },
        anchor,
        spec,
      );
      layer = {
        ...layer,
        x: Math.max(0.3, Math.min(spec.trimWidth - boxW - 0.3, rel.x)),
        y: Math.max(0.3, Math.min(spec.trimHeight - boxH - 0.3, rel.y)),
      };
    }
    commitDoc({ ...doc, layers: [...doc.layers, layer] });
    setSelectedId(id);
    toast.success(`Added HD 3D "${prop.label}"!`);
  };

  const applyOrInsertStockPhoto = async (
    hit: { title: string; proxyUrl: string; width: number; height: number },
    mode: "layer" | "background" = "layer",
    dropPt?: { x: number; y: number },
  ) => {
    ensureLiveCanvasView();
    const el = await loadCoverImageElement(hit.proxyUrl);
    const natW = el?.naturalWidth || Math.max(1200, hit.width);
    const natH = el?.naturalHeight || Math.max(1200, hit.height);

    if (mode === "background") {
      commitDoc({
        ...doc,
        background: {
          ...doc.background,
          bgImageSrc: hit.proxyUrl,
          bgMotif: undefined,
          bgImageOpacity: doc.background.bgImageOpacity ?? 0.88,
        },
      });
      setSelectedId(null);
      setActiveTool("colors");
      setBgSubTab("photo");
      toast.success(`Set "${hit.title}" as Cover Background!`);
      return;
    }

    if (!dropPt && selectedLayer?.kind === "image" && !selectedLayer.isCutout && !selectedLayer.locked) {
      updateLayer(selectedLayer.id, (l) =>
        l.kind === "image"
          ? {
              ...l,
              name: hit.title.slice(0, 28) || l.name,
              src: hit.proxyUrl,
              naturalWidth: natW,
              naturalHeight: natH,
            }
          : l,
      );
      toast.success(`Replaced frame image with "${hit.title}"!`);
      return;
    }

    const anchor = dropPt && dropPt.x < spec.spineBox.x ? "back" : defaultNewAnchor();
    const boxW = Number((spec.trimWidth * 0.66).toFixed(3));
    const aspect = natH / Math.max(1, natW);
    const boxH = Number(Math.min(spec.trimHeight * 0.46, Math.max(2.2, boxW * aspect)).toFixed(3));
    const pos = avoidExactOverlap(anchor, (spec.trimWidth - boxW) / 2, spec.trimHeight * 0.46, boxW, boxH);
    const id = makeLayerId("photo");
    let layer: CoverImageLayer = {
      id,
      name: hit.title.slice(0, 28) || "HD Cover Photo",
      kind: "image",
      role: "custom",
      anchor,
      x: Math.max(0.32, Math.min(spec.trimWidth - boxW - 0.32, pos.x)),
      y: Math.max(0.32, Math.min(spec.trimHeight - boxH - 0.32, pos.y)),
      w: boxW,
      h: boxH,
      rotationDeg: 0,
      opacity: 1,
      visible: true,
      locked: false,
      src: hit.proxyUrl,
      naturalWidth: natW,
      naturalHeight: natH,
      mask: "rounded",
      cornerRadiusIn: 0.18,
      cropScale: 1,
      cropOffsetX: 0,
      cropOffsetY: 0,
      borderColor: "#ffffff",
      borderWidthPt: 2.5,
      shadow: true,
      filters: { brightness: 100, contrast: 100, saturation: 100, blurPx: 0 },
    };
    if (dropPt) {
      const rel = spreadRectToPanel(
        { x: dropPt.x - boxW / 2, y: dropPt.y - boxH / 2, w: boxW, h: boxH },
        anchor,
        spec,
      );
      layer = {
        ...layer,
        x: Math.max(0.32, Math.min(spec.trimWidth - boxW - 0.32, rel.x)),
        y: Math.max(0.32, Math.min(spec.trimHeight - boxH - 0.32, rel.y)),
      };
    }
    commitDoc({ ...doc, layers: [...doc.layers, layer] });
    setSelectedId(id);
    toast.success(`Added HD photo "${hit.title}"!`);
  };

  const onStageDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (viewMode === "thumbnail") return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    if (!isDropOver) setIsDropOver(true);
  };

  const onStageDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDropOver(false);
    }
  };

  const onStageDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDropOver(false);
    if (viewMode === "thumbnail") return;
    const dropPt = clientToSpreadIn(e.clientX, e.clientY) ?? undefined;

    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith("image/")) {
      const hit = dropPt ? findLayerAtPoint(dropPt) : undefined;
      const replaceId = hit && hit.kind === "image" ? hit.id : undefined;
      void handleImageUpload(file, replaceId, dropPt);
      return;
    }

    const rawAsset = e.dataTransfer.getData("application/x-booktol-asset");
    if (rawAsset) {
      try {
        const asset = JSON.parse(rawAsset) as
          | { kind: "motif"; motif: CoverIllustrationMotif; colors: [string, string, string, string] }
          | { kind: "text"; variant: "hero" | "subtitle" | "ribbon" }
          | { kind: "badge"; style: CoverBadgeStyle }
          | { kind: "puzzle"; stacked: boolean }
          | { kind: "hd-prop"; propId: string }
          | { kind: "stock-photo"; title: string; proxyUrl: string; width: number; height: number }
          | {
              kind: "shape";
              shape: CoverShapeKind;
              label: string;
              wRatio?: number;
              hRatio?: number;
              rotationDeg?: number;
              labelText?: string;
            };
        if (asset.kind === "motif") applyOrInsertMotif(asset.motif, asset.colors, dropPt);
        else if (asset.kind === "hd-prop") {
          const found = STUDIO_HD_PROPS.find((p) => p.id === asset.propId);
          if (found) void insertHdCutoutProp(found, dropPt);
        } else if (asset.kind === "stock-photo") {
          void applyOrInsertStockPhoto(asset, "layer", dropPt);
        } else if (asset.kind === "text") addTextLayer(asset.variant, dropPt);
        else if (asset.kind === "badge") addOrMorphBadgeLayer(asset.style, { forceInsert: true, dropPt });
        else if (asset.kind === "puzzle") addPuzzleCardLayer(asset.stacked, dropPt);
        else if (asset.kind === "shape") {
          addOrMorphShapeLayer(asset.shape, asset.label, {
            wRatio: asset.wRatio,
            hRatio: asset.hRatio,
            rotationDeg: asset.rotationDeg,
            labelText: asset.labelText,
            forceInsert: true,
            dropPt,
          });
        }
      } catch {
        /* ignore invalid payload */
      }
    }
  };

  const applyTitlePresetToLayer = (layerId: string, preset: TitleEffectPreset) => {
    ensureLiveCanvasView();
    updateLayer(layerId, (l) =>
      l.kind === "text"
        ? {
            ...l,
            font: preset.font ?? l.font,
            fillMode: preset.fillMode,
            color: preset.color,
            gradientEndColor: preset.gradientEndColor,
            strokeColor: preset.strokeColor,
            strokeWidthPt: preset.strokeWidthPt ?? 0,
            outerStrokeColor: preset.outerStrokeColor,
            outerStrokeWidthPt: preset.outerStrokeWidthPt ?? 0,
            extrudeDepthPt: preset.extrudeDepthPt ?? 0,
            extrudeColor: preset.extrudeColor,
            glowColor: preset.glowColor,
            glowBlurPt: preset.glowBlurPt ?? 0,
            hollow: Boolean(preset.hollow),
            italic: Boolean(preset.italic),
            shadow: preset.shadow ?? l.shadow,
            effectPresetId: preset.id,
          }
        : l,
    );
  };

  const applyColorPalette = (pal: CoverPalettePreset) => {
    ensureLiveCanvasView();
    const adapted = adaptLayersForBackdropContrast(doc.layers, pal.primary, pal.accent).map((l) => {
      if (l.kind === "image" && !l.src) {
        return { ...l, motif: pal.motif, motifPalette: pal.motifColors };
      }
      return l;
    });
    commitDoc({
      ...doc,
      background: {
        ...doc.background,
        primaryColor: pal.primary,
        secondaryColor: pal.secondary,
        accentColor: pal.accent,
        borderDecor: pal.borderDecor,
        vignetteStrength: pal.lightText ? 0.42 : 0.16,
      },
      layers: adapted,
    });
  };

  const generateAiCoverArt = async (layer?: CoverImageLayer) => {
    ensureLiveCanvasView();
    const targetImg =
      layer ??
      (selectedLayer?.kind === "image" ? selectedLayer : undefined) ??
      (doc.layers.find((l) => l.kind === "image" && l.visible) as CoverImageLayer | undefined);

    if (!targetImg) {
      applyOrInsertMotif("autumn-harvest", ["#9a3412", "#431407", "#f59e0b", "#fde68a"]);
      return;
    }

    const subject = (targetImg.aiPrompt || `${doc.copy.title} ${bookCtx.themes.slice(0, 3).join(" ")}`).trim().slice(0, 118);
    if (subject.length < 2) {
      toast.info("Type a short description of the cover picture first.");
      return;
    }
    setAiBusy(true);
    try {
      const res = await fetch("/api/ai/images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "cover",
          subject,
          audience: "adults",
          regenerate: Boolean(targetImg.src),
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as { image?: string; stub?: boolean; error?: string };
      if (!res.ok) {
        // Fallback: search real high-resolution CC0 cover photography matching the user's description!
        const fbRes = await fetch(`/api/cover/stock-photos?q=${encodeURIComponent(subject)}`);
        const fbJson = (await fbRes.json().catch(() => ({}))) as { results?: StockPhotoCardHit[] };
        const best = fbJson.results?.[0];
        if (best) {
          const el = await loadCoverImageElement(best.proxyUrl);
          updateLayer(targetImg.id, (l) =>
            l.kind === "image"
              ? {
                  ...l,
                  src: best.proxyUrl,
                  isCutout: false,
                  naturalWidth: el?.naturalWidth || Math.max(1200, best.width),
                  naturalHeight: el?.naturalHeight || Math.max(1200, best.height),
                }
              : l,
          );
          setSelectedId(targetImg.id);
          toast.success(`Applied HD photograph "${best.title}"!`);
          return;
        }
        toast.info(payload.error || "Switched built-in illustration style — you can also upload any photo.");
        return;
      }
      if (payload.image) {
        const el = await loadCoverImageElement(payload.image);
        updateLayer(targetImg.id, (l) =>
          l.kind === "image"
            ? {
                ...l,
                src: payload.image!,
                naturalWidth: el?.naturalWidth || 1024,
                naturalHeight: el?.naturalHeight || 1536,
              }
            : l,
        );
        setSelectedId(targetImg.id);
        toast.success("New AI cover illustration applied!");
      } else {
        const curIdx = MOTIF_OPTIONS.findIndex((m) => m.value === targetImg.motif);
        const nextMotif = MOTIF_OPTIONS[(curIdx + 1) % MOTIF_OPTIONS.length];
        updateLayer(targetImg.id, (l) =>
          l.kind === "image" ? { ...l, src: "", motif: nextMotif.value, motifPalette: nextMotif.colors } : l,
        );
        setSelectedId(targetImg.id);
        toast.info(`Applied "${nextMotif.label}" illustration style.`);
      }
    } catch {
      toast.info("Could not reach the illustration service — kept your current artwork.");
    } finally {
      setAiBusy(false);
    }
  };

  // Pro 6-Way Alignment Helpers (Left / Center / Right / Top / Middle / Bottom on Panel)
  const alignSelectedOnPanel = (mode: "left" | "center" | "right" | "top" | "middle" | "bottom") => {
    if (!selectedLayer || selectedLayer.locked || selectedLayer.anchor === "spine") return;
    ensureLiveCanvasView(selectedLayer.anchor === "back" ? "back" : "front");
    const panel = selectedLayer.anchor === "back" ? "back" : "front";
    const panelBox = anchorOriginBox(panel, spec);
    const safePad = 0.34;
    updateLayer(selectedLayer.id, (l) => {
      if (mode === "left") return { ...l, anchor: panel, x: safePad };
      if (mode === "right") return { ...l, anchor: panel, x: Math.max(safePad, panelBox.w - l.w - safePad) };
      if (mode === "top") return { ...l, anchor: panel, y: safePad };
      if (mode === "bottom") return { ...l, anchor: panel, y: Math.max(safePad, panelBox.h - l.h - safePad) };
      if (mode === "middle") return { ...l, anchor: panel, y: (panelBox.h - l.h) / 2 };
      return { ...l, anchor: panel, x: (panelBox.w - l.w) / 2 };
    });
  };

  const moveLayerZExtreme = (id: string, to: "front" | "back") => {
    const idx = doc.layers.findIndex((l) => l.id === id);
    if (idx < 0) return;
    const arr = [...doc.layers];
    const [picked] = arr.splice(idx, 1);
    if (to === "front") arr.push(picked);
    else arr.unshift(picked);
    commitDoc({ ...doc, layers: arr });
  };

  const applySwatchToActiveTarget = (hex: string) => {
    ensureLiveCanvasView();
    if (!selectedLayer) {
      if (doc.background.mode !== "solid") {
        const curStops = resolveGradientStops(
          doc.background.gradientStops,
          doc.background.primaryColor,
          doc.background.midColor,
          doc.background.secondaryColor || doc.background.primaryColor,
        );
        const idx = Math.max(0, Math.min(curStops.length - 1, activeGradStopIdx));
        const nextStops = curStops.map((s, i) => (i === idx ? { ...s, color: hex } : s));
        const nextPrimary = nextStops[0]?.color || hex;
        const nextSecondary = nextStops[nextStops.length - 1]?.color || doc.background.secondaryColor;
        commitDoc({
          ...doc,
          background: {
            ...doc.background,
            primaryColor: nextPrimary,
            secondaryColor: nextSecondary,
            gradientStops: nextStops,
          },
          layers: adaptLayersForBackdropContrast(doc.layers, nextPrimary, doc.background.accentColor),
        });
        return;
      }
      commitDoc({
        ...doc,
        background: { ...doc.background, primaryColor: hex },
        layers: adaptLayersForBackdropContrast(doc.layers, hex, doc.background.accentColor),
      });
      return;
    }
    if (selectedLayer.locked) return;
    updateLayer(selectedLayer.id, (l) => {
      if (l.kind === "text") {
        if (l.fillMode === "custom-gradient") {
          const curStops = resolveGradientStops(
            l.gradientStops,
            l.color,
            l.gradientMidColor,
            l.gradientEndColor || l.color,
          );
          const idx = Math.max(0, Math.min(curStops.length - 1, activeGradStopIdx));
          const nextStops = curStops.map((s, i) => (i === idx ? { ...s, color: hex } : s));
          return {
            ...l,
            color: nextStops[0]?.color || l.color,
            gradientEndColor: nextStops[nextStops.length - 1]?.color || l.gradientEndColor,
            gradientStops: nextStops,
          };
        }
        return { ...l, color: hex, fillMode: "solid" };
      }
      if (l.kind === "shape") {
        if (!isPuzzleVectorKind(l.shape) && (isOpenLineLayer(l) || l.fillOpacity <= 0.01)) {
          return { ...l, strokeColor: hex, strokeWidthPt: Math.max(2, l.strokeWidthPt) };
        }
        if (
          !isPuzzleVectorKind(l.shape) &&
          (l.fillMode === "linear" ||
            l.fillMode === "reflected" ||
            l.fillMode === "radial" ||
            l.fillMode === "diamond" ||
            l.fillMode === "conic")
        ) {
          const curStops = resolveGradientStops(
            l.gradientStops,
            l.fillColor,
            l.midColor,
            l.secondaryColor || "#0f172a",
          );
          const idx = Math.max(0, Math.min(curStops.length - 1, activeGradStopIdx));
          const nextStops = curStops.map((s, i) => (i === idx ? { ...s, color: hex } : s));
          return {
            ...l,
            fillColor: nextStops[0]?.color || l.fillColor,
            secondaryColor: nextStops[nextStops.length - 1]?.color || l.secondaryColor,
            gradientStops: nextStops,
            fillOpacity: Math.max(0.25, l.fillOpacity),
          };
        }
        return { ...l, fillColor: hex, fillOpacity: Math.max(0.25, l.fillOpacity) };
      }
      if (l.kind === "badge") {
        if (
          l.fillMode === "linear" ||
          l.fillMode === "reflected" ||
          l.fillMode === "radial" ||
          l.fillMode === "diamond" ||
          l.fillMode === "conic"
        ) {
          const curStops = resolveGradientStops(
            l.gradientStops,
            l.fillColor,
            undefined,
            l.secondaryColor || "#0f172a",
          );
          const idx = Math.max(0, Math.min(curStops.length - 1, activeGradStopIdx));
          const nextStops = curStops.map((s, i) => (i === idx ? { ...s, color: hex } : s));
          return {
            ...l,
            fillColor: nextStops[0]?.color || l.fillColor,
            secondaryColor: nextStops[nextStops.length - 1]?.color || l.secondaryColor,
            gradientStops: nextStops,
          };
        }
        return { ...l, fillColor: hex, textColor: hexLuminance(hex) < 0.5 ? "#ffffff" : "#0f172a" };
      }
      if (l.kind === "image") return { ...l, borderColor: hex, borderWidthPt: Math.max(2.5, l.borderWidthPt || 0) };
      if (l.kind === "puzzle-card") return { ...l, accentColor: hex };
      return l;
    });
  };

  const onStageContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    if (viewMode === "thumbnail") return;
    e.preventDefault();
    const pt = clientToSpreadIn(e.clientX, e.clientY);
    if (!pt) return;
    const hit = findLayerAtPoint(pt);
    if (hit) {
      setSelectedId(hit.id);
    } else {
      setSelectedId(null);
    }
    const wrapRect = stageViewportRef.current?.getBoundingClientRect();
    const relX = wrapRect ? e.clientX - wrapRect.left : 120;
    const relY = wrapRect ? e.clientY - wrapRect.top : 120;
    setContextMenu({
      x: Math.max(8, Math.min((wrapRect?.width ?? 500) - 205, relX)),
      y: Math.max(8, Math.min((wrapRect?.height ?? 420) - 240, relY)),
      layerId: hit ? hit.id : "__background__",
    });
  };

  const duplicateSelected = () => {
    if (!selectedLayer) return;
    ensureLiveCanvasView();
    const copyId = makeLayerId(selectedLayer.kind);
    commitDoc({
      ...doc,
      layers: [
        ...doc.layers,
        {
          ...selectedLayer,
          id: copyId,
          name: `${selectedLayer.name} copy`,
          role: "custom",
          x: Math.min(spec.trimWidth - selectedLayer.w - 0.25, selectedLayer.x + 0.24),
          y: Math.min(spec.trimHeight - selectedLayer.h - 0.25, selectedLayer.y + 0.24),
        },
      ],
    });
    setSelectedId(copyId);
  };

  const deleteLayerById = (id: string) => {
    const target = doc.layers.find((l) => l.id === id);
    if (!target || target.locked) return;
    commitDoc({ ...doc, layers: doc.layers.filter((l) => l.id !== id) });
    if (editingId === id) setEditingId(null);
    if (selectedId === id) setSelectedId(null);
  };

  const moveLayerZ = (id: string, dir: -1 | 1) => {
    const idx = doc.layers.findIndex((l) => l.id === id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= doc.layers.length) return;
    const arr = [...doc.layers];
    const [picked] = arr.splice(idx, 1);
    arr.splice(target, 0, picked);
    commitDoc({ ...doc, layers: arr });
  };

  const resetToCurrentDesign = () => {
    const activeSug =
      suggestions.find((s) => s.doc.presetId === (selectedPresetId ?? doc.presetId)) ?? suggestions[0];
    if (!activeSug) return;
    commitDoc(activeSug.doc);
    const mainTitle = activeSug.doc.layers.find((l) => l.role === "front-title");
    setSelectedId(mainTitle?.id ?? null);
    ensureLiveCanvasView("front");
    toast.success(`Reset cover to clean "${activeSug.name}" layout.`);
  };

  const issues = useMemo(() => {
    void fontsReadyTick;
    return validateCoverPreflight(doc, spec);
  }, [doc, fontsReadyTick, spec]);
  const errorCount = issues.filter((i) => i.severity === "error").length;
  const retailTitleIdeas = useMemo(() => buildRetailTitleSuggestions(bookCtx), [bookCtx]);

  const selectionOverlay = useMemo(() => {
    if (!selectedLayer || !selectedLayer.visible || viewMode === "thumbnail") return null;
    if (selectedLayer.anchor === "spine" && !spec.spineAllowed) return null;
    const r = layerSpreadRect(selectedLayer, spec);
    if (r.x + r.w < viewportIn.x || r.x > viewportIn.x + viewportIn.w) return null;
    return {
      leftPct: ((r.x - viewportIn.x) / viewportIn.w) * 100,
      topPct: ((r.y - viewportIn.y) / viewportIn.h) * 100,
      widthPct: (r.w / viewportIn.w) * 100,
      heightPct: (r.h / viewportIn.h) * 100,
      rotationDeg: selectedLayer.anchor === "spine" ? 0 : selectedLayer.rotationDeg,
      locked: selectedLayer.locked,
      isSpine: selectedLayer.anchor === "spine",
      nearTop: (r.y - viewportIn.y) / viewportIn.h < 0.055,
    };
  }, [selectedLayer, spec, viewMode, viewportIn]);

  const applyBackgroundPreset = (presetBg: CoverBackground, label: string) => {
    ensureLiveCanvasView();
    const nextBg: CoverBackground = {
      ...presetBg,
      spineColor: doc.background.spineColor,
      bgImageSrc: doc.background.bgImageSrc,
      bgMotif: doc.background.bgMotif,
      bgMotifPalette: doc.background.bgMotifPalette,
      bgImageOpacity: doc.background.bgImageOpacity,
      bgImageBlend: doc.background.bgImageBlend,
      bgImageBlur: doc.background.bgImageBlur,
    };
    commitDoc({
      ...doc,
      background: nextBg,
      layers: adaptLayersForBackdropContrast(doc.layers, nextBg.primaryColor, nextBg.accentColor),
    });
    toast.success(`Applied "${label}" background effect!`);
  };

  const handleBgImageUpload = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Please choose a PNG, JPG, WebP, or SVG image.");
      return;
    }
    ensureLiveCanvasView();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Could not read image"));
      reader.readAsDataURL(file);
    });
    await loadCoverImageElement(dataUrl);
    commitDoc({
      ...doc,
      background: {
        ...doc.background,
        bgImageSrc: dataUrl,
        bgMotif: undefined,
        bgImageOpacity: doc.background.bgImageOpacity ?? 0.85,
        bgImageBlend: doc.background.bgImageBlend ?? "source-over",
        bgImageScale: 1,
      },
    });
    toast.success("Applied photo as full-bleed Cover Background!");
  };

  const generateAiBackgroundArt = async () => {
    ensureLiveCanvasView();
    const subject = (
      doc.background.bgAiPrompt ||
      `${doc.copy.title} ${bookCtx.themes.slice(0, 3).join(" ")} atmospheric book cover background`
    )
      .trim()
      .slice(0, 118);
    setAiBusy(true);
    try {
      const res = await fetch("/api/ai/images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "cover",
          subject,
          audience: "adults",
          regenerate: Boolean(doc.background.bgImageSrc),
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as { image?: string; error?: string };
      if (res.ok && payload.image) {
        await loadCoverImageElement(payload.image);
        commitDoc({
          ...doc,
          background: {
            ...doc.background,
            bgImageSrc: payload.image,
            bgMotif: undefined,
            bgImageOpacity: doc.background.bgImageOpacity ?? 0.82,
          },
        });
        toast.success("Generated AI Cover Background!");
      } else {
        const curIdx = MOTIF_OPTIONS.findIndex((m) => m.value === doc.background.bgMotif);
        const nextMotif = MOTIF_OPTIONS[(curIdx + 1) % MOTIF_OPTIONS.length];
        commitDoc({
          ...doc,
          background: {
            ...doc.background,
            bgImageSrc: undefined,
            bgMotif: nextMotif.value,
            bgMotifPalette: nextMotif.colors,
            bgImageOpacity: doc.background.bgImageOpacity ?? 0.78,
          },
        });
        toast.info(`Applied "${nextMotif.label}" scenic cover background.`);
      }
    } catch {
      const nextMotif = MOTIF_OPTIONS[0];
      commitDoc({
        ...doc,
        background: {
          ...doc.background,
          bgImageSrc: undefined,
          bgMotif: nextMotif.value,
          bgMotifPalette: nextMotif.colors,
          bgImageOpacity: 0.78,
        },
      });
      toast.info(`Applied "${nextMotif.label}" scenic cover background.`);
    } finally {
      setAiBusy(false);
    }
  };

  const toggleRailTool = (tool: StudioTool) => {
    if (tool === "colors") {
      setSelectedId(null);
    }
    if (activeTool === tool && drawerOpen) {
      setDrawerOpen(false);
    } else {
      setActiveTool(tool);
      setDrawerOpen(true);
    }
  };

  const openInspectorTab = (tab: "style" | "effects" | "arrange") => {
    if (inspectorOpen && inspectorTab === tab) {
      setInspectorOpen(false);
    } else {
      setInspectorTab(tab);
      setInspectorOpen(true);
    }
  };

  const isGalleryFlyoutTool =
    activeTool === "designs" ||
    activeTool === "shapes" ||
    activeTool === "vectors" ||
    activeTool === "puzzles" ||
    activeTool === "images";

  const activeFlyoutMeta: { title: string; sub: string; icon: React.ReactNode } = (() => {
    switch (activeTool) {
      case "designs":
        return {
          title: "Cover Templates",
          sub: `${suggestions.length || 14} KDP-ready layouts`,
          icon: <BsGrid1X2 size={15} />,
        };
      case "text":
        return {
          title: "Typography Studio",
          sub: "Titles, letter spacing, 3D & tiles",
          icon: <BsType size={17} />,
        };
      case "shapes":
        return {
          title: "Shapes & Lines",
          sub: `${SHAPE_FIGURE_CATALOG.length} vectors + draw tool`,
          icon: <BsHexagon size={15} />,
        };
      case "vectors":
        return {
          title: "Vector Art & Figures",
          sub: `${VECTOR_FIGURE_CATALOG.length} categorized illustrations`,
          icon: <BsStars size={15} />,
        };
      case "puzzles":
        return {
          title: "Puzzle Props & Elements",
          sub: "Pencils, grids, 3D cutouts & seals",
          icon: <BsPuzzle size={15} />,
        };
      case "images":
        return {
          title: "HD Photos & Cutouts",
          sub: "300+ DPI CC0 photos, upload & AI",
          icon: <BsImage size={15} />,
        };
      case "colors":
        return {
          title: "Background Studio",
          sub: "Gradients, lighting FX & patterns",
          icon: <BsPalette size={15} />,
        };
      case "layers":
        return {
          title: `Layers (${doc.layers.length})`,
          sub: "Drag ⋮⋮ up or down to reorder",
          icon: <BsLayers size={15} />,
        };
    }
  })();

  return (
    <div
      className={`pg-studio-app ${isFullscreen ? "is-fullscreen" : ""}`}
      data-testid="cover-editor"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="d-none"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void handleImageUpload(f);
        }}
      />
      <input
        ref={replaceFileInputRef}
        type="file"
        accept="image/*"
        className="d-none"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void handleImageUpload(f, activeImageLayer?.id);
        }}
      />
      <input
        ref={bgFileInputRef}
        type="file"
        accept="image/*"
        className="d-none"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void handleBgImageUpload(f);
        }}
      />

      {/* =====================================================================
          1. TOP STUDIO HEADER BAR
         ===================================================================== */}
      <div className="pg-studio-topbar">
        <div className="pg-studio-views" role="group" aria-label="Cover view mode">
          {(
            [
              ["front", "Front Cover"],
              ["spread", "Full Wrap"],
              ["back", "Back Cover"],
              ["thumbnail", "3D & Amazon"],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              className={`pg-studio-view-btn ${viewMode === mode ? "active" : ""}`}
              onClick={() => {
                setViewMode(mode);
                setEditingId(null);
              }}
              data-testid={`cover-view-${mode}`}
            >
              {label}
            </button>
          ))}
        </div>

        {viewMode !== "thumbnail" && (
          <div className="pg-studio-zoom-grp d-none d-md-inline-flex">
            <button
              type="button"
              className="pg-studio-icon-btn"
              title="Zoom out (down to 25%)"
              onClick={() => setZoomFactor((z) => Math.max(0.25, Math.round((z - 0.15) * 100) / 100))}
            >
              <BsDash />
            </button>
            <button
              type="button"
              className="pg-studio-zoom-readout"
              title="Reset zoom to comfortable Fit (100%)"
              onClick={() => setZoomFactor(1)}
            >
              {zoomFactor === 1 ? "Fit" : `${Math.round(zoomFactor * 100)}%`}
            </button>
            <button
              type="button"
              className="pg-studio-icon-btn"
              title="Zoom in (up to 250%)"
              onClick={() => setZoomFactor((z) => Math.min(2.5, Math.round((z + 0.15) * 100) / 100))}
            >
              <BsPlus />
            </button>
          </div>
        )}

        <div className="d-flex align-items-center gap-2 ms-auto">
          <div className="form-check form-switch mb-0 small">
            <input
              id="kdpGuidesSwitch"
              type="checkbox"
              role="switch"
              className="form-check-input"
              checked={showGuides}
              onChange={(e) => setShowGuides(e.target.checked)}
            />
            <label htmlFor="kdpGuidesSwitch" className="form-check-label fw-semibold" style={{ fontSize: "0.76rem" }}>
              KDP Print Guides
            </label>
          </div>

          <button
            type="button"
            className="pg-studio-icon-btn"
            onClick={undo}
            disabled={!past.length}
            title="Undo (Cmd/Ctrl+Z)"
          >
            <BsArrowCounterclockwise />
          </button>
          <button
            type="button"
            className="pg-studio-icon-btn"
            onClick={redo}
            disabled={!future.length}
            title="Redo (Cmd/Ctrl+Shift+Z)"
          >
            <BsArrowClockwise />
          </button>

          {suggestions.length > 0 && (
            <button
              type="button"
              className="pg-studio-icon-btn"
              onClick={resetToCurrentDesign}
              title="Reset cover to clean template"
            >
              <BsArrowRepeat />
            </button>
          )}

          {(drawerOpen || inspectorOpen) && (
            <button
              type="button"
              className="pg-studio-fs-btn"
              onClick={() => {
                setDrawerOpen(false);
                setInspectorOpen(false);
              }}
              data-testid="cover-hide-menus-btn"
              title="Close open menus for a distraction-free canvas view (Esc)"
            >
              Hide Menus
            </button>
          )}

          <button
            type="button"
            className={`pg-studio-fs-btn ${inspectorOpen ? "is-active" : ""}`}
            onClick={() => setInspectorOpen((v) => !v)}
            data-testid="cover-inspector-toggle"
            title="Open or close the Properties panel"
          >
            <BsSliders /> Properties
          </button>

          <Link
            href="/books"
            className="pg-studio-fs-btn"
            style={{ textDecoration: "none" }}
            data-testid="cover-editor-my-books"
            title="Open My Books & Saved Sessions (/books)"
          >
            <BsBook /> My Books
          </Link>

          <button
            type="button"
            className="pg-studio-fs-btn"
            onClick={() => setIsFullscreen((v) => !v)}
            data-testid="cover-fullscreen-toggle"
            title={isFullscreen ? "Minimize editor to normal window size (Esc)" : "Maximize Cover Studio to full window"}
          >
            {isFullscreen ? (
              <>
                <BsArrowsAngleContract /> Minimize
              </>
            ) : (
              <>
                <BsArrowsAngleExpand /> Maximize
              </>
            )}
          </button>
        </div>
      </div>

      {/* =====================================================================
          2. SINGLE-ROW PRO IMAGE-EDITOR PROPERTY BAR (Grouped, Never Wraps!)
         ===================================================================== */}
      <div className="pg-studio-ctxbar">
        {viewMode === "thumbnail" ? (
          <div className="d-flex align-items-center justify-content-between w-100">
            <span className="small fw-semibold text-muted">
              <BsBook className="me-1 text-primary" /> Previewing 3D Paperback &amp; Amazon Search Listing
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm py-1"
              onClick={() => setViewMode("front")}
            >
              ← Return to Live Canvas Editor
            </button>
          </div>
        ) : !selectedLayer ? (
          <div className="pg-ctx-row" data-testid="ctxbar-background-controls">
            <span className="pg-ctx-target-chip">
              <BsPalette className="text-primary" /> Cover Backdrop
            </span>

            <label className="pg-ctx-swatch-lbl">
              Start
              <input
                type="color"
                className="form-control form-control-color form-control-sm pg-ctx-color"
                value={doc.background.primaryColor}
                onChange={(e) => {
                  const nextPrimary = e.target.value;
                  commitDoc({
                    ...doc,
                    background: { ...doc.background, primaryColor: nextPrimary },
                    layers: adaptLayersForBackdropContrast(doc.layers, nextPrimary, doc.background.accentColor),
                  });
                }}
              />
            </label>

            {doc.background.mode !== "solid" && (
              <label className="pg-ctx-swatch-lbl">
                End
                <input
                  type="color"
                  className="form-control form-control-color form-control-sm pg-ctx-color"
                  value={doc.background.secondaryColor}
                  onChange={(e) =>
                    commitDoc({ ...doc, background: { ...doc.background, secondaryColor: e.target.value } })
                  }
                />
              </label>
            )}

            <span className="pg-ctx-sep" />

            <button
              type="button"
              className={`pg-ctx-pill ${inspectorOpen && inspectorTab === "style" ? "active" : ""}`}
              onClick={() => openInspectorTab("style")}
              data-testid="ctxbar-open-style"
            >
              <BsPalette /> Color &amp; Gradient
            </button>

            <button
              type="button"
              className={`pg-ctx-pill ${inspectorOpen && inspectorTab === "effects" ? "active" : ""}`}
              onClick={() => openInspectorTab("effects")}
              data-testid="ctxbar-open-effects"
            >
              <BsStars /> Lighting &amp; Pattern
            </button>

            <button
              type="button"
              className={`pg-ctx-pill ${inspectorOpen && inspectorTab === "arrange" ? "active" : ""}`}
              onClick={() => openInspectorTab("arrange")}
              data-testid="ctxbar-open-arrange"
            >
              <BsUpload /> BG Photo &amp; AI
            </button>

            <span className="pg-ctx-sep ms-auto" />
            <button
              type="button"
              className={`pg-ctx-pill ${drawMode === "line" ? "active" : ""}`}
              onClick={() => {
                ensureLiveCanvasView();
                setPointEditId(null);
                setDrawMode((m) => (m === "line" ? "none" : "line"));
                setActiveTool("shapes");
              }}
              title="Click and drag directly on the cover to draw a line"
              data-testid="ctxbar-draw-line-btn"
            >
              ╱ Draw Line
            </button>
            <button type="button" className="pg-ctx-pill" onClick={() => addTextLayer("hero")}>
              <BsType /> + Title
            </button>
            <button type="button" className="pg-ctx-pill" onClick={() => fileInputRef.current?.click()}>
              <BsImage /> + Image
            </button>
          </div>
        ) : (
          <div className="pg-ctx-row">
            {/* Layer-type concise primary controls */}
            {selectedLayer.kind === "text" && (
              <>
                <div className="pg-ctx-font-picker-wrap">
                  <FontFamilyPicker
                    size="sm"
                    value={selectedLayer.font}
                    onChange={(fk) => patchTextSpacingAndFit(selectedLayer.id, { font: fk })}
                    sampleText={selectedLayer.text}
                    recommended={recommendedFontsForLayer(selectedLayer, bookCtx.tool)}
                    usedOnCover={usedCoverFonts}
                    testId="ctxbar-font-family-picker"
                  />
                </div>

                <div className="pg-ctx-stepper" title="Font size (or drag blue corners on canvas)">
                  <button
                    type="button"
                    onClick={() =>
                      patchTextSpacingAndFit(selectedLayer.id, { fontSizePt: Math.max(8, selectedLayer.fontSizePt - 2) })
                    }
                  >
                    <BsDash />
                  </button>
                  <input
                    type="number"
                    min={8}
                    max={140}
                    value={selectedLayer.fontSizePt}
                    onChange={(e) =>
                      patchTextSpacingAndFit(selectedLayer.id, {
                        fontSizePt: Math.max(8, Math.min(140, Number(e.target.value) || 16)),
                      })
                    }
                  />
                  <button
                    type="button"
                    onClick={() =>
                      patchTextSpacingAndFit(selectedLayer.id, { fontSizePt: Math.min(140, selectedLayer.fontSizePt + 2) })
                    }
                  >
                    <BsPlus />
                  </button>
                </div>

                <input
                  type="color"
                  title="Text color"
                  className="form-control form-control-color form-control-sm pg-ctx-color"
                  value={selectedLayer.color}
                  onChange={(e) =>
                    updateLayer(selectedLayer.id, (l) => (l.kind === "text" ? { ...l, color: e.target.value } : l))
                  }
                />

                <div className="btn-group btn-group-sm flex-shrink-0">
                  <button
                    type="button"
                    className={`btn py-0 px-2 ${selectedLayer.bold ? "btn-primary" : "btn-light"}`}
                    title="Bold"
                    onClick={() =>
                      updateLayer(selectedLayer.id, (l) => (l.kind === "text" ? { ...l, bold: !l.bold } : l))
                    }
                  >
                    <b>B</b>
                  </button>
                  <button
                    type="button"
                    className={`btn py-0 px-2 ${selectedLayer.uppercase ? "btn-primary" : "btn-light"}`}
                    title="Uppercase"
                    onClick={() =>
                      updateLayer(selectedLayer.id, (l) => (l.kind === "text" ? { ...l, uppercase: !l.uppercase } : l))
                    }
                  >
                    AA
                  </button>
                </div>

                <button
                  type="button"
                  className={`pg-ctx-pill ${editingId === selectedLayer.id ? "active" : ""}`}
                  onClick={() => setEditingId(editingId === selectedLayer.id ? null : selectedLayer.id)}
                >
                  <BsPencilSquare /> Edit
                </button>
              </>
            )}

            {selectedLayer.kind === "shape" && (
              <>
                <span className="pg-ctx-target-chip" title={selectedLayer.name}>
                  {selectedLayer.name}
                </span>
                {isSplittableCompositeShape(selectedLayer.shape) && !selectedLayer.locked && (
                  <button
                    type="button"
                    className="pg-ctx-pill active"
                    onClick={() => splitSelectedCompositeProp(selectedLayer)}
                    title="Break this grouped scene into separate movable paper sheets & pencils"
                    data-testid="ctxbar-split-composite-props"
                  >
                    ✂ Split Props
                  </button>
                )}
                {!isPuzzleVectorKind(selectedLayer.shape) ? (
                  <>
                    {!isOpenLineLayer(selectedLayer) && (
                      <>
                        <button
                          type="button"
                          className={`pg-ctx-pill ${selectedLayer.fillOpacity <= 0.01 ? "active" : ""}`}
                          onClick={() =>
                            updateLayer(selectedLayer.id, (l) => {
                              if (l.kind !== "shape") return l;
                              const removing = l.fillOpacity > 0.01;
                              return {
                                ...l,
                                fillOpacity: removing ? 0 : 0.95,
                                strokeWidthPt: removing && l.strokeWidthPt < 2 ? 4 : l.strokeWidthPt,
                              };
                            })
                          }
                          data-testid="ctxbar-shape-nofill"
                        >
                          {selectedLayer.fillOpacity <= 0.01 ? "✓ No Fill" : "No Fill"}
                        </button>
                        {selectedLayer.fillOpacity > 0.01 && (
                          <label className="pg-ctx-swatch-lbl">
                            Fill
                            <input
                              type="color"
                              className="form-control form-control-color form-control-sm pg-ctx-color"
                              value={selectedLayer.fillColor}
                              onChange={(e) =>
                                updateLayer(selectedLayer.id, (l) =>
                                  l.kind === "shape" ? { ...l, fillColor: e.target.value } : l,
                                )
                              }
                            />
                          </label>
                        )}
                      </>
                    )}

                    <label className="pg-ctx-swatch-lbl">
                      {isOpenLineLayer(selectedLayer) ? "Color" : "Stroke"}
                      <input
                        type="color"
                        className="form-control form-control-color form-control-sm pg-ctx-color"
                        value={selectedLayer.strokeColor}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, (l) =>
                            l.kind === "shape"
                              ? {
                                  ...l,
                                  strokeColor: e.target.value,
                                  strokeWidthPt: l.strokeWidthPt <= 0 ? 3 : l.strokeWidthPt,
                                }
                              : l,
                          )
                        }
                      />
                    </label>

                    <div
                      className="pg-ctx-stepper"
                      title="Line / stroke thickness (0–48 pt)"
                      data-testid="ctxbar-shape-stroke-width"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          updateLayer(selectedLayer.id, (l) =>
                            l.kind === "shape"
                              ? {
                                  ...l,
                                  strokeWidthPt: Math.max(
                                    isOpenLineLayer(l) ? 0.5 : 0,
                                    Number((l.strokeWidthPt - 1).toFixed(1)),
                                  ),
                                }
                              : l,
                          )
                        }
                      >
                        <BsDash />
                      </button>
                      <input
                        type="number"
                        min={isOpenLineLayer(selectedLayer) ? 0.5 : 0}
                        max={48}
                        step={0.5}
                        aria-label="Stroke width pt"
                        value={selectedLayer.strokeWidthPt}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, (l) =>
                            l.kind === "shape"
                              ? {
                                  ...l,
                                  strokeWidthPt: Math.max(
                                    isOpenLineLayer(l) ? 0.5 : 0,
                                    Math.min(48, Number(e.target.value) || 0),
                                  ),
                                }
                              : l,
                          )
                        }
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateLayer(selectedLayer.id, (l) =>
                            l.kind === "shape"
                              ? { ...l, strokeWidthPt: Math.min(48, Number((l.strokeWidthPt + 1).toFixed(1))) }
                              : l,
                          )
                        }
                      >
                        <BsPlus />
                      </button>
                    </div>

                    {!selectedLayer.locked && (
                      <button
                        type="button"
                        className={`pg-ctx-pill ${pointEditLayer?.id === selectedLayer.id ? "active" : ""}`}
                        onClick={() => {
                          if (pointEditLayer?.id === selectedLayer.id) {
                            setPointEditId(null);
                            setSelectedPointIdx(null);
                          } else {
                            enterShapePointEditor(selectedLayer);
                          }
                        }}
                        data-testid="ctxbar-edit-points-btn"
                      >
                        {pointEditLayer?.id === selectedLayer.id ? "✓ Done" : "⬠ Points"}
                      </button>
                    )}

                    {pointEditLayer && pointEditLayer.id === selectedLayer.id && selectedPointIdx !== null && (
                      <button
                        type="button"
                        className="pg-ctx-pill text-danger border-danger-subtle"
                        onClick={() => removeShapePointAt(pointEditLayer, selectedPointIdx)}
                        data-testid="ctxbar-delete-point-btn"
                      >
                        <BsTrash /> −Pt #{selectedPointIdx + 1}
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <label className="pg-ctx-swatch-lbl">
                      Fill
                      <input
                        type="color"
                        className="form-control form-control-color form-control-sm pg-ctx-color"
                        value={selectedLayer.fillColor}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, (l) =>
                            l.kind === "shape" ? { ...l, fillColor: e.target.value } : l,
                          )
                        }
                      />
                    </label>
                    <label className="pg-ctx-swatch-lbl">
                      Ink
                      <input
                        type="color"
                        className="form-control form-control-color form-control-sm pg-ctx-color"
                        value={selectedLayer.secondaryColor || "#0f172a"}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, (l) =>
                            l.kind === "shape" ? { ...l, secondaryColor: e.target.value } : l,
                          )
                        }
                      />
                    </label>
                    <label className="pg-ctx-swatch-lbl">
                      Accent
                      <input
                        type="color"
                        className="form-control form-control-color form-control-sm pg-ctx-color"
                        value={selectedLayer.strokeColor}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, (l) =>
                            l.kind === "shape" ? { ...l, strokeColor: e.target.value } : l,
                          )
                        }
                      />
                    </label>
                  </>
                )}

                {canLayerTakeLabel(selectedLayer) && (
                  <>
                    <input
                      type="text"
                      className="form-control form-control-sm pg-ctx-label-input"
                      aria-label="Label text"
                      placeholder="Add label (use | for 2 lines)…"
                      value={getEffectiveShapeLabel(selectedLayer)}
                      onChange={(e) =>
                        updateLayer(selectedLayer.id, (l) =>
                          l.kind === "shape" ? { ...l, labelText: e.target.value } : l,
                        )
                      }
                      data-testid="ctxbar-shape-label-input"
                    />
                    <button
                      type="button"
                      className={`pg-ctx-pill ${editingId === selectedLayer.id ? "active" : ""}`}
                      onClick={() => setEditingId(editingId === selectedLayer.id ? null : selectedLayer.id)}
                      title="Edit label directly on the cover"
                      data-testid="ctxbar-edit-label-btn"
                    >
                      <BsPencilSquare /> Edit
                    </button>
                  </>
                )}
              </>
            )}

            {selectedLayer.kind === "image" && (
              <>
                <span className="pg-ctx-target-chip">{selectedLayer.name}</span>
                <button type="button" className="pg-ctx-pill" onClick={() => replaceFileInputRef.current?.click()}>
                  <BsUpload /> Replace
                </button>
                <button
                  type="button"
                  className={`pg-ctx-pill ${selectedLayer.isCutout ? "active" : ""}`}
                  onClick={() =>
                    updateLayer(selectedLayer.id, (l) =>
                      l.kind === "image"
                        ? {
                            ...l,
                            isCutout: !l.isCutout,
                            borderWidthPt: !l.isCutout ? 0 : l.borderWidthPt || 2.5,
                          }
                        : l,
                    )
                  }
                >
                  Cutout
                </button>
                {!selectedLayer.isCutout && (
                  <select
                    aria-label="Mask shape"
                    className="form-select form-select-sm"
                    style={{ width: 136 }}
                    value={selectedLayer.mask}
                    onChange={(e) =>
                      updateLayer(selectedLayer.id, (l) =>
                        l.kind === "image"
                          ? { ...l, mask: e.target.value as CoverMaskShape, allowBleed: e.target.value === "full-bleed" }
                          : l,
                      )
                    }
                  >
                    {MASK_OPTIONS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                )}
              </>
            )}

            {selectedLayer.kind === "badge" && (
              <>
                <select
                  aria-label="Badge shape"
                  className="form-select form-select-sm"
                  style={{ width: 136 }}
                  value={selectedLayer.style}
                  onChange={(e) => addOrMorphBadgeLayer(e.target.value as CoverBadgeStyle)}
                >
                  {BADGE_STYLES.map((b) => (
                    <option key={b.value} value={b.value}>
                      {b.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  className="form-control form-control-sm pg-ctx-label-input"
                  aria-label="Badge main text"
                  placeholder="Badge text…"
                  value={selectedLayer.text}
                  onChange={(e) =>
                    updateLayer(selectedLayer.id, (l) => (l.kind === "badge" ? { ...l, text: e.target.value } : l))
                  }
                  data-testid="ctxbar-badge-text-input"
                />
                <input
                  type="text"
                  className="form-control form-control-sm pg-ctx-label-input"
                  style={{ width: "126px" }}
                  aria-label="Badge subtext"
                  placeholder="Subtext…"
                  value={selectedLayer.subtext ?? ""}
                  onChange={(e) =>
                    updateLayer(selectedLayer.id, (l) => (l.kind === "badge" ? { ...l, subtext: e.target.value } : l))
                  }
                  data-testid="ctxbar-badge-subtext-input"
                />
                <label className="pg-ctx-swatch-lbl">
                  Fill
                  <input
                    type="color"
                    className="form-control form-control-color form-control-sm pg-ctx-color"
                    value={selectedLayer.fillColor}
                    onChange={(e) =>
                      updateLayer(selectedLayer.id, (l) => (l.kind === "badge" ? { ...l, fillColor: e.target.value } : l))
                    }
                  />
                </label>
                <button
                  type="button"
                  className={`pg-ctx-pill ${editingId === selectedLayer.id ? "active" : ""}`}
                  onClick={() => setEditingId(editingId === selectedLayer.id ? null : selectedLayer.id)}
                >
                  <BsPencilSquare /> Edit
                </button>
              </>
            )}

            {selectedLayer.kind === "puzzle-card" && (
              <>
                <select
                  aria-label="Sample puzzle"
                  className="form-select form-select-sm"
                  style={{ width: 158 }}
                  value={selectedLayer.puzzleIndex}
                  onChange={(e) =>
                    updateLayer(selectedLayer.id, (l) =>
                      l.kind === "puzzle-card" ? { ...l, puzzleIndex: Number(e.target.value) } : l,
                    )
                  }
                >
                  {(bookCtx.samplePuzzles.length ? bookCtx.samplePuzzles : [{ title: "Sample 1" }]).map((sp, idx) => (
                    <option key={idx} value={idx}>
                      Puzzle #{idx + 1} · {sp.title}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  className="form-control form-control-sm pg-ctx-label-input"
                  aria-label="Sample card header label"
                  placeholder="Card header label…"
                  value={selectedLayer.caption}
                  onChange={(e) =>
                    updateLayer(selectedLayer.id, (l) =>
                      l.kind === "puzzle-card" ? { ...l, caption: e.target.value } : l,
                    )
                  }
                  data-testid="ctxbar-puzzlecard-caption-input"
                />
                <button
                  type="button"
                  className={`pg-ctx-pill ${editingId === selectedLayer.id ? "active" : ""}`}
                  onClick={() => setEditingId(editingId === selectedLayer.id ? null : selectedLayer.id)}
                >
                  <BsPencilSquare /> Edit
                </button>
                <button
                  type="button"
                  className={`pg-ctx-pill ${selectedLayer.stacked3d ? "active" : ""}`}
                  onClick={() =>
                    updateLayer(selectedLayer.id, (l) =>
                      l.kind === "puzzle-card" ? { ...l, stacked3d: !l.stacked3d } : l,
                    )
                  }
                >
                  3D Stack &amp; Lens
                </button>
              </>
            )}

            <span className="pg-ctx-sep" />

            {/* Clean On-Demand Studio Panel Triggers (Open Only What You Need!) */}
            <button
              type="button"
              className={`pg-ctx-pill ${inspectorOpen && inspectorTab === "style" ? "active" : ""}`}
              onClick={() => openInspectorTab("style")}
              data-testid="ctxbar-open-style"
            >
              <BsPalette /> Style &amp; Color
            </button>

            <button
              type="button"
              className={`pg-ctx-pill ${inspectorOpen && inspectorTab === "effects" ? "active" : ""}`}
              onClick={() => openInspectorTab("effects")}
              data-testid="ctxbar-open-effects"
            >
              <BsStars />{" "}
              {selectedLayer.kind === "text"
                ? "3D, Spacing & FX"
                : selectedLayer.kind === "image"
                  ? "Photo Filters"
                  : "Effects"}
            </button>

            <button
              type="button"
              className={`pg-ctx-pill ${inspectorOpen && inspectorTab === "arrange" ? "active" : ""}`}
              onClick={() => openInspectorTab("arrange")}
              data-testid="ctxbar-open-arrange"
            >
              <BsSliders /> Arrange
            </button>

            {/* Compact Right Quick Actions */}
            <div className="d-inline-flex align-items-center gap-1 flex-shrink-0 ms-auto">
              <button
                type="button"
                className="pg-studio-icon-btn"
                title="Center Horizontally on cover"
                onClick={() => alignSelectedOnPanel("center")}
              >
                <BsAlignCenter />
              </button>
              <button
                type="button"
                className="pg-studio-icon-btn"
                onClick={duplicateSelected}
                title="Duplicate (Cmd/Ctrl+D)"
              >
                <BsCopy />
              </button>
              <button
                type="button"
                className="pg-studio-icon-btn text-danger"
                onClick={() => deleteLayerById(selectedLayer.id)}
                title="Delete (Backspace)"
              >
                <BsTrash />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* =====================================================================
          3. SIDE-BY-SIDE 8-TAB STUDIO BODY (On-Demand Floating Flyouts!)
         ===================================================================== */}
      <div
        className={`pg-studio-body ${drawerOpen && !drawerWide ? "has-drawer-open" : ""} ${inspectorOpen ? "has-inspector-open" : ""}`}
      >
        {/* 3A. 8-Tool Left Icon Rail (Zero Label Clipping!) */}
        <nav className="pg-studio-rail" aria-label="Cover Studio tools">
          {(
            [
              ["designs", "Templates", <BsGrid1X2 key="d" size={16} />],
              ["text", "Text", <BsType key="t" size={18} />],
              ["shapes", "Shapes", <BsHexagon key="s" size={16} />],
              ["vectors", "Vectors", <BsStars key="v" size={16} />],
              ["puzzles", "Elements", <BsPuzzle key="p" size={17} />],
              ["images", "Photos", <BsImage key="i" size={16} />],
              ["colors", "Backdrop", <BsPalette key="c" size={16} />],
              ["layers", "Layers", <BsLayers key="l" size={16} />],
            ] as const
          ).map(([id, label, icon]) => (
            <button
              key={id}
              type="button"
              className={`pg-rail-btn ${activeTool === id && drawerOpen ? "active" : ""}`}
              onClick={() => toggleRailTool(id)}
              data-testid={`studio-rail-${id}`}
            >
              {icon}
              <span>{label}</span>
            </button>
          ))}
        </nav>

        {/* 3B. On-Demand Floating Studio Flyout Menu */}
        {drawerOpen && (
          <aside
            className={`pg-studio-drawer ${drawerWide && isGalleryFlyoutTool ? "is-wide" : ""}`}
            data-testid="cover-tool-drawer"
          >
            <div className="pg-flyout-header">
              <div className="pg-flyout-title-wrap">
                <span className="pg-flyout-icon-badge">{activeFlyoutMeta.icon}</span>
                <div className="min-w-0">
                  <div className="pg-flyout-title text-truncate">{activeFlyoutMeta.title}</div>
                  <div className="pg-flyout-sub text-truncate">{activeFlyoutMeta.sub}</div>
                </div>
              </div>
              <div className="pg-flyout-hdr-actions">
                {activeTool === "colors" &&
                  (doc.background.bgImageSrc ||
                    doc.background.bgMotif ||
                    (doc.background.lightEffect && doc.background.lightEffect !== "none")) && (
                    <button
                      type="button"
                      className="pg-flyout-pill-btn"
                      onClick={() =>
                        commitDoc({
                          ...doc,
                          background: {
                            ...doc.background,
                            lightEffect: "none",
                            bgImageSrc: undefined,
                            bgMotif: undefined,
                            paperGrain: 0,
                          },
                        })
                      }
                    >
                      Clear FX
                    </button>
                  )}
                {activeTool === "layers" && suggestions.length > 0 && (
                  <button type="button" className="pg-flyout-pill-btn" onClick={resetToCurrentDesign}>
                    Reset Clean
                  </button>
                )}
                {isGalleryFlyoutTool && (
                  <button
                    type="button"
                    className={`pg-flyout-pill-btn ${drawerWide ? "active" : ""}`}
                    onClick={() => setDrawerWide((w) => !w)}
                    title="Expand gallery into a spacious multi-column showcase"
                    data-testid="drawer-wide-toggle"
                  >
                    {drawerWide ? "Compact" : "⤢ Wide"}
                  </button>
                )}
                <button
                  type="button"
                  className="pg-flyout-close-btn"
                  onClick={() => setDrawerOpen(false)}
                  title="Close menu (Esc)"
                  aria-label="Close menu"
                  data-testid="drawer-close-btn"
                >
                  ×
                </button>
              </div>
            </div>

            {/* ---- 1. DESIGNS & TEMPLATES ---- */}
            {activeTool === "designs" && (
              <div className="d-grid gap-2 small">
                <div className="pg-drawer-sticky-top d-grid gap-2">
                  <div className="pg-cat-grid" role="group" aria-label="Filter cover templates">
                    {(
                      [
                        ["all", "All Templates", suggestions.length || 14],
                        ["amazon", "Amazon #1", suggestions.filter((s) => s.doc.presetId.startsWith("amazon-")).length || 6],
                        [
                          "puzzle",
                          "Puzzle & Grid",
                          suggestions.filter((s) => s.category === "puzzle-showcase" || s.category === "vector-editorial").length || 4,
                        ],
                        [
                          "illustrated",
                          "Art & Noir",
                          suggestions.filter(
                            (s) =>
                              s.category === "ai-illustrated" ||
                              s.category === "vintage-press" ||
                              s.category === "luxury-foil",
                          ).length || 4,
                        ],
                      ] as const
                    ).map(([fid, flabel, cnt]) => (
                      <button
                        key={fid}
                        type="button"
                        className={`pg-cat-btn ${designFilter === fid ? "active" : ""}`}
                        onClick={() => setDesignFilter(fid)}
                      >
                        <span className="pg-cat-btn-lbl">{flabel}</span>
                        <span className="pg-cat-btn-cnt">{cnt}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {suggestions.length > 0 && onSelectSuggestion ? (
                  <div className="pg-studio-design-grid">
                    {suggestions
                      .filter((s) => {
                        if (designFilter === "amazon") return s.doc.presetId.startsWith("amazon-");
                        if (designFilter === "puzzle") return s.category === "puzzle-showcase" || s.category === "vector-editorial";
                        if (designFilter === "illustrated") return s.category === "ai-illustrated" || s.category === "vintage-press" || s.category === "luxury-foil";
                        return true;
                      })
                      .map((s) => {
                        const isSel = (selectedPresetId ?? doc.presetId) === s.doc.presetId;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            className={`pg-studio-design-card ${isSel ? "active" : ""}`}
                            onClick={() => {
                              ensureLiveCanvasView("front");
                              setPast((p) => [...p.slice(-39), doc]);
                              setFuture([]);
                              onSelectSuggestion(s);
                              const mainTitle = s.doc.layers.find((l) => l.role === "front-title");
                              setSelectedId(mainTitle?.id ?? null);
                              if (drawerWide) setDrawerOpen(false);
                              toast.success(`Switched to "${s.name}"`);
                            }}
                            data-testid={`studio-design-${s.doc.presetId}`}
                          >
                            <div className="pg-studio-design-thumb">
                              <MiniSuggestionThumb suggestion={s} spec={spec} bookCtx={bookCtx} />
                            </div>
                            <span className="pg-studio-design-name">{s.name}</span>
                            {s.badge && <span className="pg-studio-design-badge">{s.badge}</span>}
                          </button>
                        );
                      })}
                  </div>
                ) : (
                  <div className="text-muted">Pick any style preset or customize colors and typography.</div>
                )}

                {copy && onUpdateCopy && (
                  <details className="pg-clean-disclosure">
                    <summary>✦ Bestseller Title Formulas</summary>
                    <div className="d-grid gap-2">
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        placeholder="Book title"
                        value={copy.title}
                        onChange={(e) =>
                          onUpdateCopy({
                            ...copy,
                            title: e.target.value,
                            spineTitle: copy.spineTitle === copy.title ? e.target.value : copy.spineTitle,
                          })
                        }
                      />
                      <div className="d-grid gap-1">
                        {retailTitleIdeas.map((idea) => (
                          <button
                            key={idea.id}
                            type="button"
                            className={`pg-title-idea-btn ${copy.title === idea.title ? "active" : ""}`}
                            onClick={() => {
                              ensureLiveCanvasView("front");
                              onUpdateCopy({
                                ...copy,
                                title: idea.title,
                                subtitle: idea.subtitle,
                                kicker: idea.kicker,
                                spineTitle: idea.title,
                              });
                              toast.success(`Applied "${idea.title}"`);
                            }}
                          >
                            <span className="pg-title-idea-badge">{idea.badge}</span>
                            <span className="pg-title-idea-text">{idea.title}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </details>
                )}
              </div>
            )}

            {/* ---- 2. TEXT & 3D EFFECTS (Adobe Express-Style Edit vs. Add Mode!) ---- */}
            {activeTool === "text" && (
              <div className="d-grid gap-2 small pg-ae-text-panel" data-testid="ae-text-panel">
                <div className="pg-ae-mode-bar" role="tablist" aria-label="Text studio mode">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={!showAddTextMode}
                    disabled={!activeTextLayer}
                    className={!showAddTextMode ? "active" : ""}
                    onClick={() => setTextPanelMode("edit")}
                    data-testid="ae-text-mode-edit"
                  >
                    Edit Text
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={showAddTextMode}
                    className={showAddTextMode ? "active" : ""}
                    onClick={() => setTextPanelMode("add")}
                    data-testid="ae-text-mode-add"
                  >
                    + Add Text
                  </button>
                </div>

                {showAddTextMode ? (
                  <div className="d-grid gap-2" data-testid="ae-text-add-panel">
                    <button
                      type="button"
                      className="pg-ae-add-text-btn"
                      draggable
                      onDragStart={(e) =>
                        e.dataTransfer.setData(
                          "application/x-booktol-asset",
                          JSON.stringify({ kind: "text", variant: "body" }),
                        )
                      }
                      onClick={() => addTextLayer("body")}
                      data-testid="ae-add-your-text-btn"
                    >
                      <BsType /> Add your text
                    </button>

                    <div className="pg-ae-section-title">Text styles</div>
                    <div className="pg-ae-style-list">
                      <button
                        type="button"
                        className="pg-ae-style-btn is-title"
                        onClick={() => addTextLayer("title")}
                        data-testid="ae-style-title"
                      >
                        Title
                      </button>
                      <button
                        type="button"
                        className="pg-ae-style-btn is-heading"
                        onClick={() => addTextLayer("heading")}
                        data-testid="ae-style-heading"
                      >
                        Heading
                      </button>
                      <button
                        type="button"
                        className="pg-ae-style-btn is-sub"
                        onClick={() => addTextLayer("subtitle")}
                        data-testid="ae-style-subheading"
                      >
                        Subheading
                      </button>
                      <button
                        type="button"
                        className="pg-ae-style-btn is-body"
                        onClick={() => addTextLayer("body")}
                        data-testid="ae-style-body"
                      >
                        Body
                      </button>
                    </div>

                    <div className="pg-ae-section-title">Cover word art</div>
                    <div className="pg-ae-wordart-row">
                      <button type="button" className="pg-ae-wordart is-foil" onClick={() => addTextLayer("hero")}>
                        <span>3D Gold</span>
                      </button>
                      <button
                        type="button"
                        className="pg-ae-wordart is-tiles"
                        onClick={() => addTextLayer("tiles")}
                        data-testid="add-tile-word-btn"
                      >
                        <span>TILES</span>
                      </button>
                      <button type="button" className="pg-ae-wordart is-arch" onClick={() => addTextLayer("ribbon")}>
                        <span>Arched</span>
                      </button>
                    </div>

                    <div className="pg-ae-section-title">Buttons &amp; cover badges</div>
                    <div className="pg-ae-badge-grid">
                      <button
                        type="button"
                        className="pg-ae-badge-card"
                        onClick={() => addOrMorphBadgeLayer("pill", { forceInsert: true })}
                      >
                        <span className="pg-ae-badge-pill is-indigo">LARGE PRINT</span>
                      </button>
                      <button
                        type="button"
                        className="pg-ae-badge-card"
                        onClick={() => addOrMorphBadgeLayer("starburst", { forceInsert: true })}
                      >
                        <span className="pg-ae-badge-pill is-amber">NEW 2027</span>
                      </button>
                      <button
                        type="button"
                        className="pg-ae-badge-card"
                        onClick={() => addOrMorphBadgeLayer("ribbon", { forceInsert: true })}
                      >
                        <span className="pg-ae-badge-pill is-emerald">SOLUTIONS</span>
                      </button>
                      <button
                        type="button"
                        className="pg-ae-badge-card"
                        onClick={() => addOrMorphBadgeLayer("banner", { forceInsert: true })}
                      >
                        <span className="pg-ae-badge-pill is-crimson">BONUS EDITION</span>
                      </button>
                    </div>
                  </div>
                ) : activeTextLayer ? (
                  <>
                    <div className="pg-ae-edit-head is-top">
                      <div className="pg-ae-edit-target text-truncate" title={activeTextLayer.name}>
                        {activeTextLayer.name}
                      </div>
                      <div className="d-flex gap-1 flex-shrink-0">
                        <button
                          type="button"
                          className="btn btn-outline-secondary btn-sm py-0 px-2"
                          style={{ fontSize: "0.66rem" }}
                          title="Copy font, 3D, foil & spacing style"
                          onClick={() => copyStyleFromText(activeTextLayer)}
                        >
                          Copy Style
                        </button>
                        {copiedTextStyle && (
                          <button
                            type="button"
                            className="btn btn-outline-primary btn-sm py-0 px-2"
                            style={{ fontSize: "0.66rem" }}
                            onClick={() => {
                              patchTextSpacingAndFit(activeTextLayer.id, copiedTextStyle);
                              toast.success("Pasted text style!");
                            }}
                          >
                            Paste
                          </button>
                        )}
                      </div>
                    </div>

                    <textarea
                      className="form-control form-control-sm pg-ae-text-input"
                      rows={activeTextLayer.role === "back-bullets" || activeTextLayer.role === "back-body" ? 3 : 2}
                      value={activeTextLayer.text}
                      onFocus={() => setSelectedId(activeTextLayer.id)}
                      onChange={(e) => {
                        ensureLiveCanvasView();
                        updateLayer(activeTextLayer.id, (l) =>
                          l.kind === "text" ? { ...l, text: e.target.value } : l,
                        );
                      }}
                      data-testid="ae-text-content-input"
                    />

                    <div className="pg-drawer-subtabs pg-ae-subtabs">
                      <button
                        type="button"
                        className={textSubTab === "edit" ? "active" : ""}
                        onClick={() => setTextSubTab("edit")}
                        data-testid="text-subtab-edit"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className={textSubTab === "effects" ? "active" : ""}
                        onClick={() => setTextSubTab("effects")}
                        data-testid="text-subtab-effects"
                      >
                        Effects
                      </button>
                      <button
                        type="button"
                        className={textSubTab === "spacing" ? "active" : ""}
                        onClick={() => setTextSubTab("spacing")}
                        data-testid="text-subtab-spacing"
                      >
                        Spacing
                      </button>
                      <button
                        type="button"
                        className={textSubTab === "tiles" ? "active" : ""}
                        onClick={() => setTextSubTab("tiles")}
                        data-testid="text-subtab-tiles"
                      >
                        Tiles
                      </button>
                    </div>

                    {textSubTab === "edit" && (
                      <div className="d-grid gap-2 pt-1" data-testid="text-edit-panel">
                        <div>
                          <div className="pg-ae-mini-label">Font family</div>
                          <FontFamilyPicker
                            value={activeTextLayer.font}
                            onChange={(fk) => {
                              setSelectedId(activeTextLayer.id);
                              patchTextSpacingAndFit(activeTextLayer.id, { font: fk });
                            }}
                            sampleText={activeTextLayer.text}
                            recommended={recommendedFontsForLayer(activeTextLayer, bookCtx.tool)}
                            usedOnCover={usedCoverFonts}
                            testId="ae-font-family-picker"
                          />
                        </div>

                        <div className="d-flex gap-2 align-items-center">
                          <div className="pg-ae-weight-seg" role="group" aria-label="Font weight" data-testid="ae-font-weight-toggle">
                            <button
                              type="button"
                              className={!activeTextLayer.bold ? "active" : ""}
                              onClick={() =>
                                updateLayer(activeTextLayer.id, (l) => (l.kind === "text" ? { ...l, bold: false } : l))
                              }
                            >
                              Regular
                            </button>
                            <button
                              type="button"
                              className={activeTextLayer.bold ? "active" : ""}
                              onClick={() =>
                                updateLayer(activeTextLayer.id, (l) => (l.kind === "text" ? { ...l, bold: true } : l))
                              }
                            >
                              Bold
                            </button>
                          </div>
                          <div className="pg-ae-size-stepper" title="Font size (pt)">
                            <button
                              type="button"
                              aria-label="Decrease font size"
                              onClick={() =>
                                patchTextSpacingAndFit(activeTextLayer.id, {
                                  fontSizePt: Math.max(6, activeTextLayer.fontSizePt - 1),
                                  disableAutoShrink: true,
                                })
                              }
                            >
                              <BsDash />
                            </button>
                            <input
                              type="number"
                              min={6}
                              max={160}
                              value={activeTextLayer.fontSizePt}
                              onChange={(e) =>
                                patchTextSpacingAndFit(activeTextLayer.id, {
                                  fontSizePt: Math.max(6, Math.min(160, Number(e.target.value) || 12)),
                                  disableAutoShrink: true,
                                })
                              }
                              aria-label="Font size"
                              data-testid="ae-font-size-input"
                            />
                            <button
                              type="button"
                              aria-label="Increase font size"
                              onClick={() =>
                                patchTextSpacingAndFit(activeTextLayer.id, {
                                  fontSizePt: Math.min(160, activeTextLayer.fontSizePt + 1),
                                  disableAutoShrink: true,
                                })
                              }
                            >
                              <BsPlus />
                            </button>
                          </div>
                        </div>

                        <div className="pg-ae-format-row" role="toolbar" aria-label="Text formatting">
                          <button
                            type="button"
                            className={activeTextLayer.bold ? "active" : ""}
                            title="Bold"
                            onClick={() =>
                              updateLayer(activeTextLayer.id, (l) => (l.kind === "text" ? { ...l, bold: !l.bold } : l))
                            }
                          >
                            <b>B</b>
                          </button>
                          <button
                            type="button"
                            className={activeTextLayer.italic ? "active" : ""}
                            title="Italic"
                            onClick={() =>
                              updateLayer(activeTextLayer.id, (l) =>
                                l.kind === "text" ? { ...l, italic: !l.italic } : l,
                              )
                            }
                          >
                            <i style={{ fontFamily: "Georgia, serif" }}>I</i>
                          </button>
                          <button
                            type="button"
                            className={activeTextLayer.decorLine === "underline" ? "active" : ""}
                            title="Underline"
                            onClick={() =>
                              updateLayer(activeTextLayer.id, (l) =>
                                l.kind === "text"
                                  ? { ...l, decorLine: l.decorLine === "underline" ? "none" : "underline" }
                                  : l,
                              )
                            }
                          >
                            <u>U</u>
                          </button>
                          <button
                            type="button"
                            className={activeTextLayer.uppercase ? "active" : ""}
                            title="All caps"
                            onClick={() =>
                              updateLayer(activeTextLayer.id, (l) =>
                                l.kind === "text" ? { ...l, uppercase: !l.uppercase } : l,
                              )
                            }
                          >
                            AA
                          </button>
                          <span className="pg-ae-format-sep" />
                          {(["left", "center", "right"] as const).map((al) => (
                            <button
                              key={al}
                              type="button"
                              className={activeTextLayer.align === al ? "active" : ""}
                              title={`Align ${al}`}
                              onClick={() =>
                                updateLayer(activeTextLayer.id, (l) => (l.kind === "text" ? { ...l, align: al } : l))
                              }
                            >
                              {al === "left" ? <BsAlignStart /> : al === "center" ? <BsAlignCenter /> : <BsAlignEnd />}
                            </button>
                          ))}
                        </div>

                        <div>
                          <div className="pg-ae-mini-label">Recommended fonts</div>
                          <div className="pg-ae-reco-grid">
                            {recommendedFontsForLayer(activeTextLayer, bookCtx.tool)
                              .slice(0, 3)
                              .map((fk) => {
                                const fSpec = getCoverFontSpec(fk);
                                return (
                                  <button
                                    key={fk}
                                    type="button"
                                    className={`pg-ae-reco-card ${activeTextLayer.font === fk ? "active" : ""}`}
                                    onClick={() => {
                                      setSelectedId(activeTextLayer.id);
                                      patchTextSpacingAndFit(activeTextLayer.id, { font: fk });
                                    }}
                                    title={fSpec.label}
                                    data-testid={`ae-reco-font-${fk}`}
                                  >
                                    <span style={{ fontFamily: fSpec.css }}>Title</span>
                                    <small>{fSpec.familyName}</small>
                                  </button>
                                );
                              })}
                          </div>
                        </div>

                        <div>
                          <div className="pg-ae-mini-label">Text size preset</div>
                          <div className="pg-ae-style-chips" role="group" aria-label="Text style presets" data-testid="ae-text-style-chips">
                            {(
                              [
                                { id: "title", label: "Title", patch: { fontSizePt: 46, bold: true, lineHeight: 1.08 } },
                                { id: "heading", label: "Heading", patch: { fontSizePt: 28, bold: true, lineHeight: 1.1 } },
                                { id: "sub", label: "Sub", patch: { fontSizePt: 18, bold: true, lineHeight: 1.2 } },
                                { id: "body", label: "Body", patch: { fontSizePt: 13, bold: false, lineHeight: 1.3 } },
                              ] as const
                            ).map((st) => (
                              <button
                                key={st.id}
                                type="button"
                                onClick={() => patchTextSpacingAndFit(activeTextLayer.id, st.patch)}
                              >
                                {st.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <div className="pg-ae-mini-label">Text layout</div>
                          <div className="pg-ae-layout-row">
                            {(
                              [
                                { id: "none", label: "Default", sample: "Abcd" },
                                { id: "arch", label: "Arch", sample: "⌒" },
                                { id: "wave", label: "Wave", sample: "∿" },
                              ] as const
                            ).map((ly) => {
                              const isAct = activeTextWarp === ly.id;
                              return (
                                <button
                                  key={ly.id}
                                  type="button"
                                  className={`pg-ae-layout-card ${isAct ? "active" : ""}`}
                                  onClick={() =>
                                    patchTextSpacingAndFit(activeTextLayer.id, {
                                      textWarp: ly.id,
                                      curveStrength:
                                        ly.id === "none"
                                          ? 0
                                          : Math.abs(activeTextLayer.curveStrength ?? 0) < 12
                                            ? 28
                                            : activeTextLayer.curveStrength,
                                    })
                                  }
                                >
                                  <span className="pg-ae-layout-glyph">{ly.sample}</span>
                                  <small>{ly.label}</small>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div>
                          <div className="pg-ae-mini-label">Color</div>
                          <div className="d-flex align-items-center gap-2 flex-wrap">
                            <input
                              type="color"
                              className="pg-ae-color-well"
                              value={activeTextLayer.color?.startsWith("#") ? activeTextLayer.color : "#000000"}
                              onChange={(e) =>
                                updateLayer(activeTextLayer.id, (l) =>
                                  l.kind === "text" ? { ...l, color: e.target.value, fillMode: "solid" } : l,
                                )
                              }
                              aria-label="Text color"
                              data-testid="ae-text-color"
                            />
                            {QUICK_KDP_SWATCHES.slice(0, 10).map((hex) => (
                              <button
                                key={hex}
                                type="button"
                                className="pg-ae-swatch"
                                style={{ background: hex }}
                                title={hex}
                                onClick={() =>
                                  updateLayer(activeTextLayer.id, (l) =>
                                    l.kind === "text" ? { ...l, color: hex, fillMode: "solid" } : l,
                                  )
                                }
                              />
                            ))}
                          </div>
                        </div>

                        <div>
                          <div className="d-flex justify-content-between pg-ae-mini-label">
                            <span>Opacity</span>
                            <span>{Math.round((activeTextLayer.opacity ?? 1) * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            className="form-range"
                            min={0.05}
                            max={1}
                            step={0.05}
                            value={activeTextLayer.opacity ?? 1}
                            onChange={(e) =>
                              updateLayer(activeTextLayer.id, (l) => ({ ...l, opacity: Number(e.target.value) }))
                            }
                          />
                        </div>
                      </div>
                    )}

                    {textSubTab === "spacing" && (
                      <div className="d-grid gap-2 pt-1" data-testid="text-spacing-panel">
                        {/* 1. HORIZONTAL LETTER SEPARATION */}
                        <div className="p-2 rounded border bg-light">
                          <div className="d-flex justify-content-between align-items-center mb-1">
                            <label className="fw-bold mb-0" style={{ fontSize: "0.74rem" }}>
                              ↔ Horizontal Letter Space
                            </label>
                            <span className="badge bg-white text-dark border">
                              {Math.round((activeTextLayer.letterSpacingEm || 0) * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            className="form-range"
                            min={-0.12}
                            max={0.85}
                            step={0.01}
                            value={activeTextLayer.letterSpacingEm || 0}
                            onChange={(e) => {
                              setSelectedId(activeTextLayer.id);
                              patchTextSpacingAndFit(activeTextLayer.id, {
                                letterSpacingEm: Number(e.target.value),
                              });
                            }}
                            data-testid="slider-letter-spacing-h"
                          />

                          <div className="d-flex justify-content-between align-items-center mt-1">
                            <label className="fw-bold mb-0" style={{ fontSize: "0.74rem" }}>
                              ↕ Vertical Line / Stack Space
                            </label>
                            <span className="badge bg-white text-dark border">
                              {(activeTextLayer.lineHeight || 1.1).toFixed(2)}×
                            </span>
                          </div>
                          <input
                            type="range"
                            className="form-range"
                            min={0.7}
                            max={2.6}
                            step={0.03}
                            value={activeTextLayer.lineHeight || 1.1}
                            onChange={(e) => {
                              setSelectedId(activeTextLayer.id);
                              patchTextSpacingAndFit(activeTextLayer.id, {
                                lineHeight: Number(e.target.value),
                              });
                            }}
                            data-testid="slider-line-spacing-v"
                          />

                          <div className="d-flex justify-content-between align-items-center mt-1">
                            <label className="fw-semibold mb-0" style={{ fontSize: "0.72rem" }}>
                              Word Gap (Between Words)
                            </label>
                            <span className="text-muted" style={{ fontSize: "0.72rem" }}>
                              {Math.round((activeTextLayer.wordSpacingEm || 0) * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            className="form-range"
                            min={-0.15}
                            max={1.0}
                            step={0.02}
                            value={activeTextLayer.wordSpacingEm || 0}
                            onChange={(e) => {
                              setSelectedId(activeTextLayer.id);
                              patchTextSpacingAndFit(activeTextLayer.id, {
                                wordSpacingEm: Number(e.target.value),
                              });
                            }}
                            data-testid="slider-word-spacing"
                          />
                        </div>

                        {/* 2. DIRECTION: HORIZONTAL VS VERTICAL STACKED LETTERS + SPLIT WORDS */}
                        <div className="d-flex gap-1">
                          <button
                            type="button"
                            className={`btn btn-sm flex-grow-1 py-1 ${!activeTextLayer.verticalStack ? "btn-primary" : "btn-light border"}`}
                            onClick={() => patchTextSpacingAndFit(activeTextLayer.id, { verticalStack: false })}
                          >
                            ↔ Horizontal
                          </button>
                          <button
                            type="button"
                            className={`btn btn-sm flex-grow-1 py-1 ${activeTextLayer.verticalStack ? "btn-primary" : "btn-light border"}`}
                            onClick={() => patchTextSpacingAndFit(activeTextLayer.id, { verticalStack: true })}
                            data-testid="btn-vertical-stack-letters"
                          >
                            ↕ Stack Letters
                          </button>
                        </div>

                        <button
                          type="button"
                          className="btn btn-outline-primary btn-sm py-1 text-truncate"
                          onClick={() => splitSelectedTextIntoLayers(activeTextLayer)}
                          data-testid="btn-split-text-layers"
                        >
                          ✂ Split Words / Lines into Layers
                        </button>

                        {/* 3. LETTER WIDTH & HEIGHT STRETCH */}
                        <div className="row g-2">
                          <div className="col-6">
                            <div className="d-flex justify-content-between" style={{ fontSize: "0.71rem" }}>
                              <span className="fw-semibold">Width Stretch</span>
                              <span>{Math.round((activeTextLayer.letterScaleX ?? 1) * 100)}%</span>
                            </div>
                            <input
                              type="range"
                              className="form-range"
                              min={0.6}
                              max={1.6}
                              step={0.05}
                              value={activeTextLayer.letterScaleX ?? 1}
                              onChange={(e) =>
                                patchTextSpacingAndFit(activeTextLayer.id, {
                                  letterScaleX: Number(e.target.value),
                                })
                              }
                            />
                          </div>
                          <div className="col-6">
                            <div className="d-flex justify-content-between" style={{ fontSize: "0.71rem" }}>
                              <span className="fw-semibold">Height Stretch</span>
                              <span>{Math.round((activeTextLayer.letterScaleY ?? 1) * 100)}%</span>
                            </div>
                            <input
                              type="range"
                              className="form-range"
                              min={0.6}
                              max={1.6}
                              step={0.05}
                              value={activeTextLayer.letterScaleY ?? 1}
                              onChange={(e) =>
                                patchTextSpacingAndFit(activeTextLayer.id, {
                                  letterScaleY: Number(e.target.value),
                                })
                              }
                            />
                          </div>
                        </div>

                        {/* 4. TEXT WARP & PATH */}
                        <div className="border-top pt-2">
                          <div className="d-flex justify-content-between align-items-center mb-1">
                            <label className="fw-semibold mb-0">Text Warp / Path</label>
                            <select
                              className="form-select form-select-sm"
                              style={{ width: 138 }}
                              value={
                                activeTextLayer.textWarp ??
                                (Math.abs(activeTextLayer.curveStrength ?? 0) >= 4 ? "arch" : "none")
                              }
                              onChange={(e) => {
                                const wMode = e.target.value as CoverTextWarp;
                                patchTextSpacingAndFit(activeTextLayer.id, {
                                  textWarp: wMode,
                                  curveStrength:
                                    wMode === "none"
                                      ? 0
                                      : Math.abs(activeTextLayer.curveStrength ?? 0) < 10
                                        ? 32
                                        : activeTextLayer.curveStrength,
                                });
                              }}
                              data-testid="select-text-warp"
                            >
                              {TEXT_WARP_OPTIONS.map((wOpt) => (
                                <option key={wOpt.value} value={wOpt.value}>
                                  {wOpt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          {(activeTextLayer.textWarp ?? (Math.abs(activeTextLayer.curveStrength ?? 0) >= 4 ? "arch" : "none")) !== "none" && (
                            <>
                              <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                                <span>Warp Bend / Bounce</span>
                                <span>{activeTextLayer.curveStrength ?? 0}</span>
                              </div>
                              <input
                                type="range"
                                className="form-range"
                                min={-90}
                                max={90}
                                value={activeTextLayer.curveStrength ?? 0}
                                onChange={(e) =>
                                  patchTextSpacingAndFit(activeTextLayer.id, {
                                    curveStrength: Number(e.target.value),
                                  })
                                }
                              />
                            </>
                          )}
                        </div>

                        {/* 5. ALIGNMENT & CASE */}
                        <div className="pg-insp-btn-strip">
                          <button
                            type="button"
                            className={activeTextLayer.uppercase ? "active" : ""}
                            onClick={() => updateLayer(activeTextLayer.id, (l) => (l.kind === "text" ? { ...l, uppercase: true } : l))}
                          >
                            UPPER
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateLayer(activeTextLayer.id, (l) =>
                                l.kind === "text" ? { ...l, uppercase: false, text: toTitleCaseWords(l.text) } : l,
                              )
                            }
                          >
                            Title
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateLayer(activeTextLayer.id, (l) =>
                                l.kind === "text" ? { ...l, uppercase: false, text: l.text.toLowerCase() } : l,
                              )
                            }
                          >
                            lower
                          </button>
                          {(["left", "center", "right"] as const).map((al) => (
                            <button
                              key={al}
                              type="button"
                              className={activeTextLayer.align === al ? "active" : ""}
                              onClick={() =>
                                updateLayer(activeTextLayer.id, (l) =>
                                  l.kind === "text" ? { ...l, align: al } : l,
                                )
                              }
                            >
                              {al[0].toUpperCase()}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {textSubTab === "effects" && (
                      <>
                        <div>
                          <label className="form-label fw-semibold mb-1 d-flex align-items-center gap-1">
                            <BsStars className="text-primary" /> 1-Click Bestseller Title Effects
                          </label>
                          <div className="pg-effect-preset-grid" data-testid="title-effect-presets">
                            {TITLE_EFFECT_PRESETS.map((preset: TitleEffectPreset) => (
                              <button
                                key={preset.id}
                                type="button"
                                className={`pg-effect-chip ${activeTextLayer.effectPresetId === preset.id ? "active" : ""}`}
                                onClick={() => {
                                  setSelectedId(activeTextLayer.id);
                                  applyTitlePresetToLayer(activeTextLayer.id, preset);
                                }}
                                data-testid={`title-preset-${preset.id}`}
                              >
                                <span
                                  className="pg-effect-swatch"
                                  style={{
                                    background: preset.swatchBg,
                                    color: preset.swatchText,
                                    textShadow: preset.extrudeDepthPt ? "1.5px 1.5px 0 rgba(0,0,0,0.85)" : undefined,
                                  }}
                                >
                                  Aa
                                </span>
                                <span className="text-truncate">{preset.name}</span>
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="border-top pt-2 d-grid gap-2">
                          <div>
                            <div className="d-flex justify-content-between align-items-center">
                              <label className="fw-semibold mb-0">
                                3D Block Depth ({activeTextLayer.extrudeDepthPt ?? 0} pt)
                              </label>
                              <input
                                type="color"
                                className="form-control form-control-color form-control-sm pg-ctx-color"
                                value={activeTextLayer.extrudeColor || "#090d16"}
                                onChange={(e) =>
                                  updateLayer(activeTextLayer.id, (l) =>
                                    l.kind === "text" ? { ...l, extrudeColor: e.target.value } : l,
                                  )
                                }
                              />
                            </div>
                            <input
                              type="range"
                              className="form-range"
                              min={0}
                              max={14}
                              step={0.5}
                              value={activeTextLayer.extrudeDepthPt ?? 0}
                              onChange={(e) =>
                                updateLayer(activeTextLayer.id, (l) =>
                                  l.kind === "text" ? { ...l, extrudeDepthPt: Number(e.target.value) } : l,
                                )
                              }
                            />
                          </div>

                          <div>
                            <div className="d-flex justify-content-between align-items-center">
                              <label className="fw-semibold mb-0">
                                Sticker Halo ({activeTextLayer.outerStrokeWidthPt ?? 0} pt)
                              </label>
                              <input
                                type="color"
                                className="form-control form-control-color form-control-sm pg-ctx-color"
                                value={activeTextLayer.outerStrokeColor || "#f59e0b"}
                                onChange={(e) =>
                                  updateLayer(activeTextLayer.id, (l) =>
                                    l.kind === "text" ? { ...l, outerStrokeColor: e.target.value } : l,
                                  )
                                }
                              />
                            </div>
                            <input
                              type="range"
                              className="form-range"
                              min={0}
                              max={12}
                              step={0.5}
                              value={activeTextLayer.outerStrokeWidthPt ?? 0}
                              onChange={(e) =>
                                updateLayer(activeTextLayer.id, (l) =>
                                  l.kind === "text" ? { ...l, outerStrokeWidthPt: Number(e.target.value) } : l,
                                )
                              }
                            />
                          </div>

                          <div>
                            <div className="d-flex justify-content-between align-items-center">
                              <label className="fw-semibold mb-0">
                                Inner Outline ({activeTextLayer.strokeWidthPt ?? 0} pt)
                              </label>
                              <input
                                type="color"
                                className="form-control form-control-color form-control-sm pg-ctx-color"
                                value={activeTextLayer.strokeColor || "#090d16"}
                                onChange={(e) =>
                                  updateLayer(activeTextLayer.id, (l) =>
                                    l.kind === "text" ? { ...l, strokeColor: e.target.value } : l,
                                  )
                                }
                              />
                            </div>
                            <input
                              type="range"
                              className="form-range"
                              min={0}
                              max={8}
                              step={0.5}
                              value={activeTextLayer.strokeWidthPt ?? 0}
                              onChange={(e) =>
                                updateLayer(activeTextLayer.id, (l) =>
                                  l.kind === "text" ? { ...l, strokeWidthPt: Number(e.target.value) } : l,
                                )
                              }
                            />
                          </div>

                          <div>
                            <div className="d-flex justify-content-between align-items-center">
                              <label className="fw-semibold mb-0">
                                Luminous Glow ({activeTextLayer.glowBlurPt ?? 0} pt)
                              </label>
                              <input
                                type="color"
                                className="form-control form-control-color form-control-sm pg-ctx-color"
                                value={activeTextLayer.glowColor?.startsWith("#") ? activeTextLayer.glowColor : "#fbbf24"}
                                onChange={(e) =>
                                  updateLayer(activeTextLayer.id, (l) =>
                                    l.kind === "text" ? { ...l, glowColor: e.target.value } : l,
                                  )
                                }
                              />
                            </div>
                            <input
                              type="range"
                              className="form-range"
                              min={0}
                              max={24}
                              step={1}
                              value={activeTextLayer.glowBlurPt ?? 0}
                              onChange={(e) =>
                                updateLayer(activeTextLayer.id, (l) =>
                                  l.kind === "text"
                                    ? { ...l, glowBlurPt: Number(e.target.value), glowColor: l.glowColor || "#fbbf24" }
                                    : l,
                                )
                              }
                            />
                          </div>
                        </div>
                      </>
                    )}

                    {textSubTab === "tiles" && (
                      <div className="d-grid gap-2 pt-1" data-testid="text-tiles-panel">
                        <div className="p-2 rounded border bg-light d-grid gap-2">
                          <label className="fw-bold mb-0">Per-Letter Puzzle Tiles</label>
                          <select
                            className="form-select form-select-sm"
                            value={activeTextLayer.letterPlateMode ?? "none"}
                            onChange={(e) => {
                              const mode = e.target.value as CoverLetterPlateMode;
                              patchTextSpacingAndFit(activeTextLayer.id, {
                                letterPlateMode: mode,
                                letterSpacingEm:
                                  mode !== "none"
                                    ? Math.max(activeTextLayer.letterSpacingEm || 0, 0.26)
                                    : activeTextLayer.letterSpacingEm,
                                color: mode === "scrabble-tiles" || mode === "crossword-squares" ? "#0f172a" : activeTextLayer.color,
                                fillMode: mode !== "none" ? "solid" : activeTextLayer.fillMode,
                              });
                            }}
                            data-testid="select-letter-plate-mode"
                          >
                            {LETTER_PLATE_OPTIONS.map((lp) => (
                              <option key={lp.value} value={lp.value}>
                                {lp.label}
                              </option>
                            ))}
                          </select>

                          {activeTextLayer.letterPlateMode && activeTextLayer.letterPlateMode !== "none" && (
                            <div className="d-flex gap-3 align-items-center">
                              <label className="pg-ctx-swatch-lbl">
                                Tile Fill
                                <input
                                  type="color"
                                  className="form-control form-control-color form-control-sm pg-ctx-color"
                                  value={
                                    activeTextLayer.letterPlateColor ||
                                    (activeTextLayer.letterPlateMode === "scrabble-tiles" ? "#fef3c7" : "#ffffff")
                                  }
                                  onChange={(e) =>
                                    updateLayer(activeTextLayer.id, (l) =>
                                      l.kind === "text" ? { ...l, letterPlateColor: e.target.value } : l,
                                    )
                                  }
                                />
                              </label>
                              <label className="pg-ctx-swatch-lbl">
                                Border
                                <input
                                  type="color"
                                  className="form-control form-control-color form-control-sm pg-ctx-color"
                                  value={
                                    activeTextLayer.letterPlateBorderColor ||
                                    (activeTextLayer.letterPlateMode === "scrabble-tiles" ? "#d97706" : "#0f172a")
                                  }
                                  onChange={(e) =>
                                    updateLayer(activeTextLayer.id, (l) =>
                                      l.kind === "text" ? { ...l, letterPlateBorderColor: e.target.value } : l,
                                    )
                                  }
                                />
                              </label>
                            </div>
                          )}
                        </div>

                        <div className="p-2 rounded border bg-light d-grid gap-2">
                          <label className="fw-bold mb-0">Underline &amp; Editorial Bars</label>
                          <select
                            className="form-select form-select-sm"
                            value={activeTextLayer.decorLine ?? "none"}
                            onChange={(e) =>
                              updateLayer(activeTextLayer.id, (l) =>
                                l.kind === "text" ? { ...l, decorLine: e.target.value as CoverTextDecorLine } : l,
                              )
                            }
                            data-testid="select-decor-line"
                          >
                            {TEXT_DECOR_LINES.map((dl) => (
                              <option key={dl.value} value={dl.value}>
                                {dl.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="p-2 rounded border bg-light d-grid gap-2">
                          <div className="d-flex justify-content-between align-items-center">
                            <div className="form-check mb-0">
                              <input
                                id="txtPillPlateChk"
                                type="checkbox"
                                className="form-check-input"
                                checked={Boolean(activeTextLayer.plateColor)}
                                onChange={(e) =>
                                  updateLayer(activeTextLayer.id, (l) =>
                                    l.kind === "text"
                                      ? {
                                          ...l,
                                          plateColor: e.target.checked ? doc.background.accentColor || "#1e1b4b" : undefined,
                                        }
                                      : l,
                                  )
                                }
                              />
                              <label htmlFor="txtPillPlateChk" className="form-check-label fw-bold">
                                Backing Ribbon / Box
                              </label>
                            </div>
                            {activeTextLayer.plateColor && (
                              <div className="d-flex gap-1">
                                <input
                                  type="color"
                                  title="Plate fill"
                                  className="form-control form-control-color form-control-sm pg-ctx-color"
                                  value={activeTextLayer.plateColor}
                                  onChange={(e) =>
                                    updateLayer(activeTextLayer.id, (l) =>
                                      l.kind === "text" ? { ...l, plateColor: e.target.value } : l,
                                    )
                                  }
                                />
                                <input
                                  type="color"
                                  title="Plate border"
                                  className="form-control form-control-color form-control-sm pg-ctx-color"
                                  value={activeTextLayer.plateBorderColor || "#fde047"}
                                  onChange={(e) =>
                                    updateLayer(activeTextLayer.id, (l) =>
                                      l.kind === "text" ? { ...l, plateBorderColor: e.target.value } : l,
                                    )
                                  }
                                />
                              </div>
                            )}
                          </div>

                          {activeTextLayer.plateColor && (
                            <>
                              <select
                                className="form-select form-select-sm"
                                value={activeTextLayer.plateShape ?? "rounded"}
                                onChange={(e) =>
                                  updateLayer(activeTextLayer.id, (l) =>
                                    l.kind === "text" ? { ...l, plateShape: e.target.value as CoverTextPlateShape } : l,
                                  )
                                }
                              >
                                {TEXT_PLATE_SHAPES.map((ps) => (
                                  <option key={ps.value} value={ps.value}>
                                    {ps.label}
                                  </option>
                                ))}
                              </select>

                              <div>
                                <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                                  <span>Plate Opacity</span>
                                  <span>{Math.round((activeTextLayer.plateOpacity ?? 1) * 100)}%</span>
                                </div>
                                <input
                                  type="range"
                                  className="form-range"
                                  min={0.15}
                                  max={1}
                                  step={0.05}
                                  value={activeTextLayer.plateOpacity ?? 1}
                                  onChange={(e) =>
                                    updateLayer(activeTextLayer.id, (l) =>
                                      l.kind === "text" ? { ...l, plateOpacity: Number(e.target.value) } : l,
                                    )
                                  }
                                />
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </>
                ) : null}
              </div>
            )}

            {/* ---- 3. VECTOR SHAPES, SYMBOLS, BANNERS, PLAQUES & FRAMES DRAWER ---- */}
            {activeTool === "shapes" && (
              <div className="d-grid gap-2 small">
                <div className="pg-drawer-sticky-top d-grid gap-2">
                  <input
                    type="search"
                    className="form-control form-control-sm"
                    placeholder="Search star, heart, ribbon, stamp, frame…"
                    value={shapeSearch}
                    onChange={(e) => setShapeSearch(e.target.value)}
                    data-testid="shapes-search-input"
                  />

                  <div className="pg-cat-grid cols-3" role="group" aria-label="Filter vector shapes by category">
                    {SHAPE_FIGURE_CATEGORY_OPTIONS.map((cat) => {
                      const cnt =
                        cat.id === "all"
                          ? SHAPE_FIGURE_CATALOG.length
                          : SHAPE_FIGURE_CATALOG.filter((s) => s.category === cat.id).length;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          className={`pg-cat-btn ${shapeCategory === cat.id ? "active" : ""}`}
                          onClick={() => setShapeCategory(cat.id)}
                          data-testid={`shape-cat-${cat.id}`}
                        >
                          <span className="pg-cat-btn-lbl">{cat.label}</span>
                          <span className="pg-cat-btn-cnt">{cnt}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Interactive On-Cover Line & Custom Polygon Drawing Tools */}
                <div className="p-2 rounded border bg-light d-grid gap-2" data-testid="drawer-draw-tools">
                  <div className="d-flex justify-content-between align-items-center">
                    <strong style={{ fontSize: "0.74rem", color: "#0f172a" }}>✎ Draw Lines &amp; Custom Figures</strong>
                    {drawMode !== "none" && (
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0 text-decoration-none fw-bold"
                        style={{ fontSize: "0.68rem" }}
                        onClick={() => {
                          setDrawMode("none");
                          setLineDraft(null);
                          setPenDraftPoints([]);
                          setFreehandDraft([]);
                        }}
                      >
                        Done (Esc)
                      </button>
                    )}
                  </div>
                  <div className="pg-draw-tool-grid">
                    {(
                      [
                        ["line", "╱ Line", "Drag on cover to draw a straight line (Shift = 45°)"],
                        ["pen", "✒ Polygon", "Click points on cover to build any custom figure"],
                        ["freehand", "〰 Freehand", "Drag on cover to sketch a smooth curved line"],
                      ] as const
                    ).map(([mode, lbl, tip]) => (
                      <button
                        key={mode}
                        type="button"
                        className={`pg-draw-tool-btn ${drawMode === mode ? "active" : ""}`}
                        title={tip}
                        onClick={() => {
                          ensureLiveCanvasView();
                          setPointEditId(null);
                          setPenDraftPoints([]);
                          setLineDraft(null);
                          setFreehandDraft([]);
                          setDrawMode((m) => (m === mode ? "none" : mode));
                        }}
                        data-testid={`draw-tool-${mode}`}
                      >
                        <span>{lbl}</span>
                      </button>
                    ))}
                  </div>
                  <div className="d-flex align-items-center justify-content-between gap-2">
                    <label className="pg-ctx-swatch-lbl mb-0">
                      Color
                      <input
                        type="color"
                        className="form-control form-control-color form-control-sm pg-ctx-color"
                        value={drawStrokeColor}
                        onChange={(e) => setDrawStrokeColor(e.target.value)}
                      />
                    </label>
                    <div className="flex-grow-1">
                      <div className="d-flex justify-content-between" style={{ fontSize: "0.67rem" }}>
                        <span>Width</span>
                        <strong>{drawStrokeWidthPt} pt</strong>
                      </div>
                      <input
                        type="range"
                        className="form-range"
                        min={0.5}
                        max={48}
                        step={0.5}
                        value={drawStrokeWidthPt}
                        onChange={(e) => setDrawStrokeWidthPt(Number(e.target.value))}
                        data-testid="draw-tool-width-slider"
                      />
                    </div>
                    <select
                      aria-label="Drawn line arrowhead"
                      className="form-select form-select-sm"
                      style={{ width: 78 }}
                      value={drawEndCap}
                      onChange={(e) => setDrawEndCap(e.target.value as CoverLineCapMarker)}
                    >
                      <option value="none">Plain</option>
                      <option value="arrow">Arrow→</option>
                      <option value="dot">• Dot</option>
                      <option value="diamond">◆ Cap</option>
                    </select>
                  </div>
                  <div className="text-muted" style={{ fontSize: "0.67rem", lineHeight: 1.25 }}>
                    Tip: <strong>Double-click any shape</strong> on the cover to drag, add, or remove points and sculpt any figure!
                  </div>
                </div>

                {selectedLayer?.kind === "shape" && !isPuzzleVectorKind(selectedLayer.shape) && (
                  <div className="p-2 rounded border bg-light d-grid gap-2" data-testid="selected-shape-controls">
                    <div className="d-flex justify-content-between align-items-center gap-1">
                      <strong className="text-primary text-truncate" style={{ fontSize: "0.75rem" }}>
                        {selectedLayer.name}
                      </strong>
                      <div className="d-flex gap-1 flex-shrink-0">
                        {!isOpenLineLayer(selectedLayer) && (
                          <button
                            type="button"
                            className={`btn btn-sm py-0 px-2 fw-bold ${
                              selectedLayer.fillOpacity <= 0.01 ? "btn-primary" : "btn-outline-primary"
                            }`}
                            style={{ fontSize: "0.66rem" }}
                            onClick={() =>
                              updateLayer(selectedLayer.id, (l) => {
                                if (l.kind !== "shape") return l;
                                const removing = l.fillOpacity > 0.01;
                                return {
                                  ...l,
                                  fillOpacity: removing ? 0 : 0.95,
                                  strokeWidthPt: removing && l.strokeWidthPt < 2 ? 4 : l.strokeWidthPt,
                                };
                              })
                            }
                            data-testid="drawer-shape-nofill"
                          >
                            {selectedLayer.fillOpacity <= 0.01 ? "✓ No Fill" : "Remove Fill"}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-outline-secondary btn-sm py-0 px-1"
                          style={{ fontSize: "0.66rem" }}
                          onClick={duplicateSelected}
                        >
                          + Copy
                        </button>
                      </div>
                    </div>

                    {!selectedLayer.locked && (
                      <div className="d-flex gap-1">
                        <button
                          type="button"
                          className={`btn btn-sm flex-grow-1 fw-bold py-1 ${
                            pointEditLayer?.id === selectedLayer.id ? "btn-primary" : "btn-outline-primary"
                          }`}
                          style={{ fontSize: "0.71rem" }}
                          onClick={() => {
                            if (pointEditLayer?.id === selectedLayer.id) {
                              setPointEditId(null);
                              setSelectedPointIdx(null);
                            } else {
                              enterShapePointEditor(selectedLayer);
                            }
                          }}
                          data-testid="drawer-edit-points-btn"
                        >
                          {pointEditLayer?.id === selectedLayer.id ? "✓ Done Editing Points" : "⬠ Edit Shape Points"}
                        </button>
                        {pointEditLayer && pointEditLayer.id === selectedLayer.id && selectedPointIdx !== null && (
                          <button
                            type="button"
                            className="btn btn-outline-danger btn-sm fw-bold py-1 px-2"
                            style={{ fontSize: "0.7rem" }}
                            onClick={() => removeShapePointAt(pointEditLayer, selectedPointIdx)}
                            title="Remove selected point"
                            data-testid="drawer-delete-point-btn"
                          >
                            − Pt #{selectedPointIdx + 1}
                          </button>
                        )}
                      </div>
                    )}

                    {pointEditLayer && pointEditLayer.id === selectedLayer.id && (
                      <div className="pg-insp-btn-strip">
                        <button
                          type="button"
                          className={pointEditLayer.customSmooth ? "active" : ""}
                          onClick={() =>
                            updateLayer(pointEditLayer.id, (l) =>
                              l.kind === "shape" ? { ...l, customSmooth: !l.customSmooth } : l,
                            )
                          }
                        >
                          {pointEditLayer.customSmooth ? "〰 Smooth Curve" : "⬠ Sharp Corners"}
                        </button>
                        <button
                          type="button"
                          className={pointEditLayer.customClosed !== false ? "active" : ""}
                          onClick={() =>
                            updateLayer(pointEditLayer.id, (l) => {
                              if (l.kind !== "shape") return l;
                              const nextClosed = l.customClosed === false;
                              if (nextClosed && (l.customPoints?.length ?? 0) < 3) {
                                toast.info("Add at least 3 points (+ handle) before closing into a filled figure.");
                                return l;
                              }
                              return {
                                ...l,
                                customClosed: nextClosed,
                                fillOpacity: nextClosed ? (l.fillOpacity <= 0.01 ? 0.85 : l.fillOpacity) : 0,
                                strokeWidthPt: !nextClosed && l.strokeWidthPt < 2 ? 4 : l.strokeWidthPt,
                              };
                            })
                          }
                        >
                          {pointEditLayer.customClosed !== false ? "Closed Figure" : "Open Line"}
                        </button>
                      </div>
                    )}

                    {!selectedLayer.locked && selectedLayer.role !== "front-frame" && (
                      <select
                        className="form-select form-select-sm"
                        value={selectedLayer.shape}
                        onChange={(e) => {
                          const nextKind = e.target.value as CoverShapeKind;
                          const entry = SHAPE_FIGURE_CATALOG.find((s) => s.shape === nextKind);
                          if (entry) {
                            addOrMorphShapeLayer(entry.shape, entry.label);
                          }
                        }}
                        data-testid="morph-selected-shape-select"
                      >
                        {selectedLayer.shape === "custom-path" && (
                          <option value="custom-path">Custom Sculpted Figure</option>
                        )}
                        {(["lines", "basic", "symbols", "banners", "plaques", "frames"] as const).map((cat) => (
                          <optgroup key={cat} label={SHAPE_CATEGORY_HEADINGS[cat]}>
                            {SHAPE_FIGURE_CATALOG.filter((s) => s.category === cat).map((s) => (
                              <option key={s.shape} value={s.shape}>
                                Swap to: {s.label}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    )}

                    <div>
                      <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                        <span>{isOpenLineLayer(selectedLayer) ? "Line Width" : "Stroke / Border Width"}</span>
                        <strong>{selectedLayer.strokeWidthPt} pt</strong>
                      </div>
                      <input
                        type="range"
                        className="form-range"
                        min={isOpenLineLayer(selectedLayer) ? 0.5 : 0}
                        max={48}
                        step={0.5}
                        value={selectedLayer.strokeWidthPt}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, (l) =>
                            l.kind === "shape" ? { ...l, strokeWidthPt: Number(e.target.value) } : l,
                          )
                        }
                      />
                    </div>
                  </div>
                )}

                {(shapeCategory === "all"
                  ? (["lines", "basic", "symbols", "banners", "plaques", "frames"] as const)
                  : ([shapeCategory] as const)
                ).map((cat) => {
                  const q = shapeSearch.trim().toLowerCase();
                  const items = SHAPE_FIGURE_CATALOG.filter((s) => {
                    if (s.category !== cat) return false;
                    if (!q) return true;
                    return (
                      s.label.toLowerCase().includes(q) ||
                      s.keywords.toLowerCase().includes(q) ||
                      s.shape.toLowerCase().includes(q)
                    );
                  });
                  if (!items.length) return null;
                  return (
                    <div key={cat}>
                      <div className="d-flex justify-content-between align-items-center mb-1">
                        <span className="fw-semibold text-muted" style={{ fontSize: "0.73rem" }}>
                          {SHAPE_CATEGORY_HEADINGS[cat]}
                        </span>
                        <span className="text-muted" style={{ fontSize: "0.64rem" }}>
                          {items.length}
                        </span>
                      </div>
                      <div className="pg-shape-gallery" data-testid={`shapes-gallery-${cat}`}>
                        {items.map((item) => (
                          <button
                            key={item.shape}
                            type="button"
                            className={`pg-shape-card ${selectedLayer?.kind === "shape" && selectedLayer.shape === item.shape ? "active" : ""}`}
                            draggable
                            onDragStart={(e) =>
                              e.dataTransfer.setData(
                                "application/x-booktol-asset",
                                JSON.stringify({
                                  kind: "shape",
                                  shape: item.shape,
                                  label: item.label,
                                  wRatio: item.wRatio,
                                  hRatio: item.hRatio,
                                }),
                              )
                            }
                            onClick={() =>
                              addOrMorphShapeLayer(item.shape, item.label, {
                                wRatio: item.wRatio,
                                hRatio: item.hRatio,
                                fillColor: item.thumbFill,
                                strokeColor: isLinePresetShape(item.shape)
                                  ? undefined
                                  : item.thumbStroke
                                    ? "#ffffff"
                                    : undefined,
                                forceInsert: true,
                              })
                            }
                            data-testid={`shape-card-${item.shape}`}
                          >
                            <ShapeCardThumb
                              shape={item.shape}
                              fillColor={item.thumbFill ?? "#4f46e5"}
                              strokeColor={item.thumbStroke ?? "#1e1b4b"}
                            />
                            <span className="text-truncate">{item.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* ---- 3B. DEDICATED VECTOR FIGURES & ILLUSTRATIONS BY CATEGORY ---- */}
            {activeTool === "vectors" && (
              <div className="d-grid gap-2 small">
                <div className="pg-drawer-sticky-top d-grid gap-2">
                  <input
                    type="search"
                    className="form-control form-control-sm"
                    placeholder="Search flower, cat, owl, compass, crown…"
                    value={vectorSearch}
                    onChange={(e) => setVectorSearch(e.target.value)}
                    data-testid="vectors-search-input"
                  />

                  <div className="pg-cat-grid" role="group" aria-label="Filter vector figures by category">
                    {VECTOR_FIGURE_CATEGORY_OPTIONS.map((cat) => {
                      const cnt =
                        cat.id === "all"
                          ? VECTOR_FIGURE_CATALOG.length
                          : VECTOR_FIGURE_CATALOG.filter((v) => v.category === cat.id).length;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          className={`pg-cat-btn ${vectorCategory === cat.id ? "active" : ""}`}
                          onClick={() => setVectorCategory(cat.id)}
                          data-testid={`vector-cat-${cat.id}`}
                        >
                          <span className="pg-cat-btn-lbl">{cat.label}</span>
                          <span className="pg-cat-btn-cnt">{cnt}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {(vectorCategory === "all"
                  ? (["nature", "animals", "travel", "brain", "cozy"] as const)
                  : ([vectorCategory] as const)
                ).map((cat) => {
                  const q = vectorSearch.trim().toLowerCase();
                  const items = VECTOR_FIGURE_CATALOG.filter((item) => {
                    if (item.category !== cat) return false;
                    if (!q) return true;
                    return (
                      item.label.toLowerCase().includes(q) ||
                      item.keywords.toLowerCase().includes(q) ||
                      item.shape.toLowerCase().includes(q)
                    );
                  });
                  if (!items.length) return null;
                  return (
                    <div key={cat}>
                      <div className="d-flex justify-content-between align-items-center mb-1">
                        <span className="fw-semibold text-dark" style={{ fontSize: "0.74rem" }}>
                          {VECTOR_CATEGORY_HEADINGS[cat]}
                        </span>
                        <span className="text-muted" style={{ fontSize: "0.64rem" }}>
                          {items.length}
                        </span>
                      </div>
                      <div className="pg-shape-gallery" data-testid={`vectors-gallery-${cat}`}>
                        {items.map((item) => {
                          const defWords =
                            deriveContextualPropLabel(item.shape, bookCtx.lang, doc, bookCtx) ??
                            (bookCtx.lang === "es" ? item.defaultWordsEs : item.defaultWordsEn);
                          return (
                            <button
                              key={item.shape}
                              type="button"
                              className={`pg-shape-card ${selectedLayer?.kind === "shape" && selectedLayer.shape === item.shape ? "active" : ""}`}
                              draggable
                              onDragStart={(e) =>
                                e.dataTransfer.setData(
                                  "application/x-booktol-asset",
                                  JSON.stringify({
                                    kind: "shape",
                                    shape: item.shape,
                                    label: item.label,
                                    wRatio: item.wRatio,
                                    hRatio: item.hRatio,
                                    rotationDeg: item.defaultRotationDeg ?? 0,
                                    labelText: defWords,
                                  }),
                                )
                              }
                              onClick={() =>
                                addOrMorphShapeLayer(item.shape, item.label, {
                                  wRatio: item.wRatio,
                                  hRatio: item.hRatio,
                                  rotationDeg: item.defaultRotationDeg ?? 0,
                                  labelText: defWords,
                                  forceInsert: true,
                                })
                              }
                              data-testid={`vector-fig-${item.shape}`}
                            >
                              <ShapeCardThumb shape={item.shape} labelText={defWords} />
                              <span className="text-truncate">{item.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* ---- 4. ELEMENTS, INDIVIDUAL DESK PROPS, PAPER GRIDS & SALES BOOSTERS ---- */}
            {activeTool === "puzzles" && (
              <div className="d-grid gap-2 small">
                <div className="pg-drawer-sticky-top d-grid gap-2">
                  <input
                    type="search"
                    className="form-control form-control-sm"
                    placeholder="Search pencil, sharpener, grid, leaf, cat…"
                    value={propSearch}
                    onChange={(e) => setPropSearch(e.target.value)}
                    data-testid="puzzle-props-search"
                  />

                  <div className="pg-cat-grid" role="group" aria-label="Filter puzzle elements by category">
                    {PUZZLE_PROP_CATEGORY_OPTIONS.map((cat) => {
                      const cnt =
                        cat.id === "all"
                          ? PUZZLE_PROP_CATALOG.length + VECTOR_FIGURE_CATALOG.length + STUDIO_HD_PROPS.length
                          : cat.id === "vectors"
                            ? VECTOR_FIGURE_CATALOG.length
                            : PUZZLE_PROP_CATALOG.filter((p) => p.category === cat.id).length +
                              STUDIO_HD_PROPS.filter((hp) => hp.category === cat.id).length;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          className={`pg-cat-btn ${propCategory === cat.id ? "active" : ""}`}
                          onClick={() => setPropCategory(cat.id)}
                          data-testid={`prop-cat-${cat.id}`}
                        >
                          <span className="pg-cat-btn-lbl">{cat.label}</span>
                          <span className="pg-cat-btn-cnt">{cnt}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Selected Prop Live Customize & 1-Click Split Composite Box */}
                {selectedLayer?.kind === "shape" && isPuzzleVectorKind(selectedLayer.shape) && (
                  <div className="p-2 rounded border bg-light d-grid gap-2" data-testid="selected-prop-controls">
                    <div className="d-flex justify-content-between align-items-center gap-1">
                      <strong className="text-primary text-truncate" style={{ fontSize: "0.76rem" }}>
                        {selectedLayer.name}
                      </strong>
                      <button
                        type="button"
                        className="btn btn-outline-secondary btn-sm py-0 px-1 flex-shrink-0"
                        style={{ fontSize: "0.66rem" }}
                        onClick={duplicateSelected}
                        title="Duplicate this prop"
                      >
                        + Copy
                      </button>
                    </div>

                    {isSplittableCompositeShape(selectedLayer.shape) && !selectedLayer.locked && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm w-100 fw-bold py-1"
                        style={{ fontSize: "0.72rem" }}
                        onClick={() => splitSelectedCompositeProp(selectedLayer)}
                        data-testid="drawer-split-composite-props"
                      >
                        ✂ Split into Individual Movable Props
                      </button>
                    )}

                    {canLayerTakeLabel(selectedLayer) && (
                      <div>
                        <label className="fw-semibold mb-1" style={{ fontSize: "0.7rem" }}>
                          Label / Word / Plaque Text
                        </label>
                        <input
                          type="text"
                          className="form-control form-control-sm"
                          placeholder="Type label (use | for 2nd line)…"
                          value={getEffectiveShapeLabel(selectedLayer)}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, (l) =>
                              l.kind === "shape" ? { ...l, labelText: e.target.value } : l,
                            )
                          }
                          data-testid="drawer-prop-label-input"
                        />
                      </div>
                    )}

                    <div className="d-flex justify-content-between align-items-center gap-1">
                      <label className="pg-ctx-swatch-lbl mb-0">
                        Base
                        <input
                          type="color"
                          className="form-control form-control-color form-control-sm pg-ctx-color"
                          value={selectedLayer.fillColor}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, (l) =>
                              l.kind === "shape" ? { ...l, fillColor: e.target.value } : l,
                            )
                          }
                        />
                      </label>
                      <label className="pg-ctx-swatch-lbl mb-0">
                        Ink
                        <input
                          type="color"
                          className="form-control form-control-color form-control-sm pg-ctx-color"
                          value={selectedLayer.secondaryColor || "#0f172a"}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, (l) =>
                              l.kind === "shape" ? { ...l, secondaryColor: e.target.value } : l,
                            )
                          }
                        />
                      </label>
                      <label className="pg-ctx-swatch-lbl mb-0">
                        Accent
                        <input
                          type="color"
                          className="form-control form-control-color form-control-sm pg-ctx-color"
                          value={selectedLayer.strokeColor}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, (l) =>
                              l.kind === "shape" ? { ...l, strokeColor: e.target.value } : l,
                            )
                          }
                        />
                      </label>
                    </div>

                    {/* Quick 1-click rotation presets for pencils, tape & grids */}
                    <div className="pg-insp-btn-strip" title="Quick angle presets">
                      {([-45, -25, 0, 25, 45, 90] as const).map((deg) => (
                        <button
                          key={deg}
                          type="button"
                          className={Math.round(selectedLayer.rotationDeg) === deg ? "active" : ""}
                          onClick={() =>
                            updateLayer(selectedLayer.id, (l) => ({ ...l, rotationDeg: deg }))
                          }
                        >
                          {deg > 0 ? `+${deg}°` : `${deg}°`}
                        </button>
                      ))}
                    </div>

                    {/* 3D Tabletop Shadow Elevation */}
                    <div>
                      <div className="d-flex justify-content-between" style={{ fontSize: "0.7rem" }}>
                        <span>3D Desk Shadow</span>
                        <span>{selectedLayer.shadow === false ? "Off" : `${selectedLayer.shadowBlurPt ?? 8} pt`}</span>
                      </div>
                      <input
                        type="range"
                        className="form-range"
                        min={0}
                        max={22}
                        step={1}
                        value={selectedLayer.shadow === false ? 0 : (selectedLayer.shadowBlurPt ?? 8)}
                        onChange={(e) => {
                          const blur = Number(e.target.value);
                          updateLayer(selectedLayer.id, (l) =>
                            l.kind === "shape"
                              ? {
                                  ...l,
                                  shadow: blur > 0,
                                  shadowBlurPt: blur,
                                  shadowOffsetYPt: Math.round(blur * 0.45),
                                }
                              : l,
                          );
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Vector Figures Section right at the top when viewing Vector Figures or All Elements! */}
                {(propCategory === "all" || propCategory === "vectors") && (
                  <div className="d-grid gap-2" data-testid="elements-vector-figures-section">
                    {(["nature", "animals", "travel", "brain", "cozy"] as const).map((vcat) => {
                      const q = propSearch.trim().toLowerCase();
                      const vitems = VECTOR_FIGURE_CATALOG.filter((item) => {
                        if (item.category !== vcat) return false;
                        if (!q) return true;
                        return (
                          item.label.toLowerCase().includes(q) ||
                          item.keywords.toLowerCase().includes(q) ||
                          item.shape.toLowerCase().includes(q)
                        );
                      });
                      if (!vitems.length) return null;
                      return (
                        <div key={vcat}>
                          <div className="d-flex justify-content-between align-items-center mb-1">
                            <span className="fw-semibold d-flex align-items-center gap-1" style={{ fontSize: "0.74rem" }}>
                              <BsStars className="text-primary" /> {VECTOR_CATEGORY_HEADINGS[vcat]}
                            </span>
                            <span className="text-muted" style={{ fontSize: "0.64rem" }}>
                              {vitems.length}
                            </span>
                          </div>
                          <div className="pg-shape-gallery">
                            {vitems.map((item) => {
                              const defWords =
                                deriveContextualPropLabel(item.shape, bookCtx.lang, doc, bookCtx) ??
                                (bookCtx.lang === "es" ? item.defaultWordsEs : item.defaultWordsEn);
                              return (
                                <button
                                  key={item.shape}
                                  type="button"
                                  className={`pg-shape-card ${selectedLayer?.kind === "shape" && selectedLayer.shape === item.shape ? "active" : ""}`}
                                  draggable
                                  onDragStart={(e) =>
                                    e.dataTransfer.setData(
                                      "application/x-booktol-asset",
                                      JSON.stringify({
                                        kind: "shape",
                                        shape: item.shape,
                                        label: item.label,
                                        wRatio: item.wRatio,
                                        hRatio: item.hRatio,
                                        rotationDeg: item.defaultRotationDeg ?? 0,
                                        labelText: defWords,
                                      }),
                                    )
                                  }
                                  onClick={() =>
                                    addOrMorphShapeLayer(item.shape, item.label, {
                                      wRatio: item.wRatio,
                                      hRatio: item.hRatio,
                                      rotationDeg: item.defaultRotationDeg ?? 0,
                                      labelText: defWords,
                                      forceInsert: true,
                                    })
                                  }
                                  data-testid={`puzzle-art-${item.shape}`}
                                >
                                  <ShapeCardThumb shape={item.shape} labelText={defWords} />
                                  <span className="text-truncate">{item.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* 1-Click Editable Multi-Layer Prop Kits (adds 3–4 separate movable layers at once!) */}
                {!propSearch.trim() && (propCategory === "all" || propCategory === "pencils") && (
                  <div>
                    <div className="d-flex justify-content-between align-items-center mb-1">
                      <span className="fw-semibold d-flex align-items-center gap-1" style={{ fontSize: "0.73rem" }}>
                        <BsStars className="text-primary" /> 1-Click Editable Prop Kits
                      </span>
                      <span className="text-muted" style={{ fontSize: "0.64rem" }}>Separate layers</span>
                    </div>
                    <div className="pg-prop-kit-grid" data-testid="editable-prop-kits">
                      {PROP_KIT_OPTIONS.map((kit) => (
                        <button
                          key={kit.id}
                          type="button"
                          className="pg-prop-kit-btn"
                          onClick={() => insertEditablePropKit(kit.id)}
                          title={kit.subtitle}
                          data-testid={`prop-kit-${kit.id}`}
                        >
                          <span className="pg-prop-kit-title text-truncate">{kit.label}</span>
                          <span className="pg-prop-kit-sub text-truncate">{kit.subtitle}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* HD 3D Studio Cutout Props (300+ DPI Real Wood/Paper/Metal Shading!) */}
                {(propCategory === "all" || propCategory === "pencils" || propCategory === "grids") && (
                  <div>
                    <div className="d-flex justify-content-between align-items-center mb-1">
                      <span className="fw-semibold d-flex align-items-center gap-1" style={{ fontSize: "0.73rem" }}>
                        <BsStars className="text-warning" /> HD 3D Studio Cutouts
                      </span>
                      <span className="badge bg-warning-subtle text-dark border" style={{ fontSize: "0.6rem" }}>
                        300+ DPI
                      </span>
                    </div>
                    <div className="pg-shape-gallery" data-testid="hd-studio-cutouts-gallery">
                      {STUDIO_HD_PROPS.filter((hp) => {
                        if (propCategory !== "all" && hp.category !== propCategory) return false;
                        const q = propSearch.trim().toLowerCase();
                        if (!q) return true;
                        return hp.label.toLowerCase().includes(q) || hp.keywords.toLowerCase().includes(q);
                      }).map((hp) => (
                        <button
                          key={hp.id}
                          type="button"
                          className={`pg-shape-card ${selectedLayer?.kind === "image" && selectedLayer.src === hp.src ? "active" : ""}`}
                          draggable
                          onDragStart={(e) =>
                            e.dataTransfer.setData(
                              "application/x-booktol-asset",
                              JSON.stringify({ kind: "hd-prop", propId: hp.id }),
                            )
                          }
                          onClick={() => void insertHdCutoutProp(hp)}
                          data-testid={`hd-prop-${hp.id}`}
                        >
                          <div className="pg-hd-cutout-thumb">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={hp.src} alt={hp.label} loading="lazy" />
                          </div>
                          <span className="text-truncate">{hp.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Categorized Puzzle Props, Grids & Boosters Gallery */}
                {propCategory !== "vectors" && (
                  <div className="d-grid gap-2" data-testid="puzzle-vector-gallery">
                    {(propCategory === "all"
                      ? (["pencils", "grids", "boosters", "scenes"] as const)
                      : ([propCategory] as const)
                    ).map((cat) => {
                    const q = propSearch.trim().toLowerCase();
                    const items = PUZZLE_PROP_CATALOG.filter((item) => {
                      if (item.category !== cat) return false;
                      if (!q) return true;
                      return (
                        item.label.toLowerCase().includes(q) ||
                        item.keywords.toLowerCase().includes(q) ||
                        item.shape.toLowerCase().includes(q)
                      );
                    });
                    if (!items.length) return null;
                    return (
                      <div key={cat}>
                        <div className="d-flex justify-content-between align-items-center mb-1">
                          <span className="fw-semibold" style={{ fontSize: "0.74rem" }}>
                            {PROP_CATEGORY_HEADINGS[cat]}
                          </span>
                          <span className="text-muted" style={{ fontSize: "0.64rem" }}>
                            {items.length}
                          </span>
                        </div>
                        <div className="pg-shape-gallery" data-testid={`puzzle-cat-gallery-${cat}`}>
                          {items.map((item) => {
                            const defWords =
                              deriveContextualPropLabel(item.shape, bookCtx.lang, doc, bookCtx) ??
                              (bookCtx.lang === "es" ? item.defaultWordsEs : item.defaultWordsEn);
                            return (
                              <button
                                key={item.shape}
                                type="button"
                                className={`pg-shape-card ${selectedLayer?.kind === "shape" && selectedLayer.shape === item.shape ? "active" : ""}`}
                                draggable
                                onDragStart={(e) =>
                                  e.dataTransfer.setData(
                                    "application/x-booktol-asset",
                                    JSON.stringify({
                                      kind: "shape",
                                      shape: item.shape,
                                      label: item.label,
                                      wRatio: item.wRatio,
                                      hRatio: item.hRatio,
                                      rotationDeg: item.defaultRotationDeg ?? 0,
                                      labelText: defWords,
                                    }),
                                  )
                                }
                                onClick={() =>
                                  addOrMorphShapeLayer(item.shape, item.label, {
                                    wRatio: item.wRatio,
                                    hRatio: item.hRatio,
                                    rotationDeg: item.defaultRotationDeg ?? 0,
                                    labelText: defWords,
                                    forceInsert: true,
                                  })
                                }
                                data-testid={`puzzle-art-${item.shape}`}
                              >
                                <ShapeCardThumb shape={item.shape} labelText={defWords} />
                                <span className="text-truncate">{item.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                  </div>
                )}

                <div className="border-top pt-2 d-grid gap-2">
                  <span className="fw-semibold" style={{ fontSize: "0.74rem" }}>Actual Pages from Your Book</span>
                  <button
                    type="button"
                    className="btn btn-outline-primary btn-sm text-start d-flex align-items-center gap-2"
                    onClick={() => addPuzzleCardLayer(true)}
                  >
                    <BsGrid3X3Gap /> + 3D Stacked Pages &amp; Magnifier
                  </button>
                  <button
                    type="button"
                    className="btn btn-light btn-sm border text-start d-flex align-items-center gap-2"
                    onClick={() => addPuzzleCardLayer(false)}
                  >
                    <BsGrid3X3Gap /> + Flat Single Puzzle Sheet
                  </button>
                </div>

                <div className="border-top pt-2">
                  <div className="d-flex justify-content-between align-items-center mb-1">
                    <span className="fw-semibold" style={{ fontSize: "0.74rem" }}>Retail Callout Seals</span>
                    {selectedLayer?.kind === "badge" && (
                      <span className="text-primary" style={{ fontSize: "0.68rem" }}>Morphs selected</span>
                    )}
                  </div>
                  <div className="pg-elem-grid">
                    {(
                      [
                        ["starburst", "Starburst Seal"],
                        ["seal", "Gold Scallop"],
                        ["ribbon", "Edition Ribbon"],
                        ["pill", "Feature Pill"],
                      ] as const
                    ).map(([st, label]) => (
                      <button
                        key={st}
                        type="button"
                        className={`pg-elem-card ${selectedLayer?.kind === "badge" && selectedLayer.style === st ? "active" : ""}`}
                        draggable
                        onDragStart={(e) =>
                          e.dataTransfer.setData(
                            "application/x-booktol-asset",
                            JSON.stringify({ kind: "badge", style: st }),
                          )
                        }
                        onClick={() => addOrMorphBadgeLayer(st)}
                      >
                        <BsPatchCheck size={16} className="text-warning" />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ---- 5. HD IMAGES, FREE CC0 STOCK PHOTOS, 3D CUTOUTS & PHOTO LAB ---- */}
            {activeTool === "images" && (
              <div className="d-grid gap-2 small">
                <div className="pg-drawer-sticky-top d-grid gap-2">
                  <div className="pg-drawer-subtabs">
                    <button
                      type="button"
                      className={imageSubTab === "stock" ? "active" : ""}
                      onClick={() => setImageSubTab("stock")}
                      data-testid="images-subtab-stock"
                    >
                      HD Photos
                    </button>
                    <button
                      type="button"
                      className={imageSubTab === "cutouts" ? "active" : ""}
                      onClick={() => setImageSubTab("cutouts")}
                      data-testid="images-subtab-cutouts"
                    >
                      3D Cutouts
                    </button>
                    <button
                      type="button"
                      className={imageSubTab === "upload" ? "active" : ""}
                      onClick={() => setImageSubTab("upload")}
                      data-testid="images-subtab-upload"
                    >
                      Upload &amp; AI
                    </button>
                  </div>
                </div>

                {imageSubTab === "stock" && (
                  <div className="d-grid gap-2" data-testid="stock-photos-panel">
                    <form
                      className="d-flex gap-1"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void runStockPhotoSearch(stockQuery);
                      }}
                    >
                      <input
                        type="search"
                        className="form-control form-control-sm"
                        placeholder="Search free HD photos (autumn, ocean…)"
                        value={stockQuery}
                        onChange={(e) => {
                          setStockQuery(e.target.value);
                          if (!e.target.value.trim()) void runStockPhotoSearch("");
                        }}
                        data-testid="stock-photos-search-input"
                      />
                      <button
                        type="submit"
                        className="btn btn-primary btn-sm px-2 flex-shrink-0"
                        disabled={stockBusy}
                        data-testid="stock-photos-search-btn"
                      >
                        {stockBusy ? "…" : "Go"}
                      </button>
                    </form>

                    <div className="pg-cat-grid">
                      {STOCK_PHOTO_QUICK_CHIPS.map((chip) => {
                        const active = stockQuery.trim().toLowerCase() === chip.query.toLowerCase();
                        return (
                          <button
                            key={chip.label}
                            type="button"
                            className={`pg-cat-btn ${active ? "active" : ""}`}
                            onClick={() => {
                              setStockQuery(chip.query);
                              void runStockPhotoSearch(chip.query);
                            }}
                          >
                            <span className="pg-cat-btn-lbl">{chip.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="d-flex justify-content-between align-items-center">
                      <span className="text-muted" style={{ fontSize: "0.66rem" }}>
                        Commercial-free CC0 · Click to add, or Set BG
                      </span>
                    </div>

                    <div className="pg-stock-photo-grid" data-testid="stock-photo-results-grid">
                      {stockResults
                        .filter((hit) => !brokenStockIds[hit.id])
                        .map((hit) => (
                        <div
                          key={hit.id}
                          role="button"
                          tabIndex={0}
                          className="pg-stock-photo-card"
                          draggable
                          onDragStart={(e) =>
                            e.dataTransfer.setData(
                              "application/x-booktol-asset",
                              JSON.stringify({
                                kind: "stock-photo",
                                title: hit.title,
                                proxyUrl: hit.proxyUrl,
                                width: hit.width,
                                height: hit.height,
                              }),
                            )
                          }
                          onClick={() => void applyOrInsertStockPhoto(hit, "layer")}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              void applyOrInsertStockPhoto(hit, "layer");
                            }
                          }}
                          data-testid={`stock-photo-card-${hit.id}`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={hit.thumbUrl}
                            alt={hit.title}
                            loading="lazy"
                            decoding="async"
                            onError={() =>
                              setBrokenStockIds((prev) => (prev[hit.id] ? prev : { ...prev, [hit.id]: true }))
                            }
                          />
                          <button
                            type="button"
                            className="pg-stock-setbg-pill"
                            title="Use as full-bleed Cover Background"
                            onClick={(e) => {
                              e.stopPropagation();
                              void applyOrInsertStockPhoto(hit, "background");
                            }}
                          >
                            Set BG
                          </button>
                          <div className="pg-stock-photo-meta" title={hit.title}>
                            {hit.title}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {imageSubTab === "cutouts" && (
                  <div className="d-grid gap-2 pt-1">
                    <div className="text-muted" style={{ fontSize: "0.69rem" }}>
                      Transparent 300+ DPI 3D studio props — click or drag onto your cover:
                    </div>
                    <div className="pg-shape-gallery">
                      {STUDIO_HD_PROPS.map((hp) => (
                        <button
                          key={hp.id}
                          type="button"
                          className={`pg-shape-card ${selectedLayer?.kind === "image" && selectedLayer.src === hp.src ? "active" : ""}`}
                          draggable
                          onDragStart={(e) =>
                            e.dataTransfer.setData(
                              "application/x-booktol-asset",
                              JSON.stringify({ kind: "hd-prop", propId: hp.id }),
                            )
                          }
                          onClick={() => void insertHdCutoutProp(hp)}
                        >
                          <div className="pg-hd-cutout-thumb">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={hp.src} alt={hp.label} loading="lazy" />
                          </div>
                          <span className="text-truncate">{hp.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {imageSubTab === "upload" && (
                  <div className="d-grid gap-2 pt-1">
                    <div className="pg-upload-dropcard" onClick={() => fileInputRef.current?.click()}>
                      <BsUpload size={18} className="text-primary mb-1" />
                      <div className="fw-semibold">Upload or Drag Image Here</div>
                      <div className="text-muted" style={{ fontSize: "0.72rem" }}>
                        PNG (transparent cutouts supported!), JPG, WebP, SVG
                      </div>
                    </div>

                    {activeImageLayer && (
                      <button
                        type="button"
                        className="btn btn-outline-primary btn-sm"
                        onClick={() => replaceFileInputRef.current?.click()}
                      >
                        <BsImage /> Replace selected frame picture
                      </button>
                    )}

                    <div className="p-2 rounded border bg-light">
                      <label className="fw-semibold mb-1 d-flex align-items-center gap-1">
                        <BsStars className="text-primary" /> AI / Smart Photo Finder
                      </label>
                      <input
                        type="text"
                        className="form-control form-control-sm mb-2"
                        placeholder="e.g. cozy autumn maple forest at sunset"
                        value={activeImageLayer?.aiPrompt ?? ""}
                        onChange={(e) => {
                          if (activeImageLayer) {
                            updateLayer(
                              activeImageLayer.id,
                              (l) => (l.kind === "image" ? { ...l, aiPrompt: e.target.value } : l),
                              false,
                            );
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-primary btn-sm w-100"
                        disabled={aiBusy}
                        onClick={() => void generateAiCoverArt(activeImageLayer ?? undefined)}
                      >
                        <BsStars /> {aiBusy ? "Finding HD Art…" : "Generate / Find HD Cover Art"}
                      </button>
                    </div>
                  </div>
                )}

                {selectedLayer?.kind === "image" && (
                  <div className="border-top pt-2 d-grid gap-2">
                    <div className="d-flex justify-content-between align-items-center">
                      <span className="fw-semibold">Photo Adjustments</span>
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0"
                        onClick={() =>
                          updateLayer(selectedLayer.id, (l) =>
                            l.kind === "image"
                              ? {
                                  ...l,
                                  cropScale: 1,
                                  cropOffsetX: 0,
                                  cropOffsetY: 0,
                                  filters: { brightness: 100, contrast: 100, saturation: 100, blurPx: 0 },
                                }
                              : l,
                          )
                        }
                      >
                        Reset
                      </button>
                    </div>

                    <div className="form-check form-switch mb-0">
                      <input
                        id="cutout-mode-toggle"
                        type="checkbox"
                        className="form-check-input"
                        checked={Boolean(selectedLayer.isCutout)}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, (l) =>
                            l.kind === "image"
                              ? {
                                  ...l,
                                  isCutout: e.target.checked,
                                  borderWidthPt: e.target.checked ? 0 : l.borderWidthPt || 2.5,
                                }
                              : l,
                          )
                        }
                      />
                      <label htmlFor="cutout-mode-toggle" className="form-check-label" style={{ fontSize: "0.73rem" }}>
                        Transparent Cutout (no frame box)
                      </label>
                    </div>

                    {!selectedLayer.isCutout && (
                      <div>
                        <div className="d-flex justify-content-between text-muted" style={{ fontSize: "0.75rem" }}>
                          <span>Crop Zoom</span>
                          <span>{Math.round(selectedLayer.cropScale * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          className="form-range"
                          min={1}
                          max={2.4}
                          step={0.05}
                          value={selectedLayer.cropScale}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, (l) =>
                              l.kind === "image" ? { ...l, cropScale: Number(e.target.value) } : l,
                            )
                          }
                        />
                      </div>
                    )}
                    {!selectedLayer.isCutout && selectedLayer.src && selectedLayer.cropScale > 1 && (
                      <div className="row g-2">
                        <div className="col-6">
                          <span className="text-muted" style={{ fontSize: "0.72rem" }}>Pan X</span>
                          <input
                            type="range"
                            className="form-range"
                            min={-0.45}
                            max={0.45}
                            step={0.02}
                            value={selectedLayer.cropOffsetX}
                            onChange={(e) =>
                              updateLayer(selectedLayer.id, (l) =>
                                l.kind === "image" ? { ...l, cropOffsetX: Number(e.target.value) } : l,
                              )
                            }
                          />
                        </div>
                        <div className="col-6">
                          <span className="text-muted" style={{ fontSize: "0.72rem" }}>Pan Y</span>
                          <input
                            type="range"
                            className="form-range"
                            min={-0.45}
                            max={0.45}
                            step={0.02}
                            value={selectedLayer.cropOffsetY}
                            onChange={(e) =>
                              updateLayer(selectedLayer.id, (l) =>
                                l.kind === "image" ? { ...l, cropOffsetY: Number(e.target.value) } : l,
                              )
                            }
                          />
                        </div>
                      </div>
                    )}
                    {(
                      [
                        ["brightness", "Brightness", 50, 150],
                        ["contrast", "Contrast", 50, 150],
                        ["saturation", "Saturation", 0, 180],
                        ["blurPx", "Soft Blur", 0, 10],
                      ] as const
                    ).map(([field, label, min, max]) => (
                      <div key={field}>
                        <div className="d-flex justify-content-between text-muted" style={{ fontSize: "0.75rem" }}>
                          <span>{label}</span>
                          <span>{selectedLayer.filters[field]}</span>
                        </div>
                        <input
                          type="range"
                          className="form-range"
                          min={min}
                          max={max}
                          value={selectedLayer.filters[field]}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, (l) =>
                              l.kind === "image"
                                ? { ...l, filters: { ...l.filters, [field]: Number(e.target.value) } }
                                : l,
                            )
                          }
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ---- 6. BACKGROUND STUDIO: 1-CLICK FX, GRADIENTS, LIGHTING, PATTERNS & BG PHOTO/AI ---- */}
            {activeTool === "colors" && (
              <div className="d-grid gap-2 small" data-testid="background-studio-drawer">
                <div className="pg-design-filter-pills" role="group" aria-label="Background studio tabs">
                  {(
                    [
                      ["presets", "1-Click FX"],
                      ["fx", "Light & Grid"],
                      ["colors", "Gradient"],
                      ["photo", "BG Photo/AI"],
                    ] as const
                  ).map(([tid, tlabel]) => (
                    <button
                      key={tid}
                      type="button"
                      className={bgSubTab === tid ? "active" : ""}
                      onClick={() => setBgSubTab(tid)}
                      data-testid={`bg-subtab-${tid}`}
                    >
                      {tlabel}
                    </button>
                  ))}
                </div>

                {bgSubTab === "presets" && (
                  <div className="d-grid gap-2">
                    <div className="text-muted" style={{ fontSize: "0.72rem" }}>
                      Click any studio backdrop effect to transform your cover:
                    </div>
                    <div className="pg-motif-gallery" data-testid="bg-fx-presets-grid">
                      {BACKGROUND_FX_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          className={`pg-motif-card ${
                            doc.background.primaryColor === preset.bg.primaryColor &&
                            doc.background.lightEffect === preset.bg.lightEffect &&
                            doc.background.pattern === preset.bg.pattern
                              ? "active"
                              : ""
                          }`}
                          onClick={() => applyBackgroundPreset(preset.bg, preset.label)}
                          data-testid={`bg-preset-${preset.id}`}
                        >
                          <BackgroundPresetThumb bg={preset.bg} />
                          <span className="text-truncate">{preset.label}</span>
                        </button>
                      ))}
                    </div>

                    <div className="border-top pt-2">
                      <label className="form-label fw-semibold mb-1">Auto-Contrast Color Themes</label>
                      <div className="pg-palette-grid">
                        {COVER_PALETTES.map((pal) => (
                          <button
                            key={pal.id}
                            type="button"
                            className={`pg-palette-chip ${doc.background.primaryColor === pal.primary ? "active" : ""}`}
                            onClick={() => applyColorPalette(pal)}
                          >
                            <span className="pg-palette-dots">
                              <i style={{ background: pal.primary }} />
                              <i style={{ background: pal.secondary }} />
                              <i style={{ background: pal.accent }} />
                            </span>
                            <span className="text-truncate">{pal.name}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {bgSubTab === "fx" && (
                  <div className="d-grid gap-2 pt-1">
                    <div className="p-2 rounded border bg-light d-grid gap-2">
                      <div className="d-flex justify-content-between align-items-center">
                        <label className="fw-semibold mb-0">Lighting &amp; Atmosphere FX</label>
                        <input
                          type="color"
                          title="Lighting FX glow color"
                          className="form-control form-control-color form-control-sm pg-ctx-color"
                          value={doc.background.lightColor || doc.background.accentColor}
                          onChange={(e) =>
                            commitDoc({ ...doc, background: { ...doc.background, lightColor: e.target.value } })
                          }
                        />
                      </div>
                      <select
                        className="form-select form-select-sm"
                        value={doc.background.lightEffect ?? "none"}
                        onChange={(e) =>
                          commitDoc({
                            ...doc,
                            background: {
                              ...doc.background,
                              lightEffect: e.target.value as CoverLightEffect,
                              lightIntensity: doc.background.lightIntensity ?? 0.65,
                            },
                          })
                        }
                        data-testid="drawer-bg-light-fx"
                      >
                        {LIGHT_EFFECT_OPTIONS.map((fx) => (
                          <option key={fx.value} value={fx.value}>
                            {fx.label}
                          </option>
                        ))}
                      </select>

                      {doc.background.lightEffect && doc.background.lightEffect !== "none" && (
                        <div>
                          <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                            <span>Light FX Intensity</span>
                            <span>{Math.round((doc.background.lightIntensity ?? 0.65) * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            className="form-range"
                            min={0.1}
                            max={1}
                            step={0.05}
                            value={doc.background.lightIntensity ?? 0.65}
                            onChange={(e) =>
                              commitDoc({
                                ...doc,
                                background: { ...doc.background, lightIntensity: Number(e.target.value) },
                              })
                            }
                          />
                        </div>
                      )}
                    </div>

                    <div className="p-2 rounded border bg-light d-grid gap-2">
                      <div className="d-flex justify-content-between align-items-center">
                        <label className="fw-semibold mb-0">Pattern / Puzzle Grid</label>
                        <input
                          type="color"
                          title="Pattern ink/accent color"
                          className="form-control form-control-color form-control-sm pg-ctx-color"
                          value={doc.background.accentColor}
                          onChange={(e) =>
                            commitDoc({ ...doc, background: { ...doc.background, accentColor: e.target.value } })
                          }
                        />
                      </div>
                      <select
                        className="form-select form-select-sm"
                        value={doc.background.pattern}
                        onChange={(e) =>
                          commitDoc({
                            ...doc,
                            background: {
                              ...doc.background,
                              pattern: e.target.value as CoverPatternKind,
                              patternOpacity:
                                e.target.value === "letter-grid"
                                  ? Math.max(0.36, doc.background.patternOpacity)
                                  : Math.max(0.18, doc.background.patternOpacity),
                            },
                          })
                        }
                      >
                        {PATTERNS.map((p) => (
                          <option key={p.value} value={p.value}>
                            {p.label}
                          </option>
                        ))}
                      </select>

                      {doc.background.pattern !== "none" && (
                        <>
                          <div>
                            <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                              <span>Pattern Opacity</span>
                              <span>{Math.round(doc.background.patternOpacity * 100)}%</span>
                            </div>
                            <input
                              type="range"
                              className="form-range"
                              min={0.04}
                              max={0.7}
                              step={0.02}
                              value={doc.background.patternOpacity}
                              onChange={(e) =>
                                commitDoc({
                                  ...doc,
                                  background: { ...doc.background, patternOpacity: Number(e.target.value) },
                                })
                              }
                            />
                          </div>
                          <div>
                            <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                              <span>Pattern Scale</span>
                              <span>{Math.round((doc.background.patternScale ?? 1) * 100)}%</span>
                            </div>
                            <input
                              type="range"
                              className="form-range"
                              min={0.6}
                              max={1.9}
                              step={0.05}
                              value={doc.background.patternScale ?? 1}
                              onChange={(e) =>
                                commitDoc({
                                  ...doc,
                                  background: { ...doc.background, patternScale: Number(e.target.value) },
                                })
                              }
                            />
                          </div>
                        </>
                      )}
                    </div>

                    <div>
                      <label className="form-label fw-semibold mb-1">Corner Frame / Spiral Binding</label>
                      <select
                        className="form-select form-select-sm"
                        value={doc.background.borderDecor ?? "none"}
                        onChange={(e) => {
                          ensureLiveCanvasView();
                          commitDoc({
                            ...doc,
                            background: { ...doc.background, borderDecor: e.target.value as CoverBorderDecor },
                          });
                        }}
                      >
                        {BORDER_DECOR_OPTIONS.map((b) => (
                          <option key={b.value} value={b.value}>
                            {b.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <div className="d-flex justify-content-between">
                        <label className="fw-semibold mb-0">Edge Vignette</label>
                        <span className="text-muted">{Math.round((doc.background.vignetteStrength ?? 0) * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        className="form-range"
                        min={0}
                        max={0.75}
                        step={0.05}
                        value={doc.background.vignetteStrength ?? 0}
                        onChange={(e) =>
                          commitDoc({
                            ...doc,
                            background: { ...doc.background, vignetteStrength: Number(e.target.value) },
                          })
                        }
                      />
                    </div>

                    <div>
                      <div className="d-flex justify-content-between">
                        <label className="fw-semibold mb-0">Paper / Canvas Grain</label>
                        <span className="text-muted">{Math.round((doc.background.paperGrain ?? 0) * 200)}%</span>
                      </div>
                      <input
                        type="range"
                        className="form-range"
                        min={0}
                        max={0.45}
                        step={0.03}
                        value={doc.background.paperGrain ?? 0}
                        onChange={(e) =>
                          commitDoc({
                            ...doc,
                            background: { ...doc.background, paperGrain: Number(e.target.value) },
                          })
                        }
                      />
                    </div>
                  </div>
                )}

                {bgSubTab === "colors" && (
                  <div className="d-grid gap-2 pt-1">
                    <GradientStopEditor
                      testIdPrefix="drawer-bg"
                      mode={doc.background.mode}
                      modeOptions={BG_MODES}
                      onModeChange={handleBgGradientModeChange}
                      stops={resolveGradientStops(
                        doc.background.gradientStops,
                        doc.background.primaryColor,
                        doc.background.midColor,
                        doc.background.secondaryColor || doc.background.primaryColor,
                      )}
                      selectedStopIdx={activeGradStopIdx}
                      onSelectStopIdx={setActiveGradStopIdx}
                      onStopsChange={handleBgGradientStopsChange}
                      angleDeg={doc.background.angleDeg ?? 135}
                      onAngleChange={(deg) =>
                        commitDoc({ ...doc, background: { ...doc.background, angleDeg: deg } })
                      }
                      centerX={doc.background.gradientCenterX ?? 0.5}
                      centerY={doc.background.gradientCenterY ?? (doc.background.mode === "radial" ? 0.43 : 0.5)}
                      onCenterChange={(cx, cy) =>
                        commitDoc({
                          ...doc,
                          background: { ...doc.background, gradientCenterX: cx, gradientCenterY: cy },
                        })
                      }
                      radiusScale={doc.background.gradientRadius ?? 1}
                      onRadiusChange={(r) =>
                        commitDoc({ ...doc, background: { ...doc.background, gradientRadius: r } })
                      }
                      paletteColors={QUICK_KDP_SWATCHES}
                      showCanvasBall={showCanvasGradBall}
                      onToggleCanvasBall={() => {
                        setSelectedId(null);
                        setShowCanvasGradBall((v) => !v);
                      }}
                    />

                    <div className="d-flex flex-wrap gap-2 align-items-center">
                      {doc.background.mode === "solid" && (
                        <label className="pg-ctx-swatch-lbl">
                          Fill Color
                          <input
                            type="color"
                            className="form-control form-control-color form-control-sm pg-ctx-color"
                            value={doc.background.primaryColor}
                            onChange={(e) => {
                              const nextPrimary = e.target.value;
                              commitDoc({
                                ...doc,
                                background: { ...doc.background, primaryColor: nextPrimary },
                                layers: adaptLayersForBackdropContrast(doc.layers, nextPrimary, doc.background.accentColor),
                              });
                            }}
                          />
                        </label>
                      )}
                      <label className="pg-ctx-swatch-lbl">
                        Pattern / Border Accent
                        <input
                          type="color"
                          className="form-control form-control-color form-control-sm pg-ctx-color"
                          value={doc.background.accentColor}
                          onChange={(e) =>
                            commitDoc({ ...doc, background: { ...doc.background, accentColor: e.target.value } })
                          }
                        />
                      </label>
                    </div>

                    <div className="border-top pt-2 d-grid gap-2">
                      <div className="d-flex justify-content-between align-items-center">
                        <span className="fw-semibold">Separate Back Cover Color</span>
                        <div className="d-flex align-items-center gap-1">
                          {doc.background.backPanelColor && (
                            <button
                              type="button"
                              className="btn btn-link btn-sm p-0 me-1"
                              style={{ fontSize: "0.7rem" }}
                              onClick={() =>
                                commitDoc({ ...doc, background: { ...doc.background, backPanelColor: undefined } })
                              }
                            >
                              Match Front
                            </button>
                          )}
                          <input
                            type="color"
                            className="form-control form-control-color form-control-sm pg-ctx-color"
                            value={doc.background.backPanelColor || doc.background.secondaryColor}
                            onChange={(e) =>
                              commitDoc({ ...doc, background: { ...doc.background, backPanelColor: e.target.value } })
                            }
                          />
                        </div>
                      </div>

                      <div className="d-flex justify-content-between align-items-center">
                        <span className="fw-semibold">Spine Strip Color</span>
                        <div className="d-flex align-items-center gap-1">
                          {doc.background.spineColor && (
                            <button
                              type="button"
                              className="btn btn-link btn-sm p-0 me-1"
                              style={{ fontSize: "0.7rem" }}
                              onClick={() =>
                                commitDoc({ ...doc, background: { ...doc.background, spineColor: undefined } })
                              }
                            >
                              Seamless
                            </button>
                          )}
                          <input
                            type="color"
                            className="form-control form-control-color form-control-sm pg-ctx-color"
                            value={doc.background.spineColor || doc.background.secondaryColor}
                            onChange={(e) =>
                              commitDoc({ ...doc, background: { ...doc.background, spineColor: e.target.value } })
                            }
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {bgSubTab === "photo" && (
                  <div className="d-grid gap-2 pt-1">
                    <div className="pg-upload-dropcard" onClick={() => bgFileInputRef.current?.click()}>
                      <BsUpload size={17} className="text-primary mb-1" />
                      <div className="fw-semibold">Upload Photo as Cover Background</div>
                      <div className="text-muted" style={{ fontSize: "0.7rem" }}>
                        Locked behind all text &amp; puzzle layers — never shifts accidentally
                      </div>
                    </div>

                    {(doc.background.bgImageSrc || doc.background.bgMotif) && (
                      <button
                        type="button"
                        className="btn btn-outline-danger btn-sm py-1"
                        onClick={() =>
                          commitDoc({
                            ...doc,
                            background: { ...doc.background, bgImageSrc: undefined, bgMotif: undefined },
                          })
                        }
                      >
                        Remove Background Image
                      </button>
                    )}

                    <div className="p-2 rounded border bg-light">
                      <label className="fw-semibold mb-1 d-flex align-items-center gap-1">
                        <BsStars className="text-primary" /> AI Cover Background
                      </label>
                      <input
                        type="text"
                        className="form-control form-control-sm mb-2"
                        placeholder="e.g. enchanted autumn library bokeh"
                        value={doc.background.bgAiPrompt ?? ""}
                        onChange={(e) =>
                          commitDoc(
                            { ...doc, background: { ...doc.background, bgAiPrompt: e.target.value } },
                            false,
                          )
                        }
                      />
                      <button
                        type="button"
                        className="btn btn-primary btn-sm w-100"
                        disabled={aiBusy}
                        onClick={() => void generateAiBackgroundArt()}
                      >
                        <BsStars /> {aiBusy ? "Generating…" : "Generate AI Background"}
                      </button>
                    </div>

                    {(doc.background.bgImageSrc || doc.background.bgMotif) && (
                      <div className="p-2 rounded border bg-light d-grid gap-2">
                        <div className="row g-2 align-items-center">
                          <div className="col-6">
                            <label className="mb-0" style={{ fontSize: "0.7rem" }}>Blend with Gradient</label>
                            <select
                              className="form-select form-select-sm"
                              value={doc.background.bgImageBlend ?? "source-over"}
                              onChange={(e) =>
                                commitDoc({
                                  ...doc,
                                  background: {
                                    ...doc.background,
                                    bgImageBlend: e.target.value as CoverBlendMode,
                                  },
                                })
                              }
                            >
                              {BLEND_MODE_OPTIONS.map((bm) => (
                                <option key={bm.value} value={bm.value}>
                                  {bm.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="col-6">
                            <div className="d-flex justify-content-between" style={{ fontSize: "0.7rem" }}>
                              <span>BG Opacity</span>
                              <span>{Math.round((doc.background.bgImageOpacity ?? 0.85) * 100)}%</span>
                            </div>
                            <input
                              type="range"
                              className="form-range"
                              min={0.1}
                              max={1}
                              step={0.05}
                              value={doc.background.bgImageOpacity ?? 0.85}
                              onChange={(e) =>
                                commitDoc({
                                  ...doc,
                                  background: { ...doc.background, bgImageOpacity: Number(e.target.value) },
                                })
                              }
                            />
                          </div>
                        </div>

                        <div>
                          <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                            <span>Soft Bokeh Blur</span>
                            <span>{doc.background.bgImageBlur ?? 0} px</span>
                          </div>
                          <input
                            type="range"
                            className="form-range"
                            min={0}
                            max={16}
                            step={0.5}
                            value={doc.background.bgImageBlur ?? 0}
                            onChange={(e) =>
                              commitDoc({
                                ...doc,
                                background: { ...doc.background, bgImageBlur: Number(e.target.value) },
                              })
                            }
                          />
                        </div>

                        <div>
                          <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                            <span>Brightness</span>
                            <span>{doc.background.bgImageBrightness ?? 100}%</span>
                          </div>
                          <input
                            type="range"
                            className="form-range"
                            min={40}
                            max={150}
                            value={doc.background.bgImageBrightness ?? 100}
                            onChange={(e) =>
                              commitDoc({
                                ...doc,
                                background: { ...doc.background, bgImageBrightness: Number(e.target.value) },
                              })
                            }
                          />
                        </div>
                      </div>
                    )}

                    <div>
                      <span className="fw-semibold d-block mb-1">HD Cover Photographs &amp; Wood Desks</span>
                      <div className="pg-stock-photo-grid" data-testid="bg-hd-photos-grid">
                        {BUNDLED_HD_COVER_PHOTOS.map((bp) => (
                          <button
                            key={bp.id}
                            type="button"
                            className={`pg-stock-photo-card ${doc.background.bgImageSrc === bp.src ? "border-primary" : ""}`}
                            onClick={() => {
                              ensureLiveCanvasView();
                              commitDoc({
                                ...doc,
                                background: {
                                  ...doc.background,
                                  bgImageSrc: bp.src,
                                  bgMotif: undefined,
                                  bgImageOpacity: doc.background.bgImageOpacity ?? 0.88,
                                },
                              });
                            }}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={bp.src} alt={bp.label} loading="lazy" />
                            <div className="pg-stock-photo-meta">{bp.label}</div>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ---- 7. PRO LAYERS MANAGER (Drag-and-Drop Reorder, Zero Clipping, Delete Button, Spine Guard!) ---- */}
            {activeTool === "layers" && (
              <div className="d-grid gap-2 small">
                <div ref={layerListRef} className="d-grid gap-1" data-testid="studio-layers-list">
                  {[...doc.layers].reverse().map((layer, visualIdx) => {
                    const isLockedSpine = layer.anchor === "spine" && !spec.spineAllowed;
                    const active = layer.id === selectedId && !isLockedSpine;
                    const panelLetter = layer.anchor === "front" ? "F" : layer.anchor === "back" ? "B" : "S";
                    const isDraggingRow = draggingLayerId === layer.id;
                    const dropClass =
                      layerDropTarget?.overId === layer.id && draggingLayerId !== layer.id
                        ? layerDropTarget.position === "before"
                          ? "is-drop-before"
                          : "is-drop-after"
                        : "";
                    return (
                      <div
                        key={layer.id}
                        data-layer-row-id={!isLockedSpine ? layer.id : undefined}
                        data-testid={`layer-row-${visualIdx}`}
                        className={`pg-pro-layer-row ${!isLockedSpine ? "has-grip" : ""} ${active ? "active" : ""} ${isLockedSpine ? "is-disabled" : ""} ${isDraggingRow ? "is-dragging" : ""} ${dropClass}`}
                        onPointerDown={!isLockedSpine ? (e) => startLayerRowPointerReorder(e, layer.id) : undefined}
                        onClick={() => handleLayerRowClick(layer, isLockedSpine)}
                      >
                        {!isLockedSpine && (
                          <span
                            className="pg-layer-grip"
                            title="Drag up or down to reorder this layer"
                            aria-hidden="true"
                          >
                            ⋮⋮
                          </span>
                        )}
                        <span
                          className={`pg-layer-panel-tag is-${layer.anchor}`}
                          title={`${layer.anchor.toUpperCase()} panel`}
                        >
                          {panelLetter}
                        </span>
                        <span className="pg-layer-title" title={layer.name}>
                          {isLockedSpine ? "Spine (Blank <80p)" : layer.name}
                        </span>
                        {!isLockedSpine && (
                          <span className="pg-layer-actions" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              title="Move Up"
                              onClick={() => moveLayerZ(layer.id, 1)}
                            >
                              <BsArrowUp />
                            </button>
                            <button
                              type="button"
                              title="Move Down"
                              onClick={() => moveLayerZ(layer.id, -1)}
                            >
                              <BsArrowDown />
                            </button>
                            <button
                              type="button"
                              title={layer.visible ? "Hide" : "Show"}
                              onClick={() => updateLayer(layer.id, (l) => ({ ...l, visible: !l.visible }))}
                            >
                              {layer.visible ? <BsEye /> : <BsEyeSlash className="text-muted" />}
                            </button>
                            <button
                              type="button"
                              title={layer.locked ? "Unlock" : "Lock"}
                              onClick={() => updateLayer(layer.id, (l) => ({ ...l, locked: !l.locked }))}
                            >
                              {layer.locked ? <BsLock className="text-warning" /> : <BsUnlock className="text-muted" />}
                            </button>
                            {!layer.locked && (
                              <button
                                type="button"
                                className="is-del"
                                title="Delete layer"
                                onClick={() => deleteLayerById(layer.id)}
                              >
                                <BsTrash />
                              </button>
                            )}
                          </span>
                        )}
                      </div>
                    );
                  })}

                  {/* Pinned Base Cover Background Row in Layers List */}
                  <div
                    className={`pg-pro-layer-row ${selectedId === null ? "active" : ""}`}
                    onClick={() => {
                      setSelectedId(null);
                      setActiveTool("colors");
                      setDrawerOpen(true);
                    }}
                    data-testid="layer-row-cover-background"
                  >
                    <span
                      className="pg-layer-panel-tag"
                      style={{ background: doc.background.primaryColor, color: hexLuminance(doc.background.primaryColor) > 0.55 ? "#0f172a" : "#ffffff" }}
                      title="Full-Spread Cover Background"
                    >
                      BG
                    </span>
                    <span className="pg-layer-title">Cover Background &amp; FX</span>
                    <span className="text-primary fw-bold" style={{ fontSize: "0.68rem" }}>
                      Edit →
                    </span>
                  </div>
                </div>
              </div>
            )}
          </aside>
        )}

        {/* 3C. Pinned Live Cover Canvas Stage with Spacious Pasteboard & Floating Zoom Dock */}
        <div className="pg-studio-stage-area">
          <div
            ref={stageViewportRef}
            className={`pg-studio-canvas-viewport ${isDropOver ? "is-drop-over" : ""}`}
            onDragOver={onStageDragOver}
            onDragLeave={onStageDragLeave}
            onDrop={onStageDrop}
            onWheel={(e) => {
              if (viewMode === "thumbnail") return;
              if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                const delta = e.deltaY < 0 ? 0.1 : -0.1;
                setZoomFactor((z) => Math.max(0.25, Math.min(2.5, Math.round((z + delta) * 100) / 100)));
              }
            }}
            onPointerDown={(e) => {
              if (viewMode === "thumbnail") return;
              const t = e.target as HTMLElement;
              if (
                t.closest(
                  "[data-cover-stage],[data-floating-bar],[data-testid='canvas-zoom-dock'],[data-testid='canvas-draw-banner'],[data-testid='canvas-context-menu']",
                )
              ) {
                return;
              }
              setEditingId(null);
              setPointEditId(null);
              setSelectedPointIdx(null);
              setSelectedId(null);
              if (drawerOpen) {
                setDrawerOpen(false);
              }
            }}
          >
            {isDropOver && (
              <div className="pg-studio-drop-banner">
                <BsUpload /> Drop onto cover to place or replace
              </div>
            )}

            {drawMode !== "none" && viewMode !== "thumbnail" && (
              <div
                className="pg-draw-mode-banner"
                onPointerDown={(e) => e.stopPropagation()}
                data-testid="canvas-draw-banner"
              >
                <span className="pg-draw-badge">
                  {drawMode === "line"
                    ? "╱ Draw Line"
                    : drawMode === "pen"
                      ? "✒ Pen / Polygon"
                      : "〰 Freehand"}
                </span>
                <span>
                  {drawMode === "line"
                    ? "Click & drag on cover (Shift = 45°)"
                    : drawMode === "pen"
                      ? penDraftPoints.length === 0
                        ? "Click points on cover to build any figure"
                        : `${penDraftPoints.length} pts · click start point to close or Finish`
                      : "Drag on cover to sketch a smooth line"}
                </span>
                <input
                  type="color"
                  title="Line color"
                  className="form-control form-control-color form-control-sm pg-ctx-color"
                  value={drawStrokeColor}
                  onChange={(e) => setDrawStrokeColor(e.target.value)}
                />
                <div className="pg-ctx-stepper" style={{ height: 26 }}>
                  <button
                    type="button"
                    onClick={() => setDrawStrokeWidthPt((w) => Math.max(0.5, Number((w - 1).toFixed(1))))}
                  >
                    −
                  </button>
                  <span className="px-1 fw-bold text-dark" style={{ fontSize: "0.72rem" }}>
                    {drawStrokeWidthPt}pt
                  </span>
                  <button
                    type="button"
                    onClick={() => setDrawStrokeWidthPt((w) => Math.min(48, Number((w + 1).toFixed(1))))}
                  >
                    +
                  </button>
                </div>
                {drawMode === "pen" && penDraftPoints.length >= 2 && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm py-0 px-2 fw-bold"
                    style={{ fontSize: "0.7rem", height: 24 }}
                    onClick={() =>
                      commitDrawnPointsLayer(penDraftPoints, {
                        anchor: penDraftPoints[0].x < spec.spineBox.x ? "back" : defaultNewAnchor(),
                        closed: false,
                        smooth: false,
                        name: "Custom Drawn Line",
                        shape: "custom-path",
                      })
                    }
                    data-testid="pen-finish-line-btn"
                  >
                    Finish Line
                  </button>
                )}
                {drawMode === "pen" && penDraftPoints.length >= 3 && (
                  <button
                    type="button"
                    className="btn btn-success btn-sm py-0 px-2 fw-bold"
                    style={{ fontSize: "0.7rem", height: 24 }}
                    onClick={() =>
                      commitDrawnPointsLayer(penDraftPoints, {
                        anchor: penDraftPoints[0].x < spec.spineBox.x ? "back" : defaultNewAnchor(),
                        closed: true,
                        smooth: false,
                        name: "Custom Polygon Figure",
                        shape: "custom-path",
                      })
                    }
                    data-testid="pen-close-shape-btn"
                  >
                    Close Figure
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-outline-light btn-sm py-0 px-2"
                  style={{ fontSize: "0.7rem", height: 24 }}
                  onClick={() => {
                    setDrawMode("none");
                    setLineDraft(null);
                    setPenDraftPoints([]);
                    setPenHoverPt(null);
                    setFreehandDraft([]);
                  }}
                >
                  Cancel
                </button>
              </div>
            )}

            {viewMode === "thumbnail" ? (
              <div className="pg-amz-preview-grid w-100" style={{ maxWidth: 880 }} data-testid="cover-3d-mockup-view">
                {/* 1. Realistic 3D Standing Paperback Book Mockup! */}
                <div className="pg-amz-card text-center">
                  <div className="small text-muted fw-semibold mb-2">3D Paperback Book Mockup</div>
                  <div className="pg-book3d-scene">
                    <div className="pg-book3d">
                      <div
                        className="pg-book3d-spine"
                        style={{ background: doc.background.spineColor || doc.background.secondaryColor }}
                      />
                      <div className="pg-book3d-front">
                        <canvas ref={mockup3dCanvasRef} style={{ height: 245, width: "auto", display: "block" }} />
                      </div>
                      <div className="pg-book3d-pages" />
                    </div>
                  </div>
                </div>

                {/* 2. Amazon Search Result Card (Clean Wrapping!) */}
                <div className="pg-amz-card">
                  <div className="small text-muted fw-semibold mb-2">Amazon Search Thumbnail (160px)</div>
                  <div className="d-flex gap-3 align-items-start">
                    <div className="pg-amz-thumb-box">
                      <canvas ref={thumbCanvasSmallRef} style={{ height: 160, width: "auto", display: "block" }} />
                    </div>
                    <div className="small" style={{ minWidth: 0, flex: 1, overflowWrap: "anywhere" }}>
                      <div className="fw-bold text-dark" style={{ fontSize: "0.9rem", lineHeight: 1.28 }}>
                        {doc.copy.title}
                        {doc.copy.subtitle ? `: ${doc.copy.subtitle}` : ""}
                      </div>
                      {doc.copy.author && <div className="text-muted mt-1">by {doc.copy.author}</div>}
                      <div className="mt-1" style={{ color: "#d97706", letterSpacing: 1 }}>
                        ★★★★★ <span className="text-muted">(Preview)</span>
                      </div>
                      <div className="fw-bold mt-1" style={{ color: "#007185" }}>
                        Paperback
                      </div>
                      <div className="fw-bold text-dark">$9.99</div>
                    </div>
                  </div>
                </div>

                {/* 3. High-Res Product Detail Preview */}
                <div className="pg-amz-card text-center">
                  <div className="small text-muted fw-semibold mb-2">Amazon Product Page Size</div>
                  <div className="d-inline-block shadow-sm border rounded overflow-hidden">
                    <canvas ref={thumbCanvasMedRef} style={{ height: 245, width: "auto", display: "block" }} />
                  </div>
                </div>
              </div>
            ) : (
              <div className="pg-studio-pasteboard" data-testid="cover-pasteboard">
                {(() => {
                  const pageStackDepthPx = Math.max(17, Math.min(28, Math.round(15 + spec.pageCount * 0.08)));
                  const isCreamPaper = spec.paperStock === "bw-cream";
                  const stackRightPx = viewMode === "back" ? 6 : pageStackDepthPx;
                  const stackLeftPx = viewMode === "front" ? 12 : viewMode === "back" ? pageStackDepthPx : Math.round(pageStackDepthPx * 0.78);
                  const stackBottomPx = Math.max(15, Math.round(pageStackDepthPx * 0.9));
                  const backSpanFlex = Math.max(1, spec.trimWidth);
                  const spineSpanFlex = Math.max(0.28, spec.spineWidth);
                  const frontSpanFlex = Math.max(1, spec.trimWidth);
                  return (
                    <div
                      className="pg-kdp-book-studio"
                      data-testid="kdp-book-studio-frame"
                      style={
                        {
                          "--pg-page-stack-right": `${stackRightPx}px`,
                          "--pg-page-stack-left": `${stackLeftPx}px`,
                          "--pg-page-stack-bottom": `${stackBottomPx}px`,
                        } as React.CSSProperties
                      }
                    >
                      {/* Top Studio Book Mode & Zoom Readout */}
                      <div className="pg-kdp-studio-header">
                        <span className="pg-kdp-studio-badge">
                          <i className="pg-kdp-studio-badge-dot" />
                          {viewMode === "front"
                            ? "Book Studio · Front Cover"
                            : viewMode === "back"
                              ? "Book Studio · Back Cover"
                              : "Book Studio · Full Print Wrap"}
                        </span>
                        <span className="pg-kdp-studio-sub">
                          {isCreamPaper ? "Cream" : "White"} KDP Paper · {spec.pageCount} pages · {Math.round(zoomFactor * 100)}%
                        </span>
                      </div>

                      {/* Architectural Amazon KDP Top Width / Spine / Bleed Span Brackets */}
                      <div
                        className="pg-kdp-dims-top"
                        style={{ width: stagePixelSize.w }}
                        data-testid="kdp-book-dims-top"
                      >
                        {viewMode === "spread" ? (
                          <>
                            <div className="pg-kdp-dim-span" style={{ flex: backSpanFlex }}>
                              <span className="pg-kdp-dim-pill">
                                Back Trim {spec.trimWidth.toFixed(2)}&quot;
                              </span>
                            </div>
                            <div
                              className="pg-kdp-dim-span is-spine"
                              style={{ flex: spineSpanFlex, minWidth: 98 }}
                              title={`Amazon KDP Spine: ${spec.spineWidth.toFixed(3)}" (${spec.pageCount} pages)`}
                            >
                              <span className="pg-kdp-dim-pill">
                                Spine {spec.spineWidth.toFixed(3)}&quot;
                              </span>
                            </div>
                            <div className="pg-kdp-dim-span" style={{ flex: frontSpanFlex }}>
                              <span className="pg-kdp-dim-pill">
                                Front Trim {spec.trimWidth.toFixed(2)}&quot;
                              </span>
                            </div>
                          </>
                        ) : (
                          <div className="pg-kdp-dim-span" style={{ flex: 1 }}>
                            <span className="pg-kdp-dim-pill">
                              {viewMode === "front" ? "Front" : "Back"} Trim {spec.trimWidth.toFixed(2)}&quot; · +0.125&quot; Bleed ({(spec.trimWidth + 0.25).toFixed(2)}&quot; edge)
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="pg-kdp-book-row">
                        {/* Realistic Physical Book Assembly: Stacked Interior Pages + Matte-Black Paper Sheet + Editable Cover */}
                        <div className="pg-kdp-book-assembly">
                          {/* Physical Stacked Book Pages Peeking Out Behind the Black Backing Sheet */}
                          <div
                            className={`pg-book-pages-backdrop ${isCreamPaper ? "is-cream" : "is-white"}`}
                            data-testid="kdp-book-pages-stack"
                            aria-hidden="true"
                          >
                            <div className="pg-book-pages-bottom-grain" />
                          </div>

                          {/* Bound Paperback Spine Hinge on Front / Back Cover Views */}
                          {viewMode === "front" && (
                            <div className="pg-book-bound-hinge is-left" title={`Spine Hinge (${spec.spineWidth.toFixed(3)}")`} aria-hidden="true" />
                          )}
                          {viewMode === "back" && (
                            <div className="pg-book-bound-hinge is-right" title={`Spine Hinge (${spec.spineWidth.toFixed(3)}")`} aria-hidden="true" />
                          )}

                          {/* Matte-Black Backing Paper Sheet Right Behind the Cover */}
                          <div className="pg-book-black-page" data-testid="kdp-book-black-page">
                            <div className="pg-canvas-ruler-frame">
                              {/* Top Horizontal Inch Ruler */}
                              <div className="pg-ruler-corner" title="Inches">&Prime;</div>
                              <div className="pg-ruler-h" style={{ width: stagePixelSize.w }} aria-hidden="true">
                                {Array.from({ length: Math.floor(viewportIn.w) + 1 }, (_, inch) => (
                                  <span
                                    key={inch}
                                    className="pg-ruler-tick-h"
                                    style={{ left: `${(inch / viewportIn.w) * 100}%` }}
                                  >
                                    {inch}
                                  </span>
                                ))}
                              </div>
                              {/* Left Vertical Inch Ruler */}
                              <div className="pg-ruler-v" style={{ height: stagePixelSize.h }} aria-hidden="true">
                                {Array.from({ length: Math.floor(viewportIn.h) + 1 }, (_, inch) => (
                                  <span
                                    key={inch}
                                    className="pg-ruler-tick-v"
                                    style={{ top: `${(inch / viewportIn.h) * 100}%` }}
                                  >
                                    {inch}
                                  </span>
                                ))}
                              </div>

                <div
                  className={`pg-cover-canvas-wrap ${drawMode !== "none" ? "is-drawing" : ""} ${pointEditLayer ? "is-point-editing" : ""}`}
                  data-cover-stage
                  style={{ width: stagePixelSize.w, height: stagePixelSize.h }}
                  onPointerDown={onStagePointerDown}
                  onPointerMove={(e) => {
                    if (drawMode === "pen") {
                      const pt = clientToSpreadIn(e.clientX, e.clientY);
                      if (pt) setPenHoverPt(pt);
                    }
                  }}
                  onDoubleClick={onStageDoubleClick}
                  onContextMenu={onStageContextMenu}
                >
                <canvas ref={canvasRef} className="pg-cover-canvas" />

                {/* Live Interactive Drawing Preview & Vector Point / Node Editor Overlay */}
                {(lineDraft ||
                  penDraftPoints.length > 0 ||
                  freehandDraft.length > 1 ||
                  pointEditLayer) && (
                  <>
                    <svg
                      className="pg-cover-vector-svg"
                      viewBox="0 0 1000 1000"
                      preserveAspectRatio="none"
                    >
                      {lineDraft && (
                        <line
                          x1={((lineDraft.start.x - viewportIn.x) / viewportIn.w) * 1000}
                          y1={((lineDraft.start.y - viewportIn.y) / viewportIn.h) * 1000}
                          x2={((lineDraft.end.x - viewportIn.x) / viewportIn.w) * 1000}
                          y2={((lineDraft.end.y - viewportIn.y) / viewportIn.h) * 1000}
                          stroke={drawStrokeColor}
                          strokeWidth={Math.max(2, (drawStrokeWidthPt / 72 / viewportIn.w) * 1000)}
                          strokeLinecap="round"
                        />
                      )}
                      {freehandDraft.length > 1 && (
                        <polyline
                          fill="none"
                          stroke={drawStrokeColor}
                          strokeWidth={Math.max(2, (drawStrokeWidthPt / 72 / viewportIn.w) * 1000)}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={freehandDraft
                            .map(
                              (p) =>
                                `${((p.x - viewportIn.x) / viewportIn.w) * 1000},${((p.y - viewportIn.y) / viewportIn.h) * 1000}`,
                            )
                            .join(" ")}
                        />
                      )}
                      {penDraftPoints.length > 0 && (
                        <>
                          <polyline
                            fill="none"
                            stroke={drawStrokeColor}
                            strokeWidth={Math.max(2, (drawStrokeWidthPt / 72 / viewportIn.w) * 1000)}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={[...penDraftPoints, ...(penHoverPt ? [penHoverPt] : [])]
                              .map(
                                (p) =>
                                  `${((p.x - viewportIn.x) / viewportIn.w) * 1000},${((p.y - viewportIn.y) / viewportIn.h) * 1000}`,
                              )
                              .join(" ")}
                          />
                          {penDraftPoints.map((p, idx) => (
                            <circle
                              key={idx}
                              cx={((p.x - viewportIn.x) / viewportIn.w) * 1000}
                              cy={((p.y - viewportIn.y) / viewportIn.h) * 1000}
                              r={idx === 0 && penDraftPoints.length >= 3 ? 11 : 7}
                              fill={idx === 0 && penDraftPoints.length >= 3 ? "#22c55e" : "#ffffff"}
                              stroke="#1e293b"
                              strokeWidth={2.5}
                            />
                          ))}
                        </>
                      )}
                      {pointEditOverlayData && (
                        <polyline
                          fill="none"
                          stroke="#2563eb"
                          strokeWidth={2.2}
                          strokeDasharray="7 5"
                          points={pointEditOverlayData.polyStr}
                        />
                      )}
                    </svg>

                    {pointEditOverlayData && (
                      <>
                        {/* Midpoint '+' Handles — click or drag to insert a new point along any segment */}
                        {pointEditOverlayData.midpoints.map((mid) => (
                          <button
                            key={`mid-${mid.segIdx}`}
                            type="button"
                            data-vector-handle
                            data-testid={`shape-midpoint-add-${mid.segIdx}`}
                            className="pg-vector-midpoint-handle"
                            style={{ left: `${mid.leftPct}%`, top: `${mid.topPct}%` }}
                            title="Click or drag to add a new point here"
                            onPointerDown={(e) => startMidpointInsertDrag(e, mid.segIdx)}
                          />
                        ))}

                        {/* Draggable & Deletable Vertex Handles */}
                        {pointEditOverlayData.vertices.map((v) => (
                          <button
                            key={`pt-${v.idx}`}
                            type="button"
                            data-vector-handle
                            data-testid={`shape-point-handle-${v.idx}`}
                            className={`pg-vector-vertex-handle ${selectedPointIdx === v.idx ? "is-selected" : ""}`}
                            style={{ left: `${v.leftPct}%`, top: `${v.topPct}%` }}
                            title={`Point #${v.idx + 1} · Drag to move · Double-click, Alt-click, Right-click, or press Delete to remove`}
                            onPointerDown={(e) => startVertexPointDrag(e, v.idx)}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              removeShapePointAt(pointEditOverlayData.layer, v.idx);
                            }}
                            onContextMenu={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              removeShapePointAt(pointEditOverlayData.layer, v.idx);
                            }}
                          />
                        ))}
                      </>
                    )}
                  </>
                )}

                {gradBallOverlayData && (
                  <>
                    <svg
                      className="pg-cover-vector-svg"
                      viewBox="0 0 1000 1000"
                      preserveAspectRatio="none"
                    >
                      <line
                        x1={gradBallOverlayData.ballLeftPct * 10}
                        y1={gradBallOverlayData.ballTopPct * 10}
                        x2={gradBallOverlayData.spreadLeftPct * 10}
                        y2={gradBallOverlayData.spreadTopPct * 10}
                        stroke="#ffffff"
                        strokeWidth={3.2}
                        strokeDasharray="8 5"
                        opacity={0.92}
                      />
                      <line
                        x1={gradBallOverlayData.ballLeftPct * 10}
                        y1={gradBallOverlayData.ballTopPct * 10}
                        x2={gradBallOverlayData.spreadLeftPct * 10}
                        y2={gradBallOverlayData.spreadTopPct * 10}
                        stroke="#4f46e5"
                        strokeWidth={1.8}
                        strokeDasharray="8 5"
                      />
                    </svg>
                    <button
                      type="button"
                      data-vector-handle
                      data-testid="canvas-gradient-ball"
                      className="pg-canvas-grad-ball"
                      style={{
                        left: `${gradBallOverlayData.ballLeftPct}%`,
                        top: `${gradBallOverlayData.ballTopPct}%`,
                        background: gradBallOverlayData.centerColor,
                      }}
                      title="Drag gradient center ball anywhere on the cover"
                      onPointerDown={(e) => startGradBallDrag(e, "center")}
                    />
                    <button
                      type="button"
                      data-vector-handle
                      data-testid="canvas-gradient-spread-handle"
                      className="pg-canvas-grad-spread-knob"
                      style={{
                        left: `${gradBallOverlayData.spreadLeftPct}%`,
                        top: `${gradBallOverlayData.spreadTopPct}%`,
                      }}
                      title="Drag to rotate gradient angle & adjust spread (Shift = 15° steps)"
                      onPointerDown={(e) => startGradBallDrag(e, "spread")}
                    />
                  </>
                )}

                {snapGuides.map((g, idx) =>
                  g.axis === "x" ? (
                    <div
                      key={idx}
                      className="pg-cover-snap-x"
                      style={{ left: `${((g.posIn - viewportIn.x) / viewportIn.w) * 100}%` }}
                    />
                  ) : (
                    <div
                      key={idx}
                      className="pg-cover-snap-y"
                      style={{ top: `${((g.posIn - viewportIn.y) / viewportIn.h) * 100}%` }}
                    />
                  ),
                )}

                {selectionOverlay && (
                  <div
                    className={`pg-cover-sel-box ${selectionOverlay.locked ? "is-locked" : ""}`}
                    style={{
                      left: `${selectionOverlay.leftPct}%`,
                      top: `${selectionOverlay.topPct}%`,
                      width: `${selectionOverlay.widthPct}%`,
                      height: `${selectionOverlay.heightPct}%`,
                      transform: selectionOverlay.rotationDeg ? `rotate(${selectionOverlay.rotationDeg}deg)` : undefined,
                    }}
                  >
                    {liveHud && <div className="pg-cover-live-hud">{liveHud}</div>}

                    {!liveHud && !editingId && !selectionOverlay.isSpine && (
                      <div
                        className={`pg-cover-float-bar ${selectionOverlay.nearTop ? "is-below" : ""}`}
                        data-floating-bar
                        onPointerDown={(e) => e.stopPropagation()}
                      >
                        {canLayerTakeLabel(selectedLayer) && !selectionOverlay.locked && (
                          <button
                            type="button"
                            title="Edit label or text directly on the cover"
                            onClick={() => selectedLayer && setEditingId(selectedLayer.id)}
                            data-testid="float-edit-label-btn"
                          >
                            <BsPencilSquare />{" "}
                            {selectedLayer?.kind === "shape" &&
                            !isPuzzleVectorKind(selectedLayer.shape) &&
                            !selectedLayer.labelText?.trim()
                              ? "+ Label"
                              : "Edit"}
                          </button>
                        )}
                        {selectedLayer?.kind === "shape" &&
                          !isPuzzleVectorKind(selectedLayer.shape) &&
                          !selectionOverlay.locked && (
                            <>
                              <button
                                type="button"
                                title={
                                  pointEditLayer?.id === selectedLayer.id
                                    ? "Finish editing shape points"
                                    : "Edit, drag, add, or remove individual points"
                                }
                                onClick={() => {
                                  if (pointEditLayer?.id === selectedLayer.id) {
                                    setPointEditId(null);
                                    setSelectedPointIdx(null);
                                  } else {
                                    enterShapePointEditor(selectedLayer);
                                  }
                                }}
                                data-testid="float-edit-points-btn"
                              >
                                {pointEditLayer?.id === selectedLayer.id ? "✓ Done" : "⬠ Points"}
                              </button>
                              {pointEditLayer &&
                                pointEditLayer.id === selectedLayer.id &&
                                selectedPointIdx !== null && (
                                  <button
                                    type="button"
                                    className="is-danger"
                                    title="Remove selected point (Delete / Backspace)"
                                    onClick={() => removeShapePointAt(pointEditLayer, selectedPointIdx)}
                                    data-testid="float-delete-point-btn"
                                  >
                                    − Pt #{selectedPointIdx + 1}
                                  </button>
                                )}
                              {pointEditLayer && pointEditLayer.id === selectedLayer.id && (
                                <button
                                  type="button"
                                  title="Toggle smooth curves vs sharp polygon corners"
                                  onClick={() =>
                                    updateLayer(pointEditLayer.id, (l) =>
                                      l.kind === "shape" ? { ...l, customSmooth: !l.customSmooth } : l,
                                    )
                                  }
                                  data-testid="float-smooth-points-btn"
                                >
                                  {pointEditLayer.customSmooth ? "Sharp" : "Smooth"}
                                </button>
                              )}
                            </>
                          )}
                        {selectedLayer?.kind === "shape" &&
                          isSplittableCompositeShape(selectedLayer.shape) &&
                          !selectionOverlay.locked && (
                            <button
                              type="button"
                              title="Break into separate movable paper sheets & pencils"
                              onClick={() => splitSelectedCompositeProp(selectedLayer)}
                            >
                              ✂ Split Props
                            </button>
                          )}
                        {!selectionOverlay.locked && (
                          <button type="button" title="Center horizontally" onClick={() => alignSelectedOnPanel("center")}>
                            Center
                          </button>
                        )}
                        {!selectionOverlay.locked && (
                          <button type="button" title="Duplicate" onClick={duplicateSelected}>
                            <BsCopy />
                          </button>
                        )}
                        <button
                          type="button"
                          title={selectionOverlay.locked ? "Unlock" : "Lock"}
                          onClick={() =>
                            selectedLayer && updateLayer(selectedLayer.id, (l) => ({ ...l, locked: !l.locked }))
                          }
                        >
                          {selectionOverlay.locked ? <BsLock /> : <BsUnlock />}
                        </button>
                        {!selectionOverlay.locked && selectedLayer && (
                          <button type="button" className="is-danger" title="Delete" onClick={() => deleteLayerById(selectedLayer.id)}>
                            <BsTrash />
                          </button>
                        )}
                      </div>
                    )}

                    {editingLayer &&
                      editingLayer.id === selectedLayer?.id &&
                      canLayerTakeLabel(editingLayer) && (
                        <textarea
                          ref={inlineInputRef}
                          data-inline-editor
                          className="pg-cover-inline-editor"
                          value={getLayerInlineEditValue(editingLayer)}
                          placeholder="Type label (Shift+Enter for 2nd line)…"
                          onPointerDown={(e) => e.stopPropagation()}
                          onKeyDown={(e) => {
                            if (
                              e.key === "Escape" ||
                              (e.key === "Enter" &&
                                !e.shiftKey &&
                                (editingLayer.kind === "badge" ||
                                  editingLayer.kind === "shape" ||
                                  editingLayer.kind === "puzzle-card"))
                            ) {
                              e.preventDefault();
                              setEditingId(null);
                            }
                          }}
                          onBlur={() => setEditingId(null)}
                          onChange={(e) => applyLayerInlineEditValue(editingLayer.id, e.target.value)}
                        />
                      )}

                    {!selectionOverlay.locked &&
                      !selectionOverlay.isSpine &&
                      !editingId &&
                      pointEditLayer?.id !== selectedLayer?.id && (
                      <>
                        <span className="pg-cover-rot-stem" aria-hidden="true" />
                        <span
                          className="pg-cover-rot-handle"
                          title="Drag to rotate (Shift = 15° steps)"
                          onPointerDown={(e) => startHandleDrag(e, "rotate")}
                        />
                        {(["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const).map((h) => (
                          <span
                            key={h}
                            className={`pg-cover-handle is-${h} ${h === "e" || h === "w" ? "is-side" : ""}`}
                            title={
                              h.length === 2
                                ? "Drag corner to scale size"
                                : "Drag edge to adjust width / height"
                            }
                            onPointerDown={(e) => startHandleDrag(e, h)}
                          />
                        ))}
                      </>
                    )}
                  </div>
                )}
                </div>
                            </div>
                          </div>
                        </div>

                        {/* Right-Side Vertical Amazon KDP Height & Bleed Dimension Bracket */}
                        <div className="pg-kdp-dims-right" data-testid="kdp-book-dims-right">
                          <div className="pg-kdp-dim-right-card">
                            <span className="pg-kdp-dim-right-main">
                              {spec.trimHeight.toFixed(2)}&quot; Trim H
                            </span>
                            <span className="pg-kdp-dim-right-sub">
                              {spec.fullHeight.toFixed(2)}&quot; w/ Bleed
                            </span>
                            <span className="pg-kdp-dim-right-sub">
                              {spec.pixelHeight} px · 300 DPI
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Bottom KDP Full-Wrap, Bleed, Safe Zone & Paper Stock Measurements */}
                      <div className="pg-kdp-dims-bottom" data-testid="kdp-book-dims-bottom">
                        <span className="pg-kdp-spec-chip">
                          <i className="pg-kdp-spec-swatch" style={{ background: "#0b0f17", border: "1px solid #475569" }} />
                          Full KDP Wrap {spec.fullWidth.toFixed(3)}&quot; × {spec.fullHeight.toFixed(3)}&quot; ({spec.pixelWidth} × {spec.pixelHeight} px)
                        </span>
                        <span className="pg-kdp-spec-chip">
                          <i className="pg-kdp-spec-swatch" style={{ background: "#ef4444" }} />
                          0.125&quot; Bleed
                        </span>
                        <span className="pg-kdp-spec-chip">
                          <i className="pg-kdp-spec-swatch" style={{ background: "#22c55e" }} />
                          0.25&quot; Safe Margin
                        </span>
                        <span className="pg-kdp-spec-chip">
                          <i
                            className="pg-kdp-spec-swatch"
                            style={{
                              background: isCreamPaper ? "#fef3c7" : "#ffffff",
                              border: "1px solid #94a3b8",
                            }}
                          />
                          Spine {spec.spineWidth.toFixed(3)}&quot; · {spec.pageCount}p {isCreamPaper ? "Cream" : "White"} Pages
                        </span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* Right-Click Desktop Image Editor Context Menu */}
            {contextMenu && (
              <div
                className="pg-canvas-context-menu"
                style={{ left: contextMenu.x, top: contextMenu.y }}
                onPointerDown={(e) => e.stopPropagation()}
                data-testid="canvas-context-menu"
              >
                {(() => {
                  if (contextMenu.layerId === "__background__") {
                    return (
                      <>
                        <div className="pg-ctx-menu-hdr">Cover Background &amp; FX</div>
                        <button
                          type="button"
                          onClick={() => {
                            setPointEditId(null);
                            setDrawMode("line");
                            setActiveTool("shapes");
                            setContextMenu(null);
                          }}
                        >
                          ╱ Draw Line on Cover
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPointEditId(null);
                            setDrawMode("pen");
                            setActiveTool("shapes");
                            setContextMenu(null);
                          }}
                        >
                          ✒ Draw Custom Polygon Figure
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(null);
                            setActiveTool("colors");
                            setBgSubTab("presets");
                            setDrawerOpen(true);
                            setContextMenu(null);
                          }}
                        >
                          <BsPalette /> 1-Click Background FX
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            commitDoc({
                              ...doc,
                              background: {
                                ...doc.background,
                                lightEffect: "bokeh-orbs",
                                lightIntensity: 0.72,
                              },
                            });
                            setContextMenu(null);
                          }}
                        >
                          <BsStars /> Add Bokeh Glow FX
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            commitDoc({
                              ...doc,
                              background: {
                                ...doc.background,
                                lightEffect: "gold-stardust",
                                lightColor: "#fde047",
                                lightIntensity: 0.8,
                              },
                            });
                            setContextMenu(null);
                          }}
                        >
                          <BsStars /> Add Gold Stardust FX
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setContextMenu(null);
                            bgFileInputRef.current?.click();
                          }}
                        >
                          <BsUpload /> Upload Background Photo
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setContextMenu(null);
                            void generateAiBackgroundArt();
                          }}
                        >
                          <BsMagic /> Generate AI Background
                        </button>
                        <hr className="my-1" />
                        <button
                          type="button"
                          onClick={() => {
                            commitDoc(autoFixCoverMargins(doc, spec));
                            setContextMenu(null);
                            toast.success("Snapped all layers inside KDP safe zones.");
                          }}
                        >
                          <BsCheckCircleFill /> Snap All into KDP Safe Zones
                        </button>
                      </>
                    );
                  }
                  const target = doc.layers.find((l) => l.id === contextMenu.layerId);
                  if (!target) return null;
                  return (
                    <>
                      <div className="pg-ctx-menu-hdr">{target.name}</div>
                      {(target.kind === "text" || target.kind === "badge") && !target.locked && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(target.id);
                            setContextMenu(null);
                          }}
                        >
                          <BsPencilSquare /> Edit Text on Cover
                        </button>
                      )}
                      {target.kind === "shape" && !isPuzzleVectorKind(target.shape) && !target.locked && (
                        <button
                          type="button"
                          onClick={() => {
                            enterShapePointEditor(target);
                            setContextMenu(null);
                          }}
                        >
                          <BsHexagon /> ⬠ Edit Shape Points (Remove / Sculpt)
                        </button>
                      )}
                      {target.kind === "shape" && isSplittableCompositeShape(target.shape) && !target.locked && (
                        <button
                          type="button"
                          onClick={() => {
                            splitSelectedCompositeProp(target);
                            setContextMenu(null);
                          }}
                        >
                          <BsPuzzle /> ✂ Split into Individual Props
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          duplicateSelected();
                          setContextMenu(null);
                        }}
                      >
                        <BsCopy /> Duplicate Layer
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          alignSelectedOnPanel("center");
                          setContextMenu(null);
                        }}
                      >
                        <BsAlignCenter /> Center Horizontally
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          alignSelectedOnPanel("middle");
                          setContextMenu(null);
                        }}
                      >
                        <BsAlignMiddle /> Center Vertically
                      </button>
                      <hr className="my-1" />
                      <button
                        type="button"
                        onClick={() => {
                          moveLayerZExtreme(target.id, "front");
                          setContextMenu(null);
                        }}
                      >
                        <BsArrowUp /> Bring to Front
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          moveLayerZ(target.id, 1);
                          setContextMenu(null);
                        }}
                      >
                        <BsArrowUp /> Bring Forward
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          moveLayerZ(target.id, -1);
                          setContextMenu(null);
                        }}
                      >
                        <BsArrowDown /> Send Backward
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          moveLayerZExtreme(target.id, "back");
                          setContextMenu(null);
                        }}
                      >
                        <BsArrowDown /> Send to Back
                      </button>
                      <hr className="my-1" />
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(null);
                          setActiveTool("colors");
                          setDrawerOpen(true);
                          setContextMenu(null);
                        }}
                      >
                        <BsPalette /> Edit Background &amp; FX
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          updateLayer(target.id, (l) => ({ ...l, locked: !l.locked }));
                          setContextMenu(null);
                        }}
                      >
                        {target.locked ? <BsUnlock /> : <BsLock />} {target.locked ? "Unlock Layer" : "Lock Layer"}
                      </button>
                      {!target.locked && (
                        <button
                          type="button"
                          className="is-danger"
                          onClick={() => {
                            deleteLayerById(target.id);
                            setContextMenu(null);
                          }}
                        >
                          <BsTrash /> Delete Layer
                        </button>
                      )}
                    </>
                  );
                })()}
              </div>
            )}
          </div>

          {/* Floating Canva / Adobe Express Bottom-Right Canvas Zoom Bar */}
          {viewMode !== "thumbnail" && (
            <div className="pg-canvas-zoom-dock" data-testid="canvas-zoom-dock">
              <button
                type="button"
                title="Zoom out (down to 25%)"
                onClick={() => setZoomFactor((z) => Math.max(0.25, Math.round((z - 0.1) * 100) / 100))}
                data-testid="canvas-zoom-out"
              >
                −
              </button>
              <input
                type="range"
                className="pg-canvas-zoom-slider"
                min={0.25}
                max={2.5}
                step={0.05}
                value={zoomFactor}
                onChange={(e) => setZoomFactor(Number(e.target.value))}
                aria-label="Canvas zoom level"
                data-testid="canvas-zoom-slider"
              />
              <button
                type="button"
                title="Zoom in (up to 250%)"
                onClick={() => setZoomFactor((z) => Math.min(2.5, Math.round((z + 0.1) * 100) / 100))}
                data-testid="canvas-zoom-in"
              >
                +
              </button>
              <span className="pg-canvas-zoom-pct" data-testid="canvas-zoom-readout">
                {Math.round(zoomFactor * 100)}%
              </span>
              <button
                type="button"
                className={zoomFactor === 1 ? "is-fit-active" : ""}
                onClick={() => setZoomFactor(1)}
                title="Fit cover comfortably with generous workspace margin"
                data-testid="canvas-zoom-fit-btn"
              >
                Fit
              </button>
            </div>
          )}
        </div>

        {/* 3D. RIGHT-HAND ON-DEMAND TABBED STUDIO PROPERTIES PANEL */}
        {inspectorOpen && (
          <aside className="pg-studio-inspector" data-testid="cover-properties-inspector">
            <div className="pg-flyout-header">
              <div className="pg-flyout-title-wrap">
                <span className="pg-flyout-icon-badge">
                  <BsSliders size={14} />
                </span>
                <div className="min-w-0">
                  <div className="pg-flyout-title text-truncate">
                    {selectedLayer ? selectedLayer.name : "Cover Backdrop"}
                  </div>
                  <div className="pg-flyout-sub text-truncate">
                    {selectedLayer ? `${selectedLayer.kind} properties` : "Canvas & print surface"}
                  </div>
                </div>
              </div>
              <div className="pg-flyout-hdr-actions">
                {selectedLayer && (
                  <>
                    <button
                      type="button"
                      className={`pg-flyout-pill-btn ${selectedLayer.locked ? "active" : ""}`}
                      title={selectedLayer.locked ? "Unlock layer" : "Lock layer"}
                      onClick={() => updateLayer(selectedLayer.id, (l) => ({ ...l, locked: !l.locked }))}
                    >
                      {selectedLayer.locked ? <BsLock /> : <BsUnlock />}
                    </button>
                    <button
                      type="button"
                      className="pg-flyout-pill-btn"
                      title="Switch to Cover Backdrop settings"
                      onClick={() => setSelectedId(null)}
                    >
                      Backdrop
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="pg-flyout-close-btn"
                  title="Close Properties panel (Esc)"
                  aria-label="Close Properties panel"
                  onClick={() => setInspectorOpen(false)}
                  data-testid="inspector-close-btn"
                >
                  ×
                </button>
              </div>
            </div>

            {/* Clean 3-Tab Switcher (No More Endless Vertical Wall!) */}
            <div className="pg-insp-tabs" role="tablist" aria-label="Properties sections">
              <button
                type="button"
                role="tab"
                aria-selected={inspectorTab === "style"}
                className={`pg-insp-tab-btn ${inspectorTab === "style" ? "active" : ""}`}
                onClick={() => setInspectorTab("style")}
                data-testid="insp-tab-style"
              >
                {selectedLayer ? "Style" : "Gradient"}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={inspectorTab === "effects"}
                className={`pg-insp-tab-btn ${inspectorTab === "effects" ? "active" : ""}`}
                onClick={() => setInspectorTab("effects")}
                data-testid="insp-tab-effects"
              >
                {selectedLayer?.kind === "text"
                  ? "3D & Spacing"
                  : selectedLayer?.kind === "image"
                    ? "Filters"
                    : "Effects"}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={inspectorTab === "arrange"}
                className={`pg-insp-tab-btn ${inspectorTab === "arrange" ? "active" : ""}`}
                onClick={() => setInspectorTab("arrange")}
                data-testid="insp-tab-arrange"
              >
                {selectedLayer ? "Arrange" : "BG Photo"}
              </button>
            </div>

            {/* Universal 16-Color Quick Swatches (Shown on Style / Gradient Tab) */}
            {inspectorTab === "style" && (
              <div className="pg-insp-section mb-2">
                <div className="pg-insp-heading">Quick Color Swatches</div>
                <div className="pg-swatch-bar">
                  {QUICK_KDP_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className="pg-swatch-dot"
                      style={{ background: hex }}
                      title={`Apply ${hex}`}
                      onClick={() => applySwatchToActiveTarget(hex)}
                    />
                  ))}
                </div>
              </div>
            )}

            {!selectedLayer ? (
              /* ---- BACKDROP & GRADIENT INSPECTOR WHEN NO ITEM IS SELECTED ---- */
              <div className="d-grid gap-2 small">
                {inspectorTab === "style" && (
                  <div className="pg-insp-section">
                    <div className="pg-insp-heading">Multi-Stop Cover Gradient</div>
                  <GradientStopEditor
                    testIdPrefix="insp-bg"
                    mode={doc.background.mode}
                    modeOptions={BG_MODES}
                    onModeChange={handleBgGradientModeChange}
                    stops={resolveGradientStops(
                      doc.background.gradientStops,
                      doc.background.primaryColor,
                      doc.background.midColor,
                      doc.background.secondaryColor || doc.background.primaryColor,
                    )}
                    selectedStopIdx={activeGradStopIdx}
                    onSelectStopIdx={setActiveGradStopIdx}
                    onStopsChange={handleBgGradientStopsChange}
                    angleDeg={doc.background.angleDeg ?? 135}
                    onAngleChange={(deg) =>
                      commitDoc({ ...doc, background: { ...doc.background, angleDeg: deg } })
                    }
                    centerX={doc.background.gradientCenterX ?? 0.5}
                    centerY={doc.background.gradientCenterY ?? (doc.background.mode === "radial" ? 0.43 : 0.5)}
                    onCenterChange={(cx, cy) =>
                      commitDoc({
                        ...doc,
                        background: { ...doc.background, gradientCenterX: cx, gradientCenterY: cy },
                      })
                    }
                    radiusScale={doc.background.gradientRadius ?? 1}
                    onRadiusChange={(r) =>
                      commitDoc({ ...doc, background: { ...doc.background, gradientRadius: r } })
                    }
                    paletteColors={QUICK_KDP_SWATCHES}
                    showCanvasBall={showCanvasGradBall}
                    onToggleCanvasBall={() => setShowCanvasGradBall((v) => !v)}
                  />

                  <div className="d-flex flex-wrap gap-2 align-items-center mt-2">
                    {doc.background.mode === "solid" && (
                      <label className="pg-ctx-swatch-lbl">
                        Fill Color
                        <input
                          type="color"
                          className="form-control form-control-color form-control-sm pg-ctx-color"
                          value={doc.background.primaryColor}
                          onChange={(e) => {
                            const c = e.target.value;
                            commitDoc({
                              ...doc,
                              background: { ...doc.background, primaryColor: c },
                              layers: adaptLayersForBackdropContrast(doc.layers, c, doc.background.accentColor),
                            });
                          }}
                        />
                      </label>
                    )}
                    <label className="pg-ctx-swatch-lbl">
                      Pattern / Border Accent
                      <input
                        type="color"
                        className="form-control form-control-color form-control-sm pg-ctx-color"
                        value={doc.background.accentColor}
                        onChange={(e) =>
                          commitDoc({ ...doc, background: { ...doc.background, accentColor: e.target.value } })
                        }
                      />
                    </label>
                  </div>
                  </div>
                )}

                {inspectorTab === "effects" && (
                  <>
                <div className="pg-insp-section">
                  <div className="pg-insp-heading">Lighting &amp; Atmosphere FX</div>
                  <div className="d-flex gap-2 align-items-center mb-2">
                    <select
                      className="form-select form-select-sm flex-grow-1"
                      value={doc.background.lightEffect ?? "none"}
                      onChange={(e) =>
                        commitDoc({
                          ...doc,
                          background: {
                            ...doc.background,
                            lightEffect: e.target.value as CoverLightEffect,
                            lightIntensity: doc.background.lightIntensity ?? 0.65,
                          },
                        })
                      }
                    >
                      {LIGHT_EFFECT_OPTIONS.map((fx) => (
                        <option key={fx.value} value={fx.value}>
                          {fx.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="color"
                      title="Light FX color"
                      className="form-control form-control-color form-control-sm pg-ctx-color"
                      value={doc.background.lightColor || doc.background.accentColor}
                      onChange={(e) =>
                        commitDoc({ ...doc, background: { ...doc.background, lightColor: e.target.value } })
                      }
                    />
                  </div>
                  {doc.background.lightEffect && doc.background.lightEffect !== "none" && (
                    <div>
                      <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                        <span>FX Intensity</span>
                        <span>{Math.round((doc.background.lightIntensity ?? 0.65) * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        className="form-range"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={doc.background.lightIntensity ?? 0.65}
                        onChange={(e) =>
                          commitDoc({
                            ...doc,
                            background: { ...doc.background, lightIntensity: Number(e.target.value) },
                          })
                        }
                      />
                    </div>
                  )}
                  <div className="d-flex gap-1 mt-2">
                    <button
                      type="button"
                      className="btn btn-outline-primary btn-sm flex-grow-1 py-1"
                      style={{ fontSize: "0.72rem" }}
                      onClick={() => bgFileInputRef.current?.click()}
                    >
                      <BsUpload /> BG Photo
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm flex-grow-1 py-1"
                      style={{ fontSize: "0.72rem" }}
                      disabled={aiBusy}
                      onClick={() => void generateAiBackgroundArt()}
                    >
                      <BsStars /> AI BG
                    </button>
                  </div>
                </div>

                <div className="pg-insp-section">
                  <div className="pg-insp-heading">Wallpaper Texture &amp; Binding</div>
                  <label className="small fw-semibold mb-1">Cover Pattern</label>
                  <select
                    className="form-select form-select-sm mb-2"
                    value={doc.background.pattern}
                    onChange={(e) =>
                      commitDoc({
                        ...doc,
                        background: {
                          ...doc.background,
                          pattern: e.target.value as CoverPatternKind,
                          patternOpacity:
                            e.target.value === "letter-grid"
                              ? Math.max(0.32, doc.background.patternOpacity)
                              : Math.max(0.14, doc.background.patternOpacity),
                        },
                      })
                    }
                  >
                    {PATTERNS.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>

                  {doc.background.pattern !== "none" && (
                    <div className="mb-2">
                      <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                        <span>Pattern Strength</span>
                        <span>{Math.round(doc.background.patternOpacity * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        className="form-range"
                        min={0.04}
                        max={0.62}
                        step={0.02}
                        value={doc.background.patternOpacity}
                        onChange={(e) =>
                          commitDoc({
                            ...doc,
                            background: { ...doc.background, patternOpacity: Number(e.target.value) },
                          })
                        }
                      />
                    </div>
                  )}

                  <label className="small fw-semibold mb-1">Border / Spiral Binding</label>
                  <select
                    className="form-select form-select-sm mb-2"
                    value={doc.background.borderDecor ?? "none"}
                    onChange={(e) =>
                      commitDoc({
                        ...doc,
                        background: { ...doc.background, borderDecor: e.target.value as CoverBorderDecor },
                      })
                    }
                  >
                    {BORDER_DECOR_OPTIONS.map((b) => (
                      <option key={b.value} value={b.value}>
                        {b.label}
                      </option>
                    ))}
                  </select>

                  <div>
                    <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                      <span>Edge Vignette</span>
                      <span>{Math.round((doc.background.vignetteStrength ?? 0) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      className="form-range"
                      min={0}
                      max={0.7}
                      step={0.05}
                      value={doc.background.vignetteStrength ?? 0}
                      onChange={(e) =>
                        commitDoc({
                          ...doc,
                          background: { ...doc.background, vignetteStrength: Number(e.target.value) },
                        })
                      }
                    />
                  </div>
                </div>
                  </>
                )}

                {inspectorTab === "arrange" && (
                  <div className="pg-insp-section d-grid gap-2">
                    <div className="pg-insp-heading mb-0">Background Photo &amp; AI Art</div>
                    <button
                      type="button"
                      className="btn btn-outline-primary btn-sm py-1 fw-semibold"
                      onClick={() => bgFileInputRef.current?.click()}
                    >
                      <BsUpload /> Upload Cover Background Photo
                    </button>
                    {(doc.background.bgImageSrc || doc.background.bgMotif) && (
                      <button
                        type="button"
                        className="btn btn-outline-danger btn-sm py-1"
                        onClick={() =>
                          commitDoc({
                            ...doc,
                            background: { ...doc.background, bgImageSrc: undefined, bgMotif: undefined },
                          })
                        }
                      >
                        Remove Background Image
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary btn-sm py-1 fw-semibold"
                      disabled={aiBusy}
                      onClick={() => void generateAiBackgroundArt()}
                    >
                      <BsStars /> {aiBusy ? "Generating…" : "Generate AI Cover Background"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-light border btn-sm py-1"
                      onClick={() => {
                        setActiveTool("images");
                        setImageSubTab("stock");
                        setDrawerOpen(true);
                      }}
                    >
                      Browse Free 300-DPI Stock Photos →
                    </button>
                  </div>
                )}
              </div>
            ) : (
              /* ---- SELECTED LAYER TABBED STUDIO PROPERTIES ---- */
              <div className="d-grid gap-2 small">
                {/* TAB 3: ARRANGE (Exact Position, Size, Angle, Skew, Align & Blend) */}
                {inspectorTab === "arrange" && (
                <div className="pg-insp-section">
                  <div className="pg-insp-heading">Position &amp; Transform</div>
                  <div className="pg-insp-xy-grid">
                    <label>
                      <span>X (in)</span>
                      <input
                        type="number"
                        step={0.05}
                        disabled={selectedLayer.locked}
                        value={Number(selectedLayer.x.toFixed(2))}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, (l) => ({ ...l, x: Number(e.target.value) || 0 }))
                        }
                        data-testid="insp-pos-x"
                      />
                    </label>
                    <label>
                      <span>Y (in)</span>
                      <input
                        type="number"
                        step={0.05}
                        disabled={selectedLayer.locked}
                        value={Number(selectedLayer.y.toFixed(2))}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, (l) => ({ ...l, y: Number(e.target.value) || 0 }))
                        }
                        data-testid="insp-pos-y"
                      />
                    </label>
                    <label>
                      <span>W (in)</span>
                      <input
                        type="number"
                        step={0.05}
                        min={0.25}
                        disabled={selectedLayer.locked}
                        value={Number(selectedLayer.w.toFixed(2))}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, (l) => ({
                            ...l,
                            w: Math.max(0.25, Number(e.target.value) || 0.5),
                          }))
                        }
                        data-testid="insp-size-w"
                      />
                    </label>
                    <label>
                      <span>H (in)</span>
                      <input
                        type="number"
                        step={0.05}
                        min={0.2}
                        disabled={selectedLayer.locked}
                        value={Number(selectedLayer.h.toFixed(2))}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, (l) => ({
                            ...l,
                            h: Math.max(0.2, Number(e.target.value) || 0.5),
                          }))
                        }
                        data-testid="insp-size-h"
                      />
                    </label>
                    <label>
                      <span>Angle°</span>
                      <input
                        type="number"
                        step={1}
                        min={-180}
                        max={180}
                        disabled={selectedLayer.locked}
                        value={Math.round(selectedLayer.rotationDeg)}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, (l) => ({ ...l, rotationDeg: Number(e.target.value) || 0 }))
                        }
                      />
                    </label>
                    <label>
                      <span>Skew°</span>
                      <input
                        type="number"
                        step={1}
                        min={-35}
                        max={35}
                        disabled={selectedLayer.locked}
                        value={Math.round(selectedLayer.skewXDeg ?? 0)}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, (l) => ({
                            ...l,
                            skewXDeg: Math.max(-35, Math.min(35, Number(e.target.value) || 0)),
                          }))
                        }
                      />
                    </label>
                  </div>

                  {/* 6-Way Align Bar */}
                  <div className="pg-insp-btn-strip mt-2">
                    <button type="button" title="Align Left" onClick={() => alignSelectedOnPanel("left")}>
                      <BsAlignStart />
                    </button>
                    <button type="button" title="Center Horizontally" onClick={() => alignSelectedOnPanel("center")}>
                      <BsAlignCenter />
                    </button>
                    <button type="button" title="Align Right" onClick={() => alignSelectedOnPanel("right")}>
                      <BsAlignEnd />
                    </button>
                    <button type="button" title="Align Top" onClick={() => alignSelectedOnPanel("top")}>
                      <BsAlignTop />
                    </button>
                    <button type="button" title="Center Vertically" onClick={() => alignSelectedOnPanel("middle")}>
                      <BsAlignMiddle />
                    </button>
                    <button type="button" title="Align Bottom" onClick={() => alignSelectedOnPanel("bottom")}>
                      <BsAlignBottom />
                    </button>
                  </div>

                  {/* Z-Order & Flip Bar */}
                  <div className="pg-insp-btn-strip mt-1">
                    <button type="button" title="Bring to Front" onClick={() => moveLayerZExtreme(selectedLayer.id, "front")}>
                      Front
                    </button>
                    <button type="button" title="Bring Forward" onClick={() => moveLayerZ(selectedLayer.id, 1)}>
                      <BsArrowUp />
                    </button>
                    <button type="button" title="Send Backward" onClick={() => moveLayerZ(selectedLayer.id, -1)}>
                      <BsArrowDown />
                    </button>
                    <button type="button" title="Send to Back" onClick={() => moveLayerZExtreme(selectedLayer.id, "back")}>
                      Back
                    </button>
                    <button
                      type="button"
                      className={selectedLayer.flipX ? "active" : ""}
                      title="Flip Horizontal"
                      onClick={() => updateLayer(selectedLayer.id, (l) => ({ ...l, flipX: !l.flipX }))}
                    >
                      <BsSymmetryVertical />
                    </button>
                    <button
                      type="button"
                      className={selectedLayer.flipY ? "active" : ""}
                      title="Flip Vertical"
                      onClick={() => updateLayer(selectedLayer.id, (l) => ({ ...l, flipY: !l.flipY }))}
                    >
                      <BsSymmetryHorizontal />
                    </button>
                  </div>

                  <div className="row g-2 align-items-center mt-1">
                    <div className="col-6">
                      <label className="mb-0" style={{ fontSize: "0.7rem" }}>Blend Mode</label>
                      <select
                        className="form-select form-select-sm"
                        value={selectedLayer.blendMode ?? "source-over"}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, (l) => ({
                            ...l,
                            blendMode: e.target.value as CoverBlendMode,
                          }))
                        }
                      >
                        {BLEND_MODE_OPTIONS.map((bm) => (
                          <option key={bm.value} value={bm.value}>
                            {bm.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-6">
                      <div className="d-flex justify-content-between" style={{ fontSize: "0.7rem" }}>
                        <span>Opacity</span>
                        <span>{Math.round((selectedLayer.opacity ?? 1) * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        className="form-range"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={selectedLayer.opacity ?? 1}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, (l) => ({ ...l, opacity: Number(e.target.value) }))
                        }
                      />
                    </div>
                  </div>
                </div>
                )}

                {/* 2. TEXT-SPECIFIC INSPECTOR: Split Cleanly Across Style vs 3D & Spacing */}
                {selectedLayer.kind === "text" && (
                  <>
                    {inspectorTab === "effects" && (
                    <div className="pg-insp-section">
                      <div className="pg-insp-heading">1-Click Bestseller Title Effects</div>
                      <select
                        aria-label="1-Click Bestseller Title Effects"
                        className="form-select form-select-sm"
                        value={selectedLayer.effectPresetId ?? ""}
                        onChange={(e) => {
                          const found = TITLE_EFFECT_PRESETS.find((p) => p.id === e.target.value);
                          if (found) applyTitlePresetToLayer(selectedLayer.id, found);
                        }}
                      >
                        <option value="" disabled>
                          Choose a 1-click title style…
                        </option>
                        {TITLE_EFFECT_PRESETS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    )}

                    {inspectorTab === "style" && (
                    <div className="pg-insp-section">
                      <div className="pg-insp-heading">Font &amp; Letter Case</div>
                      <div className="mb-2">
                        <FontFamilyPicker
                          value={selectedLayer.font}
                          onChange={(fk) => patchTextSpacingAndFit(selectedLayer.id, { font: fk })}
                          sampleText={selectedLayer.text}
                          recommended={recommendedFontsForLayer(selectedLayer, bookCtx.tool)}
                          usedOnCover={usedCoverFonts}
                          testId="inspector-font-family-picker"
                        />
                      </div>

                      <div className="pg-insp-btn-strip mb-2">
                        <button
                          type="button"
                          className={selectedLayer.bold ? "active" : ""}
                          title="Bold"
                          onClick={() =>
                            updateLayer(selectedLayer.id, (l) => (l.kind === "text" ? { ...l, bold: !l.bold } : l))
                          }
                        >
                          <b>B</b>
                        </button>
                        <button
                          type="button"
                          className={selectedLayer.italic ? "active" : ""}
                          title="Italic Slant"
                          onClick={() =>
                            updateLayer(selectedLayer.id, (l) => (l.kind === "text" ? { ...l, italic: !l.italic } : l))
                          }
                        >
                          <i>I</i>
                        </button>
                        <button
                          type="button"
                          className={selectedLayer.hollow ? "active" : ""}
                          title="Hollow Inline/Outline Letters"
                          onClick={() =>
                            updateLayer(selectedLayer.id, (l) =>
                              l.kind === "text"
                                ? {
                                    ...l,
                                    hollow: !l.hollow,
                                    strokeWidthPt: !l.hollow ? Math.max(2.6, l.strokeWidthPt || 0) : l.strokeWidthPt,
                                    strokeColor: l.strokeColor || "#0f172a",
                                  }
                                : l,
                            )
                          }
                          data-testid="insp-text-hollow"
                        >
                          Hollow
                        </button>
                        <button
                          type="button"
                          className={selectedLayer.uppercase ? "active" : ""}
                          title="ALL CAPS"
                          onClick={() =>
                            updateLayer(selectedLayer.id, (l) =>
                              l.kind === "text" ? { ...l, uppercase: !l.uppercase } : l,
                            )
                          }
                        >
                          AA
                        </button>
                        <button
                          type="button"
                          title="Convert to Title Case"
                          onClick={() =>
                            updateLayer(selectedLayer.id, (l) =>
                              l.kind === "text" ? { ...l, uppercase: false, text: toTitleCaseWords(l.text) } : l,
                            )
                          }
                        >
                          Aa
                        </button>
                      </div>
                    </div>
                    )}

                    {inspectorTab === "effects" && (
                    <div className="pg-insp-section">
                      <div className="pg-insp-heading">Letter Spacing, Stretch &amp; Warp</div>
                      <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                        <span className="fw-semibold">↔ Horizontal Letter Space</span>
                        <span className="fw-bold">{Math.round((selectedLayer.letterSpacingEm || 0) * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        className="form-range"
                        min={-0.12}
                        max={0.85}
                        step={0.01}
                        value={selectedLayer.letterSpacingEm || 0}
                        onChange={(e) =>
                          patchTextSpacingAndFit(selectedLayer.id, { letterSpacingEm: Number(e.target.value) })
                        }
                        data-testid="insp-letter-spacing-h"
                      />

                      <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                        <span className="fw-semibold">↕ Vertical Line / Stack Space</span>
                        <span className="fw-bold">{(selectedLayer.lineHeight || 1.1).toFixed(2)}×</span>
                      </div>
                      <input
                        type="range"
                        className="form-range"
                        min={0.7}
                        max={2.6}
                        step={0.03}
                        value={selectedLayer.lineHeight || 1.1}
                        onChange={(e) =>
                          patchTextSpacingAndFit(selectedLayer.id, { lineHeight: Number(e.target.value) })
                        }
                        data-testid="insp-line-spacing-v"
                      />

                      <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                        <span>Word Gap</span>
                        <span>{Math.round((selectedLayer.wordSpacingEm || 0) * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        className="form-range"
                        min={-0.15}
                        max={1.0}
                        step={0.02}
                        value={selectedLayer.wordSpacingEm || 0}
                        onChange={(e) =>
                          patchTextSpacingAndFit(selectedLayer.id, { wordSpacingEm: Number(e.target.value) })
                        }
                      />

                      <div className="row g-2 mb-1">
                        <div className="col-6">
                          <div className="d-flex justify-content-between" style={{ fontSize: "0.69rem" }}>
                            <span>Width %</span>
                            <span>{Math.round((selectedLayer.letterScaleX ?? 1) * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            className="form-range"
                            min={0.6}
                            max={1.6}
                            step={0.05}
                            value={selectedLayer.letterScaleX ?? 1}
                            onChange={(e) =>
                              patchTextSpacingAndFit(selectedLayer.id, { letterScaleX: Number(e.target.value) })
                            }
                          />
                        </div>
                        <div className="col-6">
                          <div className="d-flex justify-content-between" style={{ fontSize: "0.69rem" }}>
                            <span>Height %</span>
                            <span>{Math.round((selectedLayer.letterScaleY ?? 1) * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            className="form-range"
                            min={0.6}
                            max={1.6}
                            step={0.05}
                            value={selectedLayer.letterScaleY ?? 1}
                            onChange={(e) =>
                              patchTextSpacingAndFit(selectedLayer.id, { letterScaleY: Number(e.target.value) })
                            }
                          />
                        </div>
                      </div>

                      <div className="pg-insp-btn-strip mb-2">
                        <button
                          type="button"
                          className={selectedLayer.verticalStack ? "active" : ""}
                          onClick={() =>
                            patchTextSpacingAndFit(selectedLayer.id, { verticalStack: !selectedLayer.verticalStack })
                          }
                          title="Stack individual letters vertically top-to-bottom"
                        >
                          ↕ Stack
                        </button>
                        <button
                          type="button"
                          onClick={() => splitSelectedTextIntoLayers(selectedLayer)}
                          title="Split words or lines into separate movable layers"
                        >
                          ✂ Split
                        </button>
                      </div>

                      <div className="row g-2 align-items-center mb-1">
                        <div className="col-6">
                          <label className="mb-0" style={{ fontSize: "0.69rem" }}>Warp / Path</label>
                          <select
                            className="form-select form-select-sm"
                            value={
                              selectedLayer.textWarp ??
                              (Math.abs(selectedLayer.curveStrength ?? 0) >= 4 ? "arch" : "none")
                            }
                            onChange={(e) => {
                              const wMode = e.target.value as CoverTextWarp;
                              patchTextSpacingAndFit(selectedLayer.id, {
                                textWarp: wMode,
                                curveStrength:
                                  wMode === "none"
                                    ? 0
                                    : Math.abs(selectedLayer.curveStrength ?? 0) < 10
                                      ? 32
                                      : selectedLayer.curveStrength,
                              });
                            }}
                          >
                            {TEXT_WARP_OPTIONS.map((wo) => (
                              <option key={wo.value} value={wo.value}>
                                {wo.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="col-6">
                          <label className="mb-0" style={{ fontSize: "0.69rem" }}>Letter Tiles</label>
                          <select
                            className="form-select form-select-sm"
                            value={selectedLayer.letterPlateMode ?? "none"}
                            onChange={(e) => {
                              const mode = e.target.value as CoverLetterPlateMode;
                              patchTextSpacingAndFit(selectedLayer.id, {
                                letterPlateMode: mode,
                                letterSpacingEm:
                                  mode !== "none"
                                    ? Math.max(selectedLayer.letterSpacingEm || 0, 0.26)
                                    : selectedLayer.letterSpacingEm,
                                color: mode === "scrabble-tiles" || mode === "crossword-squares" ? "#0f172a" : selectedLayer.color,
                                fillMode: mode !== "none" ? "solid" : selectedLayer.fillMode,
                              });
                            }}
                          >
                            {LETTER_PLATE_OPTIONS.map((lp) => (
                              <option key={lp.value} value={lp.value}>
                                {lp.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {(selectedLayer.textWarp ?? (Math.abs(selectedLayer.curveStrength ?? 0) >= 4 ? "arch" : "none")) !== "none" && (
                        <>
                          <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                            <span>Warp Bend / Bounce</span>
                            <span>{selectedLayer.curveStrength ?? 0}</span>
                          </div>
                          <input
                            type="range"
                            className="form-range"
                            min={-90}
                            max={90}
                            value={selectedLayer.curveStrength ?? 0}
                            onChange={(e) =>
                              patchTextSpacingAndFit(selectedLayer.id, { curveStrength: Number(e.target.value) })
                            }
                          />
                        </>
                      )}

                      <div className="mt-1">
                        <label className="mb-0" style={{ fontSize: "0.69rem" }}>Underline / Title Bars</label>
                        <select
                          className="form-select form-select-sm"
                          value={selectedLayer.decorLine ?? "none"}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, (l) =>
                              l.kind === "text" ? { ...l, decorLine: e.target.value as CoverTextDecorLine } : l,
                            )
                          }
                        >
                          {TEXT_DECOR_LINES.map((dl) => (
                            <option key={dl.value} value={dl.value}>
                              {dl.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    )}

                    {inspectorTab === "style" && (
                    <div className="pg-insp-section">
                      <div className="pg-insp-heading">Text Gradient &amp; Foil</div>
                      <select
                        className="form-select form-select-sm mb-2"
                        value={selectedLayer.fillMode ?? "solid"}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, (l) =>
                            l.kind === "text" ? { ...l, fillMode: e.target.value as CoverTextFillMode } : l,
                          )
                        }
                        data-testid="insp-text-fill-select"
                      >
                        {TEXT_FILL_OPTIONS.map((tf) => (
                          <option key={tf.value} value={tf.value}>
                            {tf.label}
                          </option>
                        ))}
                      </select>

                      {selectedLayer.fillMode === "custom-gradient" ? (
                        <GradientStopEditor
                          testIdPrefix="insp-text"
                          mode={selectedLayer.gradientKind ?? "linear"}
                          modeOptions={TEXT_GRADIENT_KIND_OPTIONS}
                          onModeChange={(nextKind) =>
                            updateLayer(selectedLayer.id, (l) =>
                              l.kind === "text" ? { ...l, fillMode: "custom-gradient", gradientKind: nextKind } : l,
                            )
                          }
                          stops={resolveGradientStops(
                            selectedLayer.gradientStops,
                            selectedLayer.color,
                            selectedLayer.gradientMidColor,
                            selectedLayer.gradientEndColor || "#f59e0b",
                          )}
                          selectedStopIdx={activeGradStopIdx}
                          onSelectStopIdx={setActiveGradStopIdx}
                          onStopsChange={(nextStops, rec) =>
                            handleTextGradientStopsChange(selectedLayer.id, nextStops, rec)
                          }
                          angleDeg={selectedLayer.gradientAngleDeg ?? 90}
                          onAngleChange={(deg) =>
                            updateLayer(selectedLayer.id, (l) =>
                              l.kind === "text" ? { ...l, gradientAngleDeg: deg } : l,
                            )
                          }
                          centerX={selectedLayer.gradientCenterX ?? 0.5}
                          centerY={selectedLayer.gradientCenterY ?? 0.5}
                          onCenterChange={(cx, cy) =>
                            updateLayer(selectedLayer.id, (l) =>
                              l.kind === "text" ? { ...l, gradientCenterX: cx, gradientCenterY: cy } : l,
                            )
                          }
                          radiusScale={selectedLayer.gradientRadius ?? 1}
                          onRadiusChange={(r) =>
                            updateLayer(selectedLayer.id, (l) =>
                              l.kind === "text" ? { ...l, gradientRadius: r } : l,
                            )
                          }
                          paletteColors={QUICK_KDP_SWATCHES}
                        />
                      ) : (
                        <>
                          <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
                            <label className="pg-ctx-swatch-lbl">
                              Text Color
                              <input
                                type="color"
                                className="form-control form-control-color form-control-sm pg-ctx-color"
                                value={selectedLayer.color}
                                onChange={(e) =>
                                  updateLayer(selectedLayer.id, (l) =>
                                    l.kind === "text" ? { ...l, color: e.target.value } : l,
                                  )
                                }
                              />
                            </label>
                            <button
                              type="button"
                              className="pg-grad-add-lbl-btn"
                              onClick={() =>
                                updateLayer(selectedLayer.id, (l) =>
                                  l.kind === "text"
                                    ? {
                                        ...l,
                                        fillMode: "custom-gradient",
                                        gradientKind: l.gradientKind ?? "linear",
                                        gradientEndColor: l.gradientEndColor || "#f59e0b",
                                      }
                                    : l,
                                )
                              }
                              data-testid="insp-text-enable-multistop-btn"
                            >
                              + Multi-Color Gradient
                            </button>
                          </div>

                          {(selectedLayer.fillMode ?? "solid") !== "solid" && (
                            <div>
                              <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                                <span>Foil Sheen Angle</span>
                                <span>{selectedLayer.gradientAngleDeg ?? 90}°</span>
                              </div>
                              <input
                                type="range"
                                className="form-range"
                                min={0}
                                max={360}
                                step={10}
                                value={selectedLayer.gradientAngleDeg ?? 90}
                                onChange={(e) =>
                                  updateLayer(selectedLayer.id, (l) =>
                                    l.kind === "text" ? { ...l, gradientAngleDeg: Number(e.target.value) } : l,
                                  )
                                }
                              />
                            </div>
                          )}
                        </>
                      )}
                    </div>
                    )}

                    {inspectorTab === "effects" && (
                    <div className="pg-insp-section">
                      <div className="pg-insp-heading">3D Depth, Outlines &amp; Shadow</div>
                      <div className="d-flex justify-content-between align-items-center" style={{ fontSize: "0.72rem" }}>
                        <span>3D Depth ({selectedLayer.extrudeDepthPt ?? 0} pt)</span>
                        <input
                          type="color"
                          className="form-control form-control-color form-control-sm pg-ctx-color"
                          value={selectedLayer.extrudeColor || "#090d16"}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, (l) =>
                              l.kind === "text" ? { ...l, extrudeColor: e.target.value } : l,
                            )
                          }
                        />
                      </div>
                      <input
                        type="range"
                        className="form-range"
                        min={0}
                        max={14}
                        step={0.5}
                        value={selectedLayer.extrudeDepthPt ?? 0}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, (l) =>
                            l.kind === "text" ? { ...l, extrudeDepthPt: Number(e.target.value) } : l,
                          )
                        }
                      />

                      {(selectedLayer.extrudeDepthPt ?? 0) > 0 && (
                        <>
                          <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                            <span>3D Extrusion Angle</span>
                            <span>{selectedLayer.extrudeAngleDeg ?? 52}°</span>
                          </div>
                          <input
                            type="range"
                            className="form-range"
                            min={0}
                            max={360}
                            step={10}
                            value={selectedLayer.extrudeAngleDeg ?? 52}
                            onChange={(e) =>
                              updateLayer(selectedLayer.id, (l) =>
                                l.kind === "text" ? { ...l, extrudeAngleDeg: Number(e.target.value) } : l,
                              )
                            }
                          />
                        </>
                      )}

                      <div className="d-flex justify-content-between align-items-center" style={{ fontSize: "0.72rem" }}>
                        <span>Outline ({selectedLayer.strokeWidthPt ?? 0} pt)</span>
                        <input
                          type="color"
                          className="form-control form-control-color form-control-sm pg-ctx-color"
                          value={selectedLayer.strokeColor || "#090d16"}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, (l) =>
                              l.kind === "text" ? { ...l, strokeColor: e.target.value } : l,
                            )
                          }
                        />
                      </div>
                      <input
                        type="range"
                        className="form-range"
                        min={0}
                        max={8}
                        step={0.5}
                        value={selectedLayer.strokeWidthPt ?? 0}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, (l) =>
                            l.kind === "text" ? { ...l, strokeWidthPt: Number(e.target.value) } : l,
                          )
                        }
                      />

                      <div className="d-flex justify-content-between align-items-center" style={{ fontSize: "0.72rem" }}>
                        <span>Sticker Halo ({selectedLayer.outerStrokeWidthPt ?? 0} pt)</span>
                        <input
                          type="color"
                          className="form-control form-control-color form-control-sm pg-ctx-color"
                          value={selectedLayer.outerStrokeColor || "#f59e0b"}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, (l) =>
                              l.kind === "text" ? { ...l, outerStrokeColor: e.target.value } : l,
                            )
                          }
                        />
                      </div>
                      <input
                        type="range"
                        className="form-range"
                        min={0}
                        max={12}
                        step={0.5}
                        value={selectedLayer.outerStrokeWidthPt ?? 0}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, (l) =>
                            l.kind === "text" ? { ...l, outerStrokeWidthPt: Number(e.target.value) } : l,
                          )
                        }
                      />
                    </div>
                    )}
                  </>
                )}

                {/* 3. SHAPE & PUZZLE VECTOR INSPECTOR */}
                {selectedLayer.kind === "shape" && (inspectorTab === "style" || inspectorTab === "effects") && (
                  <div className="pg-insp-section">
                    <div className="pg-insp-heading">
                      {inspectorTab === "effects"
                        ? "Shadow, Opacity & Corners"
                        : isPuzzleVectorKind(selectedLayer.shape)
                          ? "Element / Prop Styling"
                          : "Shape Colors, Gradient & Stroke"}
                    </div>

                    {inspectorTab === "style" && (
                      <>
                    {isSplittableCompositeShape(selectedLayer.shape) && !selectedLayer.locked && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm w-100 fw-bold mb-2 py-1"
                        style={{ fontSize: "0.72rem" }}
                        onClick={() => splitSelectedCompositeProp(selectedLayer)}
                      >
                        ✂ Split into Individual Props
                      </button>
                    )}

                    {isPuzzleVectorKind(selectedLayer.shape) && (
                      <div className="mb-2">
                        <label className="mb-1 d-block" style={{ fontSize: "0.68rem", fontWeight: 700, color: "#64748b" }}>
                          1-Click Prop Color Theme
                        </label>
                        <div className="d-grid gap-1" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
                          {PROP_COLOR_THEMES.map((th) => (
                            <button
                              key={th.id}
                              type="button"
                              className="btn btn-light border btn-sm py-0 px-1 text-truncate"
                              style={{ fontSize: "0.64rem", height: 24 }}
                              onClick={() =>
                                updateLayer(selectedLayer.id, (l) =>
                                  l.kind === "shape"
                                    ? {
                                        ...l,
                                        fillColor: th.fillColor,
                                        secondaryColor: th.secondaryColor,
                                        strokeColor: th.strokeColor,
                                      }
                                    : l,
                                )
                              }
                            >
                              {th.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {!isPuzzleVectorKind(selectedLayer.shape) && (
                      <>
                        {!selectedLayer.locked && (
                          <div className="p-2 mb-2 rounded border bg-white d-grid gap-1">
                            <div className="d-flex gap-1">
                              <button
                                type="button"
                                className={`btn btn-sm flex-grow-1 fw-bold py-1 ${
                                  pointEditLayer?.id === selectedLayer.id ? "btn-primary" : "btn-outline-primary"
                                }`}
                                style={{ fontSize: "0.71rem" }}
                                onClick={() => {
                                  if (pointEditLayer?.id === selectedLayer.id) {
                                    setPointEditId(null);
                                    setSelectedPointIdx(null);
                                  } else {
                                    enterShapePointEditor(selectedLayer);
                                  }
                                }}
                                data-testid="inspector-edit-points-btn"
                              >
                                {pointEditLayer?.id === selectedLayer.id ? "✓ Done Editing Points" : "⬠ Edit Points (Sculpt)"}
                              </button>
                              {pointEditLayer &&
                                pointEditLayer.id === selectedLayer.id &&
                                selectedPointIdx !== null && (
                                  <button
                                    type="button"
                                    className="btn btn-outline-danger btn-sm fw-bold py-1 px-2"
                                    style={{ fontSize: "0.7rem" }}
                                    onClick={() => removeShapePointAt(pointEditLayer, selectedPointIdx)}
                                    data-testid="inspector-delete-point-btn"
                                  >
                                    − Pt #{selectedPointIdx + 1}
                                  </button>
                                )}
                            </div>
                            {pointEditLayer && pointEditLayer.id === selectedLayer.id && (
                              <div className="pg-insp-btn-strip">
                                <button
                                  type="button"
                                  className={pointEditLayer.customSmooth ? "active" : ""}
                                  onClick={() =>
                                    updateLayer(pointEditLayer.id, (l) =>
                                      l.kind === "shape" ? { ...l, customSmooth: !l.customSmooth } : l,
                                    )
                                  }
                                >
                                  {pointEditLayer.customSmooth ? "〰 Smooth" : "⬠ Sharp"}
                                </button>
                                <button
                                  type="button"
                                  className={pointEditLayer.customClosed !== false ? "active" : ""}
                                  onClick={() =>
                                    updateLayer(pointEditLayer.id, (l) => {
                                      if (l.kind !== "shape") return l;
                                      const nextClosed = l.customClosed === false;
                                      if (nextClosed && (l.customPoints?.length ?? 0) < 3) {
                                        toast.info("Add a 3rd point (+ handle) before closing into a figure.");
                                        return l;
                                      }
                                      return {
                                        ...l,
                                        customClosed: nextClosed,
                                        fillOpacity: nextClosed ? (l.fillOpacity <= 0.01 ? 0.85 : l.fillOpacity) : 0,
                                        strokeWidthPt: !nextClosed && l.strokeWidthPt < 2 ? 4 : l.strokeWidthPt,
                                      };
                                    })
                                  }
                                >
                                  {pointEditLayer.customClosed !== false ? "Closed" : "Open Line"}
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {!isOpenLineLayer(selectedLayer) && (
                          <div className="mb-2">
                            <div className="d-flex justify-content-end mb-1">
                              <button
                                type="button"
                                className={`btn btn-sm fw-bold ${
                                  selectedLayer.fillOpacity <= 0.01 ? "btn-primary" : "btn-outline-secondary"
                                }`}
                                style={{ fontSize: "0.66rem", padding: "1px 8px" }}
                                onClick={() =>
                                  updateLayer(selectedLayer.id, (l) => {
                                    if (l.kind !== "shape") return l;
                                    const removing = l.fillOpacity > 0.01;
                                    return {
                                      ...l,
                                      fillOpacity: removing ? 0 : 0.95,
                                      strokeWidthPt: removing && l.strokeWidthPt < 2 ? 4 : l.strokeWidthPt,
                                    };
                                  })
                                }
                                data-testid="inspector-shape-nofill"
                              >
                                {selectedLayer.fillOpacity <= 0.01 ? "✓ No Fill (Outline Only)" : "Remove Fill (No Fill)"}
                              </button>
                            </div>
                            {selectedLayer.fillOpacity > 0.01 && (
                              <GradientStopEditor
                                testIdPrefix="insp-shape"
                                mode={selectedLayer.fillMode ?? "solid"}
                                modeOptions={SHAPE_FILL_MODES}
                                onModeChange={(nextMode) => {
                                  if (
                                    nextMode === "reflected" ||
                                    nextMode === "radial" ||
                                    nextMode === "diamond" ||
                                    nextMode === "conic"
                                  ) {
                                    setShowCanvasGradBall(true);
                                  }
                                  updateLayer(selectedLayer.id, (l) =>
                                    l.kind === "shape"
                                      ? {
                                          ...l,
                                          fillMode: nextMode,
                                          fillOpacity: l.fillOpacity <= 0.01 ? 0.95 : l.fillOpacity,
                                        }
                                      : l,
                                  );
                                }}
                                stops={resolveGradientStops(
                                  selectedLayer.gradientStops,
                                  selectedLayer.fillColor,
                                  selectedLayer.midColor,
                                  selectedLayer.secondaryColor || "#0f172a",
                                )}
                                selectedStopIdx={activeGradStopIdx}
                                onSelectStopIdx={setActiveGradStopIdx}
                                onStopsChange={(nextStops, rec) =>
                                  handleShapeGradientStopsChange(selectedLayer.id, nextStops, rec)
                                }
                                angleDeg={selectedLayer.gradientAngleDeg ?? 135}
                                onAngleChange={(deg) =>
                                  updateLayer(selectedLayer.id, (l) =>
                                    l.kind === "shape" ? { ...l, gradientAngleDeg: deg } : l,
                                  )
                                }
                                centerX={selectedLayer.gradientCenterX ?? 0.5}
                                centerY={selectedLayer.gradientCenterY ?? 0.5}
                                onCenterChange={(cx, cy) =>
                                  updateLayer(selectedLayer.id, (l) =>
                                    l.kind === "shape" ? { ...l, gradientCenterX: cx, gradientCenterY: cy } : l,
                                  )
                                }
                                radiusScale={selectedLayer.gradientRadius ?? 1}
                                onRadiusChange={(r) =>
                                  updateLayer(selectedLayer.id, (l) =>
                                    l.kind === "shape" ? { ...l, gradientRadius: r } : l,
                                  )
                                }
                                paletteColors={QUICK_KDP_SWATCHES}
                                showCanvasBall={showCanvasGradBall}
                                onToggleCanvasBall={() => setShowCanvasGradBall((v) => !v)}
                              />
                            )}
                          </div>
                        )}
                      </>
                    )}

                    <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
                      {(isPuzzleVectorKind(selectedLayer.shape) ||
                        (selectedLayer.fillOpacity > 0.01 &&
                          ((selectedLayer.fillMode ?? "solid") === "solid" ||
                            selectedLayer.fillMode === "gold-foil"))) && (
                        <label className="pg-ctx-swatch-lbl">
                          Fill
                          <input
                            type="color"
                            className="form-control form-control-color form-control-sm pg-ctx-color"
                            value={selectedLayer.fillColor}
                            onChange={(e) =>
                              updateLayer(selectedLayer.id, (l) =>
                                l.kind === "shape" ? { ...l, fillColor: e.target.value } : l,
                              )
                            }
                          />
                        </label>
                      )}
                      {isPuzzleVectorKind(selectedLayer.shape) && (
                        <label className="pg-ctx-swatch-lbl">
                          Ink
                          <input
                            type="color"
                            className="form-control form-control-color form-control-sm pg-ctx-color"
                            value={selectedLayer.secondaryColor || "#0f172a"}
                            onChange={(e) =>
                              updateLayer(selectedLayer.id, (l) =>
                                l.kind === "shape" ? { ...l, secondaryColor: e.target.value } : l,
                              )
                            }
                          />
                        </label>
                      )}
                      <label className="pg-ctx-swatch-lbl">
                        {isPuzzleVectorKind(selectedLayer.shape) ? "Accent" : "Stroke"}
                        <input
                          type="color"
                          className="form-control form-control-color form-control-sm pg-ctx-color"
                          value={selectedLayer.strokeColor}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, (l) =>
                              l.kind === "shape"
                                ? {
                                    ...l,
                                    strokeColor: e.target.value,
                                    strokeWidthPt:
                                      !isPuzzleVectorKind(l.shape) && l.strokeWidthPt <= 0 ? 3 : l.strokeWidthPt,
                                  }
                                : l,
                            )
                          }
                        />
                      </label>
                    </div>

                    {canLayerTakeLabel(selectedLayer) && (
                      <div className="mb-2" data-testid="inspector-shape-label-section">
                        <div className="d-flex justify-content-between align-items-center mb-1">
                          <label className="fw-semibold mb-0" style={{ fontSize: "0.72rem" }}>
                            Label / Plaque Text
                          </label>
                          {getEffectiveShapeLabel(selectedLayer) && (
                            <button
                              type="button"
                              className="btn btn-link btn-sm p-0 text-muted"
                              style={{ fontSize: "0.66rem" }}
                              onClick={() =>
                                updateLayer(selectedLayer.id, (l) =>
                                  l.kind === "shape" ? { ...l, labelText: "" } : l,
                                )
                              }
                            >
                              Clear
                            </button>
                          )}
                        </div>
                        {(() => {
                          const eff = getEffectiveShapeLabel(selectedLayer);
                          const isTwoLinePlaque =
                            eff.includes("|") ||
                            selectedLayer.shape === "hanging-flag" ||
                            selectedLayer.shape === "booster-new-release" ||
                            selectedLayer.shape === "booster-large-print-eye" ||
                            selectedLayer.shape === "booster-brain-health" ||
                            selectedLayer.shape === "booster-hours-fun" ||
                            selectedLayer.shape === "booster-travel-size";
                          if (isTwoLinePlaque) {
                            const [line1 = "", ...rest] = eff.split("|");
                            const line2 = rest.join(" ");
                            return (
                              <div className="d-grid gap-1">
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  placeholder="Line 1 (main heading)"
                                  value={line1}
                                  onChange={(e) =>
                                    updateLayer(selectedLayer.id, (l) =>
                                      l.kind === "shape"
                                        ? {
                                            ...l,
                                            labelText: line2 ? `${e.target.value}|${line2}` : e.target.value,
                                          }
                                        : l,
                                    )
                                  }
                                  data-testid="inspector-shape-label-line1"
                                />
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  placeholder="Line 2 (optional sub-label)"
                                  value={line2}
                                  onChange={(e) =>
                                    updateLayer(selectedLayer.id, (l) =>
                                      l.kind === "shape"
                                        ? {
                                            ...l,
                                            labelText: e.target.value ? `${line1}|${e.target.value}` : line1,
                                          }
                                        : l,
                                    )
                                  }
                                  data-testid="inspector-shape-label-line2"
                                />
                              </div>
                            );
                          }
                          return (
                            <input
                              type="text"
                              className="form-control form-control-sm"
                              placeholder="Type label (use | for 2nd line)…"
                              value={eff}
                              onChange={(e) =>
                                updateLayer(selectedLayer.id, (l) =>
                                  l.kind === "shape" ? { ...l, labelText: e.target.value } : l,
                                )
                              }
                              data-testid="inspector-shape-label-input"
                            />
                          );
                        })()}
                      </div>
                    )}

                    {!isPuzzleVectorKind(selectedLayer.shape) && (
                      <>
                        <div className="mb-2">
                          <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                            <span>{isOpenLineLayer(selectedLayer) ? "Line Width" : "Stroke / Border Width"}</span>
                            <span className="fw-bold">{selectedLayer.strokeWidthPt} pt</span>
                          </div>
                          <input
                            type="range"
                            className="form-range"
                            min={isOpenLineLayer(selectedLayer) ? 0.5 : 0}
                            max={48}
                            step={0.5}
                            value={selectedLayer.strokeWidthPt}
                            onChange={(e) =>
                              updateLayer(selectedLayer.id, (l) =>
                                l.kind === "shape" ? { ...l, strokeWidthPt: Number(e.target.value) } : l,
                              )
                            }
                            data-testid="inspector-shape-stroke-slider"
                          />
                        </div>

                        {isOpenLineLayer(selectedLayer) && (
                          <div className="row g-1 mb-2">
                            <div className="col-6">
                              <label className="mb-0" style={{ fontSize: "0.66rem", fontWeight: 700, color: "#64748b" }}>
                                Start Cap
                              </label>
                              <select
                                className="form-select form-select-sm"
                                value={selectedLayer.lineStartCap ?? defaultLineCapsForShape(selectedLayer.shape).start}
                                onChange={(e) =>
                                  updateLayer(selectedLayer.id, (l) =>
                                    l.kind === "shape"
                                      ? { ...l, lineStartCap: e.target.value as CoverLineCapMarker }
                                      : l,
                                  )
                                }
                              >
                                {LINE_CAP_OPTIONS.map((cap) => (
                                  <option key={cap.value} value={cap.value}>
                                    {cap.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="col-6">
                              <label className="mb-0" style={{ fontSize: "0.66rem", fontWeight: 700, color: "#64748b" }}>
                                End Cap
                              </label>
                              <select
                                className="form-select form-select-sm"
                                value={selectedLayer.lineEndCap ?? defaultLineCapsForShape(selectedLayer.shape).end}
                                onChange={(e) =>
                                  updateLayer(selectedLayer.id, (l) =>
                                    l.kind === "shape"
                                      ? { ...l, lineEndCap: e.target.value as CoverLineCapMarker }
                                      : l,
                                  )
                                }
                              >
                                {LINE_CAP_OPTIONS.map((cap) => (
                                  <option key={cap.value} value={cap.value}>
                                    {cap.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        )}

                        <div className="pg-insp-btn-strip" title="Stroke line style">
                          {(
                            [
                              ["solid", "Solid"],
                              ["dashed", "Dashed"],
                              ["dotted", "Dotted"],
                            ] as const
                          ).map(([st, lbl]) => (
                            <button
                              key={st}
                              type="button"
                              className={(selectedLayer.strokeStyle ?? "solid") === st ? "active" : ""}
                              onClick={() =>
                                updateLayer(selectedLayer.id, (l) =>
                                  l.kind === "shape" ? { ...l, strokeStyle: st } : l,
                                )
                              }
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                      </>
                    )}

                    {inspectorTab === "effects" && (
                      <div className="d-grid gap-2">
                        <div>
                          <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                            <span>3D Drop Shadow</span>
                            <span>
                              {selectedLayer.shadow === false ? "Off" : `${selectedLayer.shadowBlurPt ?? 8} pt`}
                            </span>
                          </div>
                          <input
                            type="range"
                            className="form-range"
                            min={0}
                            max={22}
                            step={1}
                            value={selectedLayer.shadow === false ? 0 : (selectedLayer.shadowBlurPt ?? 8)}
                            onChange={(e) => {
                              const blur = Number(e.target.value);
                              updateLayer(selectedLayer.id, (l) =>
                                l.kind === "shape"
                                  ? {
                                      ...l,
                                      shadow: blur > 0,
                                      shadowBlurPt: blur,
                                      shadowOffsetYPt: Math.round(blur * 0.45),
                                    }
                                  : l,
                              );
                            }}
                          />
                        </div>

                        {!isPuzzleVectorKind(selectedLayer.shape) && !isOpenLineLayer(selectedLayer) && (
                          <div>
                            <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                              <span>Fill Opacity</span>
                              <span>{Math.round(selectedLayer.fillOpacity * 100)}%</span>
                            </div>
                            <input
                              type="range"
                              className="form-range"
                              min={0}
                              max={1}
                              step={0.05}
                              value={selectedLayer.fillOpacity}
                              onChange={(e) =>
                                updateLayer(selectedLayer.id, (l) =>
                                  l.kind === "shape" ? { ...l, fillOpacity: Number(e.target.value) } : l,
                                )
                              }
                            />
                          </div>
                        )}

                        {!isPuzzleVectorKind(selectedLayer.shape) && (
                          <div>
                            <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                              <span>Corner Radius</span>
                              <span>{selectedLayer.cornerRadiusIn.toFixed(2)}&quot;</span>
                            </div>
                            <input
                              type="range"
                              className="form-range"
                              min={0}
                              max={0.85}
                              step={0.04}
                              value={selectedLayer.cornerRadiusIn}
                              onChange={(e) =>
                                updateLayer(selectedLayer.id, (l) =>
                                  l.kind === "shape" ? { ...l, cornerRadiusIn: Number(e.target.value) } : l,
                                )
                              }
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* 4. IMAGE PHOTO LAB INSPECTOR */}
                {selectedLayer.kind === "image" && (inspectorTab === "style" || inspectorTab === "effects") && (
                  <div className="pg-insp-section">
                    {inspectorTab === "style" ? (
                      <div className="d-grid gap-2">
                        <div className="pg-insp-heading mb-0">Photo Frame &amp; Source</div>
                        <div className="d-flex gap-1">
                          <button
                            type="button"
                            className="btn btn-outline-primary btn-sm flex-grow-1 py-1 fw-semibold"
                            onClick={() => replaceFileInputRef.current?.click()}
                          >
                            <BsUpload /> Replace
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm flex-grow-1 py-1 fw-semibold"
                            disabled={aiBusy}
                            onClick={() => void generateAiCoverArt(selectedLayer)}
                          >
                            <BsStars /> {aiBusy ? "…" : "AI Art"}
                          </button>
                        </div>
                        <div className="form-check form-switch mb-0">
                          <input
                            id="inspImgCutoutSw"
                            type="checkbox"
                            className="form-check-input"
                            checked={Boolean(selectedLayer.isCutout)}
                            onChange={() =>
                              updateLayer(selectedLayer.id, (l) =>
                                l.kind === "image"
                                  ? {
                                      ...l,
                                      isCutout: !l.isCutout,
                                      borderWidthPt: !l.isCutout ? 0 : l.borderWidthPt || 2.5,
                                    }
                                  : l,
                              )
                            }
                          />
                          <label htmlFor="inspImgCutoutSw" className="form-check-label fw-semibold">
                            Transparent Cutout Mode
                          </label>
                        </div>
                        {!selectedLayer.isCutout && (
                          <>
                            <label className="fw-semibold mb-0">Frame / Mask Shape</label>
                            <select
                              className="form-select form-select-sm"
                              value={selectedLayer.mask}
                              onChange={(e) =>
                                updateLayer(selectedLayer.id, (l) =>
                                  l.kind === "image"
                                    ? {
                                        ...l,
                                        mask: e.target.value as CoverMaskShape,
                                        allowBleed: e.target.value === "full-bleed",
                                      }
                                    : l,
                                )
                              }
                            >
                              {MASK_OPTIONS.map((m) => (
                                <option key={m.value} value={m.value}>
                                  {m.label}
                                </option>
                              ))}
                            </select>
                            <label className="pg-ctx-swatch-lbl">
                              Frame Border Color
                              <input
                                type="color"
                                className="form-control form-control-color form-control-sm pg-ctx-color"
                                value={selectedLayer.borderColor || "#fbbf24"}
                                onChange={(e) =>
                                  updateLayer(selectedLayer.id, (l) =>
                                    l.kind === "image"
                                      ? { ...l, borderColor: e.target.value, borderWidthPt: l.borderWidthPt || 3 }
                                      : l,
                                  )
                                }
                              />
                            </label>
                          </>
                        )}
                      </div>
                    ) : (
                      <>
                        <div className="pg-insp-heading">Color &amp; Light Filters</div>

                    {(
                      [
                        ["brightness", "Brightness", 50, 150],
                        ["contrast", "Contrast", 50, 150],
                        ["saturation", "Saturation", 0, 180],
                      ] as const
                    ).map(([fld, lbl, mn, mx]) => (
                      <div key={fld}>
                        <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                          <span>{lbl}</span>
                          <span>{selectedLayer.filters[fld]}%</span>
                        </div>
                        <input
                          type="range"
                          className="form-range"
                          min={mn}
                          max={mx}
                          value={selectedLayer.filters[fld]}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, (l) =>
                              l.kind === "image"
                                ? { ...l, filters: { ...l.filters, [fld]: Number(e.target.value) } }
                                : l,
                            )
                          }
                        />
                      </div>
                    ))}

                    <div>
                      <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                        <span>Hue Shift</span>
                        <span>{selectedLayer.filters.hueRotateDeg ?? 0}°</span>
                      </div>
                      <input
                        type="range"
                        className="form-range"
                        min={-180}
                        max={180}
                        step={5}
                        value={selectedLayer.filters.hueRotateDeg ?? 0}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, (l) =>
                            l.kind === "image"
                              ? { ...l, filters: { ...l.filters, hueRotateDeg: Number(e.target.value) } }
                              : l,
                          )
                        }
                      />
                    </div>

                    <div>
                      <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                        <span>Vintage Sepia</span>
                        <span>{selectedLayer.filters.sepia ?? 0}%</span>
                      </div>
                      <input
                        type="range"
                        className="form-range"
                        min={0}
                        max={100}
                        step={5}
                        value={selectedLayer.filters.sepia ?? 0}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, (l) =>
                            l.kind === "image"
                              ? { ...l, filters: { ...l.filters, sepia: Number(e.target.value) } }
                              : l,
                          )
                        }
                      />
                    </div>
                      </>
                    )}
                  </div>
                )}

                {/* 5. BADGE INSPECTOR */}
                {selectedLayer.kind === "badge" && (inspectorTab === "style" || inspectorTab === "effects") && (
                  <div className="pg-insp-section">
                    {inspectorTab === "effects" ? (
                      <div className="d-grid gap-2">
                        <div className="pg-insp-heading mb-0">Badge Font &amp; Size</div>
                        <FontFamilyPicker
                          value={selectedLayer.font}
                          onChange={(fk) =>
                            updateLayer(selectedLayer.id, (l) => (l.kind === "badge" ? { ...l, font: fk } : l))
                          }
                          sampleText={selectedLayer.text}
                          usedOnCover={usedCoverFonts}
                          testId="inspector-badge-font-picker"
                        />
                        <div>
                          <div className="d-flex justify-content-between" style={{ fontSize: "0.72rem" }}>
                            <span>Text Size</span>
                            <strong>{selectedLayer.fontSizePt} pt</strong>
                          </div>
                          <input
                            type="range"
                            className="form-range"
                            min={8}
                            max={42}
                            value={selectedLayer.fontSizePt}
                            onChange={(e) =>
                              updateLayer(selectedLayer.id, (l) =>
                                l.kind === "badge" ? { ...l, fontSizePt: Number(e.target.value) } : l,
                              )
                            }
                          />
                        </div>
                      </div>
                    ) : (
                      <>
                    <div className="pg-insp-heading">Seal / Ribbon Text &amp; Gradient</div>
                    <input
                      type="text"
                      className="form-control form-control-sm mb-1"
                      placeholder="Primary badge text"
                      value={selectedLayer.text}
                      onChange={(e) =>
                        updateLayer(selectedLayer.id, (l) =>
                          l.kind === "badge" ? { ...l, text: e.target.value } : l,
                        )
                      }
                    />
                    <input
                      type="text"
                      className="form-control form-control-sm mb-2"
                      placeholder="Subtext (for seals)"
                      value={selectedLayer.subtext ?? ""}
                      onChange={(e) =>
                        updateLayer(selectedLayer.id, (l) =>
                          l.kind === "badge" ? { ...l, subtext: e.target.value } : l,
                        )
                      }
                    />
                    <GradientStopEditor
                      testIdPrefix="insp-badge"
                      mode={selectedLayer.fillMode ?? "solid"}
                      modeOptions={BADGE_FILL_MODES}
                      onModeChange={(nextMode) => {
                        if (
                          nextMode === "reflected" ||
                          nextMode === "radial" ||
                          nextMode === "diamond" ||
                          nextMode === "conic"
                        ) {
                          setShowCanvasGradBall(true);
                        }
                        updateLayer(selectedLayer.id, (l) =>
                          l.kind === "badge"
                            ? {
                                ...l,
                                fillMode: nextMode,
                                secondaryColor: l.secondaryColor || "#7f1d1d",
                              }
                            : l,
                        );
                      }}
                      stops={resolveGradientStops(
                        selectedLayer.gradientStops,
                        selectedLayer.fillColor,
                        undefined,
                        selectedLayer.secondaryColor || "#7f1d1d",
                      )}
                      selectedStopIdx={activeGradStopIdx}
                      onSelectStopIdx={setActiveGradStopIdx}
                      onStopsChange={(nextStops, rec) =>
                        handleBadgeGradientStopsChange(selectedLayer.id, nextStops, rec)
                      }
                      angleDeg={selectedLayer.gradientAngleDeg ?? 90}
                      onAngleChange={(deg) =>
                        updateLayer(selectedLayer.id, (l) =>
                          l.kind === "badge" ? { ...l, gradientAngleDeg: deg } : l,
                        )
                      }
                      centerX={selectedLayer.gradientCenterX ?? 0.5}
                      centerY={selectedLayer.gradientCenterY ?? 0.5}
                      onCenterChange={(cx, cy) =>
                        updateLayer(selectedLayer.id, (l) =>
                          l.kind === "badge" ? { ...l, gradientCenterX: cx, gradientCenterY: cy } : l,
                        )
                      }
                      radiusScale={selectedLayer.gradientRadius ?? 1}
                      onRadiusChange={(r) =>
                        updateLayer(selectedLayer.id, (l) =>
                          l.kind === "badge" ? { ...l, gradientRadius: r } : l,
                        )
                      }
                      paletteColors={QUICK_KDP_SWATCHES}
                      showCanvasBall={showCanvasGradBall}
                      onToggleCanvasBall={() => setShowCanvasGradBall((v) => !v)}
                    />
                    <div className="d-flex flex-wrap gap-2 align-items-center mt-2">
                      {((selectedLayer.fillMode ?? "solid") === "solid" ||
                        selectedLayer.fillMode === "gold-foil" ||
                        selectedLayer.fillMode === "crimson-ribbon" ||
                        selectedLayer.fillMode === "royal-ribbon") && (
                        <label className="pg-ctx-swatch-lbl">
                          Fill
                          <input
                            type="color"
                            className="form-control form-control-color form-control-sm pg-ctx-color"
                            value={selectedLayer.fillColor}
                            onChange={(e) =>
                              updateLayer(selectedLayer.id, (l) =>
                                l.kind === "badge" ? { ...l, fillColor: e.target.value } : l,
                              )
                            }
                          />
                        </label>
                      )}
                      <label className="pg-ctx-swatch-lbl">
                        Text
                        <input
                          type="color"
                          className="form-control form-control-color form-control-sm pg-ctx-color"
                          value={selectedLayer.textColor}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, (l) =>
                              l.kind === "badge" ? { ...l, textColor: e.target.value } : l,
                            )
                          }
                        />
                      </label>
                      <label className="pg-ctx-swatch-lbl">
                        Border
                        <input
                          type="color"
                          className="form-control form-control-color form-control-sm pg-ctx-color"
                          value={selectedLayer.borderColor || "#fde047"}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, (l) =>
                              l.kind === "badge" ? { ...l, borderColor: e.target.value } : l,
                            )
                          }
                        />
                      </label>
                    </div>
                      </>
                    )}
                  </div>
                )}

                {/* 6. PUZZLE CARD INSPECTOR */}
                {selectedLayer.kind === "puzzle-card" && (inspectorTab === "style" || inspectorTab === "effects") && (
                  <div className="pg-insp-section d-grid gap-2">
                    <div className="pg-insp-heading mb-0">Interior Sample Card</div>
                    <div>
                      <label className="fw-semibold mb-1" style={{ fontSize: "0.72rem" }}>
                        Header Banner Label
                      </label>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        placeholder="e.g. LOOK INSIDE!"
                        value={selectedLayer.caption}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, (l) =>
                            l.kind === "puzzle-card" ? { ...l, caption: e.target.value } : l,
                          )
                        }
                        data-testid="inspector-puzzlecard-caption-input"
                      />
                    </div>
                    <div className="form-check form-switch mb-0">
                      <input
                        id="inspPuz3dSw"
                        type="checkbox"
                        className="form-check-input"
                        checked={Boolean(selectedLayer.stacked3d)}
                        onChange={() =>
                          updateLayer(selectedLayer.id, (l) =>
                            l.kind === "puzzle-card" ? { ...l, stacked3d: !l.stacked3d } : l,
                          )
                        }
                      />
                      <label htmlFor="inspPuz3dSw" className="form-check-label fw-semibold">
                        3D Stacked Pages &amp; Magnifier
                      </label>
                    </div>
                    <div className="form-check form-switch mb-0">
                      <input
                        id="inspPuzWordsSw"
                        type="checkbox"
                        className="form-check-input"
                        checked={Boolean(selectedLayer.showWordList)}
                        onChange={() =>
                          updateLayer(selectedLayer.id, (l) =>
                            l.kind === "puzzle-card" ? { ...l, showWordList: !l.showWordList } : l,
                          )
                        }
                      />
                      <label htmlFor="inspPuzWordsSw" className="form-check-label fw-semibold">
                        Show Word / Clue List
                      </label>
                    </div>
                    <label className="pg-ctx-swatch-lbl">
                      Banner Accent
                      <input
                        type="color"
                        className="form-control form-control-color form-control-sm pg-ctx-color"
                        value={selectedLayer.accentColor}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, (l) =>
                            l.kind === "puzzle-card" ? { ...l, accentColor: e.target.value } : l,
                          )
                        }
                      />
                    </label>
                  </div>
                )}
              </div>
            )}
          </aside>
        )}
      </div>

      {/* =====================================================================
          3E. ADOBE EXPRESS-STYLE COVER SAMPLE PAGES STRIP + GRID VIEW
         ===================================================================== */}
      {pagesEnabled && (
        <div
          className={`pg-ae-pages-strip ${pagesStripCollapsed ? "is-collapsed" : ""}`}
          data-testid="cover-pages-strip"
        >
          <div className="pg-ae-pages-head">
            <span className="pg-ae-pages-title">
              Cover samples <em>{pages.length}</em>
            </span>
            <div className="d-flex align-items-center gap-1">
              <button
                type="button"
                className="pg-ae-pages-icon-btn"
                onClick={() => setPagesGridOpen(true)}
                title="Grid view — see all cover samples"
                aria-label="Grid view of all cover pages"
                data-testid="cover-pages-grid-btn"
              >
                <BsGrid3X3Gap />
              </button>
              <button
                type="button"
                className="pg-ae-pages-icon-btn"
                onClick={() => setPagesStripCollapsed((c) => !c)}
                title={pagesStripCollapsed ? "Show pages" : "Hide pages"}
                aria-label={pagesStripCollapsed ? "Show pages" : "Hide pages"}
                data-testid="cover-pages-collapse-btn"
              >
                {pagesStripCollapsed ? <BsArrowUp /> : <BsArrowDown />}
              </button>
            </div>
          </div>

          {!pagesStripCollapsed && (
            <div className="pg-ae-pages-row">
              <div className="pg-ae-pages-scroll">
                {pages.map((p, i) => {
                  const active = p.id === activePageId;
                  return (
                    <div
                      key={p.id}
                      className={`pg-ae-page ${active ? "active" : ""}`}
                      data-testid={`cover-page-${i + 1}`}
                    >
                      <button
                        type="button"
                        className="pg-ae-page-thumb"
                        onClick={() => goToPage(p.id)}
                        onDoubleClick={() => renameCoverPage(p.id)}
                        title={`${p.name}${active ? " (editing)" : " — click to edit"}`}
                        aria-current={active ? "page" : undefined}
                      >
                        <PageThumb
                          doc={active ? doc : p.doc}
                          spec={spec}
                          samples={bookCtx.samplePuzzles}
                          pxPerIn={14}
                        />
                        <span className="pg-ae-page-num">{i + 1}</span>
                      </button>
                      <button
                        type="button"
                        className="pg-ae-page-menu-btn"
                        onClick={(e) => {
                          const r = e.currentTarget.getBoundingClientRect();
                          setPageMenuPos({
                            left: Math.max(8, Math.min(window.innerWidth - 210, r.left - 8)),
                            bottom: window.innerHeight - r.top + 6,
                          });
                          setPageMenuId(pageMenuId === p.id ? null : p.id);
                        }}
                        aria-label={`Page ${i + 1} options`}
                        data-testid={`cover-page-menu-${i + 1}`}
                      >
                        ⋯
                      </button>
                      <span className="pg-ae-page-name" title={p.name}>
                        {p.name}
                      </span>
                      {pageMenuId === p.id && (
                        <div
                          className="pg-ae-page-menu is-fixed"
                          role="menu"
                          style={{ left: pageMenuPos.left, bottom: pageMenuPos.bottom }}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setPageMenuId(null);
                              if (!onAddPage) return;
                              resetEditorForPageSwitch();
                              onAddPage(cloneCoverDoc(active ? doc : p.doc), `${p.name} copy`);
                              toast.success(`Duplicated "${p.name}".`);
                            }}
                          >
                            <BsCopy /> Duplicate page
                          </button>
                          <button type="button" onClick={() => renameCoverPage(p.id)}>
                            <BsPencilSquare /> Rename
                          </button>
                          <button
                            type="button"
                            disabled={i === 0}
                            onClick={() => {
                              onMovePage?.(p.id, -1);
                              setPageMenuId(null);
                            }}
                          >
                            <BsArrowLeft /> Move left
                          </button>
                          <button
                            type="button"
                            disabled={i === pages.length - 1}
                            onClick={() => {
                              onMovePage?.(p.id, 1);
                              setPageMenuId(null);
                            }}
                          >
                            <BsArrowRight /> Move right
                          </button>
                          <hr />
                          <button
                            type="button"
                            className="is-danger"
                            disabled={pages.length <= 1}
                            onClick={() => deleteCoverPage(p.id)}
                          >
                            <BsTrash /> Delete page
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="pg-ae-add-page-wrap">
                <button
                  type="button"
                  className="pg-ae-add-page-btn"
                  onClick={() => setAddPageMenuOpen((o) => !o)}
                  aria-expanded={addPageMenuOpen}
                  data-testid="cover-add-page-btn"
                >
                  <BsPlus size={20} />
                  <span>Page</span>
                </button>
                {addPageMenuOpen && (
                  <div className="pg-ae-page-menu is-add" role="menu" data-testid="cover-add-page-menu">
                    <button type="button" onClick={() => addCoverPage("template")} data-testid="add-page-template">
                      <BsStars /> New sample from a template
                    </button>
                    <button type="button" onClick={() => addCoverPage("duplicate")} data-testid="add-page-duplicate">
                      <BsCopy /> Duplicate this cover
                    </button>
                    <button type="button" onClick={() => addCoverPage("blank")} data-testid="add-page-blank">
                      <BsPlus /> Blank cover
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {pagesEnabled && pagesGridOpen && (
        <div
          className="pg-ae-pages-grid-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="All cover samples"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPagesGridOpen(false);
          }}
          data-testid="cover-pages-grid"
        >
          <div className="pg-ae-pages-grid-panel">
            <div className="pg-ae-pages-grid-head">
              <div>
                <div className="pg-ae-pages-grid-title">All cover samples</div>
                <div className="pg-ae-pages-grid-sub">
                  Click a cover to edit it. The cover you&apos;re editing is the one exported to KDP.
                </div>
              </div>
              <button
                type="button"
                className="pg-flyout-close-btn"
                onClick={() => setPagesGridOpen(false)}
                aria-label="Close grid view"
              >
                ×
              </button>
            </div>
            <div className="pg-ae-pages-grid">
              {pages.map((p, i) => {
                const active = p.id === activePageId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`pg-ae-grid-card ${active ? "active" : ""}`}
                    onClick={() => {
                      goToPage(p.id);
                      setPagesGridOpen(false);
                    }}
                  >
                    <div className="pg-ae-grid-thumb">
                      <PageThumb doc={active ? doc : p.doc} spec={spec} samples={bookCtx.samplePuzzles} pxPerIn={30} />
                    </div>
                    <div className="pg-ae-grid-meta">
                      <span className="pg-ae-grid-num">{i + 1}</span>
                      <span className="text-truncate">{p.name}</span>
                      {active && <span className="pg-ae-grid-badge">Editing</span>}
                    </div>
                  </button>
                );
              })}
              <button
                type="button"
                className="pg-ae-grid-card is-add"
                onClick={() => {
                  addCoverPage("template");
                  setPagesGridOpen(false);
                }}
              >
                <div className="pg-ae-grid-thumb is-add">
                  <BsPlus size={34} />
                  <span>New cover sample</span>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          4. FULL-WIDTH BOTTOM BAR + BOTTOM-RIGHT "NEXT STEP" BUTTON
         ===================================================================== */}
      <div
        className={`pg-studio-statusbar ${errorCount > 0 ? "has-errors" : issues.length > 0 ? "has-warns" : "is-ok"}`}
        data-testid="cover-preflight"
      >
        <div className="d-flex flex-wrap align-items-center gap-2 min-w-0">
          {issues.length === 0 ? (
            <>
              <span className="d-inline-flex align-items-center gap-2 fw-semibold">
                <BsCheckCircleFill className="text-success flex-shrink-0" />
                <span>
                  KDP Print-Safe · {spec.fullWidth.toFixed(3)}&quot; × {spec.fullHeight.toFixed(3)}&quot; ({spec.pixelWidth} × {spec.pixelHeight} px · 300 DPI)
                </span>
              </span>
              {showGuides && viewMode !== "thumbnail" && (
                <span className="text-muted d-none d-xl-inline ms-2" style={{ fontSize: "0.74rem" }}>
                  <i className="pg-legend-swatch is-bleed" /> 0.125&quot; bleed ·{" "}
                  <i className="pg-legend-swatch is-safe" /> 0.25&quot; safe zone
                </span>
              )}
            </>
          ) : (
            <>
              <span className="d-inline-flex align-items-center gap-2">
                <BsExclamationTriangleFill className={errorCount > 0 ? "text-danger" : "text-warning"} />
                <span>{issues[0].message}</span>
              </span>
              {issues.some((i) => i.autoFixable) && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary py-0 px-2"
                  onClick={() => {
                    commitDoc(autoFixCoverMargins(doc, spec));
                    toast.success("Snapped cover elements inside Amazon KDP safe zones.");
                  }}
                  data-testid="cover-autofix"
                >
                  <BsMagic /> Snap into KDP safe zones
                </button>
              )}
            </>
          )}
        </div>

        <div className="d-flex align-items-center gap-2 flex-shrink-0 ms-auto">
          {isFullscreen && onBackStep && (
            <button
              type="button"
              className="btn btn-light btn-sm border fw-semibold d-inline-flex align-items-center gap-1"
              style={{ height: 34 }}
              onClick={() => {
                setIsFullscreen(false);
                onBackStep();
              }}
              data-testid="studio-back-step-btn"
            >
              <BsArrowLeft /> Back
            </button>
          )}
          {onJumpToExport && (
            <button
              type="button"
              className="pg-studio-next-btn"
              disabled={errorCount > 0}
              onClick={() => {
                setIsFullscreen(false);
                onJumpToExport();
              }}
              data-testid="studio-next-step-btn"
            >
              Next Step: Export Cover <BsArrowRight />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
