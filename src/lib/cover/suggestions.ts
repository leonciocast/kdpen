import type { BuildItems } from "../jobs/types";
import { TITLE_EFFECT_PRESETS, type TitleEffectPreset } from "./coverFonts";
import { autoFixCoverMargins, makeKdpCoverSpec, type KdpCoverSpec } from "./kdpCover";
import { COVER_PALETTES, pickPaletteForBook, type CoverPalettePreset } from "./palettes";
import { deriveContextualPropLabel, resolveMeaningfulBookThemes } from "./puzzleProps";
import type {
  CoverBookContext,
  CoverCopyFields,
  CoverDocument,
  CoverImageFilters,
  CoverLayer,
  CoverSuggestion,
  CoverTextLayer,
  PaperStockKey,
  SamplePuzzleSnapshot,
} from "./types";

const DEFAULT_FILTERS: CoverImageFilters = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  blurPx: 0,
};

export interface RetailTitleIdea {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  kicker: string;
}

/** Extract up to 3 lightweight, serializable real puzzle snapshots from the built interior. */
export function buildSamplePuzzleSnapshots(built: BuildItems): SamplePuzzleSnapshot[] {
  if (built.tool === "word-search") {
    return built.items.slice(0, 3).map((p, i) => ({
      kind: "word-search",
      title: p.title || `Puzzle ${i + 1}`,
      grid: p.grid.slice(0, 14).map((r) => r.slice(0, 14)),
      wordsOrClues: p.words.slice(0, 10),
    }));
  }
  if (built.tool === "crossword") {
    return built.items.slice(0, 3).map((item, i) => {
      const cells = item.cw.grid.slice(0, 13).map((row) =>
        row.slice(0, 13).map((c) => c ?? ""),
      );
      const clues = item.cw.placements
        .slice(0, 6)
        .map((cl) => `${cl.number}. ${cl.clue}`);
      return {
        kind: "crossword",
        title: item.title || `Crossword ${i + 1}`,
        grid: cells,
        wordsOrClues: clues,
      };
    });
  }
  if (built.tool === "sudoku") {
    return built.items.slice(0, 3).map((sd, i) => {
      const grid: string[][] = sd.board.slice(0, 9).map((row) =>
        row.slice(0, 9).map((n) => (n >= 1 && n <= 9 ? String(n) : " ")),
      );
      return {
        kind: "sudoku",
        title: `Sudoku ${i + 1}`,
        grid,
        wordsOrClues: [sd.difficulty ? `${sd.difficulty[0].toUpperCase()}${sd.difficulty.slice(1)}` : "Classic 9×9"],
        difficulty: sd.difficulty,
      };
    });
  }
  // mystery
  return built.items
    .filter((it): it is Extract<(typeof built.items)[number], { kind: "case" }> => it.kind === "case")
    .slice(0, 3)
    .map((m, i) => ({
      kind: "mystery",
      title: m.case.title || `Case ${i + 1}`,
      grid: m.case.grid.slice(0, 14).map((r) => r.slice(0, 14)),
      wordsOrClues: m.case.words.slice(0, 8),
    }));
}

/**
 * Splits a book title into a natural-reading-order 2-tier Hero Lockup (`primary` + `accent`)
 * so covers look like real #1 Amazon KDP bestsellers instead of one flat block of text.
 */
