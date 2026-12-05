/** Crossword book pages in the chosen design. */
import type { Slot } from "../print/arrange";
import type { jsPDF } from "jspdf";
import { ClueEntry, Crossword, cellNumbers, clueLists, generateCrossword } from "./engine";
import { mulberry32 } from "../wordsearch/engine";
import { FrontMatter } from "../print/frontMatter";
import { TrimKey } from "../print/kdp";
import { FontData } from "../print/fonts";
import { BookContent, BookExtras, PageContext, PageRenderer, RenderedBook, SANS, Section, heading, paragraph, renderBook } from "../print/book";
import { Look, drawCheckbox, drawFrame, drawFrameShadow, drawListBox, drawOutline, drawOutlineBacking, listBoxPad, panel, paint } from "../design/paint";
import { shapeOutline } from "../shapes/shapes";
import { tint } from "../design/color";
import { DEFAULT_DESIGN } from "../design/templates";
import { Design } from "../design/types";
import { bookCopy, type BookLang } from "../bookCopy";

export interface CrosswordItem {
  cw: Crossword;
  title: string;
  theme?: string;
}

export interface CrosswordBookOptions {
  trim: TrimKey;
  bleed: boolean;
  frontMatter: FrontMatter | null;
  extras: BookExtras;
  design?: Design;
  answersPerPage?: 1 | 2 | 4 | 6;
  padForKdp?: boolean;
  volume?: { n: number; of: number };
  onPage?: (done: number, total: number) => void;
  /** Custom page order from the preview (items must already be in arranged order). */
  slots?: Slot[];
  /** Number of the first crossword (design preview of a later puzzle). */
  firstNumber?: number;
  /** Language of everything printed in the book. The app UI stays English. */
  lang?: BookLang;
}

/** Outline around a crossword (cell units, grid origin at 0,0) and its drawing extent. */
export function cwGeometry(cw: Crossword): { outline: [number, number][] | null; pad: number; ext: { x0: number; y0: number; x1: number; y1: number } } {
  if (cw.shape && cw.canvas && cw.offset) {
    const [r0, c0] = cw.offset;
    const outline = shapeOutline(cw.shape, cw.canvas).map(([x, y]) => [x - c0, y - r0] as [number, number]);
    const xs = outline.map((p) => p[0]);
    const ys = outline.map((p) => p[1]);
    return { outline, pad: 0, ext: { x0: Math.min(0, ...xs), y0: Math.min(0, ...ys), x1: Math.max(cw.width, ...xs), y1: Math.max(cw.height, ...ys) } };
  }
  const pad = 0.4;
  return { outline: null, pad, ext: { x0: -pad, y0: -pad, x1: cw.width + pad, y1: cw.height + pad } };
}

/** Grid plus its frame (shape outline, or a box around a free-form crossword). (x, y) = cell (0,0). */
export function drawFramedCrossword(pdf: jsPDF, look: Look, cw: Crossword, x: number, y: number, cell: number, answers: boolean, filled?: Set<string>) {
  const geo = cwGeometry(cw);
  const pts = geo.outline?.map(([px, py]) => [x + px * cell, y + py * cell] as [number, number]) ?? null;
  const box = { x: x - geo.pad * cell, y: y - geo.pad * cell, w: (cw.width + 2 * geo.pad) * cell, h: (cw.height + 2 * geo.pad) * cell };
  if (pts) drawOutlineBacking(pdf, pts, look, cell);
  else drawFrameShadow(pdf, box, look, cell);
  drawCrosswordGrid(pdf, look, cw, x, y, cell, answers, filled);
  if (pts) drawOutline(pdf, pts, look, cell);
  else drawFrame(pdf, box, look, cell);
}

