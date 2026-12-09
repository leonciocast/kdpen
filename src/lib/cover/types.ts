import type { Design, ToolKind } from "../design/types";
import type { FrontMatter } from "../print/frontMatter";
import type { TrimKey } from "../print/kdp";
import type { WordsLang } from "../wordsLang";
import type { CoverFontKey } from "./coverFonts";

export type PaperStockKey = "bw-white" | "bw-cream" | "color-standard" | "color-premium";

export type CoverPanelAnchor = "front" | "back" | "spine" | "spread";

export type CoverMaskShape =
  | "rect"
  | "rounded"
  | "arch"
  | "circle"
  | "oval"
  | "diamond"
  | "hexagon"
  | "shield"
  | "full-bleed";

export type CoverBadgeStyle = "pill" | "ribbon" | "starburst" | "seal" | "banner" | "outline-pill";

export type CoverPatternKind =
  | "none"
  | "letter-grid"
  | "crossword-blocks"
  | "jigsaw-mosaic"
  | "sudoku-matrix"
  | "halftone-pop"
  | "tartan-plaid"
  | "marble-veins"
  | "sunburst"
  | "botanical"
  | "geometric"
  | "confetti"
  | "dots"
  | "linen"
  | "frame-deco";

export type CoverBackgroundMode =
  | "solid"
  | "linear"
  | "reflected"
  | "radial"
  | "diamond"
  | "conic"
  | "conic-burst"
  | "split-duotone";

export interface CoverGradientStop {
  /** Normalized 0..1 stop offset along the gradient ramp. */
  pos: number;
  /** Hex color (#rrggbb). */
  color: string;
  /** Per-stop opacity / transparency 0..1 (0 = transparent, 1 = solid). */
  opacity: number;
}

export type CoverLightEffect =
  | "none"
  | "bokeh-orbs"
  | "gold-stardust"
  | "god-rays"
  | "prism-leak"
  | "stage-spotlight"
  | "watercolor-wash"
  | "noir-grunge";

export type CoverBorderDecor =
  | "none"
  | "spiral-binding"
  | "autumn-foliage"
  | "botanical-vines"
  | "gold-filigree"
  | "coastal-waves"
  | "celestial-stars"
  | "brain-grid";

export type CoverIllustrationMotif =
  | "autumn-harvest"
  | "botanical-garden"
  | "coastal-travel"
  | "cozy-cottage"
  | "classic-library"
  | "playful-animals"
  | "mystery-noir"
  | "celestial-night"
  | "sunny-citrus"
  | "sudoku-zen"
  | "crossword-cafe";

export type CoverTextFillMode =
  | "solid"
  | "gold-foil"
  | "silver-foil"
  | "sunset-gold"
  | "ivory-sheen"
  | "coral-pop"
  | "emerald-gold"
  | "custom-gradient";

export type CoverBlendMode = "source-over" | "multiply" | "screen" | "overlay" | "soft-light";

export interface CoverBackground {
  mode: CoverBackgroundMode;
  primaryColor: string;
  midColor?: string;
  secondaryColor: string;
  accentColor: string;
  angleDeg: number;
  /** Multi-stop gradient color & transparency stops (2, 3, 4, 5+ stops). */
  gradientStops?: CoverGradientStop[];
  /** Normalized 0..1 focal point ("ball in the middle") for radial, center-band, diamond, conic & linear gradients. */
  gradientCenterX?: number;
  gradientCenterY?: number;
  /** Spread / radius multiplier (0.2..1.8, default 1). */
  gradientRadius?: number;
  pattern: CoverPatternKind;
  patternOpacity: number;
  patternScale?: number; // 0.6..2.0 (1 = default)
  /** Atmospheric studio lighting / FX overlay across the cover background. */
  lightEffect?: CoverLightEffect;
  lightIntensity?: number; // 0..1
  lightColor?: string;
  /** Subtle tactile paper / canvas texture grain (0..0.5). */
  paperGrain?: number;
  /** Rich edge vignette (0..0.75) that deepens corners so cover titles pop on Amazon search results. */
  vignetteStrength?: number;
  /** Lush illustrated/ornamental corner & edge border framing the cover. */
  borderDecor?: CoverBorderDecor;
  /** Optional independent Back Cover panel solid/tint override. */
  backPanelColor?: string;
  /** Optional spine strip override color (empty = continuous wrap background). */
  spineColor?: string;
  /** Optional full-bleed background photo / AI-generated wallpaper / scenic motif locked behind all layers. */
  bgImageSrc?: string;
  bgMotif?: CoverIllustrationMotif;
  bgMotifPalette?: [string, string, string, string];
  bgAiPrompt?: string;
  bgImageOpacity?: number; // 0..1
  bgImageBlend?: CoverBlendMode;
  bgImageBlur?: number; // 0..16
  bgImageScale?: number; // 1..2.4
  bgImageOffsetX?: number; // -0.45..0.45
  bgImageOffsetY?: number; // -0.45..0.45
  bgImageBrightness?: number; // 40..160
  bgImageContrast?: number; // 50..160
  bgImageSaturation?: number; // 0..200
  bgImageHue?: number; // -180..180
  bgImageSepia?: number; // 0..100
}

