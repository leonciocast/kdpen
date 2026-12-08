/**
 * Individual Puzzle Elements, Stationery Desk Props, Paper Grids & High-CTR Retail Boosters.
 *
 * Powers:
 *  - 38 categorized 300-DPI vector cover elements (individual pencils, sharpeners with wood shavings,
 *    paper grids, highlighters, pens, erasers, reading glasses, coffee mug, sticky notes, washi tape,
 *    paperclips, and Amazon KDP conversion boosters)
 *  - 4 One-Click Editable Multi-Layer Prop Kits (places 3–4 separate movable props inside KDP safe margins)
 *  - 1-Click "Split Composite into Individual Props" (explodes grouped scenes like `3 Crosswords + Pencil`
 *    into separate movable sheets & pencils)
 */
import type { ToolKind } from "../design/types";
import type { WordsLang } from "../wordsLang";
import { rotatedAabb, type KdpCoverSpec } from "./kdpCover";
import { defaultPuzzlePropColors } from "./renderCanvas";
import type {
  CoverBookContext,
  CoverDocument,
  CoverPanelAnchor,
  CoverShapeKind,
  CoverShapeLayer,
} from "./types";

export type PuzzlePropCategory = "all" | "vectors" | "pencils" | "grids" | "boosters" | "scenes";

export const PUZZLE_PROP_CATEGORY_OPTIONS: {
  id: PuzzlePropCategory;
  label: string;
}[] = [
  { id: "all", label: "All Elements" },
  { id: "vectors", label: "Vector Figures" },
  { id: "pencils", label: "Pencils & Desk" },
  { id: "grids", label: "Paper & Grids" },
  { id: "boosters", label: "Sales Boosters" },
  { id: "scenes", label: "Scene Combos" },
];

export type VectorFigureCategory = "all" | "nature" | "animals" | "travel" | "brain" | "cozy";

export const VECTOR_FIGURE_CATEGORY_OPTIONS: {
  id: VectorFigureCategory;
  label: string;
}[] = [
  { id: "all", label: "All Figures" },
  { id: "nature", label: "Nature & Floral" },
  { id: "animals", label: "Animals & Pets" },
  { id: "travel", label: "Travel & Sea" },
  { id: "brain", label: "Brain & Mystery" },
  { id: "cozy", label: "Cozy & Retro" },
];

export interface VectorFigureCatalogItem {
  shape: CoverShapeKind;
  label: string;
  category: Exclude<VectorFigureCategory, "all">;
  wRatio: number;
  hRatio: number;
  defaultRotationDeg?: number;
  defaultWordsEn?: string;
  defaultWordsEs?: string;
  supportsCustomLabel?: boolean;
  keywords: string;
}

export interface PuzzlePropCatalogItem {
  shape: CoverShapeKind;
  label: string;
  category: Exclude<PuzzlePropCategory, "all">;
  wRatio: number;
  hRatio: number;
  defaultRotationDeg?: number;
  defaultWordsEn?: string;
  defaultWordsEs?: string;
  supportsCustomLabel?: boolean;
  keywords: string;
}

