import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  createStarterBookFromPreset,
  ensureSavedBookCover,
  loadSavedBook,
  resetBookVaultForTests,
  saveBookCoverState,
  updateSavedBookDetails,
} from "../src/lib/books/store";
import { buildVectorCoverPdf } from "../src/lib/cover/exportPdf";
import {
  COVER_FONTS,
  COVER_FONT_ORDER,
  CORE_COVER_FONT_KEYS,
  browserFontFacesFor,
  filesForCoverFonts,
  getCoverFontSpec,
  unregisterCustomCoverFontSpec,
} from "../src/lib/cover/coverFonts";
import {
  ensureCustomCoverFontsLoaded,
  parseCustomFontFormat,
  parseFontDisplayNameFromFile,
  registerInMemoryCustomFont,
} from "../src/lib/cover/customFonts";
import { makeKdpCoverSpec } from "../src/lib/cover/kdpCover";
import { nodeFonts } from "../src/lib/print/nodeFonts";

const FONT_DIR = path.join(process.cwd(), "public", "fonts");

describe("Cover Studio font families", () => {
  it("ships 40+ print-licensed families, every file bundled with a licence", () => {
    expect(COVER_FONT_ORDER.length).toBeGreaterThanOrEqual(40);
    expect(new Set(COVER_FONT_ORDER).size).toBe(COVER_FONT_ORDER.length);
    for (const file of filesForCoverFonts(COVER_FONT_ORDER)) {
      const full = path.join(FONT_DIR, file);
      expect(fs.existsSync(full), `${file} is bundled`).toBe(true);
      const magic = fs.readFileSync(full).subarray(0, 4).toString("hex");
      expect(["00010000", "74727565"]).toContain(magic);
    }
    const licences = fs.readdirSync(FONT_DIR).filter((f) => /-(OFL|LICENSE)\.txt$/.test(f));
    expect(licences.length).toBeGreaterThanOrEqual(30);
  });

  it("gives every font a unique jsPDF name and a picker category", () => {
    const pdfNames = COVER_FONT_ORDER.map((k) => COVER_FONTS[k].pdfName);
    expect(new Set(pdfNames).size).toBe(pdfNames.length);
    for (const k of COVER_FONT_ORDER) {
      expect(COVER_FONTS[k].category, k).toBeTruthy();
    }
    expect(CORE_COVER_FONT_KEYS).toContain("poster");
    expect(CORE_COVER_FONT_KEYS).not.toContain("bangers");
    const faces = browserFontFacesFor(["bangers", "cinzelDeco"]);
    expect(faces.map((f) => `${f.family}:${f.weight}`)).toEqual([
      "Bangers:400",
      "Bangers:700",
      "Cinzel Decorative:400",
      "Cinzel Decorative:700",
    ]);
    expect(faces[3].file).toBe("CinzelDecorative-Bold.ttf");
  });

  it("embeds a newly picked font (Bangers) in the vector KDP cover PDF", async () => {
    resetBookVaultForTests();
    const book = await createStarterBookFromPreset("low-wordsearch-es");
    const cover = ensureSavedBookCover(book);
    const doc = {
      ...cover.doc,
      layers: cover.doc.layers.map((l) => (l.kind === "text" && l.role === "front-title" ? { ...l, font: "bangers" as const } : l)),
    };
    const spec = makeKdpCoverSpec(book.trim, book.pageCount, cover.paperStock);
    const pdf = buildVectorCoverPdf(doc, spec, nodeFonts());
    const raw = pdf.output();
    expect(raw).toContain("BangersCover");
  });

  it("parses, registers, and embeds a user-uploaded custom TTF font cleanly", async () => {
    expect(parseCustomFontFormat("MyBrandFont-Regular.TTF")).toBe("ttf");
    expect(parseCustomFontFormat("display.woff2")).toBe("woff2");
    expect(parseCustomFontFormat("notes.txt")).toBeNull();
    expect(parseFontDisplayNameFromFile("PlayfairDisplay-Regular.ttf")).toBe("Playfair Display");

    const sampleTtfB64 = fs.readFileSync(path.join(FONT_DIR, "Bangers-Regular.ttf")).toString("base64");
    expect(await ensureCustomCoverFontsLoaded()).toEqual([]);
    const customSpec = registerInMemoryCustomFont({
      key: "custom:my-brand-title",
      familyName: "My Brand Title",
      fileName: "MyBrandTitle.ttf",
      format: "ttf",
      dataBase64: sampleTtfB64,
      addedAt: new Date().toISOString(),
    });
    try {
      expect((await ensureCustomCoverFontsLoaded()).map((c) => c.key)).toContain(customSpec.key);
      expect(getCoverFontSpec(customSpec.key).familyName).toBe("My Brand Title");
      expect(filesForCoverFonts([customSpec.key, "poster"])).toEqual(["Anton-Regular.ttf"]);

      resetBookVaultForTests();
      const book = await createStarterBookFromPreset("low-wordsearch-es");
      const cover = ensureSavedBookCover(book);
      const doc = {
        ...cover.doc,
        layers: cover.doc.layers.map((l) =>
          l.kind === "text" && l.role === "front-title" ? { ...l, font: customSpec.key } : l,
        ),
      };
      const spec = makeKdpCoverSpec(book.trim, book.pageCount, cover.paperStock);
      const pdf = buildVectorCoverPdf(doc, spec, nodeFonts());
      expect(pdf.output()).toContain("MyBrandTitleUserCover");
    } finally {
      unregisterCustomCoverFontSpec(customSpec.key);
    }
  });
});

describe("Cover sample pages", () => {
  beforeEach(() => {
    resetBookVaultForTests();
  });

  it("persists alternative cover pages and rescales every page when the trim changes", async () => {
    const book = await createStarterBookFromPreset("low-wordsearch-es");
    const cover = ensureSavedBookCover(book);
    const second = { ...cover.doc, id: "doc-2", presetName: "Sample B" };
    await saveBookCoverState(book.id, {
      paperStock: cover.paperStock,
      selectedPresetId: cover.selectedPresetId,
      copy: cover.copy,
      doc: cover.doc,
      pages: [
        { id: "p1", name: "Cover 1", doc: cover.doc },
        { id: "p2", name: "Sample B", doc: second },
      ],
      activePageId: "p1",
    });

    const saved = await loadSavedBook(book.id);
    expect(saved?.cover?.pages?.map((p) => p.name)).toEqual(["Cover 1", "Sample B"]);
    expect(saved?.cover?.activePageId).toBe("p1");

    const wideTitle = second.layers.find((l) => l.role === "front-title");
    const updated = await updateSavedBookDetails(book.id, { trim: "6x9" });
    const p2 = updated?.cover?.pages?.find((p) => p.id === "p2");
    const rescaledTitle = p2?.doc.layers.find((l) => l.role === "front-title");
    expect(wideTitle && rescaledTitle).toBeTruthy();
    // 8.5" wide trim → 6" wide trim: the inactive sample page's title must shrink to fit too.
    expect(rescaledTitle!.w).toBeLessThan(wideTitle!.w);
    expect(rescaledTitle!.x + rescaledTitle!.w).toBeLessThanOrEqual(6);
  });
});
