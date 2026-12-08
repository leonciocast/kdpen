import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GET as getStockImage } from "../src/app/api/cover/stock-image/route";
import { GET as getStockPhotos } from "../src/app/api/cover/stock-photos/route";
import CoverStep from "../src/components/cover/CoverStep";
import { buildVectorCoverPdf, exportKdpCoverFiles } from "../src/lib/cover/exportPdf";
import {
  autoFixCoverMargins,
  layerSpreadRect,
  makeKdpCoverSpec,
  measureTextInkSpreadBounds,
  reorderLayersFromVisualDrop,
  validateCoverPreflight,
} from "../src/lib/cover/kdpCover";
import {
  createSingleCanvasGradient,
  fillRegionWithUniversalGradient,
  gradientStopsToCssBar,
  hasTransparentGradientStop,
  hexToRgba,
  resolveGradientStops,
  sampleGradientStopAt,
} from "../src/lib/cover/gradients";
import {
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
  extractActiveCoverKeywords,
  isVectorFigureShape,
  resolveMeaningfulBookThemes,
  splitCompositeShapeLayer,
} from "../src/lib/cover/puzzleProps";
import { defaultPuzzlePropColors, isPuzzleVectorShape } from "../src/lib/cover/renderCanvas";
import {
  BUNDLED_HD_COVER_PHOTOS,
  STOCK_PHOTO_QUICK_CHIPS,
  STUDIO_HD_PROPS,
  hdPhotoForMotif,
  instantBundledPhotosForQuery,
} from "../src/lib/cover/studioImages";
import {
  applyCopyToCoverDocument,
  buildDefaultCoverCopy,
  buildRetailTitleSuggestions,
  buildSamplePuzzleSnapshots,
  generateCoverSuggestions,
  splitHeroTitle,
} from "../src/lib/cover/suggestions";
import { DEFAULT_FRONT_MATTER } from "../src/lib/print/frontMatter";
import { nodeFonts } from "../src/lib/print/nodeFonts";
import { templateDesign } from "../src/lib/design/templates";
import {
  isLinePresetShape,
  renormalizeCustomLayerBounds,
  shapeToEditablePoints,
  simplifyFreehandPoints,
  spreadPointsToNormalizedLayer,
} from "../src/lib/cover/vectorPaths";
import type { CoverBookContext, CoverDocument } from "../src/lib/cover/types";

function sampleDoc(overrides: Partial<CoverDocument> = {}): CoverDocument {
  return {
    version: 1,
    id: "doc-1",
    presetId: "editorial",
    presetName: "Editorial",
    paperStock: "bw-white",
    includeCustomBarcode: false,
    background: {
      mode: "linear",
      primaryColor: "#1e3a8a",
      secondaryColor: "#0f172a",
      accentColor: "#f59e0b",
      angleDeg: 135,
      pattern: "none",
      patternOpacity: 0.12,
    },
    copy: {
      kicker: "LARGE PRINT PUZZLE BOOK",
      title: "Word Search Puzzle Book",
      subtitle: "50 Relaxing Puzzles with Solutions",
      author: "Leoncio Castillo",
      badgeText: "50 PUZZLES",
      badgeSubtext: "SOLUTIONS INCLUDED",
      spineTitle: "Word Search Puzzle Book",
      backHeadline: "Relax, unwind, and sharpen your mind",
      backBlurb: "Thoughtfully crafted large-print word search puzzles.",
      backBullets: ["50 themed puzzles", "Easy-on-the-eyes large print", "Complete solutions at the back"],
    },
    layers: [
      {
        id: "front-title",
        name: "Front Title",
        kind: "text",
        role: "front-title",
        anchor: "front",
        x: 0.5,
        y: 1.0,
        w: 7.5,
        h: 1.8,
        rotationDeg: 0,
        opacity: 1,
        visible: true,
        locked: false,
        text: "WORD SEARCH PUZZLE BOOK",
        font: "display",
        fontSizePt: 42,
        bold: true,
        uppercase: true,
        align: "center",
        color: "#ffffff",
        letterSpacingEm: 0.02,
        lineHeight: 1.1,
      },
    ],
    ...overrides,
  };
}