export const PUZZLE_PROP_CATALOG: PuzzlePropCatalogItem[] = [
  // ---- 1. PENCILS, SHARPENERS & DESK STATIONERY (12 Individual Props) ----
  {
    shape: "prop-pencil-classic",
    label: "#2 Yellow Pencil",
    category: "pencils",
    wRatio: 0.54,
    hRatio: 0.095,
    defaultRotationDeg: -28,
    defaultWordsEn: "HB #2",
    defaultWordsEs: "HB #2",
    supportsCustomLabel: true,
    keywords: "pencil yellow wood graphite lead write lapiz",
  },
  {
    shape: "prop-sharpener-shavings",
    label: "Sharpener + Shavings",
    category: "pencils",
    wRatio: 0.36,
    hRatio: 0.25,
    defaultRotationDeg: 0,
    keywords: "sharpener shavings wood curls sacapuntas virutas pencil",
  },
  {
    shape: "prop-sharpener-metal",
    label: "Metal Sharpener",
    category: "pencils",
    wRatio: 0.23,
    hRatio: 0.15,
    defaultRotationDeg: -10,
    keywords: "sharpener metal silver blade wedge sacapuntas",
  },
  {
    shape: "prop-pencil-shavings",
    label: "Wood Shavings",
    category: "pencils",
    wRatio: 0.24,
    hRatio: 0.19,
    defaultRotationDeg: 8,
    keywords: "shavings wood curls pencil crumbs virutas",
  },
  {
    shape: "prop-colored-pencils",
    label: "3 Colored Pencils",
    category: "pencils",
    wRatio: 0.34,
    hRatio: 0.27,
    defaultRotationDeg: 0,
    keywords: "colored pencils trio art draw colores lapices",
  },
  {
    shape: "prop-highlighter-pen",
    label: "Highlighter + Swipe",
    category: "pencils",
    wRatio: 0.52,
    hRatio: 0.12,
    defaultRotationDeg: -12,
    keywords: "highlighter marker neon yellow word search resaltador",
  },
  {
    shape: "prop-fountain-pen",
    label: "Crossword Ink Pen",
    category: "pencils",
    wRatio: 0.54,
    hRatio: 0.095,
    defaultRotationDeg: -26,
    keywords: "pen ink fountain luxury crossword pluma boligrafo",
  },
  {
    shape: "prop-eraser-block",
    label: "Artist Block Eraser",
    category: "pencils",
    wRatio: 0.26,
    hRatio: 0.13,
    defaultRotationDeg: -8,
    defaultWordsEn: "PUZZLE",
    defaultWordsEs: "BORRAR",
    supportsCustomLabel: true,
    keywords: "eraser pink rubber sleeve goma borrador",
  },
  {
    shape: "prop-reading-glasses",
    label: "Reading Glasses",
    category: "pencils",
    wRatio: 0.52,
    hRatio: 0.16,
    defaultRotationDeg: -4,
    keywords: "glasses eyeglasses spectacles large print seniors lentes gafas",
  },
  {
    shape: "prop-coffee-mug",
    label: "Cozy Coffee Cup",
    category: "pencils",
    wRatio: 0.26,
    hRatio: 0.21,
    defaultRotationDeg: 0,
    keywords: "coffee mug cup latte tea cozy relax cafe taza",
  },
  {
    shape: "magnifier-clue",
    label: "Clue Magnifier",
    category: "pencils",
    wRatio: 0.32,
    hRatio: 0.26,
    defaultWordsEn: "CLUE",
    defaultWordsEs: "PISTA",
    supportsCustomLabel: true,
    keywords: "magnifier lens detective clue zoom lupa",
  },
  {
    shape: "pencil-star",
    label: "Sparkle Pencil",
    category: "pencils",
    wRatio: 0.30,
    hRatio: 0.25,
    keywords: "pencil stars magic kids activity",
  },

  // ---- 2. INDIVIDUAL PAPER GRIDS, SHEETS, STICKY NOTES & CLIPS (11 Items) ----
  {
    shape: "prop-paper-crossword",
    label: "Crossword Sheet",
    category: "grids",
    wRatio: 0.44,
    hRatio: 0.35,
    defaultWordsEn: "SMART",
    defaultWordsEs: "MENTE",
    supportsCustomLabel: true,
    keywords: "paper grid crossword sheet single page crucigrama hoja",
  },
  {
    shape: "prop-paper-wordsearch",
    label: "Word-Search Sheet",
    category: "grids",
    wRatio: 0.44,
    hRatio: 0.36,
    defaultWordsEn: "RELAX",
    defaultWordsEs: "CALMA",
    supportsCustomLabel: true,
    keywords: "paper grid word search sheet single page sopa letras hoja",
  },
  {
    shape: "prop-paper-sudoku",
    label: "Sudoku 9×9 Sheet",
    category: "grids",
    wRatio: 0.44,
    hRatio: 0.35,
    keywords: "paper grid sudoku numbers logic sheet single page",
  },
  {
    shape: "prop-paper-graph",
    label: "Graph Grid Paper",
    category: "grids",
    wRatio: 0.48,
    hRatio: 0.37,
    keywords: "paper graph grid ruled blank quad notebook hoja cuadriculada",
  },
  {
    shape: "prop-spiral-notepad",
    label: "Spiral Grid Pad",
    category: "grids",
    wRatio: 0.46,
    hRatio: 0.38,
    defaultWordsEn: "PUZZLE NOTES",
    defaultWordsEs: "MIS NOTAS",
    supportsCustomLabel: true,
    keywords: "spiral notepad tear off pad grid wire libreta cuaderno",
  },
  {
    shape: "prop-sticky-note",
    label: "Sticky Note + Pin",
    category: "grids",
    wRatio: 0.30,
    hRatio: 0.24,
    defaultRotationDeg: -5,
    defaultWordsEn: "100+ PUZZLES!",
    defaultWordsEs: "¡100+ JUEGOS!",
    supportsCustomLabel: true,
    keywords: "sticky note post it pin reminder callout nota",
  },
  {
    shape: "prop-washi-tape",
    label: "Washi / Masking Tape",
    category: "grids",
    wRatio: 0.27,
    hRatio: 0.075,
    defaultRotationDeg: -16,
    keywords: "tape washi masking corner sticker cinta adhesiva",
  },
  {
    shape: "prop-paperclip-brass",
    label: "Gold Paperclip",
    category: "grids",
    wRatio: 0.11,
    hRatio: 0.18,
    defaultRotationDeg: 8,
    keywords: "paperclip clip wire gold brass office sujetapapeles",
  },
  {
    shape: "crossword-tiles",
    label: "3D Scrabble Tiles",
    category: "grids",
    wRatio: 0.50,
    hRatio: 0.32,
    defaultWordsEn: "PUZZLE · BRAIN",
    defaultWordsEs: "MENTE · JUEGO",
    supportsCustomLabel: true,
    keywords: "scrabble tiles wood letters crossword fichas letras",
  },
  {
    shape: "crossword-grid",
    label: "5×5 Mini Board",
    category: "grids",
    wRatio: 0.42,
    hRatio: 0.32,
    defaultWordsEn: "CROSS · SMART",
    defaultWordsEs: "CRUCE · MENTE",
    supportsCustomLabel: true,
    keywords: "crossword board mini grid squares",
  },
  {
    shape: "wordsearch-highlight",
    label: "Highlighted Grid",
    category: "grids",
    wRatio: 0.42,
    hRatio: 0.32,
    keywords: "word search card highlight pills",
  },

  // ---- 3. AMAZON SALES & CONVERSION BOOSTERS (9 Retail Callouts) ----
  {
    shape: "booster-large-print-eye",
    label: "Large Print Plaque",
    category: "boosters",
    wRatio: 0.56,
    hRatio: 0.12,
    defaultWordsEn: "LARGE PRINT|EASY ON EYES",
    defaultWordsEs: "LETRA GRANDE|FÁCIL LECTURA",
    supportsCustomLabel: true,
    keywords: "large print easy eyes seniors conversion badge letra grande",
  },
  {
    shape: "booster-solutions-check",
    label: "Solutions Included",
    category: "boosters",
    wRatio: 0.52,
    hRatio: 0.11,
    defaultWordsEn: "SOLUTIONS INCLUDED",
    defaultWordsEs: "CON SOLUCIONES",
    supportsCustomLabel: true,
    keywords: "solutions included check verified answers badge soluciones",
  },
  {
    shape: "booster-difficulty-meter",
    label: "Difficulty Gauge",
    category: "boosters",
    wRatio: 0.50,
    hRatio: 0.11,
    defaultWordsEn: "EASY TO HARD",
    defaultWordsEs: "FÁCIL A EXPERTO",
    supportsCustomLabel: true,
    keywords: "difficulty levels easy medium hard gauge meter niveles",
  },
  {
    shape: "hanging-flag",
    label: "Hanging 2027 Flag",
    category: "boosters",
    wRatio: 0.25,
    hRatio: 0.14,
    defaultWordsEn: "NEW|2027",
    defaultWordsEs: "NUEVO|2027",
    supportsCustomLabel: true,
    keywords: "flag ribbon bookmark 2027 new bestseller",
  },
  {
    shape: "booster-gift-bow",
    label: "Luxury Gift Bow",
    category: "boosters",
    wRatio: 0.28,
    hRatio: 0.22,
    defaultWordsEn: "GREAT GIFT",
    defaultWordsEs: "REGALO IDEAL",
    supportsCustomLabel: true,
    keywords: "gift bow ribbon holiday christmas present regalo lazo",
  },
  {
    shape: "booster-trophy-brain",
    label: "#1 Brain Trophy",
    category: "boosters",
    wRatio: 0.25,
    hRatio: 0.22,
    defaultWordsEn: "#1",
    defaultWordsEs: "#1",
    supportsCustomLabel: true,
    keywords: "trophy cup winner #1 champion brain award trofeo",
  },
  {
    shape: "booster-spiral-strip",
    label: "Spiral Binding Strip",
    category: "boosters",
    wRatio: 0.08,
    hRatio: 0.82,
    keywords: "spiral binding wire coil left edge rings espiral",
  },
  {
    shape: "brain-crest",
    label: "Brain Lightbulb",
    category: "boosters",
    wRatio: 0.28,
    hRatio: 0.24,
    keywords: "brain lightbulb smart idea memory",
  },
  {
    shape: "sudoku-grid",
    label: "Compact 9×9 Box",
    category: "boosters",
    wRatio: 0.40,
    hRatio: 0.31,
    keywords: "sudoku grid compact box",
  },
  {
    shape: "booster-brain-health",
    label: "Brain Workout Plaque",
    category: "boosters",
    wRatio: 0.56,
    hRatio: 0.12,
    defaultWordsEn: "MEMORY & FOCUS|BRAIN WORKOUT",
    defaultWordsEs: "MEMORIA Y ENFOQUE|GIMNASIA MENTAL",
    supportsCustomLabel: true,
    keywords: "brain health memory focus cognitive seniors workout mente",
  },
  {
    shape: "booster-new-release",
    label: "New 2027 Edition",
    category: "boosters",
    wRatio: 0.56,
    hRatio: 0.12,
    defaultWordsEn: "NEW 2027 EDITION|FRESH PUZZLES",
    defaultWordsEs: "NUEVA EDICIÓN 2027|100% INÉDITOS",
    supportsCustomLabel: true,
    keywords: "new 2027 edition release fresh bestseller nuevo",
  },
  {
    shape: "booster-hours-fun",
    label: "Hours of Fun Plaque",
    category: "boosters",
    wRatio: 0.54,
    hRatio: 0.115,
    defaultWordsEn: "HOURS OF FUN|RELAX & UNWIND",
    defaultWordsEs: "HORAS DE DIVERSIÓN|RELAJACIÓN TOTAL",
    supportsCustomLabel: true,
    keywords: "hours fun relax unwind clock stress relief diversion",
  },
  {
    shape: "booster-travel-size",
    label: "Travel Edition Plaque",
    category: "boosters",
    wRatio: 0.54,
    hRatio: 0.115,
    defaultWordsEn: "TRAVEL EDITION|TAKE ANYWHERE",
    defaultWordsEs: "EDICIÓN DE VIAJE|LLÉVALO CONTIGO",
    supportsCustomLabel: true,
    keywords: "travel size bedside portable airplane vacation viaje",
  },

  // ---- 4. MULTI-ELEMENT SCENES & SPLITTABLE COMBOS (6 Items) ----
  {
    shape: "fanned-crosswords-pencil",
    label: "3 Crosswords + Pencil",
    category: "scenes",
    wRatio: 0.82,
    hRatio: 0.36,
    defaultWordsEn: "SMART",
    defaultWordsEs: "MENTE",
    supportsCustomLabel: true,
    keywords: "crosswords fanned pencil newspaper combo scene",
  },
  {
    shape: "open-book-spread",
    label: "Open Book + Pencils",
    category: "scenes",
    wRatio: 0.84,
    hRatio: 0.34,
    defaultWordsEn: "LARGE PRINT",
    defaultWordsEs: "LETRA GRANDE",
    supportsCustomLabel: true,
    keywords: "open book spread pages pencils combo scene",
  },
  {
    shape: "detective-dossier",
    label: "Crime Dossier + Tag",
    category: "scenes",
    wRatio: 0.84,
    hRatio: 0.35,
    defaultWordsEn: "CLUE 100 CASES",
    defaultWordsEs: "PISTA 100 CASOS",
    supportsCustomLabel: true,
    keywords: "mystery crime dossier evidence tag noir",
  },
  {
    shape: "mini-books-bundle",
    label: "4-Book Bundle Pack",
    category: "scenes",
    wRatio: 0.84,
    hRatio: 0.28,
    defaultWordsEn: "VOL1 VOL2 VOL3 VOL4",
    defaultWordsEs: "VOL1 VOL2 VOL3 VOL4",
    supportsCustomLabel: true,
    keywords: "bundle 4 in 1 books pack collection",
  },
  {
    shape: "jigsaw-glossy",
    label: "3D Glossy Jigsaw",
    category: "scenes",
    wRatio: 0.46,
    hRatio: 0.32,
    keywords: "jigsaw puzzle 3d glossy pieces",
  },
  {
    shape: "jigsaw-trio",
    label: "Flat Jigsaw Trio",
    category: "scenes",
    wRatio: 0.42,
    hRatio: 0.30,
    keywords: "jigsaw trio flat pieces",
  },
];

