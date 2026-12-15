/**
 * Print-Ready 300 DPI Amazon KDP Wraparound Cover PDF & Front-Cover PNG Exporter.
 *
 * - Browser: composites the full wraparound spread (including curved text, drop shadows,
 *   masked/filtered artwork, and sample puzzle cards) at exact 300 DPI, embeds TrueType fonts,
 *   stamps a crisp vector white KDP barcode reserve box, and produces both the wraparound PDF
 *   and a 300 DPI Front-Cover PNG.
 * - Node / Vitest: pure-vector jsPDF renderer verifying exact KDP MediaBox dimensions in points,
 *   embedded TrueType fonts, 79-page spine suppression, and barcode keep-out geometry.
 */
import { jsPDF } from "jspdf";
import { PT } from "../print/kdp";
import { fetchFonts, type FontData } from "../print/fonts";
import {
  filesForCoverFonts,
  getCoverFontSpec,
  getCustomCoverFontSpec,
  isCustomCoverFontKey,
  registerCoverFonts,
  type CoverFontKey,
} from "./coverFonts";
import { COVER_PRINT_DPI, layerSpreadRect, type KdpCoverSpec } from "./kdpCover";
import {
  ensureBrowserCoverFontsLoaded,
  preloadDocumentImages,
  renderCoverToCanvas,
} from "./renderCanvas";
import type { CoverDocument, SamplePuzzleSnapshot } from "./types";

export interface BuiltCoverFiles {
  pdfName: string;
  pdfBytes: ArrayBuffer;
  pdfSize: number;
  pngName: string;
  pngBlob: Blob | null;
  pixelWidth: number;
  pixelHeight: number;
  frontPixelWidth: number;
  frontPixelHeight: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = String(hex || "#000000").replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.padEnd(6, "0");
  const num = parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(num)) return [15, 23, 42];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function coverFontKeys(doc: CoverDocument): CoverFontKey[] {
  const set = new Set<CoverFontKey>(["sans", "display", "legible"]);
  for (const l of doc.layers) {
    if (l.kind === "text" || l.kind === "badge") set.add(l.font);
  }
  return Array.from(set);
}

/** Pure-vector jsPDF cover builder (used in Node unit tests and as vector layer metadata). */
export function buildVectorCoverPdf(doc: CoverDocument, spec: KdpCoverSpec, fonts?: FontData): jsPDF {
  const pdf = new jsPDF({
    orientation: spec.ptWidth >= spec.ptHeight ? "landscape" : "portrait",
    unit: "pt",
    format: [spec.ptWidth, spec.ptHeight],
    compress: true,
  });

  const fams = coverFontKeys(doc);
  if (fonts) {
    registerCoverFonts(pdf, fams, fonts);
  }

  const pickPdfFont = (key: CoverFontKey) => {
    if (!fonts) return "helvetica";
    if (isCustomCoverFontKey(key)) {
      const custom = getCustomCoverFontSpec(key);
      return custom && custom.format === "ttf" ? custom.pdfName : getCoverFontSpec("display").pdfName;
    }
    return getCoverFontSpec(key).pdfName;
  };

  // 1. Full-bleed background fill
  const [br, bg, bb] = hexToRgb(doc.background.primaryColor);
  pdf.setFillColor(br, bg, bb);
  pdf.rect(0, 0, spec.ptWidth, spec.ptHeight, "F");

  if (doc.background.spineColor) {
    const [sr, sg, sb] = hexToRgb(doc.background.spineColor);
    pdf.setFillColor(sr, sg, sb);
    pdf.rect(spec.spineBox.x * PT, 0, spec.spineBox.w * PT, spec.ptHeight, "F");
  }

  // 2. Layers
  for (const layer of doc.layers) {
    if (!layer.visible) continue;
    if (layer.anchor === "spine" && !spec.spineAllowed) continue;
    const rect = layerSpreadRect(layer, spec);
    const x = rect.x * PT;
    const y = rect.y * PT;
    const w = rect.w * PT;
    const h = rect.h * PT;

    if (layer.kind === "shape") {
      if (layer.fillOpacity > 0) {
        const [r, g, b] = hexToRgb(layer.fillColor);
        pdf.setFillColor(r, g, b);
        pdf.rect(x, y, w, h, "F");
      }
      if (layer.strokeWidthPt > 0) {
        const [r, g, b] = hexToRgb(layer.strokeColor);
        pdf.setDrawColor(r, g, b);
        pdf.setLineWidth(layer.strokeWidthPt);
        pdf.rect(x, y, w, h, "S");
      }
    } else if (layer.kind === "badge") {
      const [fr, fg, fb] = hexToRgb(layer.fillColor);
      const [tr, tg, tb] = hexToRgb(layer.textColor);
      pdf.setFillColor(fr, fg, fb);
      pdf.roundedRect(x, y, w, h, Math.min(w, h) * 0.25, Math.min(w, h) * 0.25, "F");
      pdf.setFont(pickPdfFont(layer.font), "bold");
      pdf.setFontSize(layer.fontSizePt);
      pdf.setTextColor(tr, tg, tb);
      pdf.text(layer.text.toUpperCase(), x + w / 2, y + h / 2 + layer.fontSizePt * 0.32, { align: "center" });
    } else if (layer.kind === "puzzle-card") {
      const [cr, cg, cb] = hexToRgb(layer.cardBgColor || "#ffffff");
      const [ar, ag, ab] = hexToRgb(layer.accentColor || "#1e3a8a");
      pdf.setFillColor(cr, cg, cb);
      pdf.setDrawColor(ar, ag, ab);
      pdf.setLineWidth(1.5);
      pdf.roundedRect(x, y, w, h, 8, 8, "FD");
    } else if (layer.kind === "text") {
      const content = (layer.uppercase ? layer.text.toUpperCase() : layer.text).trim();
      if (!content) continue;
      const [tr, tg, tb] = hexToRgb(layer.color);
      pdf.setFont(pickPdfFont(layer.font), layer.bold ? "bold" : "normal");
      pdf.setFontSize(layer.fontSizePt);
      pdf.setTextColor(tr, tg, tb);
      if (layer.anchor === "spine") {
        pdf.text(content.replace(/\s+/g, " "), x + w / 2, y + h / 2, { align: "center", angle: 270 });
      } else {
        const lines = pdf.splitTextToSize(content, Math.max(24, w * 0.95)) as string[];
        const tx = layer.align === "left" ? x + 4 : layer.align === "right" ? x + w - 4 : x + w / 2;
        const step = layer.fontSizePt * (layer.lineHeight || 1.15);
        const startY = y + (h - lines.length * step) / 2 + layer.fontSizePt * 0.82;
        lines.forEach((ln, idx) => {
          pdf.text(ln, tx, startY + idx * step, { align: layer.align });
        });
      }
    }
  }

  // 3. Mandatory pure-white KDP barcode box on lower-right Back Cover
  if (!doc.includeCustomBarcode) {
    pdf.setFillColor(255, 255, 255);
    pdf.rect(
      spec.barcodeBox.x * PT,
      spec.barcodeBox.y * PT,
      spec.barcodeBox.w * PT,
      spec.barcodeBox.h * PT,
      "F",
    );
  }

  return pdf;
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Could not encode cover image"))),
      type,
      quality,
    );
  });
}