export function drawCrosswordGrid(pdf: jsPDF, look: Look, cw: Crossword, x: number, y: number, cell: number, answers: boolean, filled?: Set<string>) {
  const nums = cellNumbers(cw);
  const g = look.design.grid;
  const rounded = g.border === "rounded";
  const shadeOn = (r: number, c: number) => (g.shade === "rows" ? r % 2 === 1 : g.shade === "checker" ? (r + c) % 2 === 1 : false);
  const shade = look.design.color.grayscale ? ([238, 238, 238] as [number, number, number]) : tint(look.accent, 0.9);
  const lw = Math.max(0.6, Math.min(2, (g.frame || 1) * 0.55, cell * 0.06));
  const gf = look.font(look.design.fonts.grid);
  const nf = look.font(look.design.fonts.list);
  for (let r = 0; r < cw.height; r++) {
    for (let c = 0; c < cw.width; c++) {
      const ch = cw.grid[r][c];
      if (!ch) continue;
      const cx = x + c * cell;
      const cy = y + r * cell;
      paint.fill(pdf, shadeOn(r, c) ? shade : [255, 255, 255]);
      paint.stroke(pdf, [0, 0, 0]);
      pdf.setLineWidth(lw);
      if (rounded) pdf.roundedRect(cx + 0.6, cy + 0.6, cell - 1.2, cell - 1.2, cell * 0.18, cell * 0.18, "FD");
      else pdf.rect(cx, cy, cell, cell, "FD");
      const n = nums.get(`${r},${c}`);
      if (n) {
        pdf.setFont(nf, "normal");
        pdf.setFontSize(Math.max(4.5, cell * 0.28));
        pdf.setTextColor(0, 0, 0);
        pdf.text(String(n), cx + cell * 0.09, cy + cell * 0.3);
      }
      if (answers || filled?.has(`${r},${c}`)) {
        pdf.setFont(gf, "bold");
        pdf.setFontSize(cell * 0.55 * look.design.fonts.gridScale);
        pdf.text(ch, cx + cell / 2, cy + cell * 0.6, { align: "center", baseline: "middle" });
      }
    }
  }
}

/** Clue columns; returns the height used. Draws only when draw=true. */
function clueColumns(pdf: jsPDF, look: Look, cw: Crossword, x: number, y: number, w: number, size: number, draw: boolean, lang: BookLang = "en"): number {
  const { across, down } = clueLists(cw);
  const checkbox = look.design.list.checkbox;
  const lf = look.font(look.design.fonts.list);
  const hf = look.font(look.design.fonts.heading);
  const gap = 16;
  const colW = (w - gap) / 2;
  const leading = size * 1.35;
  let maxH = 0;
  [
    { title: bookCopy(lang).across, list: across, cx: x },
    { title: bookCopy(lang).down, list: down, cx: x + colW + gap },
  ].forEach(({ title, list, cx }) => {
    let cy = y;
    pdf.setFont(hf, "bold");
    pdf.setFontSize(size + 1.5);
    if (draw) {
      paint.textColor(pdf, look.ink);
      pdf.text(title, cx, cy);
      pdf.setTextColor(0, 0, 0);
    }
    cy += leading * 1.35;
    pdf.setFont(lf, "normal");
    pdf.setFontSize(size);
    const box = checkbox ? size * 0.85 + 4 : 0;
    for (const p of list) {
      const numW = pdf.getTextWidth("00. ") + box;
      const lines = pdf.splitTextToSize(`${p.clue} (${p.letters.length})`, colW - numW) as string[];
      if (draw) {
        if (checkbox) drawCheckbox(pdf, cx, cy - size * 0.72, size * 0.78);
        pdf.setFont(lf, "bold");
        pdf.text(`${p.number}.`, cx + box, cy);
        pdf.setFont(lf, "normal");
        lines.forEach((l, i) => pdf.text(l, cx + numW, cy + i * leading));
      }
      cy += lines.length * leading + size * 0.35;
    }
    maxH = Math.max(maxH, cy - y);
  });
  return maxH;
}

