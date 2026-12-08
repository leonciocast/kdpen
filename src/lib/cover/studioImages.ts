import type { CoverIllustrationMotif } from "./types";

export interface StudioHdPropItem {
  id: string;
  label: string;
  src: string;
  width: number;
  height: number;
  /** Default front-cover width fraction when clicked/dropped. */
  wRatio: number;
  category: "pencils" | "grids";
  keywords: string;
}

export interface BundledHdCoverPhoto {
  id: string;
  label: string;
  src: string;
  width: number;
  height: number;
  motif?: CoverIllustrationMotif;
  categories: string[];
  keywords: string;
}

export interface InstantStockPhotoItem {
  id: string;
  title: string;
  width: number;
  height: number;
  thumbUrl: string;
  proxyUrl: string;
  license: "cc0" | "pdm";
  bundled?: boolean;
}

/**
 * 12 Supersampled (2x -> 1000px) Physically-Shaded 3D Studio Cutout Props
 * with real wood grain, cotton paper fiber, rolled 3D paper curls, tortoiseshell acetate,
 * brushed chrome/magnesium, and soft Gaussian drop shadows.
 */
export const STUDIO_HD_PROPS: StudioHdPropItem[] = [
  {
    id: "hd-graph-paper",
    label: "3D Curled Graph Paper",
    src: "/cover-studio/props/hd-graph-paper.webp",
    width: 1304,
    height: 1494,
    wRatio: 0.46,
    category: "grids",
    keywords: "graph grid paper curled corner engineering quad sheet hoja cuadriculada",
  },
  {
    id: "hd-crossword-sheet",
    label: "3D Crossword Newspaper",
    src: "/cover-studio/props/hd-crossword-sheet.webp",
    width: 1304,
    height: 1494,
    wRatio: 0.46,
    category: "grids",
    keywords: "crossword newspaper sheet page curled corner crucigrama",
  },
  {
    id: "hd-wordsearch-sheet",
    label: "3D Word-Search Page",
    src: "/cover-studio/props/hd-wordsearch-sheet.webp",
    width: 1304,
    height: 1494,
    wRatio: 0.46,
    category: "grids",
    keywords: "word search sheet page highlighter markers sopa letras",
  },
  {
    id: "hd-spiral-notepad",
    label: "3D Chrome Spiral Pad",
    src: "/cover-studio/props/hd-spiral-notepad.webp",
    width: 1220,
    height: 1441,
    wRatio: 0.44,
    category: "grids",
    keywords: "spiral notepad wire grid pad notebook cuaderno",
  },
  {
    id: "hd-sticky-note-pin",
    label: "3D Sticky Note + Pin",
    src: "/cover-studio/props/hd-sticky-note-pin.webp",
    width: 1117,
    height: 1149,
    wRatio: 0.32,
    category: "grids",
    keywords: "sticky note post it pushpin yellow curled nota",
  },
  {
    id: "hd-scrabble-tiles",
    label: "3D Maple Wood Tiles",
    src: "/cover-studio/props/hd-scrabble-tiles.webp",
    width: 1482,
    height: 387,
    wRatio: 0.56,
    category: "grids",
    keywords: "wood tiles scrabble letters maple puzzle fichas madera",
  },
  {
    id: "hd-pencil-classic",
    label: "3D #2 Cedar Pencil",
    src: "/cover-studio/props/hd-pencil-classic.webp",
    width: 1377,
    height: 749,
    wRatio: 0.52,
    category: "pencils",
    keywords: "pencil yellow #2 cedar wood eraser ferrule lapiz",
  },
  {
    id: "hd-sharpener-shavings",
    label: "3D Sharpener + Shavings",
    src: "/cover-studio/props/hd-sharpener-shavings.webp",
    width: 1231,
    height: 1047,
    wRatio: 0.38,
    category: "pencils",
    keywords: "sharpener metal blade wood shavings curls sacapuntas virutas",
  },
  {
    id: "hd-colored-pencils",
    label: "3D Colored Pencils (5)",
    src: "/cover-studio/props/hd-colored-pencils.webp",
    width: 717,
    height: 1206,
    wRatio: 0.27,
    category: "pencils",
    keywords: "colored pencils artist set wood colores lapices",
  },
  {
    id: "hd-brass-magnifier",
    label: "3D Walnut & Brass Lens",
    src: "/cover-studio/props/hd-brass-magnifier.webp",
    width: 1190,
    height: 1187,
    wRatio: 0.34,
    category: "pencils",
    keywords: "magnifying glass brass walnut lens detective lupa",
  },
  {
    id: "hd-reading-glasses",
    label: "3D Tortoiseshell Glasses",
    src: "/cover-studio/props/hd-reading-glasses.webp",
    width: 1443,
    height: 551,
    wRatio: 0.52,
    category: "pencils",
    keywords: "reading glasses tortoiseshell large print seniors gafas lentes",
  },
  {
    id: "hd-coffee-latte",
    label: "3D Porcelain Latte Cup",
    src: "/cover-studio/props/hd-coffee-latte.webp",
    width: 1237,
    height: 1179,
    wRatio: 0.30,
    category: "pencils",
    keywords: "coffee cup latte heart mug porcelain cozy cafe taza",
  },
];