export const VECTOR_FIGURE_CATALOG: VectorFigureCatalogItem[] = [
  // ---- 1. NATURE & FLORAL (8 Vector Figures) ----
  {
    shape: "fig-maple-leaf",
    label: "Autumn Maple Leaf",
    category: "nature",
    wRatio: 0.28,
    hRatio: 0.24,
    defaultRotationDeg: -10,
    keywords: "maple leaf autumn fall harvest foliage hoja otono",
  },
  {
    shape: "fig-sunflower",
    label: "Golden Sunflower",
    category: "nature",
    wRatio: 0.30,
    hRatio: 0.24,
    keywords: "sunflower flower summer garden bloom girasol flor",
  },
  {
    shape: "fig-rose-bloom",
    label: "Botanical Rose",
    category: "nature",
    wRatio: 0.30,
    hRatio: 0.24,
    keywords: "rose flower bloom floral garden romance rosa flor",
  },
  {
    shape: "fig-daisy-flower",
    label: "Wildflower Daisy",
    category: "nature",
    wRatio: 0.30,
    hRatio: 0.24,
    keywords: "daisy flower wildflower white meadow spring margarita flor",
  },
  {
    shape: "fig-monstera-leaf",
    label: "Tropical Monstera",
    category: "nature",
    wRatio: 0.28,
    hRatio: 0.24,
    defaultRotationDeg: 10,
    keywords: "monstera tropical plant leaf botanical mindfulness hoja",
  },
  {
    shape: "fig-oak-acorn",
    label: "Oak Leaf & Acorn",
    category: "nature",
    wRatio: 0.28,
    hRatio: 0.24,
    keywords: "acorn oak woodland forest autumn harvest bellota",
  },
  {
    shape: "fig-laurel-wreath",
    label: "Award Laurel Wreath",
    category: "nature",
    wRatio: 0.34,
    hRatio: 0.26,
    defaultWordsEn: "#1",
    defaultWordsEs: "#1",
    supportsCustomLabel: true,
    keywords: "laurel wreath award olive winner crest corona",
  },
  {
    shape: "fig-pine-tree",
    label: "Evergreen Pine Tree",
    category: "nature",
    wRatio: 0.26,
    hRatio: 0.26,
    keywords: "pine tree forest winter christmas camping nature pino arbol",
  },

  // ---- 2. ANIMALS & PETS (7 Vector Figures) ----
  {
    shape: "fig-cozy-cat",
    label: "Cozy Bookstore Cat",
    category: "animals",
    wRatio: 0.26,
    hRatio: 0.25,
    keywords: "cat kitten pet cozy sitting animal gato mascota",
  },
  {
    shape: "fig-playful-dog",
    label: "Playful Puppy",
    category: "animals",
    wRatio: 0.27,
    hRatio: 0.25,
    keywords: "dog puppy golden retriever pet animal perro cachorro",
  },
  {
    shape: "fig-wise-owl",
    label: "Wise Book Owl",
    category: "animals",
    wRatio: 0.26,
    hRatio: 0.25,
    keywords: "owl wise bird smart nocturnal animal buho",
  },
  {
    shape: "fig-butterfly",
    label: "Monarch Butterfly",
    category: "animals",
    wRatio: 0.30,
    hRatio: 0.22,
    defaultRotationDeg: -8,
    keywords: "butterfly monarch spring garden nature wings mariposa",
  },
  {
    shape: "fig-songbird",
    label: "Garden Songbird",
    category: "animals",
    wRatio: 0.28,
    hRatio: 0.22,
    keywords: "bird songbird robin nature spring garden pajaro ave",
  },
  {
    shape: "fig-honey-bee",
    label: "Golden Honeybee",
    category: "animals",
    wRatio: 0.28,
    hRatio: 0.23,
    keywords: "bee honeybee bumblebee garden spring nature abeja",
  },
  {
    shape: "fig-paw-print",
    label: "Pet Paw Print",
    category: "animals",
    wRatio: 0.24,
    hRatio: 0.20,
    defaultRotationDeg: -10,
    keywords: "paw print dog cat pet puppy animal huella mascota",
  },

  // ---- 3. TRAVEL, COASTAL & WEATHER (7 Vector Figures) ----
  {
    shape: "fig-compass-rose",
    label: "Nautical Compass",
    category: "travel",
    wRatio: 0.30,
    hRatio: 0.24,
    keywords: "compass rose nautical travel adventure map brujula viaje",
  },
  {
    shape: "fig-lighthouse",
    label: "Coastal Lighthouse",
    category: "travel",
    wRatio: 0.28,
    hRatio: 0.28,
    keywords: "lighthouse ocean coast beach travel sea faro mar",
  },
  {
    shape: "fig-hot-air-balloon",
    label: "Hot-Air Balloon",
    category: "travel",
    wRatio: 0.26,
    hRatio: 0.27,
    keywords: "balloon hot air travel sky adventure flight globo",
  },
  {
    shape: "fig-sailboat",
    label: "Coastal Sailboat",
    category: "travel",
    wRatio: 0.28,
    hRatio: 0.25,
    keywords: "sailboat boat yacht ocean coast summer sea velero",
  },
  {
    shape: "fig-nautical-anchor",
    label: "Maritime Anchor",
    category: "travel",
    wRatio: 0.25,
    hRatio: 0.25,
    keywords: "anchor nautical sailor marine sea ocean ancla",
  },
  {
    shape: "fig-travel-airplane",
    label: "Travel Jetliner",
    category: "travel",
    wRatio: 0.34,
    hRatio: 0.22,
    keywords: "airplane plane travel flight vacation jet avion viaje",
  },
  {
    shape: "fig-snowflake",
    label: "Winter Snowflake",
    category: "travel",
    wRatio: 0.26,
    hRatio: 0.22,
    keywords: "snowflake winter holiday christmas ice crystal copo nieve",
  },

  // ---- 4. BRAIN, LOGIC & MYSTERY (7 Vector Figures) ----
  {
    shape: "fig-chess-knight",
    label: "Grandmaster Knight",
    category: "brain",
    wRatio: 0.25,
    hRatio: 0.26,
    keywords: "chess knight strategy logic brain sudoku smart ajedrez",
  },
  {
    shape: "fig-brain-gears",
    label: "Logic Mind Gears",
    category: "brain",
    wRatio: 0.32,
    hRatio: 0.24,
    keywords: "gears cogs logic brain mind puzzle engineering engranajes",
  },
  {
    shape: "fig-vintage-key",
    label: "Mystery Skeleton Key",
    category: "brain",
    wRatio: 0.38,
    hRatio: 0.16,
    defaultRotationDeg: -16,
    keywords: "key vintage skeleton mystery clue detective secret llave",
  },
  {
    shape: "fig-mystery-padlock",
    label: "Mystery Padlock",
    category: "brain",
    wRatio: 0.24,
    hRatio: 0.24,
    keywords: "padlock lock keyhole secret mystery escape clue candado",
  },
  {
    shape: "fig-stopwatch",
    label: "Challenge Stopwatch",
    category: "brain",
    wRatio: 0.26,
    hRatio: 0.24,
    keywords: "stopwatch clock timer speed challenge timed cronometro reloj",
  },
  {
    shape: "fig-idea-bulb",
    label: "Glowing Idea Bulb",
    category: "brain",
    wRatio: 0.26,
    hRatio: 0.25,
    keywords: "lightbulb idea smart brain eureka trivia bombilla",
  },
  {
    shape: "fig-game-dice",
    label: "3D Game Dice Pair",
    category: "brain",
    wRatio: 0.30,
    hRatio: 0.22,
    keywords: "dice game luck casino board activity dados juego",
  },

  // ---- 5. COZY, RETRO & ROYAL (7 Vector Figures) ----
  {
    shape: "fig-cozy-teapot",
    label: "Porcelain Teapot",
    category: "cozy",
    wRatio: 0.32,
    hRatio: 0.24,
    keywords: "teapot tea cozy cottage relax mindfulness tetera",
  },
  {
    shape: "fig-open-journal",
    label: "Open Hardcover Book",
    category: "cozy",
    wRatio: 0.34,
    hRatio: 0.23,
    keywords: "journal book open diary reading library cozy libro",
  },
  {
    shape: "fig-royal-crown",
    label: "Royal Gold Crown",
    category: "cozy",
    wRatio: 0.30,
    hRatio: 0.20,
    keywords: "crown royal king queen gold deluxe edition corona",
  },
  {
    shape: "fig-diamond-gem",
    label: "Brilliant Diamond",
    category: "cozy",
    wRatio: 0.26,
    hRatio: 0.22,
    keywords: "diamond gem jewel luxury treasure crystal diamante",
  },
  {
    shape: "fig-retro-vinyl",
    label: "Nostalgia Vinyl LP",
    category: "cozy",
    wRatio: 0.28,
    hRatio: 0.23,
    keywords: "vinyl record retro nostalgia 50s 60s 70s 80s music disco",
  },
  {
    shape: "fig-music-notes",
    label: "Music Eighth Notes",
    category: "cozy",
    wRatio: 0.25,
    hRatio: 0.23,
    keywords: "music notes melody song retro trivia musica notas",
  },
  {
    shape: "fig-hourglass",
    label: "Vintage Hourglass",
    category: "cozy",
    wRatio: 0.24,
    hRatio: 0.25,
    keywords: "hourglass sand timer vintage classic history reloj arena",
  },
];

export function isVectorFigureShape(shape: CoverShapeKind): boolean {
  return shape.startsWith("fig-");
}

export type ShapeFigureCategory = "all" | "lines" | "basic" | "symbols" | "banners" | "plaques" | "frames";

export const SHAPE_FIGURE_CATEGORY_OPTIONS: {
  id: ShapeFigureCategory;
  label: string;
}[] = [
  { id: "all", label: "All" },
  { id: "lines", label: "Lines" },
  { id: "basic", label: "Basic" },
  { id: "symbols", label: "Symbols" },
  { id: "banners", label: "Banners" },
  { id: "plaques", label: "Plaques" },
  { id: "frames", label: "Frames" },
];

export interface ShapeFigureCatalogItem {
  shape: CoverShapeKind;
  label: string;
  category: Exclude<ShapeFigureCategory, "all">;
  wRatio: number;
  hRatio: number;
  keywords: string;
  thumbFill?: string;
  thumbStroke?: string;
}