/** High-resolution 300 DPI browser exporter producing both the wraparound KDP PDF and Front-Cover PNG. */
export async function exportKdpCoverFiles(
  doc: CoverDocument,
  spec: KdpCoverSpec,
  samples: SamplePuzzleSnapshot[],
  fileBase: string,
  volumeSuffix = "",
): Promise<BuiltCoverFiles> {
  const cleanBase = (fileBase || "puzzle-book").replace(/[^a-z0-9-_]+/gi, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  const pdfName = `${cleanBase}${volumeSuffix}-kdp-cover-${spec.trim}-${spec.pageCount}p.pdf`;
  const pngName = `${cleanBase}${volumeSuffix}-front-cover-300dpi.png`;

  if (typeof document === "undefined") {
    const vecPdf = buildVectorCoverPdf(doc, spec);
    const pdfBytes = vecPdf.output("arraybuffer");
    return {
      pdfName,
      pdfBytes,
      pdfSize: pdfBytes.byteLength,
      pngName,
      pngBlob: null,
      pixelWidth: spec.pixelWidth,
      pixelHeight: spec.pixelHeight,
      frontPixelWidth: Math.round(spec.trimWidth * COVER_PRINT_DPI),
      frontPixelHeight: Math.round(spec.trimHeight * COVER_PRINT_DPI),
    };
  }

  await ensureBrowserCoverFontsLoaded(doc);
  const [loadedImages, fontData] = await Promise.all([
    preloadDocumentImages(doc),
    fetchFonts(filesForCoverFonts(coverFontKeys(doc))).catch(() => undefined),
  ]);

  // 1. Render full wraparound spread at exact 300 DPI (zero guide lines!)
  const spreadCanvas = document.createElement("canvas");
  renderCoverToCanvas(spreadCanvas, doc, spec, {
    pxPerIn: COVER_PRINT_DPI,
    samples,
    loadedImages,
    showGuides: false,
    frontOnly: false,
  });

  // 2. Render Front Cover PNG at exact 300 DPI
  const frontCanvas = document.createElement("canvas");
  renderCoverToCanvas(frontCanvas, doc, spec, {
    pxPerIn: COVER_PRINT_DPI,
    samples,
    loadedImages,
    showGuides: false,
    frontOnly: true,
  });
  const pngBlob = await canvasToBlob(frontCanvas, "image/png");

  // 3. Build exact-dimension wraparound KDP PDF with embedded fonts + 300 DPI artwork + crisp vector white barcode box
  const pdf = new jsPDF({
    orientation: spec.ptWidth >= spec.ptHeight ? "landscape" : "portrait",
    unit: "pt",
    format: [spec.ptWidth, spec.ptHeight],
    compress: true,
  });

  if (fontData) {
    registerCoverFonts(pdf, coverFontKeys(doc), fontData);
  }

  // Use maximum-quality JPEG (0.97) inside PDF so 5225x3375px cover PDFs stay crisp (~3–6 MB, well below KDP's 650 MB cap)
  const spreadDataUrl = spreadCanvas.toDataURL("image/jpeg", 0.97);
  pdf.addImage(spreadDataUrl, "JPEG", 0, 0, spec.ptWidth, spec.ptHeight, undefined, "FAST");

  // Stamp pure vector #FFFFFF KDP barcode reserve rectangle on top so KDP's preflight sees 100% vector white
  if (!doc.includeCustomBarcode) {
    pdf.setFillColor(255, 255, 255);
    pdf.rect(
      spec.barcodeBox.x * PT,
      spec.barcodeBox.y * PT,
      spec.barcodeBox.w * PT,
      spec.barcodeBox.h * PT,
      "F",
    );
  }

  const pdfBytes = pdf.output("arraybuffer");

  return {
    pdfName,
    pdfBytes,
    pdfSize: pdfBytes.byteLength,
    pngName,
    pngBlob,
    pixelWidth: spreadCanvas.width,
    pixelHeight: spreadCanvas.height,
    frontPixelWidth: frontCanvas.width,
    frontPixelHeight: frontCanvas.height,
  };
}