function puzzlePage(it: CrosswordItem, number: number, headerText: string, lang: BookLang = "en"): PageRenderer {
  return (ctx: PageContext) => {
    const { pdf, box, s, look } = ctx;
    const top = heading(ctx, headerText, number, it.title) + 6 * s;
    let size = 10.5 * s * look.design.fonts.listScale;
    let cluesH = clueColumns(pdf, look, it.cw, box.x, 0, box.w - 16, size, false, lang);
    while (cluesH > box.h * 0.46 && size > 6.5) {
      size -= 0.5;
      cluesH = clueColumns(pdf, look, it.cw, box.x, 0, box.w - 16, size, false, lang);
    }
    const lpad = listBoxPad(look);
    const geo = cwGeometry(it.cw);
    const extW = geo.ext.x1 - geo.ext.x0;
    const extH = geo.ext.y1 - geo.ext.y0;
    // The grid gets what the clues leave; it never pushes the clues off the page.
    const cellFor = () => Math.min((box.w - 10) / extW, (box.y + box.h - top - cluesH - 30 * s - lpad * 2) / extH, 34 * s);
    let cell = cellFor();
    while (cell < 14 * s && size > 6.5) {
      size -= 0.5;
      cluesH = clueColumns(pdf, look, it.cw, box.x, 0, box.w - 16, size, false, lang);
      cell = cellFor();
    }
    const gw = cell * extW;
    const gh = cell * extH;
    const gx = box.x + (box.w - gw) / 2 - geo.ext.x0 * cell;
    const gy = top - geo.ext.y0 * cell;
    panel(pdf, { x: gx + geo.ext.x0 * cell - 10, y: top - 6, w: gw + 20, h: gh + 12 }, look, 10);
    drawFramedCrossword(pdf, look, it.cw, gx, gy, cell, false);
    const cy = top + gh + 26 * s + lpad;
    panel(pdf, { x: box.x, y: cy - 16 * s - lpad, w: box.w, h: cluesH + 16 * s + lpad * 2 }, look, 10);
    drawListBox(pdf, { x: box.x + 2, y: cy - 16 * s - lpad + 2, w: box.w - 4, h: cluesH + 16 * s + lpad * 2 - 4 }, look);
    clueColumns(pdf, look, it.cw, box.x + 8 + lpad, cy, box.w - 16 - lpad * 2, size, true, lang);
  };
}

function answerPage(items: { it: CrosswordItem; number: number }[], first: boolean, per: number, lang: BookLang = "en"): PageRenderer {
  return (ctx: PageContext) => {
    const { pdf, box, s, look } = ctx;
    const top = first ? heading(ctx, bookCopy(lang).solutions) + 4 * s : box.y;
    const cols = per <= 2 ? 1 : 2;
    const rows = per === 1 ? 1 : per === 2 ? 2 : per === 4 ? 2 : 3;
    const gap = 18 * s;
    const slotW = (box.w - gap * (cols - 1)) / cols;
    const slotH = (box.y + box.h - top - gap * (rows - 1)) / rows;
    items.forEach(({ it, number }, k) => {
      const sx = box.x + (k % cols) * (slotW + gap);
      const sy = top + Math.floor(k / cols) * (slotH + gap);
      const geo = cwGeometry(it.cw);
      const extW = geo.ext.x1 - geo.ext.x0;
      const extH = geo.ext.y1 - geo.ext.y0;
      const cell = Math.min(slotW / (extW + 0.3), (slotH - 22 * s) / (extH + 0.3), 26);
      const gw = cell * extW;
      panel(pdf, { x: sx, y: sy - 2, w: slotW, h: slotH }, look, 8);
      pdf.setFont(look.font(look.design.fonts.heading), "bold");
      pdf.setFontSize(10.5 * s);
      paint.textColor(pdf, look.ink);
      pdf.text((pdf.splitTextToSize(`#${number}  ${it.title}`, slotW) as string[])[0], sx + slotW / 2, sy + 8 * s, { align: "center", baseline: "middle" });
      pdf.setTextColor(0, 0, 0);
      drawFramedCrossword(pdf, look, it.cw, sx + (slotW - gw) / 2 - geo.ext.x0 * cell, sy + 22 * s - geo.ext.y0 * cell, cell, true);
    });
  };
}

const DEMO: ClueEntry[] = [
  { answer: "PUZZLE", clue: "A game that makes you think" },
  { answer: "PEN", clue: "You write with it" },
  { answer: "ZEBRA", clue: "Striped animal" },
  { answer: "LEMON", clue: "Sour yellow fruit" },
];

const DEMO_ES: ClueEntry[] = [
  { answer: "CASA", clue: "Donde uno vive" },
  { answer: "SOL", clue: "Astro que nos da luz de día" },
  { answer: "MESA", clue: "Mueble en el que se come" },
  { answer: "LUNA", clue: "Brilla en el cielo de noche" },
];

