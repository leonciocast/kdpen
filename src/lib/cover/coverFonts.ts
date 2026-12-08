import type { jsPDF } from "jspdf";
import { FONT_FAMILIES, type FontKey } from "../design/fonts";
import type { FontData } from "../print/fonts";

export type CoverFontKey =
  | "condensed"
  | "poster"
  | "chunky"
  | "script"
  | "vintageScript"
  | "editorial"
  | "slab"
  | FontKey;

export interface CoverFontSpec {
  key: CoverFontKey;
  label: string;
  familyName: string;
  pdfName: string;
  regularFile: string;
  boldFile: string;
  css: string;
}

export const COVER_FONTS: Record<CoverFontKey, CoverFontSpec> = {
  condensed: {
    key: "condensed",
    label: "Blockbuster Tall (Bebas Neue)",
    familyName: "Bebas Neue",
    pdfName: "BebasNeueCover",
    regularFile: "BebasNeue-Regular.ttf",
    boldFile: "BebasNeue-Regular.ttf",
    css: "'Bebas Neue', 'Anton', Impact, sans-serif",
  },
  poster: {
    key: "poster",
    label: "Bestseller Poster (Anton)",
    familyName: "Anton",
    pdfName: "AntonCover",
    regularFile: "Anton-Regular.ttf",
    boldFile: "Anton-Regular.ttf",
    css: "'Anton', Impact, 'Arial Black', sans-serif",
  },
  chunky: {
    key: "chunky",
    label: "3D Activity Pop (Lilita One)",
    familyName: "Lilita One",
    pdfName: "LilitaOneCover",
    regularFile: "LilitaOne-Regular.ttf",
    boldFile: "LilitaOne-Regular.ttf",
    css: "'Lilita One', 'Poppins', sans-serif",
  },
  script: {
    key: "script",
    label: "Cozy Brush Script (Pacifico)",
    familyName: "Pacifico",
    pdfName: "PacificoCover",
    regularFile: "Pacifico-Regular.ttf",
    boldFile: "Pacifico-Regular.ttf",
    css: "'Pacifico', 'Brush Script MT', cursive",
  },
  vintageScript: {
    key: "vintageScript",
    label: "Nostalgic Retro Script (Lobster)",
    familyName: "Lobster",
    pdfName: "LobsterCover",
    regularFile: "Lobster-Regular.ttf",
    boldFile: "Lobster-Regular.ttf",
    css: "'Lobster', Georgia, cursive",
  },
  editorial: {
    key: "editorial",
    label: "Bookstore Luxe Serif (Abril Fatface)",
    familyName: "Abril Fatface",
    pdfName: "AbrilFatfaceCover",
    regularFile: "AbrilFatface-Regular.ttf",
    boldFile: "AbrilFatface-Regular.ttf",
    css: "'Abril Fatface', Georgia, serif",
  },
  slab: {
    key: "slab",
    label: "Heavy Vintage Slab (Alfa Slab)",
    familyName: "Alfa Slab One",
    pdfName: "AlfaSlabCover",
    regularFile: "AlfaSlabOne-Regular.ttf",
    boldFile: "AlfaSlabOne-Regular.ttf",
    css: "'Alfa Slab One', Rockwell, Georgia, serif",
  },
  display: {
    key: "display",
    label: "Modern Geometric (Poppins)",
    familyName: "Poppins",
    pdfName: FONT_FAMILIES.display.pdfName,
    regularFile: FONT_FAMILIES.display.regular,
    boldFile: FONT_FAMILIES.display.bold,
    css: FONT_FAMILIES.display.css,
  },
  serif: {
    key: "serif",
    label: "Classic Book Serif (DejaVu Serif)",
    familyName: "DejaVu Serif",
    pdfName: FONT_FAMILIES.serif.pdfName,
    regularFile: FONT_FAMILIES.serif.regular,
    boldFile: FONT_FAMILIES.serif.bold,
    css: FONT_FAMILIES.serif.css,
  },
  legible: {
    key: "legible",
    label: "Crisp Large Print (Atkinson)",
    familyName: "Atkinson Hyperlegible",
    pdfName: FONT_FAMILIES.legible.pdfName,
    regularFile: FONT_FAMILIES.legible.regular,
    boldFile: FONT_FAMILIES.legible.bold,
    css: FONT_FAMILIES.legible.css,
  },
  rounded: {
    key: "rounded",
    label: "Playful Hand (Balsamiq)",
    familyName: "Balsamiq Sans",
    pdfName: FONT_FAMILIES.rounded.pdfName,
    regularFile: FONT_FAMILIES.rounded.regular,
    boldFile: FONT_FAMILIES.rounded.bold,
    css: FONT_FAMILIES.rounded.css,
  },
  mono: {
    key: "mono",
    label: "Detective Typewriter (Courier Prime)",
    familyName: "Courier Prime",
    pdfName: FONT_FAMILIES.mono.pdfName,
    regularFile: FONT_FAMILIES.mono.regular,
    boldFile: FONT_FAMILIES.mono.bold,
    css: FONT_FAMILIES.mono.css,
  },
  sans: {
    key: "sans",
    label: "Clean Sans (DejaVu Sans)",
    familyName: "DejaVu Sans",
    pdfName: FONT_FAMILIES.sans.pdfName,
    regularFile: FONT_FAMILIES.sans.regular,
    boldFile: FONT_FAMILIES.sans.bold,
    css: FONT_FAMILIES.sans.css,
  },
};

