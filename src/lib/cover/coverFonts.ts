import type { jsPDF } from "jspdf";
import { FONT_FAMILIES, type FontKey } from "../design/fonts";
import type { FontData } from "../print/fonts";

/** Extra open-licensed (SIL OFL / Apache 2.0) Google Fonts bundled in /public/fonts for the Cover Studio. */
export type ExtraCoverFontKey =
  | "archivoBlack"
  | "bangers"
  | "righteous"
  | "permanentMarker"
  | "greatVibes"
  | "shrikhand"
  | "luckiestGuy"
  | "monoton"
  | "rye"
  | "sacramento"
  | "blackOps"
  | "bevan"
  | "cinzelDeco"
  | "passionOne"
  | "staatliches"
  | "dmSerif"
  | "limelight"
  | "courgette"
  | "chewy"
  | "satisfy"
  | "patuaOne"
  | "francoisOne"
  | "kaushan"
  | "specialElite"
  | "titanOne"
  | "prata"
  | "yeseva"
  | "oleoScript"
  | "amaticSc"
  | "bungee"
  | "russoOne"
  | "playball"
  | "ultra";

export type BuiltinCoverFontKey =
  | "condensed"
  | "poster"
  | "chunky"
  | "script"
  | "vintageScript"
  | "editorial"
  | "slab"
  | FontKey
  | ExtraCoverFontKey;

export type CustomCoverFontKey = `custom:${string}`;

export type CoverFontKey = BuiltinCoverFontKey | CustomCoverFontKey;

export function isCustomCoverFontKey(key: string): key is CustomCoverFontKey {
  return typeof key === "string" && key.startsWith("custom:");
}

export type CoverFontCategory = "display" | "serif" | "sans" | "script" | "handwritten" | "retro";

export const COVER_FONT_CATEGORY_LABELS: Record<CoverFontCategory, string> = {
  display: "Bold Display",
  serif: "Serif & Editorial",
  sans: "Clean Sans",
  script: "Script & Elegant",
  handwritten: "Handwritten & Fun",
  retro: "Retro & Themed",
};

export interface CoverFontSpec {
  key: CoverFontKey;
  label: string;
  familyName: string;
  pdfName: string;
  regularFile: string;
  boldFile: string;
  css: string;
  category?: CoverFontCategory;
}

function extraFont(
  key: ExtraCoverFontKey,
  familyName: string,
  file: string,
  category: CoverFontCategory,
  fallback: string,
  boldFile?: string,
): CoverFontSpec {
  return {
    key,
    label: familyName,
    familyName,
    pdfName: `${familyName.replace(/[^A-Za-z0-9]/g, "")}Cover`,
    regularFile: `${file}-Regular.ttf`,
    boldFile: boldFile ?? `${file}-Regular.ttf`,
    css: `'${familyName}', ${fallback}`,
    category,
  };
}