export function crosswordHowTo(lang: BookLang = "en"): PageRenderer {
  return (ctx: PageContext) => {
    const { pdf, box, s, look } = ctx;
    const t = bookCopy(lang);
    let y = heading(ctx, t.howToPlay) + 10 * s;
    panel(pdf, { x: box.x - 8, y: y - 8, w: box.w + 16, h: box.y + box.h - y }, look, 12);
    pdf.setFont(SANS, "normal");
    pdf.setTextColor(25, 25, 25);
    y = paragraph(pdf, t.cwHowTo, box.x, y + 4 * s, box.w, 12 * s, 18 * s) + 14 * s;
    const cw = generateCrossword(lang === "es" ? DEMO_ES : DEMO, mulberry32(11), 30);
    const cell = Math.min(26 * s, (box.w * 0.5) / Math.max(1, cw.width));
    const gx = box.x + box.w - cw.width * cell;
    const first = cw.placements.find((p) => p.across) ?? cw.placements[0];
    const filled = new Set<string>();
    if (first) for (let i = 0; i < first.letters.length; i++) filled.add(first.across ? `${first.row},${first.col + i}` : `${first.row + i},${first.col}`);
    drawCrosswordGrid(pdf, look, cw, gx, y, cell, false, filled);
    clueColumns(pdf, look, cw, box.x, y + 12 * s, box.w - cw.width * cell - 20, 10 * s, true, lang);
    y += Math.max(cw.height * cell, 120 * s) + 26 * s;
    pdf.setFont(SANS, "normal");
    const tips = t.cwTips;
    for (const tip of tips) {
      paint.fill(pdf, look.accent);
      pdf.circle(box.x + 4, y - 3 * s, 2 * s, "F");
      y = paragraph(pdf, tip, box.x + 14, y, box.w - 14, 11.5 * s, 16 * s) + 6 * s;
    }
    pdf.setFont(look.font(look.design.fonts.heading), "bold");
    pdf.setFontSize(12 * s);
    paint.textColor(pdf, look.ink);
    pdf.text(t.solutionsStart(ctx.solutionsPage), box.x + box.w / 2, box.y + box.h - 10 * s, { align: "center" });
    pdf.setTextColor(0, 0, 0);
  };
}

export function crosswordContent(items: CrosswordItem[], design: Design = DEFAULT_DESIGN, answersPerPage = 2, firstNumber = 1, lang: BookLang = "en"): BookContent {
  const t = bookCopy(lang);
  const headerText = design.header.text.trim() || t.header.crossword;
  const pages: PageRenderer[] = items.map((it, i) => puzzlePage(it, firstNumber + i, headerText, lang));
  const sections: Section[] = [];
  const themed = items.some((i) => i.theme);
  if (!themed) sections.push({ title: t.sectionTitle.crossword, index: 0 });
  let last: string | undefined;
  items.forEach((it, i) => {
    if (themed && it.theme !== last) {
      sections.push({ title: it.theme || t.morePuzzles, index: i });
      last = it.theme;
    }
  });
  const solutionsIndex = pages.length;
  for (let i = 0; i < items.length; i += answersPerPage) pages.push(answerPage(items.slice(i, i + answersPerPage).map((it, k) => ({ it, number: firstNumber + i + k })), i === 0, answersPerPage, lang));
  sections.push({ title: t.solutionsToc, index: solutionsIndex });
  return { pages, sections, solutionsIndex, howTo: crosswordHowTo(lang), howToTitle: t.howToToc, titleDetail: t.titleDetail(items.length, "crossword") };
}

export function buildCrosswordBook(items: CrosswordItem[], opts: CrosswordBookOptions, fonts: FontData): RenderedBook {
  if (!items.length) throw new Error("No crosswords to export.");
  const design = opts.design ?? DEFAULT_DESIGN;
  return renderBook({
    trim: opts.trim,
    bleed: opts.bleed,
    frontMatter: opts.frontMatter,
    extras: opts.extras,
    design,
    content: crosswordContent(items, design, opts.answersPerPage ?? 2, opts.firstNumber ?? 1, opts.lang ?? "en"),
    lang: opts.lang ?? "en",
    tool: "crossword",
    padForKdp: opts.padForKdp,
    fonts,
    volume: opts.volume,
    onPage: opts.onPage,
    slots: opts.slots,
  });
}