export const COVER_FONT_ORDER: CoverFontKey[] = [
  "condensed",
  "poster",
  "chunky",
  "script",
  "vintageScript",
  "editorial",
  "slab",
  "display",
  "serif",
  "legible",
  "rounded",
  "mono",
  "sans",
];

export function filesForCoverFonts(families: CoverFontKey[]): string[] {
  const unique = new Set<string>();
  for (const k of families) {
    const spec = COVER_FONTS[k] ?? COVER_FONTS.display;
    unique.add(spec.regularFile);
    unique.add(spec.boldFile);
  }
  return Array.from(unique);
}

export function registerCoverFonts(pdf: jsPDF, families: CoverFontKey[], data: FontData): void {
  const addedVfs = new Set<string>();
  for (const k of families) {
    const f = COVER_FONTS[k] ?? COVER_FONTS.display;
    for (const [file, style] of [
      [f.regularFile, "normal"],
      [f.boldFile, "bold"],
    ] as const) {
      const b64 = data[file];
      if (!b64) throw new Error(`Font ${file} is not loaded.`);
      if (!addedVfs.has(file)) {
        pdf.addFileToVFS(file, b64);
        addedVfs.add(file);
      }
      pdf.addFont(file, f.pdfName, style);
    }
  }
}

export interface TitleEffectPreset {
  id: string;
  name: string;
  swatchBg: string;
  swatchText: string;
  font?: CoverFontKey;
  fillMode: "solid" | "gold-foil" | "silver-foil" | "sunset-gold" | "ivory-sheen" | "coral-pop" | "emerald-gold" | "custom-gradient";
  color: string;
  gradientEndColor?: string;
  strokeColor?: string;
  strokeWidthPt?: number;
  outerStrokeColor?: string;
  outerStrokeWidthPt?: number;
  extrudeDepthPt?: number;
  extrudeColor?: string;
  glowColor?: string;
  glowBlurPt?: number;
  hollow?: boolean;
  italic?: boolean;
  shadow?: boolean;
}