export interface CoverImageFilters {
  brightness: number; // 50..150 (100 = normal)
  contrast: number; // 50..150 (100 = normal)
  saturation: number; // 0..180 (100 = normal)
  blurPx: number; // 0..12
  hueRotateDeg?: number; // -180..180
  sepia?: number; // 0..100
  tintColor?: string;
  tintOpacity?: number; // 0..0.7
}

export interface CoverLayerBase {
  id: string;
  name: string;
  anchor: CoverPanelAnchor;
  /** Position and size in inches relative to the anchor panel (top-left origin). */
  x: number;
  y: number;
  w: number;
  h: number;
  rotationDeg: number;
  skewXDeg?: number;
  opacity: number;
  blendMode?: CoverBlendMode;
  visible: boolean;
  locked: boolean;
  flipX?: boolean;
  flipY?: boolean;
  shadowBlurPt?: number;
  shadowOffsetXPt?: number;
  shadowOffsetYPt?: number;
  /** Role tag so copy edits in Question 2 can sync cleanly into the document. */
  role?:
    | "front-kicker"
    | "front-title"
    | "front-title-accent"
    | "front-subtitle"
    | "front-author"
    | "front-badge"
    | "front-art"
    | "front-frame"
    | "spine-title"
    | "spine-author"
    | "back-headline"
    | "back-body"
    | "back-bullets"
    | "back-puzzle-1"
    | "back-puzzle-2"
    | "custom";
}

export type CoverTextWarp = "none" | "arch" | "wave" | "rise" | "bounce";

export type CoverLetterPlateMode = "none" | "scrabble-tiles" | "crossword-squares" | "circle-pills";

export type CoverTextDecorLine = "none" | "underline" | "double-underline" | "top-bottom-bars";

export type CoverTextPlateShape = "rounded" | "pill" | "ribbon-notch" | "slanted-tag" | "double-border";