export const SHAPE_FIGURE_CATALOG: ShapeFigureCatalogItem[] = [
  // ---- 0. LINES, ARROWS & CURVES (6 Items) ----
  { shape: "line", label: "Straight Line", category: "lines", wRatio: 0.56, hRatio: 0.04, keywords: "line straight rule stroke border underline ray linea", thumbStroke: "#4338ca" },
  { shape: "line-arrow", label: "Arrow Line →", category: "lines", wRatio: 0.54, hRatio: 0.06, keywords: "line arrow pointer direction callout flecha", thumbStroke: "#dc2626" },
  { shape: "line-double-arrow", label: "Double Arrow ↔", category: "lines", wRatio: 0.54, hRatio: 0.06, keywords: "line double arrow span dimension pointer", thumbStroke: "#2563eb" },
  { shape: "line-curve", label: "Curved Arc Line", category: "lines", wRatio: 0.54, hRatio: 0.14, keywords: "line curve arc swoosh arch bend curva", thumbStroke: "#d97706" },
  { shape: "line-zigzag", label: "Zigzag Line", category: "lines", wRatio: 0.56, hRatio: 0.08, keywords: "line zigzag sawtooth wave energetic", thumbStroke: "#059669" },
  { shape: "line-wave", label: "Smooth Wave Line", category: "lines", wRatio: 0.56, hRatio: 0.09, keywords: "line wave sine smooth water ripple onda", thumbStroke: "#0284c7" },

  // ---- 1. BASIC & GEOMETRIC SHAPES (14 Items) ----
  { shape: "rounded", label: "Rounded Card", category: "basic", wRatio: 0.62, hRatio: 0.26, keywords: "rounded rectangle card box basic" },
  { shape: "rect", label: "Sharp Rectangle", category: "basic", wRatio: 0.62, hRatio: 0.24, keywords: "rectangle box square sharp basic" },
  { shape: "pill-shape", label: "Capsule Pill", category: "basic", wRatio: 0.62, hRatio: 0.16, keywords: "pill capsule stadium rounded bar" },
  { shape: "arch", label: "Classic Arch", category: "basic", wRatio: 0.56, hRatio: 0.42, keywords: "arch window dome rounded top" },
  { shape: "gothic-arch", label: "Cathedral Arch", category: "basic", wRatio: 0.54, hRatio: 0.44, keywords: "gothic arch pointed cathedral lancet" },
  { shape: "circle", label: "Circle", category: "basic", wRatio: 0.34, hRatio: 0.26, keywords: "circle round dot disc" },
  { shape: "oval", label: "Oval Medallion", category: "basic", wRatio: 0.54, hRatio: 0.28, keywords: "oval ellipse medallion cameo" },
  { shape: "pentagon", label: "Pentagon", category: "basic", wRatio: 0.36, hRatio: 0.28, keywords: "pentagon 5 sides polygon geometric" },
  { shape: "hexagon", label: "Hexagon", category: "basic", wRatio: 0.38, hRatio: 0.28, keywords: "hexagon 6 sides honeycomb geometric" },
  { shape: "octagon", label: "Octagon Sign", category: "basic", wRatio: 0.38, hRatio: 0.28, keywords: "octagon 8 sides stop polygon geometric" },
  { shape: "diamond", label: "Diamond", category: "basic", wRatio: 0.38, hRatio: 0.28, keywords: "diamond rhombus lozenge geometric" },
  { shape: "triangle", label: "Triangle Peak", category: "basic", wRatio: 0.38, hRatio: 0.28, keywords: "triangle pyramid delta peak geometric" },
  { shape: "parallelogram", label: "Slant Block", category: "basic", wRatio: 0.62, hRatio: 0.18, keywords: "parallelogram slant italic bar dynamic" },
  { shape: "trapezoid", label: "Keystone Trapezoid", category: "basic", wRatio: 0.60, hRatio: 0.22, keywords: "trapezoid keystone podium geometric" },

  // ---- 2. SYMBOLS, STARS & VECTOR FIGURES (14 Items) ----
  { shape: "star-5", label: "5-Point Star", category: "symbols", wRatio: 0.32, hRatio: 0.25, keywords: "star 5 point rating favorite estrella", thumbFill: "#f59e0b", thumbStroke: "#78350f" },
  { shape: "star-6", label: "6-Point Star", category: "symbols", wRatio: 0.32, hRatio: 0.25, keywords: "star 6 point hexagram sparkle", thumbFill: "#f59e0b", thumbStroke: "#78350f" },
  { shape: "star-8", label: "8-Point Burst", category: "symbols", wRatio: 0.34, hRatio: 0.26, keywords: "star 8 point compass burst sparkle", thumbFill: "#eab308", thumbStroke: "#713f12" },
  { shape: "star-12", label: "12-Point Star", category: "symbols", wRatio: 0.34, hRatio: 0.26, keywords: "star 12 point burst badge promo", thumbFill: "#f59e0b", thumbStroke: "#78350f" },
  { shape: "sparkle-4", label: "4-Pt Sparkle", category: "symbols", wRatio: 0.28, hRatio: 0.24, keywords: "sparkle 4 point magic diamond shine", thumbFill: "#fbbf24", thumbStroke: "#78350f" },
  { shape: "starburst-16", label: "16-Pt Retail Burst", category: "symbols", wRatio: 0.34, hRatio: 0.26, keywords: "starburst 16 point sticker promo price", thumbFill: "#dc2626", thumbStroke: "#7f1d1d" },
  { shape: "seal-24", label: "24-Pt Gold Seal", category: "symbols", wRatio: 0.34, hRatio: 0.26, keywords: "seal 24 point rosette award medal stamp", thumbFill: "#d97706", thumbStroke: "#78350f" },
  { shape: "heart", label: "Classic Heart", category: "symbols", wRatio: 0.32, hRatio: 0.25, keywords: "heart love romance cozy gift corazon", thumbFill: "#e11d48", thumbStroke: "#881337" },
  { shape: "crescent-moon", label: "Crescent Moon", category: "symbols", wRatio: 0.30, hRatio: 0.25, keywords: "moon crescent night celestial sleep luna", thumbFill: "#fbbf24", thumbStroke: "#1e1b4b" },
  { shape: "cloud", label: "Fluffy Cloud", category: "symbols", wRatio: 0.44, hRatio: 0.24, keywords: "cloud sky kids dream calm weather nube", thumbFill: "#38bdf8", thumbStroke: "#0c4a6e" },
  { shape: "lightning-bolt", label: "Lightning Bolt", category: "symbols", wRatio: 0.26, hRatio: 0.28, keywords: "lightning bolt flash power brain speed rayo", thumbFill: "#facc15", thumbStroke: "#713f12" },
  { shape: "clover-4", label: "4-Leaf Clover", category: "symbols", wRatio: 0.32, hRatio: 0.25, keywords: "clover shamrock lucky 4 leaf nature trebol", thumbFill: "#16a34a", thumbStroke: "#14532d" },
  { shape: "teardrop", label: "Water Drop", category: "symbols", wRatio: 0.26, hRatio: 0.26, keywords: "teardrop drop rain calm zen water gota", thumbFill: "#0ea5e9", thumbStroke: "#0c4a6e" },
  { shape: "cross-plus", label: "Bold Cross / Plus", category: "symbols", wRatio: 0.28, hRatio: 0.22, keywords: "cross plus swiss health bonus medical cruz", thumbFill: "#ef4444", thumbStroke: "#7f1d1d" },

  // ---- 3. BANNERS, RIBBONS, TAGS & BUBBLES (12 Items) ----
  { shape: "swallowtail-ribbon", label: "Swallowtail Ribbon", category: "banners", wRatio: 0.72, hRatio: 0.14, keywords: "ribbon banner swallowtail notched title header", thumbFill: "#d97706", thumbStroke: "#78350f" },
  { shape: "scroll-banner", label: "3D Scroll Ribbon", category: "banners", wRatio: 0.76, hRatio: 0.17, keywords: "scroll ribbon 3d folded banner vintage title", thumbFill: "#b91c1c", thumbStroke: "#450a0a" },
  { shape: "diagonal-band", label: "Diagonal Sash", category: "banners", wRatio: 0.76, hRatio: 0.16, keywords: "diagonal band sash slanted banner", thumbFill: "#2563eb", thumbStroke: "#1e3a8a" },
  { shape: "wave-banner", label: "Wave Banner", category: "banners", wRatio: 0.76, hRatio: 0.18, keywords: "wave curved banner flowing ribbon", thumbFill: "#0284c7", thumbStroke: "#0c4a6e" },
  { shape: "price-tag", label: "Retail Gift Tag", category: "banners", wRatio: 0.48, hRatio: 0.18, keywords: "tag price label gift hole luggage", thumbFill: "#eab308", thumbStroke: "#713f12" },
  { shape: "pennant-flag", label: "Hanging Pennant", category: "banners", wRatio: 0.26, hRatio: 0.24, keywords: "pennant flag hanging bookmark vertical ribbon", thumbFill: "#dc2626", thumbStroke: "#7f1d1d" },
  { shape: "corner-ribbon-tr", label: "Corner Sash (TR)", category: "banners", wRatio: 0.26, hRatio: 0.20, keywords: "corner ribbon top right sash promo", thumbFill: "#dc2626", thumbStroke: "#7f1d1d" },
  { shape: "corner-ribbon-tl", label: "Corner Sash (TL)", category: "banners", wRatio: 0.26, hRatio: 0.20, keywords: "corner ribbon top left sash promo", thumbFill: "#dc2626", thumbStroke: "#7f1d1d" },
  { shape: "speech-bubble", label: "Speech Bubble", category: "banners", wRatio: 0.48, hRatio: 0.24, keywords: "speech bubble quote talk comic callout", thumbFill: "#4f46e5", thumbStroke: "#1e1b4b" },
  { shape: "thought-bubble", label: "Thought Cloud", category: "banners", wRatio: 0.48, hRatio: 0.26, keywords: "thought bubble cloud think brain idea", thumbFill: "#7c3aed", thumbStroke: "#2e1065" },
  { shape: "arrow-right", label: "Callout Arrow", category: "banners", wRatio: 0.44, hRatio: 0.14, keywords: "arrow pointer direction callout next", thumbFill: "#059669", thumbStroke: "#064e3b" },
  { shape: "chevron-right", label: "Bold Chevron", category: "banners", wRatio: 0.36, hRatio: 0.16, keywords: "chevron arrow pointer badge forward", thumbFill: "#0d9488", thumbStroke: "#134e4a" },

  // ---- 4. TITLE PLAQUES, SHIELDS & SIGNBOARDS (9 Items) ----
  { shape: "shield", label: "Heraldic Shield", category: "plaques", wRatio: 0.42, hRatio: 0.34, keywords: "shield crest badge emblem armor", thumbFill: "#0f766e", thumbStroke: "#134e4a" },
  { shape: "crest-plaque", label: "Royal Crest", category: "plaques", wRatio: 0.46, hRatio: 0.36, keywords: "crest royal coat arms shield ornate", thumbFill: "#1e3a8a", thumbStroke: "#fbbf24" },
  { shape: "ornate-signboard", label: "Book Signboard", category: "plaques", wRatio: 0.72, hRatio: 0.28, keywords: "signboard ornate title plaque victorian label", thumbFill: "#0f766e", thumbStroke: "#fde047" },
  { shape: "scallop-frame", label: "Ticket Plaque", category: "plaques", wRatio: 0.68, hRatio: 0.28, keywords: "scallop ticket vintage notched corners plaque", thumbFill: "#1d4ed8", thumbStroke: "#93c5fd" },
  { shape: "postage-stamp", label: "Postage Stamp", category: "plaques", wRatio: 0.56, hRatio: 0.32, keywords: "postage stamp perforated travel vintage mail", thumbFill: "#b45309", thumbStroke: "#fef3c7" },
  { shape: "cloud-plaque", label: "Scallop Cloud", category: "plaques", wRatio: 0.66, hRatio: 0.30, keywords: "cloud plaque scalloped cozy kids floral title", thumbFill: "#7c3aed", thumbStroke: "#ddd6fe" },
  { shape: "keyhole-arch", label: "Mystery Keyhole", category: "plaques", wRatio: 0.40, hRatio: 0.36, keywords: "keyhole mystery secret noir portal plaque", thumbFill: "#1e293b", thumbStroke: "#fbbf24" },
  { shape: "octagon-plaque", label: "Emerald Plaque", category: "plaques", wRatio: 0.70, hRatio: 0.26, keywords: "emerald cut octagon chamfered luxury title plaque", thumbFill: "#065f46", thumbStroke: "#6ee7b7" },
  { shape: "book-arch-plaque", label: "Open-Book Plaque", category: "plaques", wRatio: 0.70, hRatio: 0.30, keywords: "open book pages silhouette title plaque", thumbFill: "#1e3a8a", thumbStroke: "#93c5fd" },
  { shape: "imperial-plaque", label: "Imperial Plaque", category: "plaques", wRatio: 0.70, hRatio: 0.28, keywords: "imperial stepped corner title plaque luxury", thumbFill: "#312e81", thumbStroke: "#fde047" },

  // ---- 5. DECORATIVE FRAMES & ORNAMENTAL DIVIDERS (10 Items) ----
  { shape: "double-frame", label: "Double Border", category: "frames", wRatio: 0.88, hRatio: 0.90, keywords: "double frame border classic cover outline" },
  { shape: "deco-frame", label: "Art-Deco Frame", category: "frames", wRatio: 0.88, hRatio: 0.90, keywords: "art deco frame geometric corners luxury border" },
  { shape: "filigree-frame", label: "Star Filigree Frame", category: "frames", wRatio: 0.88, hRatio: 0.90, keywords: "filigree frame corner stars royal border" },
  { shape: "corner-flourish-frame", label: "Corner Bracket Frame", category: "frames", wRatio: 0.88, hRatio: 0.90, keywords: "corner bracket flourish editorial frame" },
  { shape: "stitch-frame", label: "Tailor Stitch Frame", category: "frames", wRatio: 0.88, hRatio: 0.90, keywords: "stitch dashed border cozy craft frame" },
  { shape: "arch-frame", label: "Cathedral Arch Frame", category: "frames", wRatio: 0.86, hRatio: 0.88, keywords: "arch frame double dome window border" },
  { shape: "divider", label: "Diamond Rule", category: "frames", wRatio: 0.64, hRatio: 0.05, keywords: "divider rule line diamond separator" },
  { shape: "divider-fleuron", label: "Botanical Divider", category: "frames", wRatio: 0.64, hRatio: 0.06, keywords: "divider fleuron leaf botanical flourish rule" },
  { shape: "divider-stars", label: "3-Star Divider", category: "frames", wRatio: 0.64, hRatio: 0.06, keywords: "divider stars sparkle celestial separator" },
  { shape: "divider-scroll", label: "Vintage Scroll Rule", category: "frames", wRatio: 0.66, hRatio: 0.07, keywords: "divider scroll swirl flourish classic rule" },
];

