import type { ToolKind } from "../design/types";
import type { CoverBorderDecor, CoverIllustrationMotif } from "./types";

export interface CoverPalettePreset {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  accent: string;
  surface: string;
  ink: string;
  lightText: boolean;
  motif: CoverIllustrationMotif;
  borderDecor: CoverBorderDecor;
  titlePresetId: string;
  motifColors: [string, string, string, string];
}

export const COVER_PALETTES: CoverPalettePreset[] = [
  {
    id: "royal-navy",
    name: "Royal Navy & Gold Foil",
    primary: "#172554",
    secondary: "#090d16",
    accent: "#f59e0b",
    surface: "#fffbeb",
    ink: "#0f172a",
    lightText: true,
    motif: "classic-library",
    borderDecor: "gold-filigree",
    titlePresetId: "gold-foil-3d",
    motifColors: ["#1e3a8a", "#0f172a", "#fbbf24", "#fef3c7"],
  },
  {
    id: "autumn-harvest",
    name: "Autumn Crimson & Amber",
    primary: "#7c2d12",
    secondary: "#2a0e05",
    accent: "#f59e0b",
    surface: "#fff7ed",
    ink: "#29150b",
    lightText: true,
    motif: "autumn-harvest",
    borderDecor: "autumn-foliage",
    titlePresetId: "sunset-punch",
    motifColors: ["#9a3412", "#431407", "#f59e0b", "#fde68a"],
  },
  {
    id: "botanical-sage",
    name: "Botanical Emerald & Gold",
    primary: "#14532d",
    secondary: "#052e16",
    accent: "#eab308",
    surface: "#faf8f2",
    ink: "#143322",
    lightText: true,
    motif: "botanical-garden",
    borderDecor: "botanical-vines",
    titlePresetId: "editorial-luxe",
    motifColors: ["#166534", "#064e3b", "#f59e0b", "#fef9c3"],
  },
  {
    id: "ocean-breeze",
    name: "Coastal Teal & Coral",
    primary: "#0f4c5c",
    secondary: "#04242e",
    accent: "#fb7185",
    surface: "#f0fdfa",
    ink: "#0f172a",
    lightText: true,
    motif: "coastal-travel",
    borderDecor: "coastal-waves",
    titlePresetId: "coral-fiesta",
    motifColors: ["#0d9488", "#115e59", "#fb7185", "#fef08a"],
  },
  {
    id: "lavender-calm",
    name: "Celestial Indigo & Rose",
    primary: "#312e81",
    secondary: "#0f0d2e",
    accent: "#fbbf24",
    surface: "#f5f3ff",
    ink: "#1e1b4b",
    lightText: true,
    motif: "celestial-night",
    borderDecor: "celestial-stars",
    titlePresetId: "gold-foil-3d",
    motifColors: ["#3730a3", "#1e1b4b", "#f472b6", "#fde68a"],
  },
  {
    id: "sunny-playful",
    name: "Vibrant Sky & Tangerine",
    primary: "#0369a1",
    secondary: "#082f49",
    accent: "#f97316",
    surface: "#fffbeb",
    ink: "#0c4a6e",
    lightText: true,
    motif: "playful-animals",
    borderDecor: "brain-grid",
    titlePresetId: "bookstore-sticker",
    motifColors: ["#0284c7", "#0369a1", "#fb923c", "#fde047"],
  },
  {
    id: "berry-plum",
    name: "Velvet Plum & Gold",
    primary: "#581c87",
    secondary: "#2e1065",
    accent: "#fbbf24",
    surface: "#fdf4ff",
    ink: "#3b0764",
    lightText: true,
    motif: "cozy-cottage",
    borderDecor: "gold-filigree",
    titlePresetId: "gold-foil-3d",
    motifColors: ["#7e22ce", "#3b0764", "#fbbf24", "#fbcfe8"],
  },
  {
    id: "midnight-noir",
    name: "Midnight Noir & Neon",
    primary: "#18181b",
    secondary: "#09090b",
    accent: "#ef4444",
    surface: "#f4f4f5",
    ink: "#18181b",
    lightText: true,
    motif: "mystery-noir",
    borderDecor: "gold-filigree",
    titlePresetId: "gold-foil-3d",
    motifColors: ["#27272a", "#09090b", "#ef4444", "#fbbf24"],
  },
  {
    id: "emerald-zen",
    name: "Jade Zen & Brass",
    primary: "#064e3b",
    secondary: "#022c22",
    accent: "#fbbf24",
    surface: "#ecfdf5",
    ink: "#064e3b",
    lightText: true,
    motif: "sudoku-zen",
    borderDecor: "gold-filigree",
    titlePresetId: "gold-foil-3d",
    motifColors: ["#047857", "#064e3b", "#fbbf24", "#fef3c7"],
  },
  {
    id: "ivory-editorial",
    name: "Warm Ivory Vintage Press",
    primary: "#faf6ec",
    secondary: "#ede4ce",
    accent: "#9a3412",
    surface: "#ffffff",
    ink: "#1c1917",
    lightText: false,
    motif: "autumn-harvest",
    borderDecor: "gold-filigree",
    titlePresetId: "vintage-slab",
    motifColors: ["#7c2d12", "#b45309", "#f59e0b", "#fef3c7"],
  },
];

export function pickPaletteForBook(tool: ToolKind, textHint: string): CoverPalettePreset {
  const hay = textHint.toLowerCase();
  if (tool === "mystery" || /mystery|detective|crime|murder|noir|clue|case|misterio|crimen/.test(hay)) {
    return COVER_PALETTES.find((p) => p.id === "midnight-noir")!;
  }
  if (/autumn|fall|harvest|pumpkin|maple|thanksgiving|cozy|coffee|oto[nñ]o|cosecha|calabaza|caf[eé]|tarde/.test(hay)) {
    return COVER_PALETTES.find((p) => p.id === "autumn-harvest")!;
  }
  if (/garden|flower|plant|nature|botan|forest|spring|herb|tree|bird|jard[ií]n|flor|naturaleza|primavera|bosque/.test(hay)) {
    return COVER_PALETTES.find((p) => p.id === "botanical-sage")!;
  }
  if (/ocean|beach|sea|coast|summer|travel|island|vacation|playa|mar|viaje|verano|costa/.test(hay)) {
    return COVER_PALETTES.find((p) => p.id === "ocean-breeze")!;
  }
  if (/kid|child|animal|dino|cute|fun|school|ni[nñ]|mascota|animales|infantil/.test(hay)) {
    return COVER_PALETTES.find((p) => p.id === "sunny-playful")!;
  }
  if (/faith|bible|psalm|calm|peace|mindful|sleep|star|night|fe|biblia|calma|paz|oraci[oó]n|salmo/.test(hay)) {
    return COVER_PALETTES.find((p) => p.id === "lavender-calm")!;
  }
  if (tool === "sudoku") {
    return COVER_PALETTES.find((p) => p.id === "emerald-zen")!;
  }
  if (tool === "crossword") {
    return COVER_PALETTES.find((p) => p.id === "royal-navy")!;
  }
  return COVER_PALETTES[0];
}