const EXTRA_COVER_FONTS: Record<ExtraCoverFontKey, CoverFontSpec> = {
  archivoBlack: extraFont("archivoBlack", "Archivo Black", "ArchivoBlack", "display", "'Arial Black', sans-serif"),
  bangers: extraFont("bangers", "Bangers", "Bangers", "display", "Impact, sans-serif"),
  righteous: extraFont("righteous", "Righteous", "Righteous", "retro", "sans-serif"),
  permanentMarker: extraFont("permanentMarker", "Permanent Marker", "PermanentMarker", "handwritten", "cursive"),
  greatVibes: extraFont("greatVibes", "Great Vibes", "GreatVibes", "script", "cursive"),
  shrikhand: extraFont("shrikhand", "Shrikhand", "Shrikhand", "retro", "cursive"),
  luckiestGuy: extraFont("luckiestGuy", "Luckiest Guy", "LuckiestGuy", "display", "Impact, sans-serif"),
  monoton: extraFont("monoton", "Monoton", "Monoton", "retro", "sans-serif"),
  rye: extraFont("rye", "Rye", "Rye", "retro", "serif"),
  sacramento: extraFont("sacramento", "Sacramento", "Sacramento", "script", "cursive"),
  blackOps: extraFont("blackOps", "Black Ops One", "BlackOpsOne", "display", "Impact, sans-serif"),
  bevan: extraFont("bevan", "Bevan", "Bevan", "serif", "Georgia, serif"),
  cinzelDeco: extraFont("cinzelDeco", "Cinzel Decorative", "CinzelDecorative", "serif", "Georgia, serif", "CinzelDecorative-Bold.ttf"),
  passionOne: extraFont("passionOne", "Passion One", "PassionOne", "display", "Impact, sans-serif", "PassionOne-Bold.ttf"),
  staatliches: extraFont("staatliches", "Staatliches", "Staatliches", "display", "Impact, sans-serif"),
  dmSerif: extraFont("dmSerif", "DM Serif Display", "DMSerifDisplay", "serif", "Georgia, serif"),
  limelight: extraFont("limelight", "Limelight", "Limelight", "retro", "Georgia, serif"),
  courgette: extraFont("courgette", "Courgette", "Courgette", "script", "cursive"),
  chewy: extraFont("chewy", "Chewy", "Chewy", "handwritten", "'Comic Sans MS', cursive"),
  satisfy: extraFont("satisfy", "Satisfy", "Satisfy", "script", "cursive"),
  patuaOne: extraFont("patuaOne", "Patua One", "PatuaOne", "serif", "Rockwell, serif"),
  francoisOne: extraFont("francoisOne", "Francois One", "FrancoisOne", "sans", "'Arial Narrow', sans-serif"),
  kaushan: extraFont("kaushan", "Kaushan Script", "KaushanScript", "script", "cursive"),
  specialElite: extraFont("specialElite", "Special Elite", "SpecialElite", "retro", "'Courier New', monospace"),
  titanOne: extraFont("titanOne", "Titan One", "TitanOne", "display", "sans-serif"),
  prata: extraFont("prata", "Prata", "Prata", "serif", "Georgia, serif"),
  yeseva: extraFont("yeseva", "Yeseva One", "YesevaOne", "serif", "Georgia, serif"),
  oleoScript: extraFont("oleoScript", "Oleo Script", "OleoScript", "script", "cursive", "OleoScript-Bold.ttf"),
  amaticSc: extraFont("amaticSc", "Amatic SC", "AmaticSC", "handwritten", "cursive", "AmaticSC-Bold.ttf"),
  bungee: extraFont("bungee", "Bungee", "Bungee", "display", "Impact, sans-serif"),
  russoOne: extraFont("russoOne", "Russo One", "RussoOne", "sans", "sans-serif"),
  playball: extraFont("playball", "Playball", "Playball", "script", "cursive"),
  ultra: extraFont("ultra", "Ultra", "Ultra", "serif", "Georgia, serif"),
};