describe("KDP Paperback Cover Spec & Preflight Engine", () => {
  it("computes exact KDP wraparound dimensions for an 8.5x11 74-page white-paper book and locks spine text off", () => {
    const spec = makeKdpCoverSpec("8.5x11", 74, "bw-white");
    expect(spec.pageCount).toBe(74);
    expect(spec.spineWidth).toBeCloseTo(74 * 0.002252, 6); // 0.166648"
    expect(spec.fullWidth).toBeCloseTo(17 + 74 * 0.002252 + 0.25, 5); // 17.416648"
    expect(spec.fullHeight).toBeCloseTo(11.25, 6);
    expect(spec.spineAllowed).toBe(false);
    expect(spec.pixelWidth).toBe(Math.round(spec.fullWidth * 300)); // 5225 px
    expect(spec.pixelHeight).toBe(3375);

    // Barcode sits on lower-right Back Cover: 0.25" left of spine fold and 0.25" above bottom trim
    expect(spec.barcodeBox.w).toBe(2.0);
    expect(spec.barcodeBox.h).toBe(1.2);
    expect(spec.barcodeBox.x).toBeCloseTo(spec.spineBox.x - 0.25 - 2.0, 5);
    expect(spec.barcodeBox.y).toBeCloseTo(spec.bleed + spec.trimHeight - 0.25 - 1.2, 5);
  });

  it("matches KDP's 6x9 300-page cream-paper formula (13.00 x 9.25 in) and enables spine text at 80+ pages", () => {
    const spec300 = makeKdpCoverSpec("6x9", 300, "bw-cream");
    expect(spec300.spineWidth).toBeCloseTo(0.75, 6);
    expect(spec300.fullWidth).toBeCloseTo(13.0, 6);
    expect(spec300.fullHeight).toBeCloseTo(9.25, 6);
    expect(spec300.spineAllowed).toBe(true);
    expect(spec300.spineSafe.w).toBeCloseTo(0.75 - 0.125, 6);

    const spec78 = makeKdpCoverSpec("6x9", 78, "bw-white");
    expect(spec78.spineAllowed).toBe(false);
    const spec80 = makeKdpCoverSpec("6x9", 80, "bw-white");
    expect(spec80.spineAllowed).toBe(true);
  });

  it("keeps front-cover relative coordinates centered when spine widens from 74 to 240 pages", () => {
    const doc = sampleDoc();
    const spec74 = makeKdpCoverSpec("8.5x11", 74, "bw-white");
    const spec240 = makeKdpCoverSpec("8.5x11", 240, "bw-white");
    const r74 = layerSpreadRect(doc.layers[0], spec74);
    const r240 = layerSpreadRect(doc.layers[0], spec240);
    // Offset from frontTrim.x remains identical (0.5")
    expect(r74.x - spec74.frontTrim.x).toBeCloseTo(0.5, 6);
    expect(r240.x - spec240.frontTrim.x).toBeCloseTo(0.5, 6);
  });

  it("flags spine text under 80 pages, safe-zone overflows, barcode overlaps, and low-DPI images, and auto-fixes margins", () => {
    const spec = makeKdpCoverSpec("8.5x11", 74, "bw-white");
    const doc = sampleDoc({
      layers: [
        // Bleeding past front right edge
        {
          id: "bad-title",
          name: "Front Title",
          kind: "text",
          anchor: "front",
          x: 1.4,
          y: 0.05,
          w: 7.4,
          h: 1.5,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: "BIG PUZZLE BOOK",
          font: "display",
          fontSizePt: 38,
          bold: true,
          uppercase: true,
          align: "center",
          color: "#ffffff",
          letterSpacingEm: 0,
          lineHeight: 1.1,
        },
        // Forbidden spine text on 74-page book
        {
          id: "bad-spine",
          name: "Spine Title",
          kind: "text",
          anchor: "spine",
          x: 0,
          y: 0.5,
          w: spec.spineWidth,
          h: 8,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: "BIG PUZZLE BOOK",
          font: "sans",
          fontSizePt: 9,
          bold: true,
          uppercase: false,
          align: "center",
          color: "#ffffff",
          letterSpacingEm: 0,
          lineHeight: 1,
        },
        // Overlapping barcode box on lower-right back cover
        {
          id: "bad-back",
          name: "Back Puzzle Card",
          kind: "puzzle-card",
          anchor: "back",
          x: 5.8,
          y: 9.2,
          w: 2.4,
          h: 1.6,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          puzzleIndex: 0,
          caption: "Sample inside",
          cardBgColor: "#ffffff",
          accentColor: "#2563eb",
          inkColor: "#0f172a",
          showWordList: true,
          shadow: true,
        },
        // Low-DPI uploaded image (400px across 4 inches = 100 DPI)
        {
          id: "low-dpi-img",
          name: "Uploaded Photo",
          kind: "image",
          anchor: "front",
          x: 2.0,
          y: 4.0,
          w: 4.0,
          h: 4.0,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          src: "data:image/png;base64,AAAA",
          naturalWidth: 400,
          naturalHeight: 400,
          mask: "rounded",
          cornerRadiusIn: 0.2,
          cropScale: 1,
          cropOffsetX: 0,
          cropOffsetY: 0,
          filters: { brightness: 100, contrast: 100, saturation: 100, blurPx: 0 },
        },
      ],
    });

    const issues = validateCoverPreflight(doc, spec);
    const codes = issues.map((i) => i.code);
    expect(codes).toContain("spine-under-80");
    expect(codes).toContain("outside-safe-zone");
    expect(codes).toContain("barcode-overlap");
    expect(codes).toContain("low-dpi");

    const fixed = autoFixCoverMargins(doc, spec);
    const remainingErrors = validateCoverPreflight(fixed, spec).filter((i) => i.severity === "error");
    expect(remainingErrors).toEqual([]);
  });

  it("generates 14 zero-error KDP-compliant bestseller cover suggestions across all trims, page counts, tools, and languages", () => {
    const tools = ["word-search", "crossword", "sudoku", "mystery"] as const;
    const trims = ["6x9", "8.5x11", "8.27x11.69"] as const;
    for (const tool of tools) {
      for (const trim of trims) {
        for (const pages of [74, 140]) {
          const ctx: CoverBookContext = {
            tool,
            trim,
            volumePages: [pages],
            volumeIndex: 0,
            itemCount: 50,
            itemNoun: "puzzle",
            themes: pages === 74 ? ["Botanical Garden", "Spring Flowers"] : ["Rincón de otoño 1", "Tardes de café"],
            frontMatter: {
              ...DEFAULT_FRONT_MATTER,
              title: pages === 74 ? "Garden Word Search" : "Sopa de letras de otoño",
              subtitle: pages === 74 ? "50 Relaxing Puzzles" : "Pasatiempos en letra grande para relajarse",
              author: "Booktol Press",
            },
            interiorDesign: templateDesign("largeprint"),
            lang: pages === 74 ? "en" : "es",
            fileBase: "garden-book",
            samplePuzzles: [
              {
                kind: tool,
                title: "Garden 1",
                grid: [
                  ["R", "O", "S", "E"],
                  ["L", "I", "L", "Y"],
                  ["F", "E", "R", "N"],
                  ["I", "R", "I", "S"],
                ],
                wordsOrClues: ["ROSE", "LILY", "FERN", "IRIS"],
              },
            ],
          };
          const spec = makeKdpCoverSpec(trim, pages, "bw-white");
          const suggestions = generateCoverSuggestions(ctx, "bw-white");
          expect(suggestions).toHaveLength(14);
          for (const s of suggestions) {
            const errs = validateCoverPreflight(s.doc, spec).filter((i) => i.severity === "error");
            expect(errs, `${tool} ${trim} ${pages}p ${s.id}`).toEqual([]);
            const spineLayer = s.doc.layers.find((l) => l.role === "spine-title");
            expect(spineLayer?.visible).toBe(pages >= 80);
          }

          // Verify 2-tier hero title splitter & copy sync
          const updatedCopy = { ...buildDefaultCoverCopy(ctx), title: "Sopa de letras de otoño", author: "L. Castillo" };
          expect(splitHeroTitle("Sopa de letras de otoño")).toEqual({
            primary: "Sopa de letras",
            accent: "de otoño",
          });
          const synced = applyCopyToCoverDocument(suggestions[0].doc, updatedCopy, spec);
          const titleLayer = synced.layers.find((l) => l.role === "front-title");
          const accentLayer = synced.layers.find((l) => l.role === "front-title-accent");
          expect(titleLayer && titleLayer.kind === "text" ? titleLayer.text : "").toBe("Sopa de letras");
          expect(accentLayer && accentLayer.kind === "text" ? accentLayer.text : "").toBe("de otoño");
          expect(accentLayer?.visible).toBe(true);

          const ideas = buildRetailTitleSuggestions(ctx);
          expect(ideas).toHaveLength(4);
        }
      }
    }
  });

  it("exports exact-dimension KDP wraparound PDFs with embedded fonts and renders the 5-question CoverStep one question at a time", async () => {
    const fonts = nodeFonts();
    const board = Array.from({ length: 9 }, (_, r) =>
      Array.from({ length: 9 }, (__, c) => ((r + c) % 3 === 0 ? ((r * 3 + c) % 9) + 1 : 0)),
    );
    const solution = Array.from({ length: 9 }, () => [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const snapshots = buildSamplePuzzleSnapshots({
      tool: "sudoku",
      items: [{ board, solution, difficulty: "easy" }],
    });
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0].grid).toHaveLength(9);

    const ctx: CoverBookContext = {
      tool: "word-search",
      trim: "8.5x11",
      volumePages: [74],
      volumeIndex: 0,
      itemCount: 50,
      itemNoun: "puzzle",
      themes: ["Relaxing Nature"],
      frontMatter: { ...DEFAULT_FRONT_MATTER, title: "Word Search Book", subtitle: "50 Large Print Puzzles", author: "Leoncio Castillo" },
      interiorDesign: templateDesign("largeprint"),
      lang: "en",
      fileBase: "word-search-book",
      samplePuzzles: snapshots,
    };

    const spec74 = makeKdpCoverSpec("8.5x11", 74, "bw-white");
    const allSuggestions = generateCoverSuggestions(ctx, "bw-white");
    for (const sug of allSuggestions) {
      const pdf = buildVectorCoverPdf(sug.doc, spec74, fonts);
      expect(pdf.getNumberOfPages()).toBe(1);
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      expect(pageW).toBeCloseTo(spec74.ptWidth, 2);
      expect(pageH).toBeCloseTo(spec74.ptHeight, 2);
    }
    const sug = allSuggestions[0];

    const exported = await exportKdpCoverFiles(sug.doc, spec74, snapshots, "word-search-book");
    expect(exported.pdfName).toBe("word-search-book-kdp-cover-8.5x11-74p.pdf");
    expect(exported.pdfSize).toBeGreaterThan(1000);

    // Verify CoverStep renders Question 1 of 5, Question 2 of 5, Question 3 of 5, Question 4 of 5, Question 5 of 5 cleanly one at a time
    const q1Html = renderToStaticMarkup(
      React.createElement(CoverStep, {
        bookCtx: ctx,
        flow: { stage: 7, sub: "specs", setSub: () => {}, onFinish: () => {}, onBackOut: () => {} },
      }),
    );
    expect(q1Html).toContain("Step 7 · Question 1 of 5");
    expect(q1Html).toContain("What paper &amp; ink will you pick on Amazon KDP?");
    expect(q1Html).toContain("17.417&quot; × 11.250&quot;");
    expect(q1Html).toContain("Blank spine required (74 &lt; 80 pages)");

    const q2Html = renderToStaticMarkup(
      React.createElement(CoverStep, {
        bookCtx: ctx,
        flow: { stage: 7, sub: "copy", setSub: () => {}, onFinish: () => {}, onBackOut: () => {} },
      }),
    );
    expect(q2Html).toContain("Step 7 · Question 2 of 5");
    expect(q2Html).toContain("Spine text automatically turned off");

    const q3Html = renderToStaticMarkup(
      React.createElement(CoverStep, {
        bookCtx: ctx,
        flow: { stage: 7, sub: "suggest", setSub: () => {}, onFinish: () => {}, onBackOut: () => {} },
      }),
    );
    expect(q3Html).toContain("Step 7 · Question 3 of 5");
    expect(q3Html).toContain("3D Bestseller Pop");
    expect(q3Html).toContain("Gold Foil Luxury Crest");
    expect(q3Html).toContain("Lush Illustrated Gallery");

    const q4Html = renderToStaticMarkup(
      React.createElement(CoverStep, {
        bookCtx: ctx,
        flow: { stage: 7, sub: "editor", setSub: () => {}, onFinish: () => {}, onBackOut: () => {} },
      }),
    );
    expect(q4Html).toContain("Step 7 · Question 4 of 5");
    expect(q4Html).toContain("KDP Print Guides");
    expect(q4Html).toContain("is-fullscreen");
    expect(q4Html).toContain("Minimize");
    expect(q4Html).toContain("Next Step: Export Cover");
    expect(q4Html).toContain("studio-rail-vectors");
    expect(q4Html).toContain("ctxbar-open-style");
    expect(q4Html).toContain("ctxbar-open-effects");
    expect(q4Html).toContain("ctxbar-open-arrange");
    // Menus stay tucked away by default until the user explicitly opens a rail tool or Properties tab
    expect(q4Html).not.toContain('data-testid="cover-tool-drawer"');
    expect(q4Html).not.toContain('data-testid="cover-properties-inspector"');

    const q5Html = renderToStaticMarkup(
      React.createElement(CoverStep, {
        bookCtx: ctx,
        flow: { stage: 7, sub: "export", setSub: () => {}, onFinish: () => {}, onBackOut: () => {} },
      }),
    );
    expect(q5Html).toContain("Step 7 · Question 5 of 5");
    expect(q5Html).toContain("Create &amp; download KDP Cover PDF");
  });

  it("provides 38 individual stationery, paper-grid, and sales-booster props, 4 KDP-safe 1-click prop kits, and composite prop splitting", () => {
    expect(PUZZLE_PROP_CATALOG.length).toBeGreaterThanOrEqual(38);
    const seen = new Set<string>();
    for (const item of PUZZLE_PROP_CATALOG) {
      expect(seen.has(item.shape)).toBe(false);
      seen.add(item.shape);
      expect(isPuzzleVectorShape(item.shape)).toBe(true);
      expect(item.wRatio).toBeGreaterThan(0.05);
      expect(item.hRatio).toBeGreaterThan(0.05);
      const cols = defaultPuzzlePropColors(item.shape);
      expect(cols.fillColor).toMatch(/^#[0-9a-f]{6}$/i);
      expect(cols.secondaryColor).toMatch(/^#[0-9a-f]{6}$/i);
      expect(cols.strokeColor).toMatch(/^#[0-9a-f]{6}$/i);
    }

    // Required individual stationery & paper grid props requested by user
    expect(seen.has("prop-pencil-classic")).toBe(true);
    expect(seen.has("prop-sharpener-shavings")).toBe(true);
    expect(seen.has("prop-sharpener-metal")).toBe(true);
    expect(seen.has("prop-paper-crossword")).toBe(true);
    expect(seen.has("prop-paper-wordsearch")).toBe(true);
    expect(seen.has("prop-paper-sudoku")).toBe(true);
    expect(seen.has("prop-paper-graph")).toBe(true);

    for (const trim of ["6x9", "8.5x11", "8.27x11.69"] as const) {
      const spec = makeKdpCoverSpec(trim, 100, "bw-white");
      const baseTitle = { ...sampleDoc().layers[0], w: spec.trimWidth - 1.0 };
      for (const tool of ["word-search", "crossword", "sudoku"] as const) {
        for (const kit of PROP_KIT_OPTIONS) {
          const kitLayers = buildPropKitLayers(kit.id, spec, tool, "es", "front");
          expect(kitLayers.length).toBeGreaterThanOrEqual(3);
          const doc = sampleDoc({ layers: [baseTitle, ...kitLayers] });
          const errs = validateCoverPreflight(doc, spec).filter((i) => i.severity === "error");
          expect(errs, `${trim} ${tool} ${kit.id}`).toEqual([]);
        }
      }

      // Splitting composite "3 Crosswords + Pencil" produces 3 separate Crossword Sheets + 1 separate #2 Yellow Pencil, all KDP-safe
      const composite = {
        id: "comp-1",
        name: "3 Crosswords + Pencil",
        kind: "shape" as const,
        anchor: "front" as const,
        x: 0.75,
        y: 4.4,
        w: spec.trimWidth - 1.5,
        h: spec.trimHeight * 0.36,
        rotationDeg: 0,
        opacity: 1,
        visible: true,
        locked: false,
        shape: "fanned-crosswords-pencil" as const,
        fillColor: "#ffffff",
        secondaryColor: "#0f172a",
        fillOpacity: 1,
        strokeColor: "#facc15",
        strokeWidthPt: 2,
        cornerRadiusIn: 0.14,
        labelText: "MENTE",
        shadow: true,
      };
      const splitPieces = splitCompositeShapeLayer(composite, spec, "es");
      expect(splitPieces).not.toBeNull();
      expect(splitPieces).toHaveLength(4);
      expect(splitPieces!.map((p) => p.shape)).toEqual([
        "prop-paper-crossword",
        "prop-paper-crossword",
        "prop-paper-crossword",
        "prop-pencil-classic",
      ]);
      const splitDoc = sampleDoc({ layers: [baseTitle, ...splitPieces!] });
      const splitErrs = validateCoverPreflight(splitDoc, spec).filter((i) => i.severity === "error");
      expect(splitErrs, `split composite ${trim}`).toEqual([]);
    }
  });

  it("bundles 12 300+-DPI 3D studio cutout props and 14 HD CC0 cover photos on disk, and enforces SSRF safety on stock image proxy", async () => {
    const publicDir = path.resolve(__dirname, "../public");
    const spec = makeKdpCoverSpec("8.5x11", 100, "bw-white");

    expect(STUDIO_HD_PROPS).toHaveLength(12);
    for (const prop of STUDIO_HD_PROPS) {
      const diskPath = path.join(publicDir, prop.src.replace(/^\//, ""));
      expect(fs.existsSync(diskPath), `missing ${diskPath}`).toBe(true);
      expect(fs.statSync(diskPath).size).toBeGreaterThan(10_000);

      const boxW = spec.trimWidth * prop.wRatio;
      const boxH = boxW * (prop.height / prop.width);
      const doc = sampleDoc({
        layers: [
          ...sampleDoc().layers,
          {
            id: prop.id,
            name: prop.label,
            kind: "image",
            anchor: "front",
            x: 1.0,
            y: 4.0,
            w: boxW,
            h: boxH,
            rotationDeg: 0,
            opacity: 1,
            visible: true,
            locked: false,
            src: prop.src,
            naturalWidth: prop.width,
            naturalHeight: prop.height,
            mask: "rect",
            cornerRadiusIn: 0,
            cropScale: 1,
            cropOffsetX: 0,
            cropOffsetY: 0,
            isCutout: true,
            filters: { brightness: 100, contrast: 100, saturation: 100, blurPx: 0 },
          },
        ],
      });
      const issues = validateCoverPreflight(doc, spec);
      expect(issues, `preflight issues on ${prop.id}`).toEqual([]);
    }

    expect(BUNDLED_HD_COVER_PHOTOS).toHaveLength(14);
    for (const photo of BUNDLED_HD_COVER_PHOTOS) {
      const diskPath = path.join(publicDir, photo.src.replace(/^\//, ""));
      expect(fs.existsSync(diskPath), `missing ${diskPath}`).toBe(true);
      expect(fs.statSync(diskPath).size).toBeGreaterThan(10_000);
    }
    expect(hdPhotoForMotif("autumn-harvest")?.src).toBe("/cover-studio/photos/autumn-harvest.webp");

    // Default empty stock search returns curated bundled CC0 photos immediately
    const resList = await getStockPhotos(new Request("http://localhost:3071/api/cover/stock-photos"));
    expect(resList.status).toBe(200);
    const listBody = (await resList.json()) as { results: unknown[]; source: string };
    expect(listBody.source).toBe("bundled-cc0");
    expect(listBody.results).toHaveLength(14);

    // Stock image proxy rejects private/loopback/non-HTTPS URLs
    for (const unsafe of [
      "http://127.0.0.1:4571/sso",
      "https://localhost/secret.png",
      "https://169.254.169.254/latest/meta-data",
      "https://192.168.1.1/img.jpg",
    ]) {
      const blocked = await getStockImage(
        new Request(`http://localhost:3071/api/cover/stock-image?url=${encodeURIComponent(unsafe)}`),
      );
      expect(blocked.status).toBe(400);
    }

    // Multi-word Nature search ("mountain landscape sunset") never returns zero results
    const natureRes = await getStockPhotos(
      new Request("http://localhost:3071/api/cover/stock-photos?q=mountain+landscape+sunset"),
    );
    expect(natureRes.status).toBe(200);
    const natureBody = (await natureRes.json()) as { results: unknown[] };
    expect(natureBody.results.length).toBeGreaterThan(0);
  });

  it("organizes 66 vector shapes, lines & frames across 6 categories, 36 vector figures across 5 categories, and 42 puzzle props across 4 categories", () => {
    expect(SHAPE_FIGURE_CATALOG).toHaveLength(66);
    expect(SHAPE_FIGURE_CATEGORY_OPTIONS.map((c) => c.id)).toEqual([
      "all",
      "lines",
      "basic",
      "symbols",
      "banners",
      "plaques",
      "frames",
    ]);
    const seenShapes = new Set<string>();
    for (const item of SHAPE_FIGURE_CATALOG) {
      expect(seenShapes.has(item.shape), `duplicate shape ${item.shape}`).toBe(false);
      seenShapes.add(item.shape);
      expect(isPuzzleVectorShape(item.shape)).toBe(false);
      expect(item.wRatio).toBeGreaterThan(0.05);
      expect(item.hRatio).toBeGreaterThan(0.03);
    }
    expect(SHAPE_FIGURE_CATALOG.filter((s) => s.category === "lines")).toHaveLength(6);
    for (const cat of ["basic", "symbols", "banners", "plaques", "frames"] as const) {
      expect(SHAPE_FIGURE_CATALOG.filter((s) => s.category === cat).length).toBeGreaterThanOrEqual(10);
    }

    expect(VECTOR_FIGURE_CATALOG).toHaveLength(36);
    expect(VECTOR_FIGURE_CATEGORY_OPTIONS.map((c) => c.id)).toEqual([
      "all",
      "nature",
      "animals",
      "travel",
      "brain",
      "cozy",
    ]);
    const seenVecs = new Set<string>();
    for (const fig of VECTOR_FIGURE_CATALOG) {
      expect(seenVecs.has(fig.shape), `duplicate vector ${fig.shape}`).toBe(false);
      seenVecs.add(fig.shape);
      expect(isVectorFigureShape(fig.shape)).toBe(true);
      expect(isPuzzleVectorShape(fig.shape)).toBe(true);
      const cols = defaultPuzzlePropColors(fig.shape);
      expect(cols.fillColor).toMatch(/^#[0-9a-f]{6}$/i);
      expect(cols.secondaryColor).toMatch(/^#[0-9a-f]{6}$/i);
      expect(cols.strokeColor).toMatch(/^#[0-9a-f]{6}$/i);
    }
    for (const cat of ["nature", "animals", "travel", "brain", "cozy"] as const) {
      expect(VECTOR_FIGURE_CATALOG.filter((v) => v.category === cat).length).toBeGreaterThanOrEqual(7);
    }

    expect(PUZZLE_PROP_CATALOG).toHaveLength(42);
    expect(PUZZLE_PROP_CATEGORY_OPTIONS.map((c) => c.id)).toEqual([
      "all",
      "vectors",
      "pencils",
      "grids",
      "boosters",
      "scenes",
    ]);
    for (const cat of ["pencils", "grids", "boosters", "scenes"] as const) {
      expect(PUZZLE_PROP_CATALOG.filter((p) => p.category === cat).length).toBeGreaterThanOrEqual(6);
    }
  });

  it("decomposes every shape and line into editable vector points, supports removing/dragging points into custom figures, and safely normalizes horizontal/vertical lines", () => {
    for (const item of SHAPE_FIGURE_CATALOG) {
      const decomposed = shapeToEditablePoints(item.shape);
      if (isLinePresetShape(item.shape) || item.shape.startsWith("divider")) {
        expect(decomposed.closed, `${item.shape} should be open`).toBe(false);
        expect(decomposed.points.length).toBeGreaterThanOrEqual(2);
      } else {
        expect(decomposed.closed, `${item.shape} should be closed`).toBe(true);
        expect(decomposed.points.length).toBeGreaterThanOrEqual(3);
      }
      for (const pt of decomposed.points) {
        expect(Number.isFinite(pt.x)).toBe(true);
        expect(Number.isFinite(pt.y)).toBe(true);
      }
    }

    // Remove 1 corner from a 4-point Sharp Rectangle -> transforms cleanly into a 3-point custom triangle figure!
    const rectPts = shapeToEditablePoints("rect").points;
    expect(rectPts).toHaveLength(4);
    const triangleRemoved = rectPts.filter((_, idx) => idx !== 2);
    const refitted = renormalizeCustomLayerBounds({ x: 2, y: 3, w: 4, h: 2 }, triangleRemoved);
    expect(refitted.points).toHaveLength(3);
    expect(refitted.rect.w).toBeCloseTo(4, 3);
    expect(refitted.rect.h).toBeCloseTo(2, 3);

    // Dragging a vertex outside the original box expands the layer box without producing NaN or out-of-range coordinates
    const archPts = shapeToEditablePoints("arch").points;
    const draggedArch = archPts.map((p, idx) => (idx === 0 ? { x: -0.5, y: 0.25 } : p));
    const expanded = renormalizeCustomLayerBounds({ x: 2, y: 2, w: 3, h: 4 }, draggedArch);
    expect(expanded.rect.x).toBeCloseTo(0.5, 3);
    expect(expanded.rect.w).toBeCloseTo(4.5, 3);
    for (const pt of expanded.points) {
      expect(pt.x).toBeGreaterThanOrEqual(0);
      expect(pt.x).toBeLessThanOrEqual(1);
      expect(pt.y).toBeGreaterThanOrEqual(0);
      expect(pt.y).toBeLessThanOrEqual(1);
    }

    // Purely horizontal and purely vertical drawn lines pad minimum hit-box thickness without division-by-zero
    const horiz = spreadPointsToNormalizedLayer([
      { x: 1.5, y: 4.0 },
      { x: 6.5, y: 4.0 },
    ]);
    expect(horiz.rect.w).toBeCloseTo(5.0, 3);
    expect(horiz.rect.h).toBeGreaterThanOrEqual(0.16);
    expect(horiz.points[0].y).toBeCloseTo(0.5, 3);
    expect(horiz.points[1].y).toBeCloseTo(0.5, 3);

    const vert = spreadPointsToNormalizedLayer([
      { x: 3.0, y: 2.0 },
      { x: 3.0, y: 7.0 },
    ]);
    expect(vert.rect.h).toBeCloseTo(5.0, 3);
    expect(vert.rect.w).toBeGreaterThanOrEqual(0.16);
    expect(vert.points[0].x).toBeCloseTo(0.5, 3);

    // Freehand stroke simplification reduces dense collinear samples while preserving corners
    const denseStroke = [
      { x: 1.0, y: 1.0 },
      { x: 1.5, y: 1.002 },
      { x: 2.0, y: 0.999 },
      { x: 2.5, y: 1.001 },
      { x: 3.0, y: 1.0 },
      { x: 3.5, y: 2.2 },
      { x: 4.0, y: 3.4 },
    ];
    const simplified = simplifyFreehandPoints(denseStroke, 0.04);
    expect(simplified.length).toBeLessThan(denseStroke.length);
    expect(simplified[0]).toEqual(denseStroke[0]);
    expect(simplified[simplified.length - 1]).toEqual(denseStroke[denseStroke.length - 1]);
  });

  it("supports multi-stop gradients (2, 3, 4+ stops), transparent fade stops, reflected/diamond/conic/radial rendering, and visual drag-and-drop layer reordering", async () => {
    // 1. Legacy 2-stop & 3-stop fallback and custom 4-stop resolution with Transparent (0% opacity) stop
    const twoStop = resolveGradientStops(undefined, "#1e3a8a", undefined, "#0f172a");
    expect(twoStop).toEqual([
      { pos: 0, color: "#1e3a8a", opacity: 1 },
      { pos: 1, color: "#0f172a", opacity: 1 },
    ]);
    expect(hasTransparentGradientStop(twoStop)).toBe(false);

    const fourStops = resolveGradientStops(
      [
        { pos: 0, color: "#fde047", opacity: 1 },
        { pos: 0.35, color: "#f97316", opacity: 0.85 },
        { pos: 0.72, color: "#be123c", opacity: 0.45 },
        { pos: 1, color: "#0f172a", opacity: 0 },
      ],
      "#000000",
      undefined,
      "#ffffff",
    );
    expect(fourStops).toHaveLength(4);
    expect(hasTransparentGradientStop(fourStops)).toBe(true);
    expect(hexToRgba("#fde047", 0)).toBe("rgba(253, 224, 71, 0)");
    expect(hexToRgba("#fde047", 0.5)).toBe("rgba(253, 224, 71, 0.5)");
    expect(hexToRgba("#fde047", 1)).toBe("#fde047");

    // Sampling a new 5th stop along the gradient bar interpolates color and alpha smoothly
    const sampledMid = sampleGradientStopAt(fourStops, 0.86);
    expect(sampledMid.pos).toBeCloseTo(0.86, 3);
    expect(sampledMid.opacity).toBeGreaterThan(0);
    expect(sampledMid.opacity).toBeLessThan(0.45);
    expect(sampledMid.color).toMatch(/^#[0-9a-f]{6}$/i);

    // Reflected ("Center Band / Linear in Middle") CSS preview mirrors 0 -> center (50.0%) and 1 -> 0.0% & 100.0%
    const reflectedCss = gradientStopsToCssBar(fourStops, true);
    expect(reflectedCss).toContain("50.0%");
    expect(reflectedCss).toContain("0.0%");
    expect(reflectedCss).toContain("100.0%");

    // 2. Verify Canvas 2D Universal Gradient Painter across linear, reflected, radial, 4-quadrant diamond, and conic fallback
    const recordedStops: Array<{ offset: number; color: string }> = [];
    let clipCount = 0;
    let fillCount = 0;
    const makeStubGrad = () => ({
      addColorStop: (offset: number, color: string) => {
        recordedStops.push({ offset, color });
      },
    });
    const stubCtx = {
      save: () => {},
      restore: () => {},
      translate: () => {},
      rotate: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      rect: () => {},
      arc: () => {},
      closePath: () => {},
      clip: () => {
        clipCount += 1;
      },
      fill: () => {
        fillCount += 1;
      },
      fillRect: () => {
        fillCount += 1;
      },
      createLinearGradient: () => makeStubGrad(),
      createRadialGradient: () => makeStubGrad(),
      fillStyle: "" as unknown,
    } as unknown as CanvasRenderingContext2D;

    // Reflected ("Linear in Middle") mirrors 4 stops into 8 symmetric stops centered at 0.5
    createSingleCanvasGradient(stubCtx, {
      x: 0,
      y: 0,
      w: 600,
      h: 800,
      kind: "reflected",
      stops: fourStops,
      angleDeg: 90,
      centerX: 0.5,
      centerY: 0.5,
      radiusScale: 1,
    });
    expect(recordedStops).toHaveLength(8);
    expect(recordedStops.some((s) => Math.abs(s.offset - 0.5) < 0.001 && s.color === "#fde047")).toBe(true);
    expect(recordedStops.some((s) => Math.abs(s.offset - 0) < 0.001 && s.color === "rgba(15, 23, 42, 0)")).toBe(true);
    expect(recordedStops.some((s) => Math.abs(s.offset - 1) < 0.001 && s.color === "rgba(15, 23, 42, 0)")).toBe(true);

    // 4-quadrant vector Diamond clips 4 quadrants and paints 4 diagonal linear gradients
    clipCount = 0;
    fillCount = 0;
    fillRegionWithUniversalGradient(stubCtx, {
      x: 0,
      y: 0,
      w: 600,
      h: 800,
      kind: "diamond",
      stops: fourStops,
      angleDeg: 45,
      centerX: 0.5,
      centerY: 0.5,
      radiusScale: 1,
    });
    expect(clipCount).toBe(5);
    expect(fillCount).toBe(4);

    // Conic fallback (when createConicGradient is absent) paints 96 smooth pie wedges
    fillCount = 0;
    fillRegionWithUniversalGradient(stubCtx, {
      x: 0,
      y: 0,
      w: 600,
      h: 800,
      kind: "conic",
      stops: fourStops,
      angleDeg: 0,
      centerX: 0.5,
      centerY: 0.5,
      radiusScale: 1,
    });
    expect(fillCount).toBe(96);

    // 3. Export CoverDocuments with reflected, diamond, conic, and radial multi-stop + transparent gradients across Background, Shape, Badge & Text
    const spec = makeKdpCoverSpec("8.5x11", 100, "bw-white");
    for (const bgMode of ["reflected", "diamond", "conic", "radial"] as const) {
      const gradDoc = sampleDoc({
        background: {
          mode: bgMode,
          primaryColor: "#fde047",
          secondaryColor: "#1e3a8a",
          accentColor: "#f59e0b",
          angleDeg: 125,
          pattern: "none",
          patternOpacity: 0.1,
          gradientCenterX: 0.48,
          gradientCenterY: 0.52,
          gradientRadius: 1.15,
          gradientStops: fourStops,
        },
      });
      gradDoc.layers = [
        ...gradDoc.layers.map((l) =>
          l.kind === "text" && l.id === "front-title"
            ? {
                ...l,
                fillMode: "custom-gradient" as const,
                gradientKind: bgMode,
                gradientStops: fourStops.slice(0, 3),
              }
            : l,
        ),
        {
          id: "shape-diamond-grad",
          name: "Diamond Gradient Plaque",
          kind: "shape",
          role: "custom",
          anchor: "front",
          x: 1.2,
          y: 4.0,
          w: 5.5,
          h: 2.4,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          shape: "rounded",
          fillColor: "#fde047",
          secondaryColor: "#be123c",
          fillMode: bgMode === "reflected" ? "diamond" : "reflected",
          gradientStops: fourStops,
          gradientCenterX: 0.5,
          gradientCenterY: 0.5,
          gradientRadius: 0.9,
          fillOpacity: 0.95,
          strokeColor: "#ffffff",
          strokeWidthPt: 2,
          cornerRadiusIn: 0.2,
          shadow: true,
        },
        {
          id: "badge-reflected-grad",
          name: "Center Band Seal",
          kind: "badge",
          role: "front-badge",
          anchor: "front",
          x: 1.5,
          y: 7.2,
          w: 5.0,
          h: 0.75,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          style: "pill",
          text: "LARGE PRINT",
          fillColor: "#fde047",
          secondaryColor: "#991b1b",
          fillMode: "reflected",
          gradientStops: [
            { pos: 0, color: "#fde047", opacity: 1 },
            { pos: 0.5, color: "#ea580c", opacity: 0.9 },
            { pos: 1, color: "#7f1d1d", opacity: 0.25 },
          ],
          textColor: "#0f172a",
          borderColor: "#ffffff",
          font: "display",
          fontSizePt: 20,
        },
      ];
      const exported = await exportKdpCoverFiles(gradDoc, spec, [], "gradient-book");
      expect(exported.pdfBytes.byteLength).toBeGreaterThan(2000);
      expect(exported.pdfSize).toBeGreaterThan(2000);
    }

    // 3. Visual Layers panel drag-and-drop reordering (visual list is reverse of bottom-to-top doc.layers)
    const baseLayers = [
      { id: "bottom-bg-card" },
      { id: "mid-open-book" },
      { id: "upper-subtitle" },
      { id: "top-hero-title" },
    ];
    // Visual order top-to-bottom is: [top-hero-title (0), upper-subtitle (1), mid-open-book (2), bottom-bg-card (3)]
    // Dragging "mid-open-book" BEFORE visual row 0 ("top-hero-title") moves it to the very top (last in doc.layers)
    const promotedToTop = reorderLayersFromVisualDrop(baseLayers, "mid-open-book", "top-hero-title", "before");
    expect(promotedToTop.map((l) => l.id)).toEqual([
      "bottom-bg-card",
      "upper-subtitle",
      "top-hero-title",
      "mid-open-book",
    ]);

    // Dragging "top-hero-title" AFTER visual row 2 ("mid-open-book") moves it right below "mid-open-book"
    const demotedBelowBook = reorderLayersFromVisualDrop(baseLayers, "top-hero-title", "mid-open-book", "after");
    expect(demotedBelowBook.map((l) => l.id)).toEqual([
      "bottom-bg-card",
      "top-hero-title",
      "mid-open-book",
      "upper-subtitle",
    ]);

    // Dropping a layer onto itself returns the original array reference unchanged
    expect(reorderLayersFromVisualDrop(baseLayers, "mid-open-book", "mid-open-book", "before")).toBe(baseLayers);
  });

  it("derives prop labels from the user's active cover title & real puzzle count while ignoring stale English starter themes", () => {
    const esAutumnCtx: CoverBookContext = {
      tool: "word-search",
      lang: "es",
      trim: "8.5x11",
      volumePages: [24],
      volumeIndex: 0,
      itemCount: 10,
      itemNoun: "puzzles",
      fileBase: "sopa-otono",
      themes: ["Summer Fun"],
      frontMatter: {
        ...DEFAULT_FRONT_MATTER,
        title: "Sopa de letras de otoño",
        subtitle: "Pasatiempos relajantes en letra grande",
      },
      interiorDesign: templateDesign("largeprint"),
      samplePuzzles: [
        {
          kind: "word-search",
          title: "Sample 1",
          wordsOrClues: ["SUNSHINE", "BEACH", "SUMMER"],
          grid: [["O", "T", "O", "Ñ", "O"]],
        },
      ],
    };

    expect(resolveMeaningfulBookThemes(esAutumnCtx.themes, "es", esAutumnCtx.frontMatter.title)).toEqual([]);
    const copy = buildDefaultCoverCopy(esAutumnCtx);
    expect(copy.backBlurb).not.toContain("Summer Fun");
    expect(copy.backBlurb.toLowerCase()).toContain("otoño");

    const suggestions = generateCoverSuggestions(esAutumnCtx, "bw-white", copy);
    const powerDoc = suggestions[0].doc;
    const keywords = extractActiveCoverKeywords(powerDoc, esAutumnCtx);
    expect(keywords[0]).toBe("OTOÑO");

    expect(deriveContextualPropLabel("fanned-crosswords-pencil", "es", powerDoc, esAutumnCtx)).toBe("OTOÑO");
    expect(deriveContextualPropLabel("open-book-spread", "es", powerDoc, esAutumnCtx)).toContain("OTOÑO");
    expect(deriveContextualPropLabel("open-book-spread", "es", powerDoc, esAutumnCtx)).not.toContain("SUMMER");
    expect(deriveContextualPropLabel("prop-sticky-note", "es", powerDoc, esAutumnCtx)).toBe("10 PASATIEMPOS");
    expect(defaultVisibleLabelForShape("booster-new-release", "es", powerDoc, esAutumnCtx)).toContain("NUEVA EDICIÓN");
  });

  it("returns instant 0ms local HD cover photos for every quick-category chip", () => {
    expect(STOCK_PHOTO_QUICK_CHIPS.length).toBeGreaterThanOrEqual(10);
    for (const chip of STOCK_PHOTO_QUICK_CHIPS) {
      const hits = instantBundledPhotosForQuery(chip.query);
      expect(hits.length).toBeGreaterThanOrEqual(1);
      expect(hits[0].thumbUrl).toMatch(/^\/cover-studio\/photos\/.+\.webp$/);
    }
  });

  it("renders custom labels across closed vector shapes, sales boosters, and props in 300-DPI KDP PDF export", async () => {
    const spec = makeKdpCoverSpec("8.5x11", 100, "bw-cream");
    const docWithLabels = sampleDoc({
      paperStock: "bw-cream",
      layers: [
        ...sampleDoc().layers,
        {
          id: "ribbon-labeled",
          name: "Custom Ribbon Label",
          kind: "shape",
          anchor: "front",
          x: 1.0,
          y: 3.4,
          w: 6.2,
          h: 0.9,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          shape: "swallowtail-ribbon",
          fillColor: "#991b1b",
          strokeColor: "#fde047",
          strokeWidthPt: 2,
          fillOpacity: 1,
          cornerRadiusIn: 0.08,
          labelText: "EDICIÓN ESPECIAL|OTOÑO 2027",
        },
        {
          id: "plaque-custom",
          name: "Edited New Release Plaque",
          kind: "shape",
          anchor: "front",
          x: 1.4,
          y: 4.7,
          w: 5.4,
          h: 0.95,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          shape: "booster-new-release",
          fillColor: "#1e1b4b",
          secondaryColor: "#ffffff",
          strokeColor: "#fde047",
          strokeWidthPt: 2,
          fillOpacity: 1,
          cornerRadiusIn: 0.12,
          labelText: "COLECCIÓN ORO|EDICIÓN LIMITADA",
        },
      ],
    });
    const out = await exportKdpCoverFiles(docWithLabels, spec, [], "labeled-shapes-book");
    expect(out.pdfBytes.byteLength).toBeGreaterThan(1500);
  });

  it("renders the physical book studio frame with black backing page, stacked pages, and live KDP edge measurements", () => {
    const ctx: CoverBookContext = {
      tool: "word-search",
      lang: "es",
      trim: "8.5x11",
      volumePages: [120],
      volumeIndex: 0,
      itemCount: 55,
      itemNoun: "puzzles",
      fileBase: "sopa-otono",
      themes: ["Otoño"],
      frontMatter: { ...DEFAULT_FRONT_MATTER, title: "Sopa de letras de otoño" },
      interiorDesign: templateDesign("classic"),
      samplePuzzles: [],
    };
    const html = renderToStaticMarkup(
      React.createElement(CoverStep, {
        bookCtx: ctx,
        flow: { stage: 7, sub: "editor", setSub: () => {}, onFinish: () => {}, onBackOut: () => {} },
      }),
    );
    expect(html).toContain('data-testid="kdp-book-studio-frame"');
    expect(html).toContain('data-testid="kdp-book-black-page"');
    expect(html).toContain('data-testid="kdp-book-pages-stack"');
    expect(html).toContain('data-testid="kdp-book-dims-top"');
    expect(html).toContain('data-testid="kdp-book-dims-right"');
    expect(html).toContain('data-testid="kdp-book-dims-bottom"');
    expect(html).toContain("KDP Paper");
    expect(html).toContain("120 pages");
    expect(html).toContain("0.125&quot; Bleed");
  });

  it("evaluates KDP safe-margin errors against the actual rendered text ink rather than an oversized transparent text box", () => {
    const spec = makeKdpCoverSpec("8.5x11", 24, "bw-white");

    // 1. Wide 9.6" text box overhanging both spine & outer edges, while "SOPA DE LETRAS" (57pt Anton centered) sits well inside 0.25" margins
    const wideBoxCenteredTitleDoc = sampleDoc({
      layers: [
        {
          id: "front-title",
          name: "Book Title (Main)",
          kind: "text",
          role: "front-title",
          anchor: "front",
          x: -0.55,
          y: 1.45,
          w: 9.6,
          h: 1.55,
          rotationDeg: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: "SOPA DE LETRAS",
          font: "poster",
          fontSizePt: 57,
          bold: true,
          uppercase: true,
          align: "center",
          color: "#1e293b",
          letterSpacingEm: 0.01,
          lineHeight: 1.05,
          disableAutoShrink: true,
        },
      ],
    });

    const titleLayer = wideBoxCenteredTitleDoc.layers[0];
    if (titleLayer.kind !== "text") throw new Error("expected text layer");
    const inkBounds = measureTextInkSpreadBounds(titleLayer, spec);
    expect(inkBounds).not.toBeNull();
    expect(inkBounds!.w).toBeLessThan(6.5);
    expect(validateCoverPreflight(wideBoxCenteredTitleDoc, spec)).toEqual([]);

    // autoFixCoverMargins must NOT shrink the wide box or fontSizePt when the text ink is already safe
    const untouched = autoFixCoverMargins(wideBoxCenteredTitleDoc, spec);
    const untouchedTitle = untouched.layers[0];
    expect(untouchedTitle.w).toBe(9.6);
    if (untouchedTitle.kind === "text") {
      expect(untouchedTitle.fontSizePt).toBe(57);
    }

    // 2. When the actual rendered letters DO cross KDP's 0.25" safe margin (e.g. shifted far left into the spine hinge), flag & snap!
    const overflowingLettersDoc = sampleDoc({
      layers: [
        {
          ...titleLayer,
          x: -2.8,
        },
      ],
    });
    const errs = validateCoverPreflight(overflowingLettersDoc, spec);
    expect(errs.some((e) => e.code === "outside-safe-zone" && e.layerId === "front-title")).toBe(true);

    const snapped = autoFixCoverMargins(overflowingLettersDoc, spec);
    expect(validateCoverPreflight(snapped, spec)).toEqual([]);
  });
});