export function splitHeroTitle(rawTitle: string): { primary: string; accent: string } {
  const clean = String(rawTitle || "").replace(/\s+/g, " ").trim();
  if (!clean) return { primary: "", accent: "" };

  // Explicit separator (e.g. "Sopa de Letras: Tardes de Otoño" or "Word Search · Volume 1")
  const sepMatch = clean.match(/^(.+?)\s*(?::|·|—|–|\s-\s)\s*(.+)$/);
  if (sepMatch && sepMatch[1].trim().length >= 3 && sepMatch[2].trim().length >= 2) {
    return { primary: sepMatch[1].trim(), accent: sepMatch[2].trim() };
  }

  // Spanish puzzle prefix (e.g. "Sopa de letras de otoño" -> "Sopa de letras" + "de otoño")
  const esPrefix = clean.match(
    /^(misterios de sopa de letras|sopa de letras|crucigramas?|sudokus?)\s+(.+)$/i,
  );
  if (esPrefix && esPrefix[2].trim().length >= 3) {
    return { primary: esPrefix[1].trim(), accent: esPrefix[2].trim() };
  }

  // English puzzle prefix (e.g. "Word Search for Seniors" -> "Word Search" + "for Seniors")
  const enPrefix = clean.match(
    /^(mystery word search|word search(?: puzzles?)?|crossword(?: puzzles?)?|sudoku(?: puzzles?)?)\s+(.+)$/i,
  );
  if (enPrefix && enPrefix[2].trim().length >= 3) {
    return { primary: enPrefix[1].trim(), accent: enPrefix[2].trim() };
  }

  // English puzzle suffix (e.g. "Botanical Garden Word Search" -> "Botanical Garden" + "Word Search")
  const enSuffix = clean.match(
    /^(.+?)\s+(mystery word search|word search(?: puzzle book| puzzles)?|crossword(?: puzzle book| puzzles)?|sudoku(?: puzzle book| puzzles)?)$/i,
  );
  if (enSuffix && enSuffix[1].trim().length >= 3) {
    return { primary: enSuffix[1].trim(), accent: enSuffix[2].trim() };
  }

  const words = clean.split(" ");
  if (words.length <= 2 || clean.length <= 15) {
    return { primary: clean, accent: "" };
  }

  // Balanced multi-word split near 52% character mark
  const target = clean.length * 0.54;
  let bestIdx = Math.ceil(words.length / 2);
  let bestDist = Infinity;
  let acc = 0;
  for (let i = 1; i < words.length; i++) {
    acc += words[i - 1].length + (i > 1 ? 1 : 0);
    const dist = Math.abs(acc - target);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return {
    primary: words.slice(0, bestIdx).join(" "),
    accent: words.slice(bestIdx).join(" "),
  };
}

/** Extract a clean niche/theme phrase from the user's title or puzzle themes for 1-click bestseller title ideas. */
function extractBookTopic(ctx: CoverBookContext): string {
  const es = ctx.lang === "es";
  const rawTitle = (ctx.frontMatter.title || "").trim();
  const stripped = rawTitle
    .replace(/^(misterios de sopa de letras|sopa de letras|crucigramas?|sudokus?|mystery word search|word search|crosswords?|sudoku)\s*(de|del|para|sobre|for|of|about|:|-|·)?\s*/i, "")
    .replace(/\s*(puzzle book|puzzles|libro de pasatiempos|pasatiempos|letra grande|large print)\s*$/i, "")
    .trim();
  if (stripped.length >= 3 && stripped.length <= 36) {
    return stripped.charAt(0).toUpperCase() + stripped.slice(1);
  }
  const cleanThemes = resolveMeaningfulBookThemes(ctx.themes, ctx.lang, rawTitle);
  const firstTheme = (cleanThemes[0] || "")
    .replace(/\s+\d+$/, "")
    .trim();
  if (firstTheme.length >= 3) {
    return firstTheme.charAt(0).toUpperCase() + firstTheme.slice(1);
  }
  return es ? "Mente Activa" : "Mindful Moments";
}

/** 1-Click High-Converting Amazon KDP Retail Title Ideas tailored to the user's exact puzzle & language. */
export function buildRetailTitleSuggestions(ctx: CoverBookContext): RetailTitleIdea[] {
  const es = ctx.lang === "es";
  const count = Math.max(1, ctx.itemCount);
  const topic = extractBookTopic(ctx);
  const isLargePrint =
    ctx.trim === "8.5x11" ||
    ctx.interiorDesign.template === "largeprint" ||
    ctx.interiorDesign.fonts.gridScale >= 1.1;

  const toolEs: Record<CoverBookContext["tool"], string> = {
    "word-search": "Sopa de Letras",
    crossword: "Crucigramas",
    sudoku: "Sudoku",
    mystery: "Misterios de Sopa de Letras",
  };
  const toolEn: Record<CoverBookContext["tool"], string> = {
    "word-search": "Word Search",
    crossword: "Crossword Puzzles",
    sudoku: "Sudoku",
    mystery: "Mystery Word Search",
  };
  const label = es ? toolEs[ctx.tool] : toolEn[ctx.tool];

  if (es) {
    return [
      {
        id: "bestseller-lp",
        badge: "#1 KDP Bestseller",
        title: `${label}: ${topic}`,
        subtitle: isLargePrint
          ? `${count} pasatiempos en letra grande para relajarse y entrenar la mente`
          : `${count} pasatiempos entretenidos con todas las soluciones incluidas`,
        kicker: isLargePrint
          ? "EDICIÓN LETRA GRANDE · FÁCIL DE LEER"
          : "COLECCIÓN PREMIUM DE PASATIEMPOS",
      },
      {
        id: "gift-edition",
        badge: "Edición Regalo",
        title: `Gran Libro de ${label} · ${topic}`,
        subtitle: `Horas de diversión sin pantallas para adultos, mayores y amantes de los retos`,
        kicker: "EDICIÓN ESPECIAL DE REGALO · PAPEL CÓMODO",
      },
      {
        id: "brain-power",
        badge: "Mente Activa",
        title: `${label} Mente Brillante: ${topic}`,
        subtitle: `${count} retos estimulantes diseñados para mejorar memoria y concentración`,
        kicker: "ESTIMULACIÓN COGNITIVA · CUADRÍCULAS CLARAS",
      },
      {
        id: "gold-collection",
        badge: "Selección Oro",
        title: `${label} Selección Oro: ${topic}`,
        subtitle: `Diseño limpio de alto contraste con soluciones completas al final del libro`,
        kicker: "CALIDAD EDITORIAL · COLECCIÓN EXCLUSIVA",
      },
    ];
  }

  return [
    {
      id: "bestseller-lp",
      badge: "#1 KDP Formula",
      title: `${topic} ${label}`,
      subtitle: isLargePrint
        ? `${count} Relaxing Large-Print Puzzles for Adults, Seniors & Puzzle Lovers`
        : `${count} Engaging Puzzles with Complete Easy-to-Read Solutions`,
      kicker: isLargePrint
        ? "LARGE PRINT EDITION · EASY ON THE EYES"
        : "BRAIN-BOOSTING PUZZLE COLLECTION",
    },
    {
      id: "ultimate-gift",
      badge: "Gift Bestseller",
      title: `The Ultimate ${topic} ${label}`,
      subtitle: `Hours of Screen-Free Relaxation with Crisp Grids & Full Solutions`,
      kicker: "DELUXE GIFT EDITION · COLLECTOR'S SERIES",
    },
    {
      id: "sharp-mind",
      badge: "Brain Training",
      title: `Sharp Mind ${label}: ${topic}`,
      subtitle: `${count} Fun Memory & Focus Challenges Designed for Effortless Solving`,
      kicker: "KEEP YOUR MIND ACTIVE · CLEAR LAYOUTS",
    },
    {
      id: "cozy-club",
      badge: "Bookstore Style",
      title: `${topic}: A ${label} Treasury`,
      subtitle: `Thoughtfully Crafted Puzzles for Quiet Mornings, Travel & Cozy Evenings`,
      kicker: "ARTISANAL PUZZLE PRESS · COMPLETE SOLUTIONS",
    },
  ];
}

export function buildDefaultCoverCopy(ctx: CoverBookContext): CoverCopyFields {
  const es = ctx.lang === "es";
  const isLargePrint =
    ctx.trim === "8.5x11" ||
    ctx.interiorDesign.template === "largeprint" ||
    ctx.interiorDesign.fonts.gridScale >= 1.1;
  const volSuffix =
    ctx.volumePages.length > 1
      ? es
        ? ` · Volumen ${ctx.volumeIndex + 1}`
        : ` · Volume ${ctx.volumeIndex + 1}`
      : "";
  const count = Math.max(1, ctx.itemCount);

  const toolNamesEn: Record<CoverBookContext["tool"], string> = {
    "word-search": "Word Search",
    crossword: "Crossword",
    sudoku: "Sudoku",
    mystery: "Mystery Word Search",
  };
  const toolNamesEs: Record<CoverBookContext["tool"], string> = {
    "word-search": "Sopa de Letras",
    crossword: "Crucigramas",
    sudoku: "Sudoku",
    mystery: "Misterios de Sopa de Letras",
  };

  const toolLabel = es ? toolNamesEs[ctx.tool] : toolNamesEn[ctx.tool];
  const rawTitle =
    ctx.frontMatter.title?.trim() ||
    `${toolLabel} ${es ? "Libro de Pasatiempos" : "Puzzle Book"}`;
  const title = `${rawTitle}${volSuffix && !rawTitle.toLowerCase().includes("vol") ? volSuffix : ""}`;
  const subtitle =
    ctx.frontMatter.subtitle?.trim() ||
    (es
      ? `${count} pasatiempos en letra clara con todas las soluciones`
      : `${count} Engaging Puzzles with Complete Solutions`);
  const author =
    ctx.frontMatter.author?.trim() && ctx.frontMatter.author.trim() !== "Your Name"
      ? ctx.frontMatter.author.trim()
      : ctx.frontMatter.imprint?.trim() && ctx.frontMatter.imprint.trim() !== "Your Imprint"
        ? ctx.frontMatter.imprint.trim()
        : "";

  const kicker = es
    ? isLargePrint
      ? "EDICIÓN LETRA GRANDE · FÁCIL DE LEER"
      : "COLECCIÓN PREMIUM DE PASATIEMPOS"
    : isLargePrint
      ? "LARGE PRINT EDITION · EASY ON THE EYES"
      : "BRAIN-BOOSTING PUZZLE COLLECTION";

  const badgeText = es ? `${count} PASATIEMPOS` : `${count} PUZZLES`;
  const badgeSubtext = es ? "CON SOLUCIONES" : "SOLUTIONS INCLUDED";

  const meaningfulThemes = resolveMeaningfulBookThemes(ctx.themes, ctx.lang, title);
  const topicFromTitle = extractBookTopic({ ...ctx, themes: meaningfulThemes });
  const genericTopicRe =
    /^(mente activa|mindful moments|brain-boosting|retos mentales|pasatiempos|word search|sopa de letras|crosswords?|crucigramas?|sudoku)$/i;
  const themeLine =
    meaningfulThemes.slice(0, 4).filter(Boolean).join(", ") ||
    (!genericTopicRe.test(topicFromTitle) ? topicFromTitle.toLowerCase() : "");
  const backHeadline = es
    ? `Horas de diversión relajante con ${toolLabel.toLowerCase()} hechos para disfrutar`
    : `Hours of relaxing, screen-free fun with thoughtfully crafted ${toolLabel.toLowerCase()} puzzles`;

  const backBlurb = es
    ? themeLine
      ? `Disfruta de una selección cuidada sobre ${themeLine}, diseñada con cuadrículas limpias y márgenes cómodos para escribir sin esfuerzo en casa o de viaje.`
      : `Disfruta de cuadrículas amplias y legibles diseñadas para entrenar la mente, reducir el estrés y pasar un buen rato sin pantallas.`
    : themeLine
      ? `Enjoy a curated collection themed around ${themeLine}, laid out with crisp grids and generous margins so every page is a pleasure to solve.`
      : `Unwind anywhere with crisp, uncluttered grids and generous margins designed to keep your mind sharp and relaxed.`;

  const backBullets = es
    ? [
        `${count} pasatiempos únicos con niveles equilibrados`,
        isLargePrint
          ? "Formato grande y claro para leer sin cansar la vista"
          : "Diseño limpio con tipografía nítida y cómoda",
        "Todas las soluciones completas al final del libro",
        "Regalo ideal para adultos, mayores y amantes de los retos mentales",
      ]
    : [
        `${count} unique puzzles crafted for smooth, satisfying solving`,
        isLargePrint
          ? "Spacious large-print layout that is easy on the eyes"
          : "Clean, high-contrast grids with plenty of pencil room",
        "Complete, easy-to-check solutions included at the back",
        "Makes a thoughtful gift for puzzle lovers, travelers, and seniors",
      ];

  return {
    kicker,
    title,
    subtitle,
    author,
    badgeText,
    badgeSubtext,
    spineTitle: title,
    backHeadline,
    backBlurb,
    backBullets,
  };
}

export function buildCoverArtPrompt(ctx: CoverBookContext, copy: CoverCopyFields): string {
  const themes = ctx.themes.slice(0, 5).filter(Boolean).join(", ");
  const topic = themes || `${copy.title} ${copy.subtitle}`.trim();
  return `${topic}, bestseller book cover illustration, rich warm lighting, editorial painterly detail, no text`;
}

function getTitlePreset(id: string): TitleEffectPreset {
  return TITLE_EFFECT_PRESETS.find((p) => p.id === id) ?? TITLE_EFFECT_PRESETS[0];
}

function makeStyledTitleLayer(
  base: Omit<CoverTextLayer, "kind" | "color" | "font"> & { font?: CoverTextLayer["font"]; color?: string },
  preset: TitleEffectPreset,
  overrides?: Partial<CoverTextLayer>,
): CoverTextLayer {
  return {
    ...base,
    kind: "text",
    font: base.font ?? preset.font ?? "poster",
    color: base.color ?? preset.color,
    fillMode: preset.fillMode,
    gradientEndColor: preset.gradientEndColor,
    strokeColor: preset.strokeColor,
    strokeWidthPt: preset.strokeWidthPt,
    outerStrokeColor: preset.outerStrokeColor,
    outerStrokeWidthPt: preset.outerStrokeWidthPt,
    extrudeDepthPt: preset.extrudeDepthPt,
    extrudeColor: preset.extrudeColor,
    glowColor: preset.glowColor,
    glowBlurPt: preset.glowBlurPt,
    hollow: preset.hollow,
    italic: preset.italic,
    shadow: preset.shadow ?? true,
    effectPresetId: preset.id,
    ...overrides,
  };
}

function buildTwoTierHeroTitle(
  copy: CoverCopyFields,
  tw: number,
  th: number,
  scale: number,
  topY: number,
  blockH: number,
  primaryPreset: TitleEffectPreset,
  accentPreset: TitleEffectPreset,
  opts?: {
    primaryFontPt?: number;
    accentFontPt?: number;
    curvePrimary?: number;
    uppercase?: boolean;
  },
): CoverTextLayer[] {
  const { primary, accent } = splitHeroTitle(copy.title);
  const hasAccent = accent.trim().length > 0;
  const x = 0.48;
  const w = tw - 0.96;
  const uppercase = opts?.uppercase ?? true;
  const pPt = Math.round((opts?.primaryFontPt ?? (hasAccent ? 50 : 52)) * scale);
  const aPt = Math.round((opts?.accentFontPt ?? 36) * scale);

  const primaryH = hasAccent ? blockH * 0.58 : blockH;
  const accentH = blockH * 0.44;

  const layers: CoverTextLayer[] = [
    makeStyledTitleLayer(
      {
        id: "front-title",
        name: "Book Title (Main)",
        role: "front-title",
        anchor: "front",
        x,
        y: topY,
        w,
        h: primaryH,
        rotationDeg: 0,
        opacity: 1,
        visible: true,
        locked: false,
        text: primary || copy.title,
        fontSizePt: pPt,
        bold: true,
        uppercase,
        align: "center",
        letterSpacingEm: 0.02,
        lineHeight: 0.98,
        curveStrength: opts?.curvePrimary ?? 0,
      },
      primaryPreset,
    ),
  ];

  layers.push(
    makeStyledTitleLayer(
      {
        id: "front-title-accent",
        name: "Book Title (Theme Line)",
        role: "front-title-accent",
        anchor: "front",
        x: 0.56,
        y: topY + primaryH - 0.04,
        w: tw - 1.12,
        h: accentH,
        rotationDeg: 0,
        opacity: 1,
        visible: hasAccent,
        locked: false,
        text: accent,
        fontSizePt: aPt,
        bold: true,
        uppercase,
        align: "center",
        letterSpacingEm: 0.03,
        lineHeight: 1.0,
      },
      accentPreset,
    ),
  );

  return layers;
}

function buildSharedBackAndSpineLayers(
  ctx: CoverBookContext,
  copy: CoverCopyFields,
  spec: KdpCoverSpec,
  palette: CoverPalettePreset,
  darkBack: boolean,
): CoverLayer[] {
  const tw = spec.trimWidth;
  const th = spec.trimHeight;
  const pad = 0.48;
  const contentW = tw - pad * 2;
  const textCol = darkBack ? "#ffffff" : palette.ink;
  const subCol = darkBack ? "#fde68a" : "#475569";
  const bodyCol = darkBack ? "#f1f5f9" : "#334155";
  const es = ctx.lang === "es";

  const layers: CoverLayer[] = [
    {
      id: "back-headline",
      name: "Back Headline",
      kind: "text",
      role: "back-headline",
      anchor: "back",
      x: pad + 0.08,
      y: 0.62,
      w: contentW - 0.16,
      h: 1.08,
      rotationDeg: 0,
      opacity: 1,
      visible: true,
      locked: false,
      text: copy.backHeadline,
      font: "poster",
      fontSizePt: tw >= 8 ? 22 : 17,
      bold: true,
      uppercase: false,
      align: "left",
      color: darkBack ? "#fef3c7" : palette.accent,
      letterSpacingEm: 0.01,
      lineHeight: 1.16,
      shadow: darkBack,
    },
    {
      id: "back-body",
      name: "Back Description",
      kind: "text",
      role: "back-body",
      anchor: "back",
      x: pad + 0.08,
      y: 1.78,
      w: contentW - 0.16,
      h: 1.15,
      rotationDeg: 0,
      opacity: 1,
      visible: true,
      locked: false,
      text: copy.backBlurb,
      font: "legible",
      fontSizePt: tw >= 8 ? 12.5 : 10.5,
      bold: false,
      uppercase: false,
      align: "left",
      color: bodyCol,
      letterSpacingEm: 0,
      lineHeight: 1.38,
    },
    {
      id: "back-bullets",
      name: "Back Feature Bullets",
      kind: "text",
      role: "back-bullets",
      anchor: "back",
      x: pad + 0.08,
      y: 3.02,
      w: contentW - 0.16,
      h: 1.72,
      rotationDeg: 0,
      opacity: 1,
      visible: true,
      locked: false,
      text: copy.backBullets.map((b) => `✓  ${b}`).join("\n"),
      font: "legible",
      fontSizePt: tw >= 8 ? 12 : 10,
      bold: true,
      uppercase: false,
      align: "left",
      color: textCol || subCol,
      letterSpacingEm: 0,
      lineHeight: 1.48,
    },
  ];

  // Place 1–2 real sample puzzle preview cards on the lower-left of Back Cover, safely left of the 2.0"x1.2" barcode box!
  const cardTop = th >= 10.5 ? 5.05 : 4.78;
  const maxRightBeforeBarcode = tw - 0.25 - 2.0 - 0.22;
  const singleCardW = Math.min(3.15, Math.max(2.15, maxRightBeforeBarcode - pad - 0.12));
  const cardH = Math.min(3.55, th - cardTop - 0.55);

  layers.push({
    id: "back-puzzle-1",
    name: "Sample Puzzle Preview #1",
    kind: "puzzle-card",
    role: "back-puzzle-1",
    anchor: "back",
    x: pad + 0.08,
    y: cardTop,
    w: singleCardW,
    h: cardH,
    rotationDeg: -2,
    opacity: 1,
    visible: true,
    locked: false,
    puzzleIndex: 0,
    caption: es ? "MUESTRA REAL DEL INTERIOR" : "ACTUAL PUZZLE INSIDE",
    cardBgColor: "#ffffff",
    accentColor: palette.lightText ? palette.primary : palette.accent,
    inkColor: "#0f172a",
    showWordList: true,
    shadow: true,
    stacked3d: true,
  });

  if (tw >= 8 && ctx.samplePuzzles.length > 1) {
    const secondCardMaxBottom = th - 0.25 - 1.2 - 0.24;
    const secondH = Math.max(2.2, secondCardMaxBottom - cardTop);
    layers.push({
      id: "back-puzzle-2",
      name: "Sample Puzzle Preview #2",
      kind: "puzzle-card",
      role: "back-puzzle-2",
      anchor: "back",
      x: pad + singleCardW + 0.34,
      y: cardTop,
      w: Math.min(2.55, tw - (pad + singleCardW + 0.34) - 0.48),
      h: secondH,
      rotationDeg: 2,
      opacity: 1,
      visible: true,
      locked: false,
      puzzleIndex: 1,
      caption: es ? "CUADRÍCULAS CLARAS" : "CRISP LARGE GRIDS",
      cardBgColor: "#ffffff",
      accentColor: palette.accent,
      inkColor: "#0f172a",
      showWordList: false,
      shadow: true,
    });
  }

  // Spine text layer (only visible when spec.spineAllowed: 80+ pages!)
  const spineFontPt = Math.max(7, Math.min(13, Math.floor(spec.spineSafe.w * 72 * 0.72)));
  layers.push({
    id: "spine-title",
    name: "Spine Title",
    kind: "text",
    role: "spine-title",
    anchor: "spine",
    x: 0,
    y: 0.45,
    w: spec.spineWidth,
    h: th - 0.9,
    rotationDeg: 0,
    opacity: 1,
    visible: spec.spineAllowed,
    locked: false,
    text: copy.author ? `${copy.spineTitle}  ·  ${copy.author}` : copy.spineTitle,
    font: "poster",
    fontSizePt: spineFontPt,
    bold: true,
    uppercase: true,
    align: "center",
    color: darkBack ? "#fef3c7" : "#ffffff",
    letterSpacingEm: 0.04,
    lineHeight: 1,
  });

  return layers;
}

export function generateCoverSuggestions(
  ctx: CoverBookContext,
  paperStock: PaperStockKey = "bw-white",
  customCopy?: CoverCopyFields,
): CoverSuggestion[] {
  const pageCount = ctx.volumePages[ctx.volumeIndex] ?? ctx.volumePages[0] ?? 74;
  const spec = makeKdpCoverSpec(ctx.trim, pageCount, paperStock);
  const copy = customCopy ?? buildDefaultCoverCopy(ctx);
  const hint = `${copy.title} ${copy.subtitle} ${ctx.themes.join(" ")}`;
  const mainPalette = pickPaletteForBook(ctx.tool, hint);
  const editorialPalette = COVER_PALETTES.find((p) => p.id === "ivory-editorial")!;
  const showcasePalette =
    mainPalette.lightText
      ? mainPalette
      : COVER_PALETTES.find((p) => p.id === "botanical-sage")!;
  const luxuryNavy = COVER_PALETTES.find((p) => p.id === "royal-navy")!;

  const tw = spec.trimWidth;
  const th = spec.trimHeight;
  const scale = tw >= 8 ? 1 : 0.76;
  const artPrompt = buildCoverArtPrompt(ctx, copy);
  const es = ctx.lang === "es";

  const mainTitlePreset = getTitlePreset(mainPalette.titlePresetId);
  const stickerPreset = getTitlePreset("bookstore-sticker");
  const goldFoilPreset = getTitlePreset("gold-foil-3d");
  const editorialLuxePreset = getTitlePreset("editorial-luxe");
  const vintageSlabPreset = getTitlePreset("vintage-slab");
  const neonGlowPreset = getTitlePreset("neon-brain-glow");
  const powerGoldPreset = getTitlePreset("power-number-gold");
  const cozyScriptPreset = getTitlePreset("cozy-script");
  const hollowCrosswordPreset = getTitlePreset("hollow-crossword");
  const crimeRedPreset = getTitlePreset("crime-dossier-red");
  const cleanContrastPreset = getTitlePreset("clean-contrast");

  // =========================================================================
  // A1. #1 Amazon Hit: Power Number & Open Book Spread (10,000 UNIQUE WORDS style)
  // =========================================================================
  const docPropCtx = { layers: [] as CoverLayer[], copy };
  const openBookWords =
    deriveContextualPropLabel("open-book-spread", ctx.lang, docPropCtx, ctx) ||
    (es ? "LETRAS SOPA" : "LARGE PRINT");
  const crosswordHeroWord =
    deriveContextualPropLabel("fanned-crosswords-pencil", ctx.lang, docPropCtx, ctx) ||
    (es ? "LETRAS" : "PUZZLE");
  const dossierWords =
    deriveContextualPropLabel("detective-dossier", ctx.lang, docPropCtx, ctx) ||
    (es ? `PISTA ${ctx.itemCount} CASOS` : `CLUE ${ctx.itemCount} CASES`);
  const minimalShapeKind =
    ctx.tool === "sudoku"
      ? "sudoku-grid"
      : ctx.tool === "word-search" || ctx.tool === "mystery"
        ? "wordsearch-highlight"
        : "crossword-grid";
  const minimalGridWords =
    deriveContextualPropLabel(minimalShapeKind, ctx.lang, docPropCtx, ctx) ||
    openBookWords;

  const powerIsCrimson = ctx.tool === "word-search" || ctx.tool === "mystery";
  const docAmazonPower: CoverDocument = autoFixCoverMargins(
    {
      version: 1,
      id: "cover-amazon-power-words",
      presetId: "amazon-power-words",
      presetName: "Power Number & Open Book",
      paperStock,
      includeCustomBarcode: false,
      background: {
        mode: "radial",
        primaryColor: powerIsCrimson ? "#991b1b" : "#1e3a8a",
        midColor: powerIsCrimson ? "#7f1d1d" : "#172554",
        secondaryColor: powerIsCrimson ? "#3b0707" : "#090d16",
        accentColor: "#fde047",
        angleDeg: 145,
        pattern: "sunburst",
        patternOpacity: 0.08,
        vignetteStrength: 0.4,
        borderDecor: "none",
      },
      copy,
      layers: [
        {
          id: "front-year-flag",
          name: "Top Hanging Flag (NEW 2027)",
          kind: "shape",
          anchor: "front",
          x: 0.44,
          y: 0.3,
          w: tw * 0.25,
          h: th * 0.145,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          shape: "hanging-flag",
          fillColor: powerIsCrimson ? "#312e81" : "#dc2626",
          secondaryColor: powerIsCrimson ? "#1e1b4b" : "#991b1b",
          strokeColor: "#fde047",
          strokeWidthPt: 2,
          fillOpacity: 1,
          cornerRadiusIn: 0.08,
          labelText: es ? "NUEVO|2027" : "NEW|2027",
          shadow: true,
        },
        {
          id: "front-kicker",
          name: "Top Right Edition Header",
          kind: "text",
          role: "front-kicker",
          anchor: "front",
          x: tw * 0.32,
          y: 0.38,
          w: tw * 0.61,
          h: th * 0.12,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.kicker,
          font: "condensed",
          fontSizePt: Math.round(22 * scale),
          bold: true,
          uppercase: true,
          align: "center",
          color: "#fde047",
          strokeColor: "#290505",
          strokeWidthPt: 1.8,
          letterSpacingEm: 0.03,
          lineHeight: 1.02,
          shadow: true,
        },
        ...buildTwoTierHeroTitle(
          copy,
          tw,
          th,
          scale,
          th * 0.185,
          th * 0.27,
          { ...cleanContrastPreset, font: "condensed", strokeColor: "#290505", strokeWidthPt: 2.6, extrudeDepthPt: 5, extrudeColor: "#1f0404" },
          powerGoldPreset,
          { primaryFontPt: 64, accentFontPt: 48 },
        ),
        {
          id: "front-subtitle",
          name: "Ribbon Subtitle Bar",
          kind: "text",
          role: "front-subtitle",
          anchor: "front",
          x: 0.48,
          y: th * 0.47,
          w: tw - 0.96,
          h: 0.52,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.subtitle,
          font: "condensed",
          fontSizePt: Math.round(17 * scale),
          bold: true,
          uppercase: true,
          align: "center",
          color: "#ffffff",
          letterSpacingEm: 0.04,
          lineHeight: 1.1,
          plateColor: powerIsCrimson ? "#1e1b4b" : "#991b1b",
          plateBorderColor: "#fde047",
          plateRadiusIn: 0.1,
          shadow: true,
        },
        {
          id: "front-open-book",
          name: "Open 2-Page Puzzle Book + Pencils",
          kind: "shape",
          anchor: "front",
          x: 0.42,
          y: th * 0.54,
          w: tw - 0.84,
          h: th * 0.34,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          shape: "open-book-spread",
          fillColor: "#ffffff",
          secondaryColor: "#1e3a8a",
          strokeColor: "#f59e0b",
          strokeWidthPt: 2,
          fillOpacity: 1,
          cornerRadiusIn: 0.12,
          labelText: openBookWords,
          shadow: true,
        },
        {
          id: "front-badge",
          name: "Bottom Large Print Pill",
          kind: "badge",
          role: "front-badge",
          anchor: "front",
          x: tw * 0.2,
          y: th - 0.82,
          w: tw * 0.6,
          h: 0.44,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.badgeText,
          style: "pill",
          font: "condensed",
          fontSizePt: Math.round(16 * scale),
          fillColor: "#0f172a",
          borderColor: "#fde047",
          textColor: "#ffffff",
          shadow: true,
        },
        ...(copy.author
          ? [
              {
                id: "front-author",
                name: "Author Name",
                kind: "text" as const,
                role: "front-author" as const,
                anchor: "front" as const,
                x: tw * 0.52,
                y: th * 0.525,
                w: tw * 0.4,
                h: 0.32,
                rotationDeg: 0,
                opacity: 0.95,
                visible: true,
                locked: false,
                text: copy.author,
                font: "sans" as const,
                fontSizePt: Math.round(11.5 * scale),
                bold: true,
                uppercase: false,
                align: "right" as const,
                color: "#fef08a",
                letterSpacingEm: 0.03,
                lineHeight: 1.1,
                shadow: true,
              },
            ]
          : []),
        ...buildSharedBackAndSpineLayers(ctx, copy, spec, mainPalette, true),
      ],
    },
    spec,
  );

  // =========================================================================
  // A2. #1 Amazon Hit: Full-Bleed Letter-Grid Wallpaper & Gold Plaque (2027 BIG 4000 style)
  // =========================================================================
  const docAmazonGrid: CoverDocument = autoFixCoverMargins(
    {
      version: 1,
      id: "cover-amazon-grid-plaque",
      presetId: "amazon-grid-plaque",
      presetName: "Letter-Grid Wallpaper Plaque",
      paperStock,
      includeCustomBarcode: false,
      background: {
        mode: "linear",
        primaryColor: "#f8fafc",
        secondaryColor: "#e2e8f0",
        accentColor: "#334155",
        angleDeg: 180,
        pattern: "letter-grid",
        patternOpacity: 0.48,
        vignetteStrength: 0.12,
        borderDecor: "none",
        spineColor: "#0f172a",
      },
      copy,
      layers: [
        {
          id: "front-top-gold-tab",
          name: "Gold Header Plaque Tab",
          kind: "shape",
          anchor: "front",
          x: tw * 0.14,
          y: 0.46,
          w: tw * 0.72,
          h: 0.62,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          shape: "rounded",
          fillColor: "#fde047",
          secondaryColor: "#ca8a04",
          fillMode: "gold-foil",
          fillOpacity: 1,
          strokeColor: "#0f172a",
          strokeWidthPt: 2.5,
          cornerRadiusIn: 0.16,
          shadow: true,
        },
        {
          id: "front-kicker",
          name: "Gold Tab Header Text",
          kind: "text",
          role: "front-kicker",
          anchor: "front",
          x: tw * 0.16,
          y: 0.5,
          w: tw * 0.68,
          h: 0.44,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.kicker,
          font: "serif",
          fontSizePt: Math.round(14 * scale),
          bold: true,
          uppercase: true,
          align: "center",
          color: "#0f172a",
          letterSpacingEm: 0.05,
          lineHeight: 1.05,
        },
        {
          id: "front-center-plaque",
          name: "Central Dark Signboard Plaque",
          kind: "shape",
          role: "front-frame",
          anchor: "front",
          x: tw * 0.11,
          y: 0.98,
          w: tw * 0.78,
          h: th * 0.41,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          shape: "rounded",
          fillColor: "#0f172a",
          secondaryColor: "#020617",
          fillMode: "linear",
          gradientAngleDeg: 145,
          fillOpacity: 0.98,
          strokeColor: "#fbbf24",
          strokeWidthPt: 3.5,
          cornerRadiusIn: 0.24,
          shadow: true,
        },
        ...buildTwoTierHeroTitle(
          copy,
          tw,
          th,
          scale,
          1.16,
          th * 0.27,
          { ...goldFoilPreset, font: "condensed", outerStrokeWidthPt: 0 },
          { ...cleanContrastPreset, font: "condensed", extrudeDepthPt: 4, extrudeColor: "#020617" },
          { primaryFontPt: 58, accentFontPt: 44 },
        ).map((l) => ({ ...l, x: tw * 0.15, w: tw * 0.7 })),
        {
          id: "front-subtitle",
          name: "Subtitle Inside Plaque",
          kind: "text",
          role: "front-subtitle",
          anchor: "front",
          x: tw * 0.16,
          y: 1.16 + th * 0.27 + 0.04,
          w: tw * 0.68,
          h: 0.56,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.subtitle,
          font: "legible",
          fontSizePt: Math.round(13.5 * scale),
          bold: true,
          uppercase: false,
          align: "center",
          color: "#fde68a",
          letterSpacingEm: 0.02,
          lineHeight: 1.18,
        },
        {
          id: "front-badge",
          name: "Gold Scalloped Seal",
          kind: "badge",
          role: "front-badge",
          anchor: "front",
          x: tw - (tw >= 8 ? 2.28 : 1.78),
          y: th * 0.67,
          w: tw >= 8 ? 1.72 : 1.36,
          h: tw >= 8 ? 1.72 : 1.36,
          rotationDeg: 6,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.badgeText,
          subtext: copy.badgeSubtext,
          style: "seal",
          font: "condensed",
          fontSizePt: Math.round(15 * scale),
          fillColor: "#fbbf24",
          fillMode: "gold-foil",
          borderColor: "#78350f",
          textColor: "#0f172a",
          shadow: true,
        },
        {
          id: "front-footer-band",
          name: "Bottom Navy Footer Band",
          kind: "shape",
          anchor: "front",
          x: 0.36,
          y: th - 0.88,
          w: tw - 0.72,
          h: 0.52,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          shape: "rounded",
          fillColor: "#0f172a",
          fillOpacity: 0.96,
          strokeColor: "#fbbf24",
          strokeWidthPt: 2,
          cornerRadiusIn: 0.1,
          shadow: true,
        },
        {
          id: "front-author",
          name: "Bottom Footer Label / Author",
          kind: "text",
          role: "front-author",
          anchor: "front",
          x: 0.5,
          y: th - 0.82,
          w: tw - 1.0,
          h: 0.4,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.author || (es ? "PASATIEMPOS PARA ADULTOS Y MAYORES" : "PUZZLE BOOK FOR ADULTS & SENIORS"),
          font: "serif",
          fontSizePt: Math.round(14 * scale),
          bold: true,
          uppercase: true,
          align: "center",
          color: "#fef08a",
          letterSpacingEm: 0.06,
          lineHeight: 1.1,
        },
        ...buildSharedBackAndSpineLayers(ctx, copy, spec, editorialPalette, false),
      ],
    },
    spec,
  );

  // =========================================================================
  // A3. #1 Amazon Hit: Cozy Script & Vintage Signboard (Cozy Winter / Calming Mindfulness style)
  // =========================================================================
  const docAmazonCozy: CoverDocument = autoFixCoverMargins(
    {
      version: 1,
      id: "cover-amazon-cozy-script",
      presetId: "amazon-cozy-script",
      presetName: "Cozy Script & Signboard",
      paperStock,
      includeCustomBarcode: false,
      background: {
        mode: "linear",
        primaryColor: "#f7f3e8",
        secondaryColor: "#e5dec9",
        accentColor: "#64748b",
        angleDeg: 165,
        pattern: "letter-grid",
        patternOpacity: 0.24,
        vignetteStrength: 0.16,
        borderDecor: mainPalette.borderDecor === "none" ? "botanical-vines" : mainPalette.borderDecor,
        spineColor: "#1e3a5f",
      },
      copy,
      layers: [
        {
          id: "front-cozy-plaque",
          name: "Vintage Cream Signboard Plaque",
          kind: "shape",
          role: "front-frame",
          anchor: "front",
          x: 0.48,
          y: 0.7,
          w: tw - 0.96,
          h: th * 0.34,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          shape: "scallop-frame",
          fillColor: "#fffdf8",
          fillOpacity: 0.98,
          strokeColor: "#1e3a5f",
          strokeWidthPt: 3,
          cornerRadiusIn: 0.18,
          shadow: true,
        },
        {
          id: "front-top-count-flag",
          name: "Top-Right Count Flag",
          kind: "shape",
          anchor: "front",
          x: tw - (tw >= 8 ? 1.66 : 1.34),
          y: 0.3,
          w: tw >= 8 ? 1.16 : 0.94,
          h: th * 0.13,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          shape: "hanging-flag",
          fillColor: "#0f766e",
          secondaryColor: "#115e59",
          strokeColor: "#fef08a",
          strokeWidthPt: 1.8,
          fillOpacity: 1,
          cornerRadiusIn: 0.06,
          labelText: es ? `${ctx.itemCount}|RETOS` : `${ctx.itemCount}|PUZZLES`,
          shadow: true,
        },
        makeStyledTitleLayer(
          {
            id: "front-kicker",
            name: "Cozy Brush Script Word",
            role: "front-kicker",
            anchor: "front",
            x: 0.8,
            y: 0.34,
            w: tw - 2.1,
            h: 0.72,
            rotationDeg: -2,
            opacity: 1,
            visible: true,
            locked: false,
            text: es ? "Calma y Relax" : "Cozy & Calming",
            fontSizePt: Math.round(34 * scale),
            bold: false,
            uppercase: false,
            align: "center",
            letterSpacingEm: 0.01,
            lineHeight: 1.05,
          },
          cozyScriptPreset,
        ),
        ...buildTwoTierHeroTitle(
          copy,
          tw,
          th,
          scale,
          1.12,
          th * 0.22,
          {
            id: "cozy-dark-ink",
            name: "Dark Ink",
            swatchBg: "#fffdf8",
            swatchText: "#1e293b",
            font: "poster",
            fillMode: "solid",
            color: "#1e293b",
            strokeColor: "#ffffff",
            strokeWidthPt: 1.5,
            extrudeDepthPt: 0,
            shadow: false,
          },
          {
            id: "cozy-teal-ink",
            name: "Teal Ink",
            swatchBg: "#fffdf8",
            swatchText: "#0f766e",
            font: "condensed",
            fillMode: "solid",
            color: "#0f766e",
            extrudeDepthPt: 0,
            shadow: false,
          },
          { primaryFontPt: 48, accentFontPt: 34 },
        ).map((l) => ({ ...l, x: 0.72, w: tw - 1.44 })),
        {
          id: "front-badge",
          name: "Signboard Ribbon Banner",
          kind: "badge",
          role: "front-badge",
          anchor: "front",
          x: tw * 0.18,
          y: 0.7 + th * 0.31,
          w: tw * 0.64,
          h: 0.44,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.badgeText,
          style: "ribbon",
          font: "condensed",
          fontSizePt: Math.round(15.5 * scale),
          fillColor: "#b91c1c",
          fillMode: "crimson-ribbon",
          borderColor: "#fffbeb",
          textColor: "#ffffff",
          shadow: true,
        },
        {
          id: "front-art",
          name: "Cozy Scene Illustration",
          kind: "image",
          role: "front-art",
          anchor: "front",
          x: 0.48,
          y: th * 0.46,
          w: tw - 0.96,
          h: th * 0.37,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          src: "",
          motif: mainPalette.motif,
          motifPalette: mainPalette.motifColors,
          aiPrompt: artPrompt,
          mask: "rounded",
          cornerRadiusIn: 0.22,
          cropScale: 1,
          cropOffsetX: 0,
          cropOffsetY: 0,
          borderColor: "#1e3a5f",
          borderWidthPt: 3,
          shadow: true,
          filters: { ...DEFAULT_FILTERS },
        },
        {
          id: "front-subtitle",
          name: "Bottom Relaxation Banner",
          kind: "text",
          role: "front-subtitle",
          anchor: "front",
          x: 0.48,
          y: th - 0.84,
          w: tw - 0.96,
          h: 0.48,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.subtitle,
          font: "condensed",
          fontSizePt: Math.round(15 * scale),
          bold: true,
          uppercase: true,
          align: "center",
          color: "#ffffff",
          letterSpacingEm: 0.04,
          lineHeight: 1.12,
          plateColor: "#1e3a5f",
          plateBorderColor: "#fbbf24",
          plateRadiusIn: 0.1,
          shadow: true,
        },
        ...buildSharedBackAndSpineLayers(ctx, copy, spec, editorialPalette, false),
      ],
    },
    spec,
  );

  // =========================================================================
  // A4. #1 Crossword Bestseller: Triple Newspaper Crosswords & Yellow #2 Pencil
  // =========================================================================
  const docAmazonCrossword: CoverDocument = autoFixCoverMargins(
    {
      version: 1,
      id: "cover-amazon-crossword-pencil",
      presetId: "amazon-crossword-pencil",
      presetName: "Triple Crossword & #2 Pencil",
      paperStock,
      includeCustomBarcode: false,
      background: {
        mode: "linear",
        primaryColor: "#0d9488",
        midColor: "#0f766e",
        secondaryColor: "#064e3b",
        accentColor: "#99f6e4",
        angleDeg: 150,
        pattern: "crossword-blocks",
        patternOpacity: 0.28,
        vignetteStrength: 0.32,
        borderDecor: "none",
      },
      copy,
      layers: [
        {
          id: "front-cw-flag",
          name: "Top-Left 2027 Crimson Flag",
          kind: "shape",
          anchor: "front",
          x: 0.44,
          y: 0.3,
          w: tw * 0.25,
          h: th * 0.135,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          shape: "hanging-flag",
          fillColor: "#dc2626",
          secondaryColor: "#991b1b",
          strokeColor: "#fef08a",
          strokeWidthPt: 2,
          fillOpacity: 1,
          cornerRadiusIn: 0.06,
          labelText: "2027",
          shadow: true,
        },
        {
          id: "front-kicker",
          name: "Difficulty / Edition Header",
          kind: "text",
          role: "front-kicker",
          anchor: "front",
          x: tw * 0.32,
          y: 0.38,
          w: tw * 0.61,
          h: th * 0.11,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.kicker,
          font: "display",
          fontSizePt: Math.round(16 * scale),
          bold: true,
          uppercase: true,
          align: "center",
          color: "#fde047",
          strokeColor: "#042f2e",
          strokeWidthPt: 2,
          letterSpacingEm: 0.04,
          lineHeight: 1.1,
          shadow: true,
        },
        {
          id: "front-cw-band",
          name: "Dark Navy Title Contrast Band",
          kind: "shape",
          anchor: "front",
          x: 0,
          y: th * 0.175,
          w: tw,
          h: th * 0.265,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          shape: "rect",
          fillColor: "#0f172a",
          secondaryColor: "#1e293b",
          fillMode: "linear",
          fillOpacity: 0.94,
          strokeColor: "#fbbf24",
          strokeWidthPt: 2,
          cornerRadiusIn: 0,
          allowBleed: true,
        },
        ...buildTwoTierHeroTitle(
          copy,
          tw,
          th,
          scale,
          th * 0.19,
          th * 0.235,
          { ...goldFoilPreset, font: "condensed", outerStrokeWidthPt: 0 },
          hollowCrosswordPreset,
          { primaryFontPt: 58, accentFontPt: 40 },
        ),
        {
          id: "front-subtitle",
          name: "Adults & Seniors Star Strip",
          kind: "text",
          role: "front-subtitle",
          anchor: "front",
          x: 0.44,
          y: th * 0.452,
          w: tw - 0.88,
          h: 0.46,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: `★  ${copy.subtitle}  ★`,
          font: "condensed",
          fontSizePt: Math.round(15 * scale),
          bold: true,
          uppercase: true,
          align: "center",
          color: "#ffffff",
          letterSpacingEm: 0.04,
          lineHeight: 1.1,
          plateColor: "#042f2e",
          plateBorderColor: "#5eead4",
          plateRadiusIn: 0.08,
        },
        {
          id: "front-fanned-cw",
          name: "3 Newspaper Crosswords + Yellow #2 Pencil",
          kind: "shape",
          anchor: "front",
          x: 0.44,
          y: th * 0.515,
          w: tw - 0.88,
          h: th * 0.39,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          shape: "fanned-crosswords-pencil",
          fillColor: "#ffffff",
          secondaryColor: "#0f172a",
          strokeColor: "#facc15",
          strokeWidthPt: 2,
          fillOpacity: 1,
          cornerRadiusIn: 0.06,
          labelText: crosswordHeroWord,
          shadow: true,
        },
        {
          id: "front-badge",
          name: "Crimson & Gold Puzzle Seal",
          kind: "badge",
          role: "front-badge",
          anchor: "front",
          x: tw - (tw >= 8 ? 2.16 : 1.72),
          y: th * 0.5,
          w: tw >= 8 ? 1.62 : 1.28,
          h: tw >= 8 ? 1.62 : 1.28,
          rotationDeg: 8,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.badgeText,
          subtext: copy.badgeSubtext,
          style: "seal",
          font: "condensed",
          fontSizePt: Math.round(14.5 * scale),
          fillColor: "#dc2626",
          fillMode: "crimson-ribbon",
          borderColor: "#fde047",
          textColor: "#ffffff",
          shadow: true,
        },
        ...buildSharedBackAndSpineLayers(ctx, copy, spec, showcasePalette, true),
      ],
    },
    spec,
  );

  // =========================================================================
  // A5. #1 Mystery Hit: Crime Files Noir Dossier & Evidence Tag (KILL GRID style)
  // =========================================================================
  const docAmazonCrime: CoverDocument = autoFixCoverMargins(
    {
      version: 1,
      id: "cover-amazon-crime-dossier",
      presetId: "amazon-crime-dossier",
      presetName: "Crime Files Noir Dossier",
      paperStock,
      includeCustomBarcode: false,
      background: {
        mode: "linear",
        primaryColor: "#f2ead9",
        midColor: "#e5d7be",
        secondaryColor: "#cfc0a3",
        accentColor: "#78350f",
        angleDeg: 170,
        pattern: "linen",
        patternOpacity: 0.22,
        vignetteStrength: 0.26,
        borderDecor: "none",
        spineColor: "#1c1917",
      },
      copy,
      layers: [
        {
          id: "front-dossier-flag",
          name: "Crime Files Stamp Flag",
          kind: "shape",
          anchor: "front",
          x: 0.44,
          y: 0.3,
          w: tw * 0.24,
          h: th * 0.125,
          rotationDeg: -2,
          opacity: 1,
          visible: true,
          locked: false,
          shape: "hanging-flag",
          fillColor: "#991b1b",
          secondaryColor: "#450a0a",
          strokeColor: "#fef2f2",
          strokeWidthPt: 1.8,
          fillOpacity: 1,
          cornerRadiusIn: 0.04,
          labelText: es ? "CASOS|NOIR" : "CRIME|FILES",
          shadow: true,
        },
        {
          id: "front-kicker",
          name: "Case Dossier Header",
          kind: "text",
          role: "front-kicker",
          anchor: "front",
          x: tw * 0.31,
          y: 0.42,
          w: tw * 0.6,
          h: 0.42,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.kicker,
          font: "mono",
          fontSizePt: Math.round(13.5 * scale),
          bold: true,
          uppercase: true,
          align: "center",
          color: "#1c1917",
          letterSpacingEm: 0.06,
          lineHeight: 1.1,
        },
        ...buildTwoTierHeroTitle(
          copy,
          tw,
          th,
          scale,
          th * 0.165,
          th * 0.275,
          {
            id: "dossier-ink-black",
            name: "Case Ink",
            swatchBg: "#f2ead9",
            swatchText: "#1c1917",
            font: "condensed",
            fillMode: "solid",
            color: "#1c1917",
            strokeColor: "#ffffff",
            strokeWidthPt: 1.5,
            extrudeDepthPt: 3.5,
            extrudeColor: "#78716c",
            shadow: false,
          },
          crimeRedPreset,
          { primaryFontPt: 66, accentFontPt: 50 },
        ),
        {
          id: "front-subtitle",
          name: "Classified Tape Subtitle",
          kind: "text",
          role: "front-subtitle",
          anchor: "front",
          x: 0.56,
          y: th * 0.455,
          w: tw - 1.12,
          h: 0.44,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.subtitle,
          font: "mono",
          fontSizePt: Math.round(12.5 * scale),
          bold: true,
          uppercase: true,
          align: "center",
          color: "#f87171",
          letterSpacingEm: 0.04,
          lineHeight: 1.1,
          plateColor: "#1c1917",
          plateBorderColor: "#991b1b",
          plateRadiusIn: 0.04,
          shadow: true,
        },
        {
          id: "front-dossier-sheet",
          name: "Clue Grid + Red Marker Circle + Evidence Tag",
          kind: "shape",
          anchor: "front",
          x: 0.48,
          y: th * 0.52,
          w: tw - 0.96,
          h: th * 0.36,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          shape: "detective-dossier",
          fillColor: "#faf5e8",
          secondaryColor: "#1c1917",
          strokeColor: "#b91c1c",
          strokeWidthPt: 2,
          fillOpacity: 1,
          cornerRadiusIn: 0.04,
          labelText: dossierWords,
          shadow: true,
        },
        {
          id: "front-badge",
          name: "Bottom Case File Footer Strip",
          kind: "badge",
          role: "front-badge",
          anchor: "front",
          x: 0.48,
          y: th - 0.8,
          w: tw - 0.96,
          h: 0.4,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: `${copy.badgeText} · ${copy.badgeSubtext}`,
          style: "banner",
          font: "mono",
          fontSizePt: Math.round(12.5 * scale),
          fillColor: "#1c1917",
          borderColor: "#991b1b",
          textColor: "#ef4444",
          shadow: false,
        },
        ...buildSharedBackAndSpineLayers(ctx, copy, spec, editorialPalette, false),
      ],
    },
    spec,
  );

  // =========================================================================
  // A6. Editorial Minimalist Half-Grid (NYT Simply Easy & GoodDay Puzzles style)
  // =========================================================================
  const minimalShape =
    ctx.tool === "sudoku"
      ? "sudoku-grid"
      : ctx.tool === "word-search" || ctx.tool === "mystery"
        ? "wordsearch-highlight"
        : "crossword-grid";
  const docAmazonMinimal: CoverDocument = autoFixCoverMargins(
    {
      version: 1,
      id: "cover-amazon-nyt-minimal",
      presetId: "amazon-nyt-minimal",
      presetName: "Editorial Half-Grid Minimal",
      paperStock,
      includeCustomBarcode: false,
      background: {
        mode: "solid",
        primaryColor: "#ffffff",
        secondaryColor: "#f8fafc",
        accentColor: "#65a30d",
        angleDeg: 180,
        pattern: "none",
        patternOpacity: 0,
        vignetteStrength: 0,
        borderDecor: "none",
        spineColor: "#18181b",
      },
      copy,
      layers: [
        {
          id: "front-kicker",
          name: "Editorial Masthead Kicker",
          kind: "text",
          role: "front-kicker",
          anchor: "front",
          x: 0.58,
          y: 0.54,
          w: tw - 1.16,
          h: 0.38,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.kicker,
          font: "serif",
          fontSizePt: Math.round(13.5 * scale),
          bold: true,
          italic: true,
          uppercase: false,
          align: "left",
          color: "#3f6212",
          letterSpacingEm: 0.02,
          lineHeight: 1.1,
        },
        ...buildTwoTierHeroTitle(
          copy,
          tw,
          th,
          scale,
          0.98,
          th * 0.22,
          {
            id: "nyt-black",
            name: "Editorial Sans",
            swatchBg: "#ffffff",
            swatchText: "#18181b",
            font: "display",
            fillMode: "solid",
            color: "#18181b",
            extrudeDepthPt: 0,
            shadow: false,
          },
          {
            id: "nyt-lime",
            name: "Editorial Lime",
            swatchBg: "#ffffff",
            swatchText: "#65a30d",
            font: "display",
            fillMode: "solid",
            color: "#65a30d",
            extrudeDepthPt: 0,
            shadow: false,
          },
          { primaryFontPt: 44, accentFontPt: 34, uppercase: false },
        ).map((l) => ({ ...l, align: "left" as const, x: 0.58, w: tw - 1.16 })),
        {
          id: "front-subtitle",
          name: "Clean Editorial Subtitle",
          kind: "text",
          role: "front-subtitle",
          anchor: "front",
          x: 0.58,
          y: 0.98 + th * 0.22 + 0.04,
          w: tw - 1.16,
          h: 0.46,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.subtitle,
          font: "legible",
          fontSizePt: Math.round(13.5 * scale),
          bold: true,
          uppercase: false,
          align: "left",
          color: "#4d7c0f",
          letterSpacingEm: 0.01,
          lineHeight: 1.2,
        },
        {
          id: "front-half-grid",
          name: "Architectural Lower Half Puzzle Grid",
          kind: "shape",
          anchor: "front",
          x: 0.52,
          y: th * 0.41,
          w: tw - 1.04,
          h: th * 0.46,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          shape: minimalShape,
          fillColor: "#a3e635",
          secondaryColor: "#18181b",
          strokeColor: "#3f6212",
          strokeWidthPt: 2.5,
          fillOpacity: 1,
          cornerRadiusIn: 0.08,
          labelText: minimalGridWords,
          shadow: true,
        },
        {
          id: "front-badge",
          name: "Minimal Edition Pill",
          kind: "badge",
          role: "front-badge",
          anchor: "front",
          x: 0.58,
          y: th - 0.78,
          w: tw * 0.54,
          h: 0.38,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: `${copy.badgeText} · ${copy.badgeSubtext}`,
          style: "pill",
          font: "display",
          fontSizePt: Math.round(11.5 * scale),
          fillColor: "#18181b",
          borderColor: "#65a30d",
          textColor: "#d9f99d",
          shadow: false,
        },
        ...buildSharedBackAndSpineLayers(ctx, copy, spec, editorialPalette, false),
      ],
    },
    spec,
  );

  // =========================================================================
  // 1. 3D Bestseller Pop & Look-Inside (#1 Amazon Search Winner)
  // =========================================================================
  const doc1: CoverDocument = autoFixCoverMargins(
    {
      version: 1,
      id: "cover-bestseller-3d",
      presetId: "bestseller-3d",
      presetName: "3D Bestseller Pop",
      paperStock,
      includeCustomBarcode: false,
      background: {
        mode: "radial",
        primaryColor: mainPalette.primary,
        secondaryColor: mainPalette.secondary,
        accentColor: mainPalette.accent,
        angleDeg: 145,
        pattern: "sunburst",
        patternOpacity: 0.11,
        vignetteStrength: 0.44,
        borderDecor: mainPalette.borderDecor,
      },
      copy,
      layers: [
        {
          id: "front-kicker",
          name: "Top Edition Ribbon",
          kind: "badge",
          role: "front-kicker",
          anchor: "front",
          x: tw * 0.1,
          y: 0.52,
          w: tw * 0.8,
          h: 0.44,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.kicker,
          style: "ribbon",
          font: "poster",
          fontSizePt: Math.round(13 * scale),
          fillColor: mainPalette.accent,
          borderColor: "#fffbeb",
          textColor: "#0f172a",
          shadow: true,
        },
        ...buildTwoTierHeroTitle(
          copy,
          tw,
          th,
          scale,
          1.06,
          th * 0.24,
          stickerPreset,
          mainTitlePreset,
          { primaryFontPt: 54, accentFontPt: 40 },
        ),
        {
          id: "front-subtitle",
          name: "Subtitle",
          kind: "text",
          role: "front-subtitle",
          anchor: "front",
          x: 0.65,
          y: 1.06 + th * 0.24 + 0.04,
          w: tw - 1.3,
          h: 0.58,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.subtitle,
          font: "legible",
          fontSizePt: Math.round(15.5 * scale),
          bold: true,
          uppercase: false,
          align: "center",
          color: "#fef3c7",
          strokeColor: "#090d16",
          strokeWidthPt: 1.6,
          letterSpacingEm: 0.01,
          lineHeight: 1.22,
          shadow: true,
        },
        {
          id: "front-art",
          name: "Theme Illustration",
          kind: "image",
          role: "front-art",
          anchor: "front",
          x: 0.48,
          y: th * 0.45,
          w: tw * 0.46,
          h: th * 0.37,
          rotationDeg: -2,
          opacity: 1,
          visible: true,
          locked: false,
          src: "",
          motif: mainPalette.motif,
          motifPalette: mainPalette.motifColors,
          aiPrompt: artPrompt,
          mask: "arch",
          cornerRadiusIn: 0.24,
          cropScale: 1,
          cropOffsetX: 0,
          cropOffsetY: 0,
          borderColor: mainPalette.accent,
          borderWidthPt: 3.2,
          shadow: true,
          filters: { ...DEFAULT_FILTERS },
        },
        {
          id: "front-mini-puzzle",
          name: "3D Interior Puzzle Stack",
          kind: "puzzle-card",
          anchor: "front",
          x: tw * 0.49,
          y: th * 0.47,
          w: tw * 0.44,
          h: th * 0.35,
          rotationDeg: 2.5,
          opacity: 1,
          visible: true,
          locked: false,
          puzzleIndex: 0,
          caption: es ? "¡VISTA INTERIOR REAL!" : "LOOK INSIDE!",
          cardBgColor: "#ffffff",
          accentColor: mainPalette.primary,
          inkColor: "#0f172a",
          showWordList: true,
          shadow: true,
          stacked3d: true,
        },
        {
          id: "front-badge",
          name: "Puzzle Count Starburst",
          kind: "badge",
          role: "front-badge",
          anchor: "front",
          x: tw - (tw >= 8 ? 2.18 : 1.72),
          y: th * 0.39,
          w: tw >= 8 ? 1.64 : 1.3,
          h: tw >= 8 ? 1.64 : 1.3,
          rotationDeg: 7,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.badgeText,
          subtext: copy.badgeSubtext,
          style: "starburst",
          font: "poster",
          fontSizePt: Math.round(13 * scale),
          fillColor: mainPalette.accent,
          borderColor: "#ffffff",
          textColor: "#0f172a",
          shadow: true,
        },
        ...(copy.author
          ? [
              {
                id: "front-author",
                name: "Author Name",
                kind: "text" as const,
                role: "front-author" as const,
                anchor: "front" as const,
                x: 0.8,
                y: th - 0.86,
                w: tw - 1.6,
                h: 0.38,
                rotationDeg: 0,
                opacity: 0.96,
                visible: true,
                locked: false,
                text: copy.author,
                font: "serif" as const,
                fontSizePt: Math.round(15 * scale),
                bold: true,
                uppercase: true,
                align: "center" as const,
                color: "#fffbeb",
                letterSpacingEm: 0.1,
                lineHeight: 1.1,
                shadow: true,
              },
            ]
          : []),
        ...buildSharedBackAndSpineLayers(ctx, copy, spec, mainPalette, true),
      ],
    },
    spec,
  );

  // =========================================================================
  // 2. Gold Foil Luxury Crest (Gift & Collector's Edition)
  // =========================================================================
  const foilBgPrimary = mainPalette.lightText ? mainPalette.secondary : luxuryNavy.primary;
  const doc2: CoverDocument = autoFixCoverMargins(
    {
      version: 1,
      id: "cover-luxury-foil",
      presetId: "luxury-foil",
      presetName: "Gold Foil Luxury Crest",
      paperStock,
      includeCustomBarcode: false,
      background: {
        mode: "radial",
        primaryColor: foilBgPrimary,
        secondaryColor: "#05070f",
        accentColor: "#fbbf24",
        angleDeg: 135,
        pattern: "frame-deco",
        patternOpacity: 0.14,
        vignetteStrength: 0.5,
        borderDecor: "gold-filigree",
      },
      copy,
      layers: [
        {
          id: "front-outer-frame",
          name: "Gold Foil Pinstripe Frame",
          kind: "shape",
          role: "front-frame",
          anchor: "front",
          x: 0.34,
          y: 0.34,
          w: tw - 0.68,
          h: th - 0.68,
          rotationDeg: 0,
          opacity: 0.82,
          visible: true,
          locked: false,
          shape: "double-frame",
          fillColor: "#ffffff",
          fillOpacity: 0,
          strokeColor: "#fbbf24",
          strokeWidthPt: 2,
          cornerRadiusIn: 0.14,
          allowBleed: true,
        },
        {
          id: "front-kicker",
          name: "Gold Edition Pill",
          kind: "badge",
          role: "front-kicker",
          anchor: "front",
          x: tw * 0.14,
          y: 0.6,
          w: tw * 0.72,
          h: 0.4,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.kicker,
          style: "outline-pill",
          font: "poster",
          fontSizePt: Math.round(12 * scale),
          fillColor: "#090d16",
          borderColor: "#fbbf24",
          textColor: "#fde68a",
          shadow: true,
        },
        ...buildTwoTierHeroTitle(
          copy,
          tw,
          th,
          scale,
          1.12,
          th * 0.24,
          goldFoilPreset,
          editorialLuxePreset,
          { primaryFontPt: 52, accentFontPt: 35, curvePrimary: 12 },
        ),
        {
          id: "front-subtitle",
          name: "Subtitle",
          kind: "text",
          role: "front-subtitle",
          anchor: "front",
          x: 0.72,
          y: 1.12 + th * 0.24 + 0.04,
          w: tw - 1.44,
          h: 0.56,
          rotationDeg: 0,
          opacity: 0.96,
          visible: true,
          locked: false,
          text: copy.subtitle,
          font: "serif",
          fontSizePt: Math.round(15 * scale),
          bold: true,
          uppercase: false,
          align: "center",
          color: "#fde68a",
          letterSpacingEm: 0.02,
          lineHeight: 1.24,
          shadow: true,
        },
        {
          id: "front-art",
          name: "Crest Arch Artwork",
          kind: "image",
          role: "front-art",
          anchor: "front",
          x: tw * 0.15,
          y: th * 0.43,
          w: tw * 0.7,
          h: th * 0.4,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          src: "",
          motif: mainPalette.motif,
          motifPalette: mainPalette.motifColors,
          aiPrompt: artPrompt,
          mask: "arch",
          cornerRadiusIn: 0.28,
          cropScale: 1,
          cropOffsetX: 0,
          cropOffsetY: 0,
          borderColor: "#fbbf24",
          borderWidthPt: 3.5,
          shadow: true,
          filters: { ...DEFAULT_FILTERS },
        },
        {
          id: "front-badge",
          name: "Luxury Gold Seal",
          kind: "badge",
          role: "front-badge",
          anchor: "front",
          x: tw - (tw >= 8 ? 2.38 : 1.88),
          y: th * 0.7,
          w: tw >= 8 ? 1.82 : 1.42,
          h: tw >= 8 ? 1.82 : 1.42,
          rotationDeg: -6,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.badgeText,
          subtext: copy.badgeSubtext,
          style: "seal",
          font: "poster",
          fontSizePt: Math.round(13 * scale),
          fillColor: "#fbbf24",
          borderColor: "#fffbeb",
          textColor: "#0f172a",
          shadow: true,
        },
        ...(copy.author
          ? [
              {
                id: "front-author",
                name: "Author Name",
                kind: "text" as const,
                role: "front-author" as const,
                anchor: "front" as const,
                x: 0.8,
                y: th - 0.86,
                w: tw - 1.6,
                h: 0.38,
                rotationDeg: 0,
                opacity: 0.95,
                visible: true,
                locked: false,
                text: copy.author,
                font: "serif" as const,
                fontSizePt: Math.round(15 * scale),
                bold: true,
                uppercase: true,
                align: "center" as const,
                color: "#fde68a",
                letterSpacingEm: 0.12,
                lineHeight: 1.1,
                shadow: true,
              },
            ]
          : []),
        ...buildSharedBackAndSpineLayers(ctx, copy, spec, mainPalette, true),
      ],
    },
    spec,
  );

  // =========================================================================
  // 3. Lush Illustrated Gallery Cover (Editorial Serif + Full Scene)
  // =========================================================================
  const doc3: CoverDocument = autoFixCoverMargins(
    {
      version: 1,
      id: "cover-illustrated-arch",
      presetId: "illustrated-arch",
      presetName: "Lush Illustrated Gallery",
      paperStock,
      includeCustomBarcode: false,
      background: {
        mode: "linear",
        primaryColor: mainPalette.primary,
        secondaryColor: mainPalette.secondary,
        accentColor: mainPalette.accent,
        angleDeg: 155,
        pattern: "botanical",
        patternOpacity: 0.1,
        vignetteStrength: 0.36,
        borderDecor: mainPalette.borderDecor,
      },
      copy,
      layers: [
        {
          id: "front-kicker",
          name: "Top Edition Banner",
          kind: "text",
          role: "front-kicker",
          anchor: "front",
          x: 0.72,
          y: 0.56,
          w: tw - 1.44,
          h: 0.4,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.kicker,
          font: "legible",
          fontSizePt: Math.round(12.5 * scale),
          bold: true,
          uppercase: true,
          align: "center",
          color: "#0f172a",
          letterSpacingEm: 0.08,
          lineHeight: 1.1,
          plateColor: mainPalette.accent,
          plateBorderColor: "#fffbeb",
          plateRadiusIn: 0.2,
          shadow: true,
        },
        ...buildTwoTierHeroTitle(
          copy,
          tw,
          th,
          scale,
          1.08,
          th * 0.23,
          editorialLuxePreset,
          mainTitlePreset,
          { primaryFontPt: 48, accentFontPt: 34, uppercase: false },
        ),
        {
          id: "front-subtitle",
          name: "Subtitle",
          kind: "text",
          role: "front-subtitle",
          anchor: "front",
          x: 0.72,
          y: 1.08 + th * 0.23 + 0.04,
          w: tw - 1.44,
          h: 0.56,
          rotationDeg: 0,
          opacity: 0.96,
          visible: true,
          locked: false,
          text: copy.subtitle,
          font: "legible",
          fontSizePt: Math.round(15.5 * scale),
          bold: true,
          uppercase: false,
          align: "center",
          color: "#fffbeb",
          strokeColor: "#090d16",
          strokeWidthPt: 1.4,
          letterSpacingEm: 0.01,
          lineHeight: 1.24,
          shadow: true,
        },
        {
          id: "front-art",
          name: "Gallery Theme Scene",
          kind: "image",
          role: "front-art",
          anchor: "front",
          x: tw * 0.13,
          y: th * 0.42,
          w: tw * 0.74,
          h: th * 0.38,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          src: "",
          motif: mainPalette.motif,
          motifPalette: mainPalette.motifColors,
          aiPrompt: artPrompt,
          mask: "rounded",
          cornerRadiusIn: 0.28,
          cropScale: 1,
          cropOffsetX: 0,
          cropOffsetY: 0,
          borderColor: "#fffbeb",
          borderWidthPt: 3.2,
          shadow: true,
          filters: { ...DEFAULT_FILTERS },
        },
        {
          id: "front-badge",
          name: "Bottom Ribbon Seal",
          kind: "badge",
          role: "front-badge",
          anchor: "front",
          x: tw * 0.14,
          y: th * 0.82,
          w: tw * 0.72,
          h: 0.5,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: `${copy.badgeText} · ${copy.badgeSubtext}`,
          style: "ribbon",
          font: "poster",
          fontSizePt: Math.round(13.5 * scale),
          fillColor: mainPalette.accent,
          borderColor: "#fffbeb",
          textColor: "#0f172a",
          shadow: true,
        },
        ...(copy.author
          ? [
              {
                id: "front-author",
                name: "Author Name",
                kind: "text" as const,
                role: "front-author" as const,
                anchor: "front" as const,
                x: 0.8,
                y: th - 0.84,
                w: tw - 1.6,
                h: 0.36,
                rotationDeg: 0,
                opacity: 0.95,
                visible: true,
                locked: false,
                text: copy.author,
                font: "serif" as const,
                fontSizePt: Math.round(14.5 * scale),
                bold: true,
                uppercase: true,
                align: "center" as const,
                color: "#ffffff",
                letterSpacingEm: 0.1,
                lineHeight: 1.1,
              },
            ]
          : []),
        ...buildSharedBackAndSpineLayers(ctx, copy, spec, mainPalette, true),
      ],
    },
    spec,
  );

  // =========================================================================
  // 4. 3D Sticker & Giant Puzzle Stack (Maximum Grid Proof)
  // =========================================================================
  const doc4: CoverDocument = autoFixCoverMargins(
    {
      version: 1,
      id: "cover-puzzle-showcase",
      presetId: "puzzle-showcase",
      presetName: "3D Sticker & Puzzle Stack",
      paperStock,
      includeCustomBarcode: false,
      background: {
        mode: "radial",
        primaryColor: showcasePalette.primary,
        secondaryColor: showcasePalette.secondary,
        accentColor: showcasePalette.accent,
        angleDeg: 135,
        pattern: "dots",
        patternOpacity: 0.12,
        vignetteStrength: 0.4,
        borderDecor: showcasePalette.borderDecor,
      },
      copy,
      layers: [
        {
          id: "front-kicker",
          name: "Top Pill",
          kind: "badge",
          role: "front-kicker",
          anchor: "front",
          x: tw * 0.12,
          y: 0.54,
          w: tw * 0.76,
          h: 0.42,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.kicker,
          style: "pill",
          font: "poster",
          fontSizePt: Math.round(12.5 * scale),
          fillColor: "#fffbeb",
          borderColor: showcasePalette.accent,
          textColor: "#0f172a",
          shadow: true,
        },
        ...buildTwoTierHeroTitle(
          copy,
          tw,
          th,
          scale,
          1.06,
          th * 0.24,
          stickerPreset,
          goldFoilPreset,
          { primaryFontPt: 52, accentFontPt: 38 },
        ),
        {
          id: "front-subtitle",
          name: "Subtitle",
          kind: "text",
          role: "front-subtitle",
          anchor: "front",
          x: 0.7,
          y: 1.06 + th * 0.24 + 0.04,
          w: tw - 1.4,
          h: 0.55,
          rotationDeg: 0,
          opacity: 0.96,
          visible: true,
          locked: false,
          text: copy.subtitle,
          font: "legible",
          fontSizePt: Math.round(15 * scale),
          bold: true,
          uppercase: false,
          align: "center",
          color: "#fef3c7",
          strokeColor: "#090d16",
          strokeWidthPt: 1.5,
          letterSpacingEm: 0,
          lineHeight: 1.22,
          shadow: true,
        },
        {
          id: "front-center-puzzle",
          name: "Hero 3D Puzzle Stack",
          kind: "puzzle-card",
          anchor: "front",
          x: tw * 0.16,
          y: th * 0.42,
          w: tw * 0.68,
          h: th * 0.42,
          rotationDeg: -1.5,
          opacity: 1,
          visible: true,
          locked: false,
          puzzleIndex: 0,
          caption: copy.badgeSubtext,
          cardBgColor: "#ffffff",
          accentColor: showcasePalette.primary,
          inkColor: "#0f172a",
          showWordList: true,
          shadow: true,
          stacked3d: true,
        },
        {
          id: "front-badge",
          name: "Corner Seal",
          kind: "badge",
          role: "front-badge",
          anchor: "front",
          x: tw - (tw >= 8 ? 2.28 : 1.82),
          y: th * 0.37,
          w: tw >= 8 ? 1.72 : 1.36,
          h: tw >= 8 ? 1.72 : 1.36,
          rotationDeg: 8,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.badgeText,
          subtext: es ? "CALIDAD KDP" : "PRINT READY",
          style: "seal",
          font: "poster",
          fontSizePt: Math.round(13 * scale),
          fillColor: showcasePalette.accent,
          borderColor: "#ffffff",
          textColor: "#0f172a",
          shadow: true,
        },
        ...(copy.author
          ? [
              {
                id: "front-author",
                name: "Author Name",
                kind: "text" as const,
                role: "front-author" as const,
                anchor: "front" as const,
                x: 0.8,
                y: th - 0.86,
                w: tw - 1.6,
                h: 0.38,
                rotationDeg: 0,
                opacity: 0.95,
                visible: true,
                locked: false,
                text: copy.author,
                font: "poster" as const,
                fontSizePt: Math.round(15 * scale),
                bold: true,
                uppercase: true,
                align: "center" as const,
                color: "#ffffff",
                letterSpacingEm: 0.08,
                lineHeight: 1.1,
              },
            ]
          : []),
        ...buildSharedBackAndSpineLayers(ctx, copy, spec, showcasePalette, true),
      ],
    },
    spec,
  );

  // =========================================================================
  // 5. Warm Vintage Bookstore Press (Heavy Slab + Medallion Emblem)
  // =========================================================================
  const vintageInk = mainPalette.lightText ? mainPalette.primary : "#7c2d12";
  const customVintagePreset: TitleEffectPreset = {
    ...vintageSlabPreset,
    color: vintageInk,
    gradientEndColor: "#1c1917",
    outerStrokeColor: mainPalette.accent,
  };
  const doc5: CoverDocument = autoFixCoverMargins(
    {
      version: 1,
      id: "cover-vector-editorial",
      presetId: "vector-editorial",
      presetName: "Warm Vintage Bookstore Press",
      paperStock,
      includeCustomBarcode: false,
      background: {
        mode: "linear",
        primaryColor: editorialPalette.primary,
        secondaryColor: editorialPalette.secondary,
        accentColor: vintageInk,
        angleDeg: 160,
        pattern: "linen",
        patternOpacity: 0.1,
        vignetteStrength: 0.18,
        borderDecor: "gold-filigree",
        spineColor: vintageInk,
      },
      copy,
      layers: [
        {
          id: "front-frame",
          name: "Artisanal Press Frame",
          kind: "shape",
          role: "front-frame",
          anchor: "front",
          x: 0.38,
          y: 0.38,
          w: tw - 0.76,
          h: th - 0.76,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          shape: "double-frame",
          fillColor: "#ffffff",
          fillOpacity: 0.68,
          strokeColor: vintageInk,
          strokeWidthPt: 2.2,
          cornerRadiusIn: 0.14,
          allowBleed: true,
        },
        {
          id: "front-kicker",
          name: "Top Press Kicker",
          kind: "text",
          role: "front-kicker",
          anchor: "front",
          x: 0.85,
          y: 0.72,
          w: tw - 1.7,
          h: 0.36,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.kicker,
          font: "legible",
          fontSizePt: Math.round(12 * scale),
          bold: true,
          uppercase: true,
          align: "center",
          color: vintageInk,
          letterSpacingEm: 0.12,
          lineHeight: 1.1,
        },
        ...buildTwoTierHeroTitle(
          copy,
          tw,
          th,
          scale,
          1.16,
          th * 0.24,
          customVintagePreset,
          customVintagePreset,
          { primaryFontPt: 44, accentFontPt: 31, curvePrimary: 15 },
        ),
        {
          id: "front-subtitle",
          name: "Subtitle",
          kind: "text",
          role: "front-subtitle",
          anchor: "front",
          x: 0.82,
          y: 1.16 + th * 0.24 + 0.04,
          w: tw - 1.64,
          h: 0.56,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.subtitle,
          font: "serif",
          fontSizePt: Math.round(15.5 * scale),
          bold: true,
          uppercase: false,
          align: "center",
          color: "#334155",
          letterSpacingEm: 0,
          lineHeight: 1.26,
        },
        {
          id: "front-art",
          name: "Medallion Artwork",
          kind: "image",
          role: "front-art",
          anchor: "front",
          x: (tw - th * 0.34) / 2,
          y: th * 0.44,
          w: th * 0.34,
          h: th * 0.34,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          src: "",
          motif: mainPalette.motif,
          motifPalette: mainPalette.motifColors,
          aiPrompt: artPrompt,
          mask: "circle",
          cornerRadiusIn: 1,
          cropScale: 1,
          cropOffsetX: 0,
          cropOffsetY: 0,
          borderColor: vintageInk,
          borderWidthPt: 3.5,
          shadow: true,
          filters: { ...DEFAULT_FILTERS },
        },
        {
          id: "front-badge",
          name: "Edition Ribbon",
          kind: "badge",
          role: "front-badge",
          anchor: "front",
          x: tw * 0.16,
          y: th * 0.81,
          w: tw * 0.68,
          h: 0.5,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: `${copy.badgeText} · ${copy.badgeSubtext}`,
          style: "ribbon",
          font: "poster",
          fontSizePt: Math.round(13.5 * scale),
          fillColor: vintageInk,
          borderColor: mainPalette.accent,
          textColor: "#ffffff",
          shadow: true,
        },
        ...(copy.author
          ? [
              {
                id: "front-author",
                name: "Author Name",
                kind: "text" as const,
                role: "front-author" as const,
                anchor: "front" as const,
                x: 0.85,
                y: th - 0.88,
                w: tw - 1.7,
                h: 0.38,
                rotationDeg: 0,
                opacity: 1,
                visible: true,
                locked: false,
                text: copy.author,
                font: "serif" as const,
                fontSizePt: Math.round(14.5 * scale),
                bold: true,
                uppercase: true,
                align: "center" as const,
                color: vintageInk,
                letterSpacingEm: 0.1,
                lineHeight: 1.1,
              },
            ]
          : []),
        ...buildSharedBackAndSpineLayers(ctx, copy, spec, editorialPalette, false),
      ],
    },
    spec,
  );

  // =========================================================================
  // 6. Electric Brain-Game Pro (High-Contrast Studio Glow)
  // =========================================================================
  const doc6: CoverDocument = autoFixCoverMargins(
    {
      version: 1,
      id: "cover-brain-game",
      presetId: "brain-game-pro",
      presetName: "Electric Brain-Game Studio",
      paperStock,
      includeCustomBarcode: false,
      background: {
        mode: "radial",
        primaryColor: "#0f172a",
        secondaryColor: "#020617",
        accentColor: "#38bdf8",
        angleDeg: 145,
        pattern: "geometric",
        patternOpacity: 0.11,
        vignetteStrength: 0.45,
        borderDecor: "brain-grid",
      },
      copy,
      layers: [
        {
          id: "front-kicker",
          name: "Top Studio Badge",
          kind: "badge",
          role: "front-kicker",
          anchor: "front",
          x: tw * 0.12,
          y: 0.54,
          w: tw * 0.76,
          h: 0.42,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.kicker,
          style: "outline-pill",
          font: "poster",
          fontSizePt: Math.round(12.5 * scale),
          fillColor: "#0b1120",
          borderColor: "#38bdf8",
          textColor: "#7dd3fc",
          shadow: true,
        },
        ...buildTwoTierHeroTitle(
          copy,
          tw,
          th,
          scale,
          1.08,
          th * 0.24,
          neonGlowPreset,
          goldFoilPreset,
          { primaryFontPt: 54, accentFontPt: 38 },
        ),
        {
          id: "front-subtitle",
          name: "Subtitle",
          kind: "text",
          role: "front-subtitle",
          anchor: "front",
          x: 0.7,
          y: 1.08 + th * 0.24 + 0.04,
          w: tw - 1.4,
          h: 0.56,
          rotationDeg: 0,
          opacity: 0.96,
          visible: true,
          locked: false,
          text: copy.subtitle,
          font: "legible",
          fontSizePt: Math.round(15 * scale),
          bold: true,
          uppercase: false,
          align: "center",
          color: "#e2e8f0",
          letterSpacingEm: 0.01,
          lineHeight: 1.24,
        },
        {
          id: "front-art",
          name: "Theme Medallion",
          kind: "image",
          role: "front-art",
          anchor: "front",
          x: 0.5,
          y: th * 0.46,
          w: tw * 0.44,
          h: th * 0.35,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          src: "",
          motif: mainPalette.motif,
          motifPalette: mainPalette.motifColors,
          aiPrompt: artPrompt,
          mask: "rounded",
          cornerRadiusIn: 0.22,
          cropScale: 1,
          cropOffsetX: 0,
          cropOffsetY: 0,
          borderColor: "#38bdf8",
          borderWidthPt: 2.8,
          shadow: true,
          filters: { ...DEFAULT_FILTERS },
        },
        {
          id: "front-mini-puzzle",
          name: "3D Puzzle Preview",
          kind: "puzzle-card",
          anchor: "front",
          x: tw * 0.48,
          y: th * 0.46,
          w: tw * 0.44,
          h: th * 0.35,
          rotationDeg: 2.5,
          opacity: 1,
          visible: true,
          locked: false,
          puzzleIndex: 0,
          caption: es ? "¡MUESTRA REAL!" : "REAL PUZZLE!",
          cardBgColor: "#ffffff",
          accentColor: "#0284c7",
          inkColor: "#0f172a",
          showWordList: true,
          shadow: true,
          stacked3d: true,
        },
        {
          id: "front-badge",
          name: "Bottom Studio Pill",
          kind: "badge",
          role: "front-badge",
          anchor: "front",
          x: tw * 0.14,
          y: th * 0.84,
          w: tw * 0.72,
          h: 0.48,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: `${copy.badgeText} · ${copy.badgeSubtext}`,
          style: "pill",
          font: "poster",
          fontSizePt: Math.round(13.5 * scale),
          fillColor: "#fbbf24",
          borderColor: "#ffffff",
          textColor: "#0f172a",
          shadow: true,
        },
        ...(copy.author
          ? [
              {
                id: "front-author",
                name: "Author Name",
                kind: "text" as const,
                role: "front-author" as const,
                anchor: "front" as const,
                x: 0.8,
                y: th - 0.78,
                w: tw - 1.6,
                h: 0.34,
                rotationDeg: 0,
                opacity: 0.94,
                visible: true,
                locked: false,
                text: copy.author,
                font: "sans" as const,
                fontSizePt: Math.round(13.5 * scale),
                bold: true,
                uppercase: true,
                align: "center" as const,
                color: "#7dd3fc",
                letterSpacingEm: 0.1,
                lineHeight: 1.1,
              },
            ]
          : []),
        ...buildSharedBackAndSpineLayers(ctx, copy, spec, luxuryNavy, true),
      ],
    },
    spec,
  );

  // =========================================================================
  // 7. 3D Crossword & Word Tiles Club (Puzzle Vector Graphic Hero)
  // =========================================================================
  const puzzleVectorKind =
    ctx.tool === "sudoku"
      ? ("sudoku-grid" as const)
      : ctx.tool === "crossword"
        ? ("crossword-grid" as const)
        : ctx.tool === "mystery"
          ? ("magnifier-clue" as const)
          : ("crossword-tiles" as const);
  const puzzleTileWords =
    deriveContextualPropLabel(puzzleVectorKind, ctx.lang, docPropCtx, ctx) ||
    (es ? "LETRAS · SOPA" : "PUZZLE · WORDS");

  const doc7: CoverDocument = autoFixCoverMargins(
    {
      version: 1,
      id: "cover-crossword-tiles",
      presetId: "crossword-tiles-club",
      presetName: "3D Crossword & Tile Club",
      paperStock,
      includeCustomBarcode: false,
      background: {
        mode: "radial",
        primaryColor: mainPalette.primary,
        secondaryColor: mainPalette.secondary,
        accentColor: mainPalette.accent,
        angleDeg: 140,
        pattern: "geometric",
        patternOpacity: 0.1,
        vignetteStrength: 0.44,
        borderDecor: "gold-filigree",
      },
      copy,
      layers: [
        {
          id: "front-deco-frame",
          name: "Art-Deco Frame",
          kind: "shape",
          role: "front-frame",
          anchor: "front",
          x: 0.36,
          y: 0.36,
          w: tw - 0.72,
          h: th - 0.72,
          rotationDeg: 0,
          opacity: 0.8,
          visible: true,
          locked: false,
          shape: "deco-frame",
          fillColor: "#ffffff",
          fillOpacity: 0,
          strokeColor: mainPalette.accent,
          strokeWidthPt: 2,
          cornerRadiusIn: 0.12,
          allowBleed: true,
        },
        {
          id: "front-kicker",
          name: "Top Ribbon",
          kind: "badge",
          role: "front-kicker",
          anchor: "front",
          x: tw * 0.14,
          y: 0.56,
          w: tw * 0.72,
          h: 0.42,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.kicker,
          style: "ribbon",
          font: "poster",
          fontSizePt: Math.round(12.5 * scale),
          fillColor: mainPalette.accent,
          borderColor: "#fffbeb",
          textColor: "#0f172a",
          shadow: true,
        },
        ...buildTwoTierHeroTitle(
          copy,
          tw,
          th,
          scale,
          1.08,
          th * 0.24,
          goldFoilPreset,
          stickerPreset,
          { primaryFontPt: 52, accentFontPt: 38 },
        ),
        {
          id: "front-subtitle",
          name: "Subtitle",
          kind: "text",
          role: "front-subtitle",
          anchor: "front",
          x: 0.7,
          y: 1.08 + th * 0.24 + 0.04,
          w: tw - 1.4,
          h: 0.54,
          rotationDeg: 0,
          opacity: 0.96,
          visible: true,
          locked: false,
          text: copy.subtitle,
          font: "legible",
          fontSizePt: Math.round(15 * scale),
          bold: true,
          uppercase: false,
          align: "center",
          color: "#fef3c7",
          strokeColor: "#090d16",
          strokeWidthPt: 1.5,
          letterSpacingEm: 0.01,
          lineHeight: 1.22,
          shadow: true,
        },
        {
          id: "front-puzzle-vector",
          name: "3D Puzzle Tiles Graphic",
          kind: "shape",
          anchor: "front",
          x: tw * 0.16,
          y: th * 0.42,
          w: tw * 0.68,
          h: th * 0.37,
          rotationDeg: -2,
          opacity: 1,
          visible: true,
          locked: false,
          shape: puzzleVectorKind,
          fillColor: "#fffbeb",
          secondaryColor: "#0f172a",
          strokeColor: mainPalette.accent,
          fillOpacity: 1,
          strokeWidthPt: 2.5,
          cornerRadiusIn: 0.16,
          labelText: puzzleTileWords,
          shadow: true,
        },
        {
          id: "front-badge",
          name: "Bottom Edition Pill",
          kind: "badge",
          role: "front-badge",
          anchor: "front",
          x: tw * 0.14,
          y: th * 0.82,
          w: tw * 0.72,
          h: 0.5,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: `${copy.badgeText} · ${copy.badgeSubtext}`,
          style: "pill",
          font: "poster",
          fontSizePt: Math.round(13.5 * scale),
          fillColor: mainPalette.accent,
          borderColor: "#ffffff",
          textColor: "#0f172a",
          shadow: true,
        },
        ...(copy.author
          ? [
              {
                id: "front-author",
                name: "Author Name",
                kind: "text" as const,
                role: "front-author" as const,
                anchor: "front" as const,
                x: 0.8,
                y: th - 0.84,
                w: tw - 1.6,
                h: 0.36,
                rotationDeg: 0,
                opacity: 0.95,
                visible: true,
                locked: false,
                text: copy.author,
                font: "serif" as const,
                fontSizePt: Math.round(14.5 * scale),
                bold: true,
                uppercase: true,
                align: "center" as const,
                color: "#fffbeb",
                letterSpacingEm: 0.1,
                lineHeight: 1.1,
              },
            ]
          : []),
        ...buildSharedBackAndSpineLayers(ctx, copy, spec, mainPalette, true),
      ],
    },
    spec,
  );

  // =========================================================================
  // 8. Bookstore Diagonal Belly-Band Edition (Art Top + Diagonal Sash + Grid)
  // =========================================================================
  const doc8: CoverDocument = autoFixCoverMargins(
    {
      version: 1,
      id: "cover-belly-band",
      presetId: "belly-band-pro",
      presetName: "Bookstore Diagonal Sash",
      paperStock,
      includeCustomBarcode: false,
      background: {
        mode: "linear",
        primaryColor: mainPalette.primary,
        secondaryColor: mainPalette.secondary,
        accentColor: mainPalette.accent,
        angleDeg: 165,
        pattern: "sunburst",
        patternOpacity: 0.1,
        vignetteStrength: 0.4,
        borderDecor: mainPalette.borderDecor,
      },
      copy,
      layers: [
        {
          id: "front-art",
          name: "Top Theme Artwork",
          kind: "image",
          role: "front-art",
          anchor: "front",
          x: 0.46,
          y: 0.5,
          w: tw - 0.92,
          h: th * 0.32,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          src: "",
          motif: mainPalette.motif,
          motifPalette: mainPalette.motifColors,
          aiPrompt: artPrompt,
          mask: "rounded",
          cornerRadiusIn: 0.24,
          cropScale: 1,
          cropOffsetX: 0,
          cropOffsetY: 0,
          borderColor: mainPalette.accent,
          borderWidthPt: 3,
          shadow: true,
          filters: { ...DEFAULT_FILTERS },
        },
        {
          id: "front-kicker",
          name: "Top Floating Pill",
          kind: "badge",
          role: "front-kicker",
          anchor: "front",
          x: tw * 0.16,
          y: 0.68,
          w: tw * 0.68,
          h: 0.4,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.kicker,
          style: "pill",
          font: "poster",
          fontSizePt: Math.round(11.5 * scale),
          fillColor: "#090d16",
          borderColor: mainPalette.accent,
          textColor: "#fef3c7",
          shadow: true,
        },
        {
          id: "front-sash-band",
          name: "Diagonal Title Band",
          kind: "shape",
          anchor: "front",
          x: 0.36,
          y: th * 0.34,
          w: tw - 0.72,
          h: th * 0.28,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          shape: "diagonal-band",
          fillColor: "#090d16",
          secondaryColor: mainPalette.secondary,
          fillMode: "linear",
          fillOpacity: 0.92,
          strokeColor: mainPalette.accent,
          strokeWidthPt: 3,
          cornerRadiusIn: 0.1,
          shadow: true,
          allowBleed: true,
        },
        ...buildTwoTierHeroTitle(
          copy,
          tw,
          th,
          scale,
          th * 0.365,
          th * 0.21,
          mainTitlePreset,
          goldFoilPreset,
          { primaryFontPt: 48, accentFontPt: 34 },
        ),
        {
          id: "front-subtitle",
          name: "Subtitle",
          kind: "text",
          role: "front-subtitle",
          anchor: "front",
          x: 0.7,
          y: th * 0.625,
          w: tw - 1.4,
          h: 0.5,
          rotationDeg: 0,
          opacity: 0.96,
          visible: true,
          locked: false,
          text: copy.subtitle,
          font: "legible",
          fontSizePt: Math.round(14.5 * scale),
          bold: true,
          uppercase: false,
          align: "center",
          color: "#fffbeb",
          strokeColor: "#090d16",
          strokeWidthPt: 1.4,
          letterSpacingEm: 0.01,
          lineHeight: 1.2,
          shadow: true,
        },
        {
          id: "front-mini-puzzle",
          name: "Bottom Puzzle Stack",
          kind: "puzzle-card",
          anchor: "front",
          x: tw * 0.18,
          y: th * 0.68,
          w: tw * 0.48,
          h: th * 0.24,
          rotationDeg: -2,
          opacity: 1,
          visible: true,
          locked: false,
          puzzleIndex: 0,
          caption: es ? "¡VISTA INTERIOR!" : "LOOK INSIDE!",
          cardBgColor: "#ffffff",
          accentColor: mainPalette.primary,
          inkColor: "#0f172a",
          showWordList: false,
          shadow: true,
          stacked3d: true,
        },
        {
          id: "front-badge",
          name: "Gold Starburst Seal",
          kind: "badge",
          role: "front-badge",
          anchor: "front",
          x: tw - (tw >= 8 ? 2.45 : 1.9),
          y: th * 0.7,
          w: tw >= 8 ? 1.72 : 1.34,
          h: tw >= 8 ? 1.72 : 1.34,
          rotationDeg: 6,
          opacity: 1,
          visible: true,
          locked: false,
          text: copy.badgeText,
          subtext: copy.badgeSubtext,
          style: "starburst",
          font: "poster",
          fontSizePt: Math.round(12.5 * scale),
          fillColor: mainPalette.accent,
          borderColor: "#ffffff",
          textColor: "#0f172a",
          shadow: true,
        },
        ...(copy.author
          ? [
              {
                id: "front-author",
                name: "Author Name",
                kind: "text" as const,
                role: "front-author" as const,
                anchor: "front" as const,
                x: 0.8,
                y: th - 0.78,
                w: tw - 1.6,
                h: 0.34,
                rotationDeg: 0,
                opacity: 0.95,
                visible: true,
                locked: false,
                text: copy.author,
                font: "serif" as const,
                fontSizePt: Math.round(14 * scale),
                bold: true,
                uppercase: true,
                align: "center" as const,
                color: "#fffbeb",
                letterSpacingEm: 0.1,
                lineHeight: 1.1,
              },
            ]
          : []),
        ...buildSharedBackAndSpineLayers(ctx, copy, spec, mainPalette, true),
      ],
    },
    spec,
  );

  return [
    {
      id: docAmazonPower.id,
      name: "Power Number & Open Book",
      tagline: "Exact #1 Amazon KDP layout: hanging 2027 flag, giant condensed title, and open 2-page puzzle book + pencils.",
      badge: "#1 Amazon Hit",
      category: "retail-bold",
      doc: docAmazonPower,
    },
    {
      id: docAmazonGrid.id,
      name: "Letter-Grid Wallpaper Plaque",
      tagline: "Full-bleed word-search letter wallpaper with circled words, dark signboard plaque, and gold-foil 2027 title.",
      badge: "Grid Bestseller",
      category: "puzzle-showcase",
      doc: docAmazonGrid,
    },
    {
      id: docAmazonCozy.id,
      name: "Cozy Script & Signboard",
      tagline: "Flowing brush script header over an ornate cream plaque, hanging puzzle-count flag, and cozy theme scene.",
      badge: "Cozy Bestseller",
      category: "ai-illustrated",
      doc: docAmazonCozy,
    },
    {
      id: docAmazonCrossword.id,
      name: "Triple Crossword & #2 Pencil",
      tagline: "#1 Crossword winner: 2027 crimson flag, hollow/gold title stack, 3 fanned newspaper crosswords, and yellow #2 pencil.",
      badge: "#1 Crossword",
      category: "puzzle-showcase",
      doc: docAmazonCrossword,
    },
    {
      id: docAmazonCrime.id,
      name: "Crime Files Noir Dossier",
      tagline: "Murder-mystery kraft dossier with bold ink/crimson title, red hand-circled clue grid, and hanging evidence tag.",
      badge: "Mystery #1",
      category: "vintage-press",
      doc: docAmazonCrime,
    },
    {
      id: docAmazonMinimal.id,
      name: "Editorial Half-Grid Minimal",
      tagline: "NYT & GoodDay style crisp white upper masthead paired with a bold colorful architectural puzzle grid below.",
      badge: "NYT Style",
      category: "vector-editorial",
      doc: docAmazonMinimal,
    },
    {
      id: doc1.id,
      name: "3D Bestseller Pop",
      tagline: "Stacked 3D extruded sticker title, lush theme foliage/border, art window + 3D fanned interior pages.",
      badge: "#1 Amazon Style",
      category: "retail-bold",
      doc: doc1,
    },
    {
      id: doc2.id,
      name: "Gold Foil Luxury Crest",
      tagline: "Arched metallic gold-foil 3D typography, ornate Art-Deco filigree corners, and collector's crest.",
      badge: "Gold Foil",
      category: "luxury-foil",
      doc: doc2,
    },
    {
      id: doc7.id,
      name: "3D Crossword & Word Tiles",
      tagline: "3D bevelled intersecting letter tiles / puzzle emblem with gold-foil title & Art-Deco frame.",
      badge: "3D Puzzle Art",
      category: "puzzle-showcase",
      doc: doc7,
    },
    {
      id: doc8.id,
      name: "Bookstore Diagonal Sash",
      tagline: "Top theme illustration + dramatic angled title sash + live interior puzzle stack below.",
      badge: "Bookstore Pro",
      category: "retail-bold",
      doc: doc8,
    },
    {
      id: doc3.id,
      name: "Lush Illustrated Gallery",
      tagline: "Bookstore luxe serif with warm ambient glow and wide illustrated scene (supports 1-click AI art).",
      badge: "Illustrated",
      category: "ai-illustrated",
      doc: doc3,
    },
    {
      id: doc4.id,
      name: "3D Sticker & Puzzle Stack",
      tagline: "Chunky die-cut sticker title + oversized 3D fanned puzzle sheets with magnifying glass.",
      badge: "High Conversion",
      category: "puzzle-showcase",
      doc: doc4,
    },
    {
      id: doc5.id,
      name: "Warm Vintage Press",
      tagline: "Artisanal cream linen paper, arched heavy vintage slab typography, and circular emblem.",
      badge: "Senior Favorite",
      category: "vintage-press",
      doc: doc5,
    },
    {
      id: doc6.id,
      name: "Electric Brain-Game Pro",
      tagline: "Dark studio backdrop, luminous neon-gold 3D title glow, and high-contrast thumbnail punch.",
      badge: "Modern Bold",
      category: "vector-editorial",
      doc: doc6,
    },
  ];
}

/** Sync edits made in Question 2 (CoverCopyFields) into an existing CoverDocument without losing layout/styling. */
export function applyCopyToCoverDocument(
  doc: CoverDocument,
  copy: CoverCopyFields,
  spec: KdpCoverSpec,
): CoverDocument {
  const hasAccentLayer = doc.layers.some((l) => l.role === "front-title-accent");
  const split = splitHeroTitle(copy.title);

  const nextLayers = doc.layers.map((layer): CoverLayer => {
    if (layer.role === "front-kicker") {
      if (layer.kind === "text") return { ...layer, text: copy.kicker, visible: copy.kicker.trim().length > 0 };
      if (layer.kind === "badge") return { ...layer, text: copy.kicker, visible: copy.kicker.trim().length > 0 };
    }
    if (layer.role === "front-title" && layer.kind === "text") {
      return {
        ...layer,
        text: hasAccentLayer ? split.primary || copy.title : copy.title,
      };
    }
    if (layer.role === "front-title-accent" && layer.kind === "text") {
      return {
        ...layer,
        text: split.accent,
        visible: split.accent.trim().length > 0,
      };
    }
    if (layer.role === "front-subtitle" && layer.kind === "text") {
      return { ...layer, text: copy.subtitle, visible: copy.subtitle.trim().length > 0 };
    }
    if (layer.role === "front-author" && layer.kind === "text") {
      return { ...layer, text: copy.author, visible: copy.author.trim().length > 0 };
    }
    if (layer.role === "front-badge" && layer.kind === "badge") {
      const combined = layer.style === "pill" || layer.style === "ribbon";
      return {
        ...layer,
        text: combined && copy.badgeSubtext ? `${copy.badgeText} · ${copy.badgeSubtext}` : copy.badgeText,
        subtext: combined ? undefined : copy.badgeSubtext,
        visible: copy.badgeText.trim().length > 0,
      };
    }
    if (layer.role === "spine-title" && layer.kind === "text") {
      return {
        ...layer,
        text: copy.author ? `${copy.spineTitle || copy.title}  ·  ${copy.author}` : copy.spineTitle || copy.title,
        visible: spec.spineAllowed && (copy.spineTitle || copy.title).trim().length > 0,
      };
    }
    if (layer.role === "back-headline" && layer.kind === "text") {
      return { ...layer, text: copy.backHeadline };
    }
    if (layer.role === "back-body" && layer.kind === "text") {
      return { ...layer, text: copy.backBlurb };
    }
    if (layer.role === "back-bullets" && layer.kind === "text") {
      return {
        ...layer,
        text: copy.backBullets
          .map((b) => b.trim())
          .filter(Boolean)
          .map((b) => (b.startsWith("✓") || b.startsWith("•") ? b : `✓  ${b}`))
          .join("\n"),
      };
    }
    return layer;
  });

  // If author wasn't present initially and user added one, add front-author cleanly
  const hasAuthorLayer = nextLayers.some((l) => l.role === "front-author");
  if (!hasAuthorLayer && copy.author.trim()) {
    nextLayers.push({
      id: "front-author",
      name: "Author Name",
      kind: "text",
      role: "front-author",
      anchor: "front",
      x: 0.8,
      y: spec.trimHeight - 0.86,
      w: spec.trimWidth - 1.6,
      h: 0.38,
      rotationDeg: 0,
      opacity: 0.95,
      visible: true,
      locked: false,
      text: copy.author.trim(),
      font: "serif",
      fontSizePt: spec.trimWidth >= 8 ? 15 : 12,
      bold: true,
      uppercase: true,
      align: "center",
      color: doc.presetId === "vector-editorial" ? "#1e293b" : "#ffffff",
      letterSpacingEm: 0.08,
      lineHeight: 1.1,
    });
  }

  return autoFixCoverMargins({ ...doc, copy, layers: nextLayers }, spec);
}