export const PROP_COLOR_THEMES: {
  id: string;
  label: string;
  fillColor: string;
  secondaryColor: string;
  strokeColor: string;
}[] = [
  { id: "classic", label: "Classic #2", fillColor: "#f472b6", secondaryColor: "#1e293b", strokeColor: "#facc15" },
  { id: "paper-ink", label: "Crisp Paper", fillColor: "#ffffff", secondaryColor: "#0f172a", strokeColor: "#f59e0b" },
  { id: "crimson", label: "Crimson Gold", fillColor: "#fef2f2", secondaryColor: "#7f1d1d", strokeColor: "#dc2626" },
  { id: "cobalt", label: "Royal Cobalt", fillColor: "#eff6ff", secondaryColor: "#1e3a8a", strokeColor: "#2563eb" },
  { id: "emerald", label: "Emerald Mint", fillColor: "#ecfdf5", secondaryColor: "#064e3b", strokeColor: "#10b981" },
  { id: "onyx-gold", label: "Onyx & Gold", fillColor: "#0f172a", secondaryColor: "#ffffff", strokeColor: "#fbbf24" },
];

export type PropKitId =
  | "pencil-sharpener-grid"
  | "large-print-desk"
  | "taped-note-pad"
  | "retail-sales-boosters";

export const PROP_KIT_OPTIONS: {
  id: PropKitId;
  label: string;
  subtitle: string;
}[] = [
  {
    id: "pencil-sharpener-grid",
    label: "Pencil + Sharpener + Grid",
    subtitle: "3 separate layers: Paper Grid, #2 Pencil & Sharpener + Shavings",
  },
  {
    id: "large-print-desk",
    label: "Large-Print Cozy Desk",
    subtitle: "4 separate layers: Paper Sheet, Glasses, Highlighter & Large-Print Plaque",
  },
  {
    id: "taped-note-pad",
    label: "Taped Notepad + Sticky",
    subtitle: "4 separate layers: Spiral Grid Pad, Washi Tape, Sticky Note & Ink Pen",
  },
  {
    id: "retail-sales-boosters",
    label: "Amazon Sales Boosters",
    subtitle: "3 separate layers: 2027 Flag, Large-Print Plaque & Solutions Stamp",
  },
];

function makeId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Clamp panel-relative coordinates so even rotated bounding boxes stay inside KDP's 0.25" safe zone. */
function clampPanelSafe(
  x: number,
  y: number,
  w: number,
  h: number,
  rotationDeg: number,
  spec: KdpCoverSpec,
  anchor: CoverPanelAnchor,
): { x: number; y: number; w: number; h: number } {
  const safePad = 0.30;
  const maxW = Math.max(0.6, spec.trimWidth - safePad * 2);
  const maxH = Math.max(0.6, spec.trimHeight - safePad * 2);
  const cw = Math.min(w, maxW);
  const ch = Math.min(h, maxH);

  // Account for rotation AABB expansion around center
  const aabb = rotatedAabb({ x: 0, y: 0, w: cw, h: ch }, rotationDeg);
  const extraX = Math.max(0, (aabb.w - cw) / 2);
  const extraY = Math.max(0, (aabb.h - ch) / 2);

  const minX = safePad + extraX;
  const maxX = Math.max(minX, spec.trimWidth - safePad - cw - extraX);
  let minY = safePad + extraY;
  let maxY = Math.max(minY, spec.trimHeight - safePad - ch - extraY);

  // Avoid KDP barcode box on lower-right back cover
  if (anchor === "back") {
    maxY = Math.max(minY, spec.trimHeight - 1.55 - ch - extraY);
  }
  minY = Math.min(minY, maxY);

  return {
    x: Number(Math.max(minX, Math.min(maxX, x)).toFixed(3)),
    y: Number(Math.max(minY, Math.min(maxY, y)).toFixed(3)),
    w: Number(cw.toFixed(3)),
    h: Number(ch.toFixed(3)),
  };
}