export interface CoverTextLayer extends CoverLayerBase {
  kind: "text";
  text: string;
  font: CoverFontKey;
  fontSizePt: number;
  bold: boolean;
  italic?: boolean;
  hollow?: boolean;
  uppercase: boolean;
  align: "left" | "center" | "right";
  color: string;
  fillMode?: CoverTextFillMode;
  gradientMidColor?: string;
  gradientEndColor?: string;
  gradientAngleDeg?: number;
  gradientKind?: "linear" | "reflected" | "radial" | "diamond" | "conic";
  gradientStops?: CoverGradientStop[];
  gradientCenterX?: number;
  gradientCenterY?: number;
  gradientRadius?: number;
  /** Horizontal character tracking (-0.12..+0.85 em). */
  letterSpacingEm: number;
  /** Extra horizontal gap between words (-0.15..+1.0 em). */
  wordSpacingEm?: number;
  /** Vertical line-to-line multiplier (0.7..2.6), or vertical letter step when verticalStack=true. */
  lineHeight: number;
  /** Horizontal / vertical glyph stretch (0.6..1.6, 1 = 100%). */
  letterScaleX?: number;
  letterScaleY?: number;
  /** Stack individual letters vertically top-to-bottom (marquee / crossword column style). */
  verticalStack?: boolean;
  /** Prevents template auto-fit from shrinking font size when user manually adjusts size or spacing. */
  disableAutoShrink?: boolean;
  /** Inner outline stroke around letters. */
  strokeColor?: string;
  strokeWidthPt?: number;
  /** Die-cut sticker outer halo stroke (drawn behind inner stroke + 3D extrusion). */
  outerStrokeColor?: string;
  outerStrokeWidthPt?: number;
  /** 3D block extrusion shadow (in points) for bestseller retail pop. */
  extrudeDepthPt?: number;
  extrudeColor?: string;
  extrudeAngleDeg?: number;
  /** Luminous glow around letters. */
  glowColor?: string;
  glowBlurPt?: number;
  shadow?: boolean;
  shadowColor?: string;
  effectPresetId?: string;
  /** Text path warp mode + strength (-100..100). */
  textWarp?: CoverTextWarp;
  curveStrength?: number;
  /** Per-letter tile/box framing (Scrabble tiles, Crossword squares, Circle pills). */
  letterPlateMode?: CoverLetterPlateMode;
  letterPlateColor?: string;
  letterPlateBorderColor?: string;
  /** Underline / Double-underline / Top-and-bottom editorial bars. */
  decorLine?: CoverTextDecorLine;
  /** Optional pill/banner plate behind text block. */
  plateColor?: string;
  plateBorderColor?: string;
  plateRadiusIn?: number;
  plateShape?: CoverTextPlateShape;
  plateOpacity?: number;
}

export interface CoverBadgeLayer extends CoverLayerBase {
  kind: "badge";
  text: string;
  subtext?: string;
  style: CoverBadgeStyle;
  font: CoverFontKey;
  fontSizePt: number;
  fillColor: string;
  secondaryColor?: string;
  fillMode?:
    | "solid"
    | "gold-foil"
    | "crimson-ribbon"
    | "royal-ribbon"
    | "linear"
    | "reflected"
    | "radial"
    | "diamond"
    | "conic";
  gradientAngleDeg?: number;
  gradientStops?: CoverGradientStop[];
  gradientCenterX?: number;
  gradientCenterY?: number;
  gradientRadius?: number;
  borderColor: string;
  textColor: string;
  shadow?: boolean;
}

export interface CoverImageLayer extends CoverLayerBase {
  kind: "image";
  /** Data URL or HTTPS/blob URL for raster/AI/uploaded artwork. Empty when using procedural motif. */
  src: string;
  /** Rich built-in vector/canvas theme artwork motif (used automatically or when AI images are off). */
  motif?: CoverIllustrationMotif;
  motifPalette?: [string, string, string, string];
  aiPrompt?: string;
  naturalWidth?: number;
  naturalHeight?: number;
  mask: CoverMaskShape;
  cornerRadiusIn: number;
  cropScale: number; // 1..2.5
  cropOffsetX: number; // -0.5..0.5
  cropOffsetY: number; // -0.5..0.5
  borderColor?: string;
  borderWidthPt?: number;
  shadow?: boolean;
  filters: CoverImageFilters;
  /** Marks decorative full-bleed artwork so preflight allows it into the bleed margin. */
  allowBleed?: boolean;
  /** Marks transparent RGBA studio cutout props so no frame rectangle is drawn behind transparent pixels. */
  isCutout?: boolean;
}