const BASE_COVER_FONTS: Record<Exclude<BuiltinCoverFontKey, ExtraCoverFontKey>, CoverFontSpec> = {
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

const BASE_CATEGORIES: Record<Exclude<BuiltinCoverFontKey, ExtraCoverFontKey>, CoverFontCategory> = {
  condensed: "display",
  poster: "display",
  chunky: "display",
  script: "script",
  vintageScript: "script",
  editorial: "serif",
  slab: "serif",
  display: "sans",
  serif: "serif",
  legible: "sans",
  rounded: "handwritten",
  mono: "retro",
  sans: "sans",
};

for (const k of Object.keys(BASE_COVER_FONTS) as Exclude<BuiltinCoverFontKey, ExtraCoverFontKey>[]) {
  BASE_COVER_FONTS[k].category = BASE_CATEGORIES[k];
}

export const COVER_FONTS: Record<BuiltinCoverFontKey, CoverFontSpec> = {
  ...BASE_COVER_FONTS,
  ...EXTRA_COVER_FONTS,
};

export interface CustomCoverFontSpec extends CoverFontSpec {
  key: CustomCoverFontKey;
  format: "ttf" | "otf" | "woff" | "woff2";
  dataBase64: string;
}

const customFontRegistry = new Map<CustomCoverFontKey, CustomCoverFontSpec>();

export function registerCustomCoverFontSpec(spec: CustomCoverFontSpec): void {
  customFontRegistry.set(spec.key, spec);
}

export function unregisterCustomCoverFontSpec(key: CustomCoverFontKey): void {
  customFontRegistry.delete(key);
}

export function getCustomCoverFontSpec(key: string): CustomCoverFontSpec | undefined {
  return isCustomCoverFontKey(key) ? customFontRegistry.get(key) : undefined;
}

export function listCustomCoverFontSpecs(): CustomCoverFontSpec[] {
  return Array.from(customFontRegistry.values());
}

/** Resolve any built-in or user-uploaded custom font key safely. */
export function getCoverFontSpec(key: CoverFontKey): CoverFontSpec {
  if (isCustomCoverFontKey(key)) {
    const custom = customFontRegistry.get(key);
    if (custom) return custom;
  }
  return (COVER_FONTS as Record<string, CoverFontSpec>)[key] ?? COVER_FONTS.display;
}

export function hasCoverFontSpec(key: CoverFontKey): boolean {
  if (isCustomCoverFontKey(key)) return customFontRegistry.has(key);
  return key in COVER_FONTS;
}

/** Short family name ("Bebas Neue") for compact pickers, e.g. Adobe Express-style font dropdowns. */
export function coverFontDisplayName(key: CoverFontKey): string {
  return getCoverFontSpec(key).familyName;
}

export const COVER_FONT_ORDER: BuiltinCoverFontKey[] = [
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
  ...(Object.keys(EXTRA_COVER_FONTS) as ExtraCoverFontKey[]).sort((a, b) =>
    EXTRA_COVER_FONTS[a].familyName.localeCompare(EXTRA_COVER_FONTS[b].familyName),
  ),
];

/** Font keys that ship with the editor's first paint (all others load lazily when used or previewed). */
export const CORE_COVER_FONT_KEYS: BuiltinCoverFontKey[] = COVER_FONT_ORDER.slice(0, 13);

/** Every distinct (family, file, weight) face for browser FontFace registration (built-in /public/fonts only). */
export function browserFontFacesFor(keys: CoverFontKey[]): { family: string; file: string; weight: string }[] {
  const out: { family: string; file: string; weight: string }[] = [];
  const seen = new Set<string>();
  for (const k of keys) {
    if (isCustomCoverFontKey(k)) continue;
    const f = COVER_FONTS[k];
    if (!f) continue;
    for (const [file, weight] of [
      [f.regularFile, "400"],
      [f.boldFile, "700"],
    ] as const) {
      const id = `${f.familyName}|${weight}`;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({ family: f.familyName, file, weight });
    }
  }
  return out;
}

export function filesForCoverFonts(families: CoverFontKey[]): string[] {
  const unique = new Set<string>();
  for (const k of families) {
    if (isCustomCoverFontKey(k)) continue;
    const spec = getCoverFontSpec(k);
    unique.add(spec.regularFile);
    unique.add(spec.boldFile);
  }
  return Array.from(unique);
}

export function registerCoverFonts(pdf: jsPDF, families: CoverFontKey[], data: FontData): void {
  const addedVfs = new Set<string>();
  for (const k of families) {
    if (isCustomCoverFontKey(k)) {
      const custom = customFontRegistry.get(k);
      // jsPDF natively embeds TTF; WOFF/WOFF2/OTF custom fonts are composited at 300 DPI via browser canvas.
      if (custom && custom.format === "ttf" && custom.dataBase64) {
        if (!addedVfs.has(custom.regularFile)) {
          pdf.addFileToVFS(custom.regularFile, custom.dataBase64);
          addedVfs.add(custom.regularFile);
        }
        try {
          pdf.addFont(custom.regularFile, custom.pdfName, "normal");
          pdf.addFont(custom.regularFile, custom.pdfName, "bold");
        } catch {
          /* fallback handled cleanly when custom TTF uses unsupported CFF tables */
        }
      }
      continue;
    }
    const f = getCoverFontSpec(k);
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