/**
 * 14 Curated High-Resolution CC0 / Public-Domain Photographs & Fine-Art Scenes
 * bundled locally for instant 0ms preview and 300-DPI CORS-free KDP export.
 */
export const BUNDLED_HD_COVER_PHOTOS: BundledHdCoverPhoto[] = [
  {
    id: "autumn-harvest",
    label: "Golden Autumn Leaves",
    src: "/cover-studio/photos/autumn-harvest.webp",
    width: 1024,
    height: 683,
    motif: "autumn-harvest",
    categories: ["autumn", "nature"],
    keywords: "autumn fall maple foliage leaves golden bokeh harvest mountain forest sunset otono",
  },
  {
    id: "botanical-garden",
    label: "Sunlit Cosmos Garden",
    src: "/cover-studio/photos/botanical-garden.webp",
    width: 960,
    height: 640,
    motif: "botanical-garden",
    categories: ["flowers", "nature"],
    keywords: "flowers garden cosmos blossom wildflowers botanical spring nature flores jardin",
  },
  {
    id: "watercolor-floral",
    label: "Sakura Cherry Blossoms",
    src: "/cover-studio/photos/watercolor-floral.webp",
    width: 1440,
    height: 1080,
    categories: ["flowers", "nature"],
    keywords: "flowers cherry blossoms pink sakura spring river japan floral blossom",
  },
  {
    id: "coastal-travel",
    label: "Emerald Ocean Wave",
    src: "/cover-studio/photos/coastal-travel.webp",
    width: 1000,
    height: 636,
    motif: "coastal-travel",
    categories: ["ocean", "nature"],
    keywords: "ocean wave coast sea turquoise beach bierstadt mar playa",
  },
  {
    id: "cozy-cottage",
    label: "Monet Rose Garden",
    src: "/cover-studio/photos/cozy-cottage.webp",
    width: 1440,
    height: 1220,
    motif: "cozy-cottage",
    categories: ["flowers", "vintage"],
    keywords: "monet painting cottage rose garden flowers impressionist vintage classic art cozy",
  },
  {
    id: "crossword-cafe",
    label: "Morning Latte Art",
    src: "/cover-studio/photos/crossword-cafe.webp",
    width: 1440,
    height: 810,
    motif: "crossword-cafe",
    categories: ["coffee"],
    keywords: "coffee cappuccino latte cup cafe morning cozy relax",
  },
  {
    id: "oak-desk",
    label: "Honey Oak Desk Surface",
    src: "/cover-studio/photos/oak-desk.webp",
    width: 1200,
    height: 1440,
    categories: ["coffee", "library", "vintage"],
    keywords: "wood oak desk table texture flatlay grain cafe library vintage madera",
  },
  {
    id: "classic-library",
    label: "Warm Library Bokeh",
    src: "/cover-studio/photos/classic-library.webp",
    width: 1200,
    height: 1440,
    motif: "classic-library",
    categories: ["library", "coffee", "vintage"],
    keywords: "library bookshelf books mahogany study warm bokeh vintage libros",
  },
  {
    id: "retro-nostalgia",
    label: "1950s Turquoise Classic",
    src: "/cover-studio/photos/retro-nostalgia.webp",
    width: 960,
    height: 1440,
    categories: ["vintage", "ocean"],
    keywords: "vintage 1950s 1960s turquoise classic car nostalgia retro palms coast",
  },
  {
    id: "sunny-citrus",
    label: "Golden Wildflower Meadow",
    src: "/cover-studio/photos/sunny-citrus.webp",
    width: 1440,
    height: 1080,
    motif: "sunny-citrus",
    categories: ["flowers", "nature", "autumn"],
    keywords: "sunflowers yellow wildflowers flowers blossom meadow summer sunshine nature",
  },
  {
    id: "playful-animals",
    label: "Butterfly on Bloom",
    src: "/cover-studio/photos/playful-animals.webp",
    width: 960,
    height: 1280,
    motif: "playful-animals",
    categories: ["animals", "flowers", "nature"],
    keywords: "animals butterfly bird kitten puppy cat dog flower pink macro nature garden mariposa",
  },
  {
    id: "sudoku-zen",
    label: "Tranquil Bamboo Grove",
    src: "/cover-studio/photos/sudoku-zen.webp",
    width: 1440,
    height: 960,
    motif: "sudoku-zen",
    categories: ["nature"],
    keywords: "bamboo zen japan calm green forest mountain meadow nature mindfulness",
  },
  {
    id: "mystery-noir",
    label: "Twilight Golden Mist",
    src: "/cover-studio/photos/mystery-noir.webp",
    width: 1041,
    height: 1440,
    motif: "mystery-noir",
    categories: ["autumn", "nature", "night-sky", "library"],
    keywords: "mystery noir fog mist trees twilight evening suspense autumn mountain landscape sunset starry",
  },
  {
    id: "celestial-night",
    label: "Hubble Deep-Space Nebula",
    src: "/cover-studio/photos/celestial-night.webp",
    width: 1416,
    height: 1440,
    motif: "celestial-night",
    categories: ["night-sky"],
    keywords: "space nebula stars starry galaxy night sky hubble cosmos",
  },
];