export const TITLE_EFFECT_PRESETS: TitleEffectPreset[] = [
  {
    id: "gold-foil-3d",
    name: "Gold Foil 3D",
    swatchBg: "#0f172a",
    swatchText: "#fbbf24",
    font: "poster",
    fillMode: "gold-foil",
    color: "#fef08a",
    gradientEndColor: "#d97706",
    strokeColor: "#1c1917",
    strokeWidthPt: 2.8,
    outerStrokeColor: "#fef3c7",
    outerStrokeWidthPt: 5.2,
    extrudeDepthPt: 5.5,
    extrudeColor: "#090d16",
    shadow: true,
  },
  {
    id: "bookstore-sticker",
    name: "3D Sticker Pop",
    swatchBg: "#1e3a8a",
    swatchText: "#ffffff",
    font: "chunky",
    fillMode: "ivory-sheen",
    color: "#ffffff",
    gradientEndColor: "#fef3c7",
    strokeColor: "#0f172a",
    strokeWidthPt: 3.2,
    outerStrokeColor: "#f59e0b",
    outerStrokeWidthPt: 6.5,
    extrudeDepthPt: 6,
    extrudeColor: "#090d16",
    shadow: true,
  },
  {
    id: "sunset-punch",
    name: "Autumn / Sunset 3D",
    swatchBg: "#431407",
    swatchText: "#fb923c",
    font: "poster",
    fillMode: "sunset-gold",
    color: "#fde047",
    gradientEndColor: "#ea580c",
    strokeColor: "#29150b",
    strokeWidthPt: 3,
    outerStrokeColor: "#fff7ed",
    outerStrokeWidthPt: 6,
    extrudeDepthPt: 5.5,
    extrudeColor: "#1c0a00",
    shadow: true,
  },
  {
    id: "editorial-luxe",
    name: "Editorial Luxe",
    swatchBg: "#1f4d3b",
    swatchText: "#fefae0",
    font: "editorial",
    fillMode: "ivory-sheen",
    color: "#fffbeb",
    gradientEndColor: "#fde68a",
    strokeColor: "#0c241b",
    strokeWidthPt: 2,
    outerStrokeWidthPt: 0,
    extrudeDepthPt: 3.5,
    extrudeColor: "#091c15",
    glowColor: "rgba(251, 191, 36, 0.45)",
    glowBlurPt: 10,
    shadow: true,
  },
  {
    id: "vintage-slab",
    name: "Vintage Press Slab",
    swatchBg: "#faf8f2",
    swatchText: "#7c2d12",
    font: "slab",
    fillMode: "custom-gradient",
    color: "#9a3412",
    gradientEndColor: "#431407",
    strokeColor: "#ffffff",
    strokeWidthPt: 2.5,
    outerStrokeColor: "#d97706",
    outerStrokeWidthPt: 4.5,
    extrudeDepthPt: 4.5,
    extrudeColor: "#1e293b",
    shadow: false,
  },
  {
    id: "neon-brain-glow",
    name: "Brain-Game Glow",
    swatchBg: "#09090b",
    swatchText: "#38bdf8",
    font: "poster",
    fillMode: "custom-gradient",
    color: "#e0f2fe",
    gradientEndColor: "#38bdf8",
    strokeColor: "#082f49",
    strokeWidthPt: 2.5,
    outerStrokeWidthPt: 0,
    extrudeDepthPt: 4,
    extrudeColor: "#020617",
    glowColor: "#0ea5e9",
    glowBlurPt: 14,
    shadow: true,
  },
  {
    id: "coral-fiesta",
    name: "Vibrant Coral Pop",
    swatchBg: "#0f4c5c",
    swatchText: "#fb7185",
    font: "chunky",
    fillMode: "coral-pop",
    color: "#fff1f2",
    gradientEndColor: "#fb7185",
    strokeColor: "#082f3a",
    strokeWidthPt: 3,
    outerStrokeColor: "#fde047",
    outerStrokeWidthPt: 5.5,
    extrudeDepthPt: 5,
    extrudeColor: "#041e26",
    shadow: true,
  },
  {
    id: "clean-contrast",
    name: "Clean High-Contrast",
    swatchBg: "#f8fafc",
    swatchText: "#0f172a",
    fillMode: "solid",
    color: "#ffffff",
    strokeColor: "#0f172a",
    strokeWidthPt: 2.2,
    outerStrokeWidthPt: 0,
    extrudeDepthPt: 0,
    glowBlurPt: 0,
    shadow: true,
  },
  {
    id: "hollow-crossword",
    name: "Hollow Inline Outline",
    swatchBg: "#2e1065",
    swatchText: "#86efac",
    font: "condensed",
    fillMode: "solid",
    color: "#86efac",
    strokeColor: "#4ade80",
    strokeWidthPt: 2.8,
    outerStrokeColor: "#052e16",
    outerStrokeWidthPt: 4.5,
    extrudeDepthPt: 0,
    hollow: true,
    shadow: true,
  },
  {
    id: "cozy-script",
    name: "Cozy Brush Script",
    swatchBg: "#fffbeb",
    swatchText: "#be123c",
    font: "script",
    fillMode: "solid",
    color: "#be123c",
    strokeColor: "#ffffff",
    strokeWidthPt: 3.2,
    outerStrokeWidthPt: 0,
    extrudeDepthPt: 2,
    extrudeColor: "#4c0519",
    shadow: true,
  },
  {
    id: "power-number-gold",
    name: "10,000 Words Gold",
    swatchBg: "#7f1d1d",
    swatchText: "#fde047",
    font: "condensed",
    fillMode: "gold-foil",
    color: "#fde047",
    gradientEndColor: "#eab308",
    strokeColor: "#450a0a",
    strokeWidthPt: 2.4,
    outerStrokeWidthPt: 0,
    extrudeDepthPt: 5,
    extrudeColor: "#290505",
    shadow: true,
  },
  {
    id: "crime-dossier-red",
    name: "Crime Files Crimson",
    swatchBg: "#f5f0e1",
    swatchText: "#991b1b",
    font: "condensed",
    fillMode: "custom-gradient",
    color: "#dc2626",
    gradientEndColor: "#7f1d1d",
    strokeColor: "#1c1917",
    strokeWidthPt: 2,
    outerStrokeWidthPt: 0,
    extrudeDepthPt: 4,
    extrudeColor: "#0c0a09",
    shadow: true,
  },
];