export type CoverShapeKind =
  | "rect"
  | "rounded"
  | "pill-shape"
  | "arch"
  | "gothic-arch"
  | "circle"
  | "oval"
  | "pentagon"
  | "hexagon"
  | "octagon"
  | "diamond"
  | "triangle"
  | "parallelogram"
  | "trapezoid"
  | "star-5"
  | "star-6"
  | "star-8"
  | "star-12"
  | "sparkle-4"
  | "starburst-16"
  | "seal-24"
  | "heart"
  | "crescent-moon"
  | "cloud"
  | "lightning-bolt"
  | "clover-4"
  | "teardrop"
  | "cross-plus"
  | "swallowtail-ribbon"
  | "scroll-banner"
  | "diagonal-band"
  | "wave-banner"
  | "price-tag"
  | "pennant-flag"
  | "corner-ribbon-tr"
  | "corner-ribbon-tl"
  | "speech-bubble"
  | "thought-bubble"
  | "arrow-right"
  | "chevron-right"
  | "shield"
  | "crest-plaque"
  | "ornate-signboard"
  | "scallop-frame"
  | "postage-stamp"
  | "cloud-plaque"
  | "keyhole-arch"
  | "octagon-plaque"
  | "book-arch-plaque"
  | "imperial-plaque"
  | "double-frame"
  | "deco-frame"
  | "filigree-frame"
  | "stitch-frame"
  | "arch-frame"
  | "corner-flourish-frame"
  | "divider"
  | "divider-fleuron"
  | "divider-stars"
  | "divider-scroll"
  | "crossword-grid"
  | "crossword-tiles"
  | "wordsearch-highlight"
  | "sudoku-grid"
  | "jigsaw-trio"
  | "jigsaw-glossy"
  | "open-book-spread"
  | "fanned-crosswords-pencil"
  | "detective-dossier"
  | "hanging-flag"
  | "mini-books-bundle"
  | "magnifier-clue"
  | "brain-crest"
  | "pencil-star"
  | "prop-pencil-classic"
  | "prop-colored-pencils"
  | "prop-sharpener-shavings"
  | "prop-sharpener-metal"
  | "prop-pencil-shavings"
  | "prop-highlighter-pen"
  | "prop-fountain-pen"
  | "prop-eraser-block"
  | "prop-reading-glasses"
  | "prop-coffee-mug"
  | "prop-paper-crossword"
  | "prop-paper-wordsearch"
  | "prop-paper-sudoku"
  | "prop-paper-graph"
  | "prop-spiral-notepad"
  | "prop-sticky-note"
  | "prop-washi-tape"
  | "prop-paperclip-brass"
  | "fig-maple-leaf"
  | "fig-sunflower"
  | "fig-rose-bloom"
  | "fig-monstera-leaf"
  | "fig-laurel-wreath"
  | "fig-pine-tree"
  | "fig-butterfly"
  | "fig-cozy-cat"
  | "fig-paw-print"
  | "fig-songbird"
  | "fig-snowflake"
  | "fig-compass-rose"
  | "fig-lighthouse"
  | "fig-vintage-key"
  | "fig-chess-knight"
  | "fig-brain-gears"
  | "fig-stopwatch"
  | "fig-royal-crown"
  | "fig-cozy-teapot"
  | "fig-retro-vinyl"
  | "fig-game-dice"
  | "fig-travel-airplane"
  | "fig-daisy-flower"
  | "fig-oak-acorn"
  | "fig-playful-dog"
  | "fig-wise-owl"
  | "fig-honey-bee"
  | "fig-hot-air-balloon"
  | "fig-nautical-anchor"
  | "fig-sailboat"
  | "fig-mystery-padlock"
  | "fig-idea-bulb"
  | "fig-hourglass"
  | "fig-diamond-gem"
  | "fig-music-notes"
  | "fig-open-journal"
  | "booster-large-print-eye"
  | "booster-difficulty-meter"
  | "booster-solutions-check"
  | "booster-gift-bow"
  | "booster-trophy-brain"
  | "booster-spiral-strip"
  | "booster-brain-health"
  | "booster-new-release"
  | "booster-hours-fun"
  | "booster-travel-size"
  | "line"
  | "line-arrow"
  | "line-double-arrow"
  | "line-curve"
  | "line-zigzag"
  | "line-wave"
  | "custom-path";

export type CoverShapeFillMode =
  | "solid"
  | "linear"
  | "reflected"
  | "radial"
  | "diamond"
  | "conic"
  | "gold-foil";
export type CoverStrokeStyle = "solid" | "dashed" | "dotted";
export type CoverLineCapMarker = "none" | "arrow" | "dot" | "diamond";

export interface CoverPathPoint {
  /** Normalized 0..1 coordinates within layer.w x layer.h. */
  x: number;
  y: number;
}