function makePropLayer(
  shape: CoverShapeKind,
  name: string,
  anchor: CoverPanelAnchor,
  spec: KdpCoverSpec,
  box: { x: number; y: number; w: number; h: number; rotationDeg?: number },
  overrides?: Partial<CoverShapeLayer>,
): CoverShapeLayer {
  const rot = box.rotationDeg ?? 0;
  const safe = clampPanelSafe(box.x, box.y, box.w, box.h, rot, spec, anchor);
  const cols = defaultPuzzlePropColors(shape);
  return {
    id: makeId("prop"),
    name,
    kind: "shape",
    role: "custom",
    anchor,
    x: safe.x,
    y: safe.y,
    w: safe.w,
    h: safe.h,
    rotationDeg: rot,
    opacity: 1,
    visible: true,
    locked: false,
    shape,
    fillColor: cols.fillColor,
    secondaryColor: cols.secondaryColor,
    fillMode: "solid",
    fillOpacity: 1,
    strokeColor: cols.strokeColor,
    strokeWidthPt: 2,
    strokeStyle: "solid",
    cornerRadiusIn: 0.14,
    shadow: true,
    shadowBlurPt: 8,
    shadowOffsetYPt: 4,
    ...overrides,
  };
}

export function puzzlePropSupportsLabel(shape: CoverShapeKind): boolean {
  const item =
    PUZZLE_PROP_CATALOG.find((p) => p.shape === shape) ??
    VECTOR_FIGURE_CATALOG.find((v) => v.shape === shape);
  return Boolean(item?.supportsCustomLabel);
}

const STARTER_ENGLISH_BOILERPLATE_THEMES_RE =
  /^(summer fun|sample\s*\d*|puzzle\s*\d*|theme\s*\d*|tema\s*\d*|untitled|default|brain games|daily puzzles?)$/i;

const STARTER_SUMMER_WORDS = new Set([
  "SUMMER",
  "SUNSHINE",
  "BEACH",
  "VACATION",
  "SWIMMING",
  "SANDCASTLE",
  "ICE",
  "CREAM",
  "ICECREAM",
  "POOL",
  "SURF",
]);

const COVER_STOPWORDS = new Set([
  "DE",
  "DEL",
  "LA",
  "EL",
  "LOS",
  "LAS",
  "CON",
  "PARA",
  "POR",
  "UNA",
  "UNO",
  "UNOS",
  "UNAS",
  "THE",
  "AND",
  "FOR",
  "WITH",
  "FROM",
  "YOUR",
  "THIS",
  "THAT",
  "INTO",
  "OVER",
  "BOOK",
  "BOOKS",
  "LIBRO",
  "LIBROS",
  "VOL",
  "VOLUME",
  "VOLUMEN",
  "EDITION",
  "EDICION",
  "LARGE",
  "PRINT",
  "LETRA",
  "GRANDE",
  "ADULTS",
  "SENIORS",
  "ADULTOS",
  "MAYORES",
  "PASATIEMPOS",
  "PUZZLE",
  "PUZZLES",
]);

const FORMAT_TITLE_WORDS = new Set([
  "SOPA",
  "LETRAS",
  "WORD",
  "SEARCH",
  "CROSSWORD",
  "CROSSWORDS",
  "CRUCIGRAMA",
  "CRUCIGRAMAS",
  "SUDOKU",
  "MYSTERY",
  "MISTERIO",
  "MISTERIOS",
]);

function foldPuzzleGridWord(raw: string): string {
  // Keep Spanish Ñ intact while folding acute/diaeresis vowels to crisp uppercase grid letters.
  return raw
    .trim()
    .toUpperCase()
    .replace(/Ñ/g, "\u0001")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0001/g, "Ñ")
    .replace(/[^A-ZÑ]/g, "");
}

/**
 * Filters out untouched starter boilerplate themes (like English `"Summer Fun"` on a Spanish `"Sopa de letras de otoño"` book)
 * so cover copy and puzzle props always match the user's real book title and language.
 */
export function resolveMeaningfulBookThemes(
  themes: readonly string[] | undefined,
  lang: WordsLang,
  activeTitle?: string,
): string[] {
  if (!themes || themes.length === 0) return [];
  const titleLower = (activeTitle || "").toLowerCase();
  return themes
    .map((t) => t.trim())
    .filter((t) => {
      if (!t) return false;
      if (/^(sample|puzzle|theme|tema)\s*\d*$/i.test(t)) return false;
      if (STARTER_ENGLISH_BOILERPLATE_THEMES_RE.test(t)) {
        // Keep "Summer Fun" ONLY if the book is English AND the user didn't type a non-summer custom title
        if (lang === "es") return false;
        if (titleLower && !titleLower.includes("summer") && !/^word search/i.test(titleLower)) {
          return false;
        }
      }
      return true;
    });
}

export type MinimalCoverContextForProps = Pick<
  CoverBookContext,
  "lang" | "tool" | "itemCount" | "themes" | "samplePuzzles" | "frontMatter"
>;

/**
 * Extracts clean 3–8-letter uppercase puzzle words directly from the user's active cover text
 * (`front-title`, `front-title-accent`, `doc.copy.title`) and real sample puzzle words, prioritizing
 * the book's specific topic words (e.g. `"OTOÑO"` from `"Sopa de letras de otoño"`) before format words.
 */
export function extractActiveCoverKeywords(
  doc?: Pick<CoverDocument, "layers" | "copy"> | null,
  bookCtx?: MinimalCoverContextForProps | null,
): string[] {
  const lang: WordsLang = bookCtx?.lang ?? "en";
  const isEs = lang === "es";

  const titleTexts: string[] = [];
  if (doc?.layers?.length) {
    for (const role of ["front-title-accent", "front-title", "front-subtitle"] as const) {
      for (const l of doc.layers) {
        if (l.kind === "text" && l.visible && l.role === role && l.text.trim()) {
          titleTexts.push(l.text);
        }
      }
    }
    // Also include any custom visible front text layers the user added/edited
    for (const l of doc.layers) {
      if (l.kind === "text" && l.visible && l.anchor === "front" && l.role === "custom" && l.text.trim()) {
        titleTexts.push(l.text);
      }
    }
  }
  if (doc?.copy?.title?.trim()) titleTexts.push(doc.copy.title);
  if (bookCtx?.frontMatter?.title?.trim()) titleTexts.push(bookCtx.frontMatter.title);

  const combinedTitle = titleTexts.join(" ");
  const rawTokens = combinedTitle
    .split(/[^\p{L}]+/u)
    .map(foldPuzzleGridWord)
    .filter((w) => w.length >= 3 && w.length <= 9);

  const topicWords: string[] = [];
  const formatWords: string[] = [];
  const seen = new Set<string>();
  const pushUnique = (target: string[], w: string) => {
    if (!w || seen.has(w)) return;
    seen.add(w);
    target.push(w);
  };

  for (const tok of rawTokens) {
    if (COVER_STOPWORDS.has(tok)) continue;
    if (FORMAT_TITLE_WORDS.has(tok)) {
      pushUnique(formatWords, tok);
    } else {
      pushUnique(topicWords, tok);
    }
  }

  // Real words from the user's actual interior sample puzzles (ignoring untouched English Summer starter words on Spanish/non-summer books)
  const puzzleWords: string[] = [];
  const titleHasSummer = /summer|verano/i.test(combinedTitle);
  for (const sp of bookCtx?.samplePuzzles ?? []) {
    for (const entry of sp.wordsOrClues ?? []) {
      // For crosswords, `wordsOrClues` may look like "1. Clue text"; only take clean single puzzle words when <= 9 letters
      const cleaned = entry.replace(/^\d+[.)]\s*/, "").trim();
      if (cleaned.includes(" ") && cleaned.split(/\s+/).length > 2) continue;
      for (const part of cleaned.split(/\s+/)) {
        const folded = foldPuzzleGridWord(part);
        if (folded.length < 3 || folded.length > 8) continue;
        if (COVER_STOPWORDS.has(folded)) continue;
        if ((isEs || (topicWords.length > 0 && !titleHasSummer)) && STARTER_SUMMER_WORDS.has(folded)) {
          continue;
        }
        pushUnique(puzzleWords, folded);
      }
      if (puzzleWords.length >= 6) break;
    }
    if (puzzleWords.length >= 6) break;
  }

  // Meaningful themes
  const themeWords: string[] = [];
  for (const th of resolveMeaningfulBookThemes(bookCtx?.themes, lang, combinedTitle)) {
    for (const part of th.split(/[^\p{L}]+/u)) {
      const folded = foldPuzzleGridWord(part);
      if (folded.length >= 3 && folded.length <= 8 && !COVER_STOPWORDS.has(folded)) {
        pushUnique(themeWords, folded);
      }
    }
  }

  const fallbacks = isEs
    ? ["LETRAS", "SOPA", "MENTE", "RETOS"]
    : ["PUZZLE", "WORDS", "SMART", "SOLVE"];
  const result = [...topicWords, ...puzzleWords, ...themeWords, ...formatWords];
  for (const fb of fallbacks) {
    pushUnique(result, fb);
  }
  return result;
}