export const STOCK_PHOTO_QUICK_CHIPS: { key: string; label: string; query: string }[] = [
  { key: "curated", label: "Curated HD", query: "" },
  { key: "autumn", label: "Autumn", query: "autumn maple foliage" },
  { key: "flowers", label: "Flowers", query: "flowers blossom garden" },
  { key: "ocean", label: "Ocean", query: "ocean beach coast" },
  { key: "nature", label: "Nature", query: "forest mountain meadow" },
  { key: "animals", label: "Animals", query: "kitten puppy bird butterfly" },
  { key: "coffee", label: "Coffee", query: "coffee latte cafe" },
  { key: "library", label: "Library", query: "bookshelf library books" },
  { key: "vintage", label: "Vintage", query: "vintage retro classic" },
  { key: "night-sky", label: "Night Sky", query: "nebula galaxy starry" },
];

export function instantBundledPhotosForQuery(rawQuery: string): InstantStockPhotoItem[] {
  const clean = rawQuery.trim().toLowerCase();
  const toHit = (p: BundledHdCoverPhoto): InstantStockPhotoItem => ({
    id: `bundled-${p.id}`,
    title: p.label,
    width: p.width,
    height: p.height,
    thumbUrl: p.src,
    proxyUrl: p.src,
    license: "cc0",
    bundled: true,
  });

  if (!clean) {
    return BUNDLED_HD_COVER_PHOTOS.map(toHit);
  }

  const matchedChip = STOCK_PHOTO_QUICK_CHIPS.find(
    (c) => c.query.toLowerCase() === clean || c.key === clean || c.label.toLowerCase() === clean,
  );
  if (matchedChip && matchedChip.key !== "curated") {
    const byCat = BUNDLED_HD_COVER_PHOTOS.filter((p) => p.categories.includes(matchedChip.key));
    if (byCat.length > 0) return byCat.map(toHit);
  }

  const tokens = clean
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3);

  const matched = BUNDLED_HD_COVER_PHOTOS.filter((p) => {
    const hay = `${p.label} ${p.keywords} ${p.categories.join(" ")}`.toLowerCase();
    if (hay.includes(clean)) return true;
    return tokens.length > 0 && tokens.some((tok) => hay.includes(tok));
  });

  return matched.map(toHit);
}

export function hdPhotoForMotif(motif: CoverIllustrationMotif | undefined): BundledHdCoverPhoto | undefined {
  if (!motif) return undefined;
  return BUNDLED_HD_COVER_PHOTOS.find((p) => p.motif === motif);
}