export interface CoverShapeLayer extends CoverLayerBase {
  kind: "shape";
  shape: CoverShapeKind;
  fillColor: string;
  midColor?: string;
  secondaryColor?: string;
  fillMode?: CoverShapeFillMode;
  gradientAngleDeg?: number;
  gradientStops?: CoverGradientStop[];
  gradientCenterX?: number;
  gradientCenterY?: number;
  gradientRadius?: number;
  fillOpacity: number;
  strokeColor: string;
  strokeWidthPt: number;
  strokeStyle?: CoverStrokeStyle;
  cornerRadiusIn: number;
  /** Optional custom word(s) for puzzle vector graphics (e.g. "PUZZLE · BRAIN" on crossword tiles). */
  labelText?: string;
  shadow?: boolean;
  allowBleed?: boolean;
  /** Editable normalized vector anchor points (created by drawing lines/paths or double-clicking any shape to edit points). */
  customPoints?: CoverPathPoint[];
  /** Whether customPoints form a closed fillable figure (true) or an open line/stroke path (false). */
  customClosed?: boolean;
  /** Whether customPoints render as smooth cubic splines (true) or sharp polygon/polyline segments (false). */
  customSmooth?: boolean;
  /** Start/end arrowheads or markers for open lines & paths. */
  lineStartCap?: CoverLineCapMarker;
  lineEndCap?: CoverLineCapMarker;
}

export interface CoverPuzzleCardLayer extends CoverLayerBase {
  kind: "puzzle-card";
  /** 0-based index into CoverBookContext.samplePuzzles. */
  puzzleIndex: number;
  caption: string;
  cardBgColor: string;
  accentColor: string;
  inkColor: string;
  showWordList: boolean;
  shadow: boolean;
  /** Draw a realistic stacked 3D multi-page sheet & magnifying glass accent. */
  stacked3d?: boolean;
}

export type CoverLayer =
  | CoverTextLayer
  | CoverBadgeLayer
  | CoverImageLayer
  | CoverShapeLayer
  | CoverPuzzleCardLayer;

export interface CoverCopyFields {
  kicker: string;
  title: string;
  subtitle: string;
  author: string;
  badgeText: string;
  badgeSubtext: string;
  spineTitle: string;
  backHeadline: string;
  backBlurb: string;
  backBullets: string[];
}

export interface CoverDocument {
  version: 1;
  id: string;
  presetId: string;
  presetName: string;
  paperStock: PaperStockKey;
  includeCustomBarcode: boolean;
  background: CoverBackground;
  copy: CoverCopyFields;
  layers: CoverLayer[];
}

/**
 * One cover sample "page" (Adobe Express-style pages strip). A book can keep several
 * alternative cover designs side by side; the active page is the one edited and exported.
 */
export interface CoverDesignPage {
  id: string;
  name: string;
  doc: CoverDocument;
}

/** Lightweight, serializable snapshot of 1–3 real puzzles from the built interior for cover previews. */
export interface SamplePuzzleSnapshot {
  kind: ToolKind;
  title: string;
  /** Letter grid (word-search/crossword) or digit strings (sudoku). Empty string = black/outside cell. */
  grid: string[][];
  wordsOrClues: string[];
  difficulty?: string;
}

/** Exact interior book context handed off from BookExport to the Cover Studio. */
export interface CoverBookContext {
  tool: ToolKind;
  trim: TrimKey;
  /** Exact built page count per volume (padded to KDP even >= 24). */
  volumePages: number[];
  /** Selected 0-based volume index (0 for single-volume books). */
  volumeIndex: number;
  itemCount: number;
  itemNoun: string;
  themes: string[];
  frontMatter: FrontMatter;
  interiorDesign: Design;
  lang: WordsLang;
  fileBase: string;
  samplePuzzles: SamplePuzzleSnapshot[];
}

export interface CoverSuggestion {
  id: string;
  name: string;
  tagline: string;
  badge?: string;
  category: "ai-illustrated" | "vector-editorial" | "retail-bold" | "puzzle-showcase" | "luxury-foil" | "vintage-press";
  doc: CoverDocument;
}