function detectCoverYear(doc?: Pick<CoverDocument, "layers" | "copy"> | null): string {
  const texts: string[] = [];
  if (doc?.layers) {
    for (const l of doc.layers) {
      if (l.kind === "text" && l.visible) texts.push(l.text);
      else if (l.kind === "shape" && l.visible && l.labelText) texts.push(l.labelText);
    }
  }
  if (doc?.copy?.title) texts.push(doc.copy.title);
  if (doc?.copy?.kicker) texts.push(doc.copy.kicker);
  const m = texts.join(" ").match(/\b(202[5-9]|203\d)\b/);
  return m ? m[1] : "2027";
}

/**
 * Dynamically derives the default label/words for any prop or sales booster from the user's
 * active cover text, real puzzle words, and real puzzle count (never random unrelated words!).
 */
export function deriveContextualPropLabel(
  shape: CoverShapeKind,
  lang: WordsLang,
  doc?: Pick<CoverDocument, "layers" | "copy"> | null,
  bookCtx?: MinimalCoverContextForProps | null,
): string | undefined {
  const isEs = lang === "es";
  const kws = extractActiveCoverKeywords(doc, bookCtx);
  const shortFirst = kws.find((w) => w.length >= 3 && w.length <= 7) ?? kws[0] ?? (isEs ? "LETRAS" : "PUZZLE");
  const secondWord =
    kws.find((w) => w !== shortFirst && w.length >= 3 && w.length <= 7) ??
    kws.find((w) => w !== shortFirst) ??
    (isEs ? "SOPA" : "WORDS");
  const thirdWord =
    kws.find((w) => w !== shortFirst && w !== secondWord && w.length >= 3 && w.length <= 6) ??
    (isEs ? "RETOS" : "SOLVE");
  const count = Math.max(1, bookCtx?.itemCount ?? 50);
  const year = detectCoverYear(doc);

  switch (shape) {
    case "open-book-spread":
    case "prop-paper-wordsearch":
    case "wordsearch-highlight":
      return `${shortFirst} ${secondWord}`;
    case "fanned-crosswords-pencil":
    case "prop-paper-crossword":
      return shortFirst;
    case "crossword-grid":
      return `${shortFirst.slice(0, 5)} ${secondWord.slice(0, 5)} ${thirdWord.slice(0, 3)}`;
    case "crossword-tiles":
      return `${shortFirst.slice(0, 6)} ${secondWord.slice(0, 5)}`;
    case "magnifier-clue":
      return shortFirst.slice(0, 7);
    case "detective-dossier":
      return `${shortFirst.slice(0, 7)} ${count} ${isEs ? "CASOS" : "CASES"}`;
    case "mini-books-bundle":
      return `${shortFirst.slice(0, 7)}|VOL 2|VOL 3|VOL 4`;
    case "prop-spiral-notepad":
      return shortFirst;
    case "prop-sticky-note": {
      const activeBadge = doc?.layers?.find(
        (l) => l.kind === "badge" && l.visible && l.role === "front-badge" && l.text.trim(),
      );
      if (activeBadge && activeBadge.kind === "badge") {
        return activeBadge.text.trim().slice(0, 18).toUpperCase();
      }
      return isEs ? `${count} PASATIEMPOS` : `${count} PUZZLES`;
    }
    case "prop-pencil-classic":
      return `${shortFirst.slice(0, 8)} #2`;
    case "prop-eraser-block":
      return shortFirst.slice(0, 8);
    case "hanging-flag":
      return isEs ? `NUEVO|${year}` : `NEW|${year}`;
    case "booster-new-release":
      return isEs ? `NUEVA EDICIÓN ${year}|100% INÉDITOS` : `NEW ${year} EDITION|FRESH PUZZLES`;
    case "booster-large-print-eye":
      return isEs ? "LETRA GRANDE|VISTA CÓMODA" : "LARGE PRINT|EASY ON EYES";
    case "booster-solutions-check":
      return isEs ? "CON SOLUCIONES" : "SOLUTIONS INCLUDED";
    case "booster-difficulty-meter":
      return isEs ? "FÁCIL A EXPERTO" : "EASY TO HARD";
    case "booster-gift-bow":
      return isEs ? "REGALO IDEAL" : "PERFECT GIFT";
    case "booster-trophy-brain":
    case "fig-laurel-wreath":
      return "#1";
    case "booster-brain-health":
      return isEs ? "MEMORIA Y ENFOQUE|GIMNASIA MENTAL" : "MEMORY & FOCUS|BRAIN WORKOUT";
    case "booster-hours-fun":
      return isEs ? "HORAS DE RELAX|SIN PANTALLAS" : "HOURS OF FUN|SCREEN-FREE";
    case "booster-travel-size":
      return isEs ? "IDEAL DE VIAJE|LLEVA CONTIGO" : "TRAVEL EDITION|TAKE ANYWHERE";
    default: {
      const item =
        PUZZLE_PROP_CATALOG.find((p) => p.shape === shape) ??
        VECTOR_FIGURE_CATALOG.find((v) => v.shape === shape);
      return isEs ? item?.defaultWordsEs : item?.defaultWordsEn;
    }
  }
}

/**
 * Returns the exact visible default label string for a shape (used to pre-populate inline & inspector label editors
 * when `layer.labelText` has not been customized yet).
 */
export function defaultVisibleLabelForShape(
  shape: CoverShapeKind,
  lang: WordsLang,
  doc?: Pick<CoverDocument, "layers" | "copy"> | null,
  bookCtx?: MinimalCoverContextForProps | null,
): string {
  return deriveContextualPropLabel(shape, lang, doc, bookCtx) ?? "";
}

export function isSplittableCompositeShape(shape: CoverShapeKind): boolean {
  return (
    shape === "fanned-crosswords-pencil" ||
    shape === "open-book-spread" ||
    shape === "detective-dossier" ||
    shape === "mini-books-bundle"
  );
}

/** Explodes a composite grouped graphic (like `3 Crosswords + Pencil`) into separate individually movable prop layers! */
export function splitCompositeShapeLayer(
  layer: CoverShapeLayer,
  spec: KdpCoverSpec,
  lang: WordsLang,
  doc?: Pick<CoverDocument, "layers" | "copy"> | null,
  bookCtx?: MinimalCoverContextForProps | null,
): CoverShapeLayer[] | null {
  if (!isSplittableCompositeShape(layer.shape)) return null;
  const anchor = layer.anchor === "back" ? "back" : "front";
  const isEs = lang === "es";
  const ctxWord = deriveContextualPropLabel("prop-paper-crossword", lang, doc, bookCtx) || (isEs ? "LETRAS" : "PUZZLE");
  const ctxPair = deriveContextualPropLabel("prop-paper-wordsearch", lang, doc, bookCtx) || `${ctxWord}`;
  const ctxSticky = deriveContextualPropLabel("prop-sticky-note", lang, doc, bookCtx) || (isEs ? "CON SOLUCIONES" : "PUZZLES");

  if (layer.shape === "fanned-crosswords-pencil") {
    const sheetW = layer.w * 0.56;
    const sheetH = layer.h * 0.88;
    const sideW = sheetW * 0.86;
    const sideH = sheetH * 0.86;
    const cx = layer.x + layer.w / 2;
    const cy = layer.y + layer.h * 0.52;
    const word = layer.labelText ?? ctxWord;

    return [
      makePropLayer("prop-paper-crossword", "Left Crossword Sheet", anchor, spec, {
        x: cx - sideW / 2 - layer.w * 0.2,
        y: cy - sideH / 2 + layer.h * 0.02,
        w: sideW,
        h: sideH,
        rotationDeg: -8,
      }),
      makePropLayer("prop-paper-crossword", "Right Crossword Sheet", anchor, spec, {
        x: cx - sideW / 2 + layer.w * 0.2,
        y: cy - sideH / 2 + layer.h * 0.03,
        w: sideW,
        h: sideH,
        rotationDeg: 8,
      }),
      makePropLayer(
        "prop-paper-crossword",
        "Center Crossword Sheet",
        anchor,
        spec,
        {
          x: cx - sheetW / 2,
          y: cy - sheetH / 2,
          w: sheetW,
          h: sheetH,
          rotationDeg: 0,
        },
        { labelText: word },
      ),
      makePropLayer("prop-pencil-classic", "#2 Yellow Pencil", anchor, spec, {
        x: cx - layer.w * 0.28,
        y: cy - layer.h * 0.1,
        w: layer.w * 0.62,
        h: Math.max(0.55, layer.h * 0.2),
        rotationDeg: -32,
      }),
    ];
  }

  if (layer.shape === "open-book-spread") {
    const sheetW = layer.w * 0.44;
    const sheetH = layer.h * 0.86;
    const cy = layer.y + layer.h * 0.5;
    const cx = layer.x + layer.w / 2;
    const splitWords = (layer.labelText ?? ctxPair).split(/[\s|,]+/).filter(Boolean);
    return [
      makePropLayer(
        "prop-paper-wordsearch",
        "Left Puzzle Page",
        anchor,
        spec,
        {
          x: cx - sheetW - 0.04,
          y: cy - sheetH / 2,
          w: sheetW,
          h: sheetH,
          rotationDeg: -4,
        },
        { labelText: splitWords[0] || ctxWord },
      ),
      makePropLayer(
        "prop-paper-wordsearch",
        "Right Puzzle Page",
        anchor,
        spec,
        {
          x: cx + 0.04,
          y: cy - sheetH / 2,
          w: sheetW,
          h: sheetH,
          rotationDeg: 4,
        },
        { labelText: splitWords[1] || splitWords[0] || ctxWord },
      ),
      makePropLayer("prop-pencil-classic", "#2 Yellow Pencil", anchor, spec, {
        x: cx - layer.w * 0.36,
        y: cy + layer.h * 0.08,
        w: layer.w * 0.52,
        h: Math.max(0.52, layer.h * 0.19),
        rotationDeg: -26,
      }),
      makePropLayer("prop-sharpener-shavings", "Sharpener + Shavings", anchor, spec, {
        x: cx + layer.w * 0.14,
        y: cy + layer.h * 0.08,
        w: layer.w * 0.3,
        h: layer.h * 0.52,
        rotationDeg: 6,
      }),
    ];
  }

  if (layer.shape === "detective-dossier") {
    const cx = layer.x + layer.w / 2;
    const cy = layer.y + layer.h / 2;
    return [
      makePropLayer(
        "prop-paper-wordsearch",
        "Clue Grid Sheet",
        anchor,
        spec,
        {
          x: layer.x + 0.06,
          y: layer.y + 0.04,
          w: layer.w * 0.68,
          h: layer.h * 0.9,
          rotationDeg: -2,
        },
        { fillColor: "#faf5e8", strokeColor: "#b91c1c", labelText: ctxWord },
      ),
      makePropLayer(
        "prop-sticky-note",
        "Case Evidence Note",
        anchor,
        spec,
        {
          x: cx + layer.w * 0.1,
          y: cy - layer.h * 0.36,
          w: layer.w * 0.32,
          h: layer.h * 0.62,
          rotationDeg: 7,
        },
        { labelText: ctxSticky },
      ),
      makePropLayer(
        "magnifier-clue",
        "Clue Magnifier",
        anchor,
        spec,
        {
          x: cx - layer.w * 0.05,
          y: cy - layer.h * 0.02,
          w: layer.w * 0.34,
          h: layer.h * 0.62,
          rotationDeg: 0,
        },
        { labelText: ctxWord.slice(0, 7) },
      ),
    ];
  }

  // mini-books-bundle -> 4 separate puzzle sheets
  const itemW = layer.w * 0.28;
  const itemH = layer.h * 0.86;
  const cy = layer.y + (layer.h - itemH) / 2;
  return ([-0.3, -0.1, 0.1, 0.3] as const).map((off, idx) =>
    makePropLayer(
      idx % 2 === 0 ? "prop-paper-wordsearch" : "prop-paper-crossword",
      `Volume Sheet ${idx + 1}`,
      anchor,
      spec,
      {
        x: layer.x + layer.w / 2 - itemW / 2 + layer.w * off,
        y: cy,
        w: itemW,
        h: itemH,
        rotationDeg: (idx - 1.5) * 4,
      },
    ),
  );
}

/** Builds a 1-Click Multi-Layer Prop Kit where EVERY prop is an independent unlocked layer inside KDP safe zones. */
export function buildPropKitLayers(
  kitId: PropKitId,
  spec: KdpCoverSpec,
  tool: ToolKind,
  lang: WordsLang,
  anchor: CoverPanelAnchor = "front",
  doc?: Pick<CoverDocument, "layers" | "copy"> | null,
  bookCtx?: MinimalCoverContextForProps | null,
): CoverShapeLayer[] {
  const tw = spec.trimWidth;
  const th = spec.trimHeight;
  const isEs = lang === "es";
  const matchedSheet: CoverShapeKind =
    tool === "crossword"
      ? "prop-paper-crossword"
      : tool === "sudoku"
        ? "prop-paper-sudoku"
        : "prop-paper-wordsearch";
  const sheetLabel = deriveContextualPropLabel(matchedSheet, lang, doc, bookCtx);
  const padLabel = deriveContextualPropLabel("prop-spiral-notepad", lang, doc, bookCtx) || (isEs ? "PASATIEMPOS" : "PUZZLE PAD");
  const stickyLabel = deriveContextualPropLabel("prop-sticky-note", lang, doc, bookCtx) || (isEs ? "CON SOLUCIONES" : "PUZZLES");
  const pencilLabel = deriveContextualPropLabel("prop-pencil-classic", lang, doc, bookCtx);
  const flagLabel = deriveContextualPropLabel("hanging-flag", lang, doc, bookCtx) || (isEs ? "NUEVO|2027" : "NEW|2027");
  const sheetName =
    tool === "crossword"
      ? "Crossword Paper Sheet"
      : tool === "sudoku"
        ? "Sudoku Paper Sheet"
        : "Word-Search Paper Sheet";

  if (kitId === "pencil-sharpener-grid") {
    return [
      makePropLayer(
        matchedSheet,
        sheetName,
        anchor,
        spec,
        {
          x: tw * 0.18,
          y: th * 0.47,
          w: tw * 0.54,
          h: th * 0.38,
          rotationDeg: -3,
        },
        { labelText: sheetLabel },
      ),
      makePropLayer(
        "prop-pencil-classic",
        "#2 Yellow Pencil",
        anchor,
        spec,
        {
          x: tw * 0.34,
          y: th * 0.66,
          w: tw * 0.50,
          h: th * 0.085,
          rotationDeg: -28,
        },
        { labelText: pencilLabel },
      ),
      makePropLayer("prop-sharpener-shavings", "Sharpener + Shavings", anchor, spec, {
        x: tw * 0.08,
        y: th * 0.67,
        w: tw * 0.31,
        h: th * 0.21,
        rotationDeg: 6,
      }),
    ];
  }

  if (kitId === "large-print-desk") {
    return [
      makePropLayer(
        matchedSheet,
        sheetName,
        anchor,
        spec,
        {
          x: tw * 0.22,
          y: th * 0.46,
          w: tw * 0.56,
          h: th * 0.36,
          rotationDeg: 2,
        },
        { labelText: sheetLabel },
      ),
      makePropLayer("prop-reading-glasses", "Reading Glasses", anchor, spec, {
        x: tw * 0.10,
        y: th * 0.43,
        w: tw * 0.46,
        h: th * 0.14,
        rotationDeg: -6,
      }),
      makePropLayer("prop-highlighter-pen", "Highlighter + Swipe", anchor, spec, {
        x: tw * 0.36,
        y: th * 0.72,
        w: tw * 0.48,
        h: th * 0.10,
        rotationDeg: -14,
      }),
      makePropLayer(
        "booster-large-print-eye",
        "Large Print Plaque",
        anchor,
        spec,
        {
          x: tw * 0.22,
          y: th * 0.85,
          w: tw * 0.56,
          h: th * 0.10,
          rotationDeg: 0,
        },
        { labelText: isEs ? "LETRA GRANDE|FÁCIL LECTURA" : "LARGE PRINT|EASY ON EYES" },
      ),
    ];
  }

  if (kitId === "taped-note-pad") {
    return [
      makePropLayer(
        "prop-spiral-notepad",
        "Spiral Grid Pad",
        anchor,
        spec,
        {
          x: tw * 0.16,
          y: th * 0.46,
          w: tw * 0.54,
          h: th * 0.40,
          rotationDeg: -2,
        },
        { labelText: padLabel },
      ),
      makePropLayer("prop-washi-tape", "Corner Washi Tape", anchor, spec, {
        x: tw * 0.10,
        y: th * 0.45,
        w: tw * 0.24,
        h: th * 0.065,
        rotationDeg: -24,
      }),
      makePropLayer(
        "prop-sticky-note",
        "Sticky Note + Pin",
        anchor,
        spec,
        {
          x: tw * 0.60,
          y: th * 0.48,
          w: tw * 0.29,
          h: th * 0.22,
          rotationDeg: 6,
        },
        { labelText: stickyLabel },
      ),
      makePropLayer("prop-fountain-pen", "Crossword Ink Pen", anchor, spec, {
        x: tw * 0.34,
        y: th * 0.74,
        w: tw * 0.50,
        h: th * 0.085,
        rotationDeg: -22,
      }),
    ];
  }

  // retail-sales-boosters
  return [
    makePropLayer(
      "hanging-flag",
      "Hanging 2027 Flag",
      anchor,
      spec,
      {
        x: tw * 0.08,
        y: th * 0.04,
        w: tw * 0.24,
        h: th * 0.14,
        rotationDeg: 0,
      },
      { fillColor: "#b91c1c", secondaryColor: "#7f1d1d", strokeColor: "#fde047", labelText: flagLabel },
    ),
    makePropLayer(
      "booster-large-print-eye",
      "Large Print Plaque",
      anchor,
      spec,
      {
        x: tw * 0.20,
        y: th * 0.75,
        w: tw * 0.60,
        h: th * 0.10,
        rotationDeg: 0,
      },
      { labelText: isEs ? "LETRA GRANDE|FÁCIL LECTURA" : "LARGE PRINT|EASY ON EYES" },
    ),
    makePropLayer(
      "booster-solutions-check",
      "Solutions Included Stamp",
      anchor,
      spec,
      {
        x: tw * 0.23,
        y: th * 0.87,
        w: tw * 0.54,
        h: th * 0.09,
        rotationDeg: 0,
      },
      { labelText: isEs ? "CON SOLUCIONES" : "SOLUTIONS INCLUDED" },
    ),
  ];
}
