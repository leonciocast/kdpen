/**
 * Bookstore-Caliber 2D Canvas Renderer for the Booktol KDP Cover Studio.
 *
 * Features:
 *   - 10 bundled commercial-free cover display & body fonts (Anton, Lilita One, Abril Fatface, Alfa Slab, Poppins, etc.)
 *   - Multi-pass 3D block extrusion, double-contour "die-cut sticker" halos, metallic gold-foil & sunset gradients, luminous glows, and arched ribbon titles
 *   - Cinema edge vignette & wraparound decorative borders (Autumn foliage, Botanical vines, Gold-foil filigree, Coastal waves, Celestial stars, Brain-game grid)
 *   - 100% language-neutral, lush layered cover illustrations + 3D fanned multi-page puzzle previews with magnifying lens accent
 *   - Exact 300 DPI print output + optional KDP bleed/trim/safe/spine/barcode guides
 */
import { PT } from "../print/kdp";
import { COVER_FONTS, type CoverFontKey } from "./coverFonts";
import {
  createSingleCanvasGradient,
  fillRegionWithUniversalGradient,
  hasTransparentGradientStop,
  resolveGradientStops,
  type UniversalGradientKind,
} from "./gradients";
import { layerSpreadRect, type KdpCoverSpec, type RectIn } from "./kdpCover";
import { hdPhotoForMotif } from "./studioImages";
import {
  defaultLineCapsForShape,
  isLinePresetShape,
  paintLineCapMarkers,
  shapeToEditablePoints,
  traceCustomPointsPath,
} from "./vectorPaths";
import type {
  CoverBadgeLayer,
  CoverBackground,
  CoverBorderDecor,
  CoverDocument,
  CoverIllustrationMotif,
  CoverImageLayer,
  CoverMaskShape,
  CoverPuzzleCardLayer,
  CoverShapeKind,
  CoverShapeLayer,
  CoverTextFillMode,
  CoverTextLayer,
  SamplePuzzleSnapshot,
} from "./types";

let fontsPromise: Promise<void> | null = null;

/** Load all bundled /public/fonts/*.ttf faces into document.fonts so <canvas> matches jsPDF 1:1. */
export function ensureBrowserCoverFontsLoaded(): Promise<void> {
  if (typeof window === "undefined" || typeof FontFace === "undefined") {
    return Promise.resolve();
  }
  if (!fontsPromise) {
    const specs: { family: string; file: string; weight: string }[] = [
      { family: "Bebas Neue", file: "BebasNeue-Regular.ttf", weight: "400" },
      { family: "Bebas Neue", file: "BebasNeue-Regular.ttf", weight: "700" },
      { family: "Anton", file: "Anton-Regular.ttf", weight: "400" },
      { family: "Anton", file: "Anton-Regular.ttf", weight: "700" },
      { family: "Lilita One", file: "LilitaOne-Regular.ttf", weight: "400" },
      { family: "Lilita One", file: "LilitaOne-Regular.ttf", weight: "700" },
      { family: "Pacifico", file: "Pacifico-Regular.ttf", weight: "400" },
      { family: "Pacifico", file: "Pacifico-Regular.ttf", weight: "700" },
      { family: "Lobster", file: "Lobster-Regular.ttf", weight: "400" },
      { family: "Lobster", file: "Lobster-Regular.ttf", weight: "700" },
      { family: "Abril Fatface", file: "AbrilFatface-Regular.ttf", weight: "400" },
      { family: "Abril Fatface", file: "AbrilFatface-Regular.ttf", weight: "700" },
      { family: "Alfa Slab One", file: "AlfaSlabOne-Regular.ttf", weight: "400" },
      { family: "Alfa Slab One", file: "AlfaSlabOne-Regular.ttf", weight: "700" },
      { family: "DejaVu Sans", file: "DejaVuSans.ttf", weight: "400" },
      { family: "DejaVu Sans", file: "DejaVuSans-Bold.ttf", weight: "700" },
      { family: "DejaVu Serif", file: "DejaVuSerif.ttf", weight: "400" },
      { family: "DejaVu Serif", file: "DejaVuSerif-Bold.ttf", weight: "700" },
      { family: "Courier Prime", file: "CourierPrime-Regular.ttf", weight: "400" },
      { family: "Courier Prime", file: "CourierPrime-Bold.ttf", weight: "700" },
      { family: "Balsamiq Sans", file: "BalsamiqSans-Regular.ttf", weight: "400" },
      { family: "Balsamiq Sans", file: "BalsamiqSans-Bold.ttf", weight: "700" },
      { family: "Poppins", file: "Poppins-Regular.ttf", weight: "400" },
      { family: "Poppins", file: "Poppins-Bold.ttf", weight: "700" },
      { family: "Atkinson Hyperlegible", file: "AtkinsonHyperlegible-Regular.ttf", weight: "400" },
      { family: "Atkinson Hyperlegible", file: "AtkinsonHyperlegible-Bold.ttf", weight: "700" },
    ];
    fontsPromise = Promise.all(
      specs.map(async (s) => {
        try {
          const ff = new FontFace(s.family, `url(/fonts/${s.file})`, { weight: s.weight, style: "normal" });
          const loaded = await ff.load();
          document.fonts.add(loaded);
        } catch {
          /* fallback CSS font stack handles offline environments */
        }
      }),
    ).then(() => undefined);
  }
  return fontsPromise;
}

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();

export function loadCoverImageElement(src: string): Promise<HTMLImageElement | null> {
  if (!src || typeof Image === "undefined") return Promise.resolve(null);
  let cached = imageCache.get(src);
  if (!cached) {
    cached = new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      if (/^https?:/i.test(src)) img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
    imageCache.set(src, cached);
  }
  return cached;
}

export async function preloadDocumentImages(doc: CoverDocument): Promise<Map<string, HTMLImageElement>> {
  const map = new Map<string, HTMLImageElement>();
  const srcs = new Set<string>();
  if (doc.background.bgImageSrc) srcs.add(doc.background.bgImageSrc);
  const bgMotifPhoto = hdPhotoForMotif(doc.background.bgMotif);
  if (bgMotifPhoto) srcs.add(bgMotifPhoto.src);
  for (const l of doc.layers) {
    if (l.kind === "image") {
      if (l.src) srcs.add(l.src);
      else {
        const mp = hdPhotoForMotif(l.motif);
        if (mp) srcs.add(mp.src);
      }
    }
  }
  await Promise.all(
    Array.from(srcs).map(async (src) => {
      const el = await loadCoverImageElement(src);
      if (el) map.set(src, el);
    }),
  );
  return map;
}

function cssFontString(font: CoverFontKey, bold: boolean, px: number): string {
  const spec = COVER_FONTS[font] ?? COVER_FONTS.poster;
  return `${bold ? "700" : "400"} ${Math.max(4, px).toFixed(2)}px ${spec.css}`;
}

function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function applyMaskPath(
  ctx: CanvasRenderingContext2D,
  mask: CoverMaskShape,
  x: number,
  y: number,
  w: number,
  h: number,
  cornerPx: number,
) {
  if (mask === "circle" || mask === "oval") {
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.closePath();
    return;
  }
  if (mask === "arch") {
    const r = w / 2;
    const archTop = Math.min(y + r, y + h * 0.62);
    const botR = Math.min(cornerPx, w * 0.12, h * 0.12);
    ctx.beginPath();
    ctx.moveTo(x, archTop);
    ctx.arc(x + r, archTop, r, Math.PI, 0, false);
    ctx.lineTo(x + w, y + h - botR);
    ctx.quadraticCurveTo(x + w, y + h, x + w - botR, y + h);
    ctx.lineTo(x + botR, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - botR);
    ctx.closePath();
    return;
  }
  if (mask === "diamond") {
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y);
    ctx.lineTo(x + w, y + h / 2);
    ctx.lineTo(x + w / 2, y + h);
    ctx.lineTo(x, y + h / 2);
    ctx.closePath();
    return;
  }
  if (mask === "hexagon") {
    const cx = x + w / 2;
    const cy = y + h / 2;
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const a = (i * Math.PI) / 3 - Math.PI / 2;
      const px = cx + Math.cos(a) * (w / 2);
      const py = cy + Math.sin(a) * (h / 2);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    return;
  }
  if (mask === "shield") {
    ctx.beginPath();
    ctx.moveTo(x + w * 0.5, y);
    ctx.lineTo(x + w, y + h * 0.14);
    ctx.lineTo(x + w * 0.94, y + h * 0.56);
    ctx.quadraticCurveTo(x + w * 0.84, y + h * 0.86, x + w * 0.5, y + h);
    ctx.quadraticCurveTo(x + w * 0.16, y + h * 0.86, x + w * 0.06, y + h * 0.56);
    ctx.lineTo(x, y + h * 0.14);
    ctx.closePath();
    return;
  }
  if (mask === "rounded") {
    roundedRectPath(ctx, x, y, w, h, cornerPx);
    return;
  }
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.closePath();
}

/** Draws a single stylized autumn/botanical leaf at (cx, cy) rotated by `ang`. */
function drawStylizedLeaf(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  len: number,
  wid: number,
  ang: number,
  fill: string,
  vein: string,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(ang);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(-len * 0.5, 0);
  ctx.quadraticCurveTo(-len * 0.1, -wid, len * 0.5, 0);
  ctx.quadraticCurveTo(-len * 0.1, wid, -len * 0.5, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = vein;
  ctx.lineWidth = Math.max(0.8, wid * 0.08);
  ctx.beginPath();
  ctx.moveTo(-len * 0.45, 0);
  ctx.lineTo(len * 0.38, 0);
  ctx.stroke();
  ctx.restore();
}

function drawFourPointStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const rad = i % 2 === 0 ? r : r * 0.24;
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const px = cx + Math.cos(a) * rad;
    const py = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Paint lush corner & edge framing on a single cover panel (Front or Back). */
function paintPanelBorderDecor(
  ctx: CanvasRenderingContext2D,
  decor: CoverBorderDecor,
  panel: RectIn,
  accentColor: string,
  pxPerIn: number,
) {
  if (!decor || decor === "none") return;
  const x = panel.x * pxPerIn;
  const y = panel.y * pxPerIn;
  const w = panel.w * pxPerIn;
  const h = panel.h * pxPerIn;
  const u = Math.min(w, h);

  ctx.save();
  if (decor === "gold-filigree") {
    const m = 0.34 * pxPerIn;
    const m2 = 0.42 * pxPerIn;
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, "#fef08a");
    grad.addColorStop(0.35, accentColor || "#f59e0b");
    grad.addColorStop(0.7, "#fde68a");
    grad.addColorStop(1, "#b45309");
    ctx.strokeStyle = grad;
    ctx.lineWidth = Math.max(1.5, (2.2 / PT) * pxPerIn);
    ctx.strokeRect(x + m, y + m, w - m * 2, h - m * 2);
    ctx.lineWidth = Math.max(0.9, (1 / PT) * pxPerIn);
    ctx.strokeRect(x + m2, y + m2, w - m2 * 2, h - m2 * 2);

    // Art-Deco corner fans
    const cr = 0.34 * pxPerIn;
    const corners: [number, number, number][] = [
      [x + m, y + m, 0],
      [x + w - m, y + m, Math.PI / 2],
      [x + w - m, y + h - m, Math.PI],
      [x + m, y + h - m, (Math.PI * 3) / 2],
    ];
    for (const [cx, cy, rot] of corners) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.lineWidth = Math.max(1.1, (1.4 / PT) * pxPerIn);
      ctx.beginPath();
      ctx.arc(0, 0, cr, 0, Math.PI / 2);
      ctx.stroke();
      for (let ray = 1; ray <= 3; ray += 1) {
        const a = (ray / 4) * (Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * cr, Math.sin(a) * cr);
        ctx.stroke();
      }
      ctx.restore();
    }
  } else if (decor === "autumn-foliage" || decor === "botanical-vines") {
    const isAutumn = decor === "autumn-foliage";
    const cols = isAutumn
      ? ["#ea580c", "#f59e0b", "#b91c1c", "#fde047"]
      : ["#15803d", "#4ade80", "#eab308", "#bbf7d0"];
    const vein = isAutumn ? "#fef3c7" : "#ecfccb";

    // Lush foliage clusters around top & bottom corners (bleeding slightly outward)
    const clusters: [number, number, number][] = [
      [x + u * 0.06, y + u * 0.05, 0.4],
      [x + w - u * 0.06, y + u * 0.05, 2.6],
      [x + u * 0.06, y + h - u * 0.06, -0.5],
      [x + w - u * 0.06, y + h - u * 0.06, -2.5],
    ];
    for (const [bx, by, baseAng] of clusters) {
      for (let i = 0; i < 7; i += 1) {
        const spread = (i - 3) * 0.36;
        const dist = u * (0.04 + (i % 3) * 0.045);
        const lx = bx + Math.cos(baseAng + spread) * dist;
        const ly = by + Math.sin(baseAng + spread) * dist;
        drawStylizedLeaf(
          ctx,
          lx,
          ly,
          u * (0.11 - (i % 2) * 0.02),
          u * 0.036,
          baseAng + spread,
          cols[i % cols.length],
          vein,
        );
      }
      // Golden berries / buds
      ctx.fillStyle = cols[3];
      for (let b = -1; b <= 1; b += 1) {
        ctx.beginPath();
        ctx.arc(bx + Math.cos(baseAng + b * 0.4) * u * 0.1, by + Math.sin(baseAng + b * 0.4) * u * 0.1, u * 0.012, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (decor === "celestial-stars") {
    const pts: [number, number, number][] = [
      [0.1, 0.07, 0.022],
      [0.89, 0.08, 0.025],
      [0.16, 0.14, 0.013],
      [0.84, 0.15, 0.014],
      [0.09, 0.91, 0.022],
      [0.91, 0.9, 0.02],
    ];
    for (const [ux, uy, ur] of pts) {
      drawFourPointStar(ctx, x + w * ux, y + h * uy, u * ur, "#fde68a");
    }
  } else if (decor === "coastal-waves") {
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = accentColor || "#5eead4";
    ctx.beginPath();
    ctx.moveTo(x - 10, y + h - u * 0.06);
    for (let k = 0; k <= 6; k += 1) {
      const px = x + (k / 6) * (w + 20);
      ctx.quadraticCurveTo(px - w / 12, y + h - u * 0.1, px, y + h - u * 0.05);
    }
    ctx.lineTo(x + w + 20, y + h + 20);
    ctx.lineTo(x - 10, y + h + 20);
    ctx.closePath();
    ctx.fill();
  } else if (decor === "brain-grid") {
    const m = 0.34 * pxPerIn;
    ctx.strokeStyle = accentColor || "#38bdf8";
    ctx.lineWidth = Math.max(2, (3 / PT) * pxPerIn);
    const arm = 0.42 * pxPerIn;
    // Bold corner brackets
    const pairs: [number, number, number, number][] = [
      [x + m, y + m, 1, 1],
      [x + w - m, y + m, -1, 1],
      [x + m, y + h - m, 1, -1],
      [x + w - m, y + h - m, -1, -1],
    ];
    for (const [cx, cy, sx, sy] of pairs) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + sy * arm);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + sx * arm, cy);
      ctx.stroke();
    }
  } else if (decor === "spiral-binding") {
    // Realistic metallic twin-loop wire-o binding along left edge of Front Cover (Brain Games style)
    const ringCount = 20;
    const topPad = h * 0.035;
    const spanH = h - topPad * 2;
    const stepY = spanH / (ringCount - 1);
    const holeX = x + 0.31 * pxPerIn;
    const holeW = 0.11 * pxPerIn;
    const holeH = 0.14 * pxPerIn;
    const wireLeft = x - 0.04 * pxPerIn;

    // Subtle paper margin shadow strip
    const stripG = ctx.createLinearGradient(x, y, x + 0.48 * pxPerIn, y);
    stripG.addColorStop(0, "rgba(15, 23, 42, 0.24)");
    stripG.addColorStop(1, "rgba(15, 23, 42, 0)");
    ctx.fillStyle = stripG;
    ctx.fillRect(x, y, 0.48 * pxPerIn, h);

    for (let i = 0; i < ringCount; i += 1) {
      const ry = y + topPad + i * stepY;
      // Punched square binding hole
      roundedRectPath(ctx, holeX - holeW / 2, ry - holeH / 2, holeW, holeH, holeW * 0.22);
      ctx.fillStyle = "#0f172a";
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.45)";
      ctx.lineWidth = Math.max(0.7, 0.008 * pxPerIn);
      ctx.stroke();

      // Twin metallic chrome wire loops entering the hole
      for (const dyOff of [-holeH * 0.2, holeH * 0.2]) {
        const wg = ctx.createLinearGradient(wireLeft, ry + dyOff - 3, holeX + 2, ry + dyOff + 3);
        wg.addColorStop(0, "#334155");
        wg.addColorStop(0.32, "#f8fafc");
        wg.addColorStop(0.62, "#94a3b8");
        wg.addColorStop(1, "#1e293b");
        ctx.strokeStyle = wg;
        ctx.lineCap = "round";
        ctx.lineWidth = Math.max(1.8, 0.036 * pxPerIn);
        ctx.beginPath();
        ctx.moveTo(wireLeft, ry + dyOff);
        ctx.quadraticCurveTo((wireLeft + holeX) / 2, ry + dyOff - 0.025 * pxPerIn, holeX, ry + dyOff);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

function paintBackgroundLightEffect(
  ctx: CanvasRenderingContext2D,
  bg: CoverBackground,
  spec: KdpCoverSpec,
  w: number,
  h: number,
  pxPerIn: number,
) {
  const fx = bg.lightEffect;
  if (!fx || fx === "none") return;
  const intensity = Math.max(0.05, Math.min(1, bg.lightIntensity ?? 0.55));
  const col = bg.lightColor || bg.accentColor || "#fde047";
  const fc = spec.frontTrim;
  const fcx = (fc.x + fc.w / 2) * pxPerIn;
  const fcy = (fc.y + fc.h * 0.4) * pxPerIn;
  const u = Math.min(fc.w, fc.h) * pxPerIn;

  ctx.save();
  if (fx === "bokeh-orbs") {
    ctx.globalCompositeOperation = "screen";
    const orbs: [number, number, number, number][] = [
      [0.18, 0.2, 0.19, 0.45],
      [0.82, 0.16, 0.24, 0.38],
      [0.74, 0.52, 0.28, 0.3],
      [0.24, 0.68, 0.22, 0.35],
      [0.52, 0.84, 0.26, 0.32],
      [0.88, 0.78, 0.18, 0.42],
      [0.14, 0.44, 0.14, 0.48],
    ];
    for (const panel of [spec.backTrim, spec.frontTrim]) {
      const px = panel.x * pxPerIn;
      const py = panel.y * pxPerIn;
      const pw = panel.w * pxPerIn;
      const ph = panel.h * pxPerIn;
      for (const [ox, oy, radMul, aMul] of orbs) {
        const cx = px + pw * ox;
        const cy = py + ph * oy;
        const r = Math.min(pw, ph) * radMul;
        const g = ctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r);
        ctx.globalAlpha = intensity * aMul;
        g.addColorStop(0, "#ffffff");
        g.addColorStop(0.45, col);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (fx === "gold-stardust") {
    ctx.globalCompositeOperation = "screen";
    for (let i = 0; i < 68; i += 1) {
      const sx = ((i * 73 + 19) % 100) / 100 * w;
      const sy = ((i * 41 + 11) % 100) / 100 * h;
      const sr = (0.012 + (i % 5) * 0.008) * pxPerIn;
      ctx.globalAlpha = intensity * (0.35 + (i % 4) * 0.18);
      if (i % 6 === 0) {
        drawFourPointStar(ctx, sx, sy, sr * 2.8, i % 12 === 0 ? "#ffffff" : col);
      } else {
        ctx.fillStyle = i % 3 === 0 ? "#ffffff" : col;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (fx === "god-rays") {
    ctx.globalCompositeOperation = "screen";
    const originX = fcx - u * 0.15;
    const originY = -h * 0.12;
    const maxLen = Math.hypot(w, h) * 1.25;
    const angles = [-0.42, -0.22, -0.04, 0.15, 0.34];
    for (const ang of angles) {
      const a0 = Math.PI / 2 + ang - 0.055;
      const a1 = Math.PI / 2 + ang + 0.055;
      const rg = ctx.createRadialGradient(originX, originY, u * 0.05, originX, originY, maxLen);
      rg.addColorStop(0, "#ffffff");
      rg.addColorStop(0.35, col);
      rg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = intensity * 0.42;
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(originX, originY);
      ctx.arc(originX, originY, maxLen, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
  } else if (fx === "prism-leak") {
    ctx.globalCompositeOperation = "screen";
    // Warm amber/crimson top-left leak + cool cyan/violet bottom-right prism flare
    const g1 = ctx.createRadialGradient(fcx - u * 0.45, h * 0.08, u * 0.04, fcx - u * 0.35, h * 0.12, u * 0.95);
    g1.addColorStop(0, "#fffbeb");
    g1.addColorStop(0.35, col);
    g1.addColorStop(0.7, "#fb7185");
    g1.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = intensity * 0.68;
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);

    const g2 = ctx.createRadialGradient(fcx + u * 0.48, h * 0.88, u * 0.04, fcx + u * 0.4, h * 0.85, u * 0.85);
    g2.addColorStop(0, "#e0f2fe");
    g2.addColorStop(0.45, "#38bdf8");
    g2.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = intensity * 0.48;
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);
  } else if (fx === "stage-spotlight") {
    const sg = ctx.createRadialGradient(fcx, fcy * 0.78, u * 0.04, fcx, fcy * 0.85, u * 0.72);
    sg.addColorStop(0, "#ffffff");
    sg.addColorStop(0.38, col);
    sg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = intensity * 0.65;
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, w, h);
  } else if (fx === "watercolor-wash") {
    const blobs: [number, number, number, string][] = [
      [0.22, 0.24, 0.48, col],
      [0.78, 0.3, 0.44, bg.midColor || "#fbcfe8"],
      [0.48, 0.74, 0.52, bg.secondaryColor || "#bae6fd"],
      [0.82, 0.8, 0.38, col],
    ];
    for (const panel of [spec.backTrim, spec.frontTrim]) {
      const px = panel.x * pxPerIn;
      const py = panel.y * pxPerIn;
      const pw = panel.w * pxPerIn;
      const ph = panel.h * pxPerIn;
      for (const [bx, by, br, bcol] of blobs) {
        const cx = px + pw * bx;
        const cy = py + ph * by;
        const r = Math.min(pw, ph) * br;
        const wg = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
        wg.addColorStop(0, bcol);
        wg.addColorStop(1, "rgba(255,255,255,0)");
        ctx.globalAlpha = intensity * 0.42;
        ctx.fillStyle = wg;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (fx === "noir-grunge") {
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = "#1c1917";
    for (let i = 0; i < 90; i += 1) {
      const gx = ((i * 61 + 7) % 100) / 100 * w;
      const gy = ((i * 37 + 23) % 100) / 100 * h;
      const gr = (0.015 + (i % 6) * 0.018) * pxPerIn;
      ctx.globalAlpha = intensity * (0.08 + (i % 4) * 0.05);
      ctx.beginPath();
      ctx.ellipse(gx, gy, gr * 1.8, gr * 0.7, (i % 7) * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function paintBackground(
  ctx: CanvasRenderingContext2D,
  bg: CoverBackground,
  spec: KdpCoverSpec,
  pxPerIn: number,
  loadedImages?: Map<string, HTMLImageElement>,
  coverSeedText?: string,
) {
  const w = spec.fullWidth * pxPerIn;
  const h = spec.fullHeight * pxPerIn;

  // Clean paper base so semi-transparent gradient stops never leave raw alpha holes in KDP PDFs
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);

  const drawBgPhotoLayer = () => {
    if (!bg.bgImageSrc && !bg.bgMotif) return;
    ctx.save();
    ctx.globalAlpha = Math.max(0.05, Math.min(1, bg.bgImageOpacity ?? 0.85));
    if (bg.bgImageBlend && bg.bgImageBlend !== "source-over") {
      ctx.globalCompositeOperation = bg.bgImageBlend;
    }
    const br = bg.bgImageBrightness ?? 100;
    const ct = bg.bgImageContrast ?? 100;
    const st = bg.bgImageSaturation ?? 100;
    const hu = bg.bgImageHue ?? 0;
    const sp = bg.bgImageSepia ?? 0;
    const bl = bg.bgImageBlur ?? 0;
    if ((br !== 100 || ct !== 100 || st !== 100 || hu !== 0 || sp > 0 || bl > 0) && "filter" in ctx) {
      ctx.filter = `brightness(${br}%) contrast(${ct}%) saturate(${st}%) hue-rotate(${hu}deg) sepia(${sp}%) blur(${(bl * (pxPerIn / 96)).toFixed(1)}px)`;
    }
    const resolvedBgSrc = bg.bgImageSrc || hdPhotoForMotif(bg.bgMotif)?.src;
    const bgEl = resolvedBgSrc ? loadedImages?.get(resolvedBgSrc) : null;
    if (bgEl && bgEl.naturalWidth > 0 && bgEl.naturalHeight > 0) {
      const scale = Math.max(1, bg.bgImageScale ?? 1);
      for (const panelRect of [
        { x: 0, y: 0, w: spec.spineBox.x * pxPerIn, h },
        { x: (spec.spineBox.x + spec.spineBox.w) * pxPerIn, y: 0, w: w - (spec.spineBox.x + spec.spineBox.w) * pxPerIn, h },
      ]) {
        if (panelRect.w <= 0) continue;
        ctx.save();
        ctx.beginPath();
        ctx.rect(panelRect.x, panelRect.y, panelRect.w, panelRect.h);
        ctx.clip();
        const imgAspect = bgEl.naturalWidth / bgEl.naturalHeight;
        const boxAspect = panelRect.w / panelRect.h;
        let dw = panelRect.w;
        let dh = panelRect.h;
        if (imgAspect > boxAspect) {
          dh = panelRect.h * scale;
          dw = dh * imgAspect;
        } else {
          dw = panelRect.w * scale;
          dh = dw / imgAspect;
        }
        const dx = panelRect.x + (panelRect.w - dw) / 2 + (bg.bgImageOffsetX || 0) * panelRect.w;
        const dy = panelRect.y + (panelRect.h - dh) / 2 + (bg.bgImageOffsetY || 0) * panelRect.h;
        ctx.drawImage(bgEl, dx, dy, dw, dh);
        ctx.restore();
      }
    } else if (bg.bgMotif) {
      if (spec.spineBox.x > 0) {
        paintProceduralMotif(ctx, bg.bgMotif, bg.bgMotifPalette, 0, 0, spec.spineBox.x * pxPerIn, h);
      }
      paintProceduralMotif(
        ctx,
        bg.bgMotif,
        bg.bgMotifPalette,
        (spec.spineBox.x + spec.spineBox.w) * pxPerIn,
        0,
        w - (spec.spineBox.x + spec.spineBox.w) * pxPerIn,
        h,
      );
    }
    ctx.filter = "none";
    ctx.restore();
  };

  const stops = resolveGradientStops(
    bg.gradientStops,
    bg.primaryColor,
    bg.midColor,
    bg.secondaryColor || bg.primaryColor,
  );
  const photoUnderTransparentGrad =
    bg.mode !== "solid" && hasTransparentGradientStop(bg.gradientStops) && Boolean(bg.bgImageSrc || bg.bgMotif);

  if (photoUnderTransparentGrad) {
    drawBgPhotoLayer();
  }

  // 1. Base Multi-Stop Gradient / Color Mode (Linear, Center-Band Reflected, Radial Ball, Diamond, Conic, Starburst, Split, Solid)
  const fc = spec.frontTrim;
  const hasCustomFocal = bg.gradientCenterX !== undefined || bg.gradientCenterY !== undefined;
  const focalSpreadX =
    bg.mode === "linear" && !hasCustomFocal
      ? 0.5
      : (fc.x + (bg.gradientCenterX ?? 0.5) * fc.w) / Math.max(0.01, spec.fullWidth);
  const focalSpreadY =
    bg.mode === "linear" && !hasCustomFocal
      ? 0.5
      : (fc.y + (bg.gradientCenterY ?? (bg.mode === "radial" ? 0.43 : 0.5)) * fc.h) / Math.max(0.01, spec.fullHeight);

  if (
    bg.mode === "linear" ||
    bg.mode === "reflected" ||
    bg.mode === "radial" ||
    bg.mode === "diamond" ||
    bg.mode === "conic"
  ) {
    fillRegionWithUniversalGradient(ctx, {
      kind: bg.mode,
      stops,
      x: 0,
      y: 0,
      w,
      h,
      angleDeg: bg.angleDeg ?? (bg.mode === "reflected" ? 90 : 145),
      centerX: focalSpreadX,
      centerY: focalSpreadY,
      radiusScale: bg.gradientRadius ?? (bg.mode === "radial" ? 1.15 : 1),
    });
  } else if (bg.mode === "conic-burst") {
    ctx.fillStyle = bg.secondaryColor || bg.primaryColor;
    ctx.fillRect(0, 0, w, h);
    const cx = focalSpreadX * w;
    const cy = focalSpreadY * h;
    const rays = 24;
    const maxR = Math.hypot(w, h) * 1.25;
    const baseRad = ((bg.angleDeg ?? 0) * Math.PI) / 180;
    const cols =
      Array.isArray(bg.gradientStops) && bg.gradientStops.length >= 2
        ? bg.gradientStops.map((s) => s.color)
        : [bg.primaryColor, bg.midColor || bg.accentColor || bg.secondaryColor, bg.secondaryColor || bg.primaryColor];
    for (let i = 0; i < rays; i += 1) {
      const a0 = baseRad + (i / rays) * Math.PI * 2;
      const a1 = baseRad + ((i + 1) / rays) * Math.PI * 2 + 0.006;
      ctx.fillStyle = cols[i % cols.length];
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, maxR, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
  } else if (bg.mode === "split-duotone") {
    ctx.fillStyle = stops[0]?.color || bg.primaryColor;
    ctx.fillRect(0, 0, w, h);
    const tilt = Math.tan((((bg.angleDeg ?? 12) - 90) * Math.PI) / 180) * (w * 0.18);
    const splitY = focalSpreadY * h;
    ctx.fillStyle = stops[stops.length - 1]?.color || bg.secondaryColor || "#0f172a";
    ctx.beginPath();
    ctx.moveTo(0, splitY - tilt);
    ctx.lineTo(w, splitY + tilt);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = bg.midColor || bg.accentColor || "#fbbf24";
    ctx.lineWidth = Math.max(2, 0.035 * pxPerIn);
    ctx.beginPath();
    ctx.moveTo(0, splitY - tilt);
    ctx.lineTo(w, splitY + tilt);
    ctx.stroke();
  } else {
    ctx.fillStyle = bg.primaryColor;
    ctx.fillRect(0, 0, w, h);
  }

  // Optional independent Back Cover panel tint/color
  if (bg.backPanelColor && spec.spineBox.x > 0) {
    ctx.save();
    ctx.fillStyle = bg.backPanelColor;
    ctx.fillRect(0, 0, spec.spineBox.x * pxPerIn, h);
    ctx.restore();
  }

  // 2. Full-bleed Background Photo / AI Wallpaper / Scenic Illustration locked into Background!
  if (!photoUnderTransparentGrad) {
    drawBgPhotoLayer();
  }

  // 3. Decorative Background Pattern Overlay (15 Patterns + Pattern Scale!)
  if (bg.pattern && bg.pattern !== "none" && bg.patternOpacity > 0) {
    const pScale = Math.max(0.55, Math.min(2.2, bg.patternScale ?? 1));
    const patAlpha = Math.max(0, Math.min(0.75, bg.patternOpacity));
    ctx.save();
    ctx.globalAlpha = patAlpha;
    ctx.strokeStyle = bg.accentColor || "#ffffff";
    ctx.fillStyle = bg.accentColor || "#ffffff";

    if (bg.pattern === "letter-grid") {
      // Full-bleed Amazon Bestseller word-search letter wallpaper with circled words!
      const cell = 0.42 * pScale * pxPerIn;
      const cols = Math.ceil(w / cell) + 1;
      const rows = Math.ceil(h / cell) + 1;
      const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
      const customSeed = (coverSeedText || "")
        .toUpperCase()
        .replace(/Ñ/g, "\u0001")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\u0001/g, "Ñ")
        .replace(/[^A-ZÑ]/g, "");
      const seededRows =
        customSeed.length >= 4
          ? [
              `${customSeed}AEIOULRSTNMP`,
              `RL${customSeed}NMPDCBFGHJ`,
              `STN${customSeed}AEIOUQVZ`,
              `MPD${customSeed}LRSTNBFG`,
            ]
          : [
              "WQPZLARGEPRINTXBMK",
              "OBRAINRELAXPUZZLES",
              "RSMARTSOLVEFUNMIND",
              "DCALMFOCUSHAPPYJOY",
            ];
      ctx.lineWidth = Math.max(0.6, 0.008 * pxPerIn);
      ctx.font = cssFontString("legible", false, cell * 0.54);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let r = 0; r < rows; r += 1) {
        const seedRow = seededRows[r % seededRows.length];
        for (let c = 0; c < cols; c += 1) {
          const gx = c * cell;
          const gy = r * cell;
          ctx.globalAlpha = patAlpha * 0.34;
          ctx.strokeRect(gx, gy, cell, cell);
          ctx.globalAlpha = patAlpha;
          const ch = seedRow[(c + r * 3) % seedRow.length] || alphabet[(r * 7 + c * 13) % 26];
          ctx.fillText(ch, gx + cell / 2, gy + cell * 0.53);
        }
      }
      const fcX = spec.frontTrim.x * pxPerIn;
      const fcY = spec.frontTrim.y * pxPerIn;
      const fcW = spec.frontTrim.w * pxPerIn;
      const fcH = spec.frontTrim.h * pxPerIn;
      const ovals: [number, number, number, number][] = [
        [fcX + fcW * 0.91, fcY + fcH * 0.14, fcX + fcW * 0.91, fcY + fcH * 0.38],
        [fcX + fcW * 0.14, fcY + fcH * 0.72, fcX + fcW * 0.42, fcY + fcH * 0.72],
        [fcX + fcW * 0.56, fcY + fcH * 0.68, fcX + fcW * 0.82, fcY + fcH * 0.68],
        [fcX + fcW * 0.12, fcY + fcH * 0.58, fcX + fcW * 0.32, fcY + fcH * 0.78],
      ];
      ctx.lineCap = "round";
      ctx.lineWidth = Math.max(1.6, cell * 0.08);
      for (const [x1, y1, x2, y2] of ovals) {
        const len = Math.hypot(x2 - x1, y2 - y1) + cell * 0.82;
        const ang = Math.atan2(y2 - y1, x2 - x1);
        ctx.save();
        ctx.translate((x1 + x2) / 2, (y1 + y2) / 2);
        ctx.rotate(ang);
        roundedRectPath(ctx, -len / 2, -cell * 0.38, len, cell * 0.76, cell * 0.38);
        ctx.stroke();
        ctx.restore();
      }
    } else if (bg.pattern === "crossword-blocks") {
      const cell = 0.56 * pScale * pxPerIn;
      const cols = Math.ceil(w / cell) + 1;
      const rows = Math.ceil(h / cell) + 1;
      ctx.lineWidth = Math.max(1, 0.014 * pxPerIn);
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const gx = c * cell;
          const gy = r * cell;
          const isBlock = (r * 3 + c * 5) % 7 === 0 || (r + c * 2) % 9 === 0;
          if (isBlock) {
            ctx.globalAlpha = patAlpha * 0.55;
            ctx.fillRect(gx, gy, cell, cell);
          }
          ctx.globalAlpha = patAlpha * 0.65;
          ctx.strokeRect(gx, gy, cell, cell);
        }
      }
    } else if (bg.pattern === "jigsaw-mosaic") {
      const sz = 0.92 * pScale * pxPerIn;
      const cols = Math.ceil(w / sz) + 1;
      const rows = Math.ceil(h / sz) + 1;
      ctx.lineWidth = Math.max(1.2, 0.018 * pxPerIn);
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const topTab = r === 0 ? 0 : (r + c) % 2 === 0 ? 1 : -1;
          const rightTab = (r + c) % 2 === 0 ? 1 : -1;
          const botTab = (r + 1 + c) % 2 === 0 ? -1 : 1;
          const leftTab = c === 0 ? 0 : (r + c - 1) % 2 === 0 ? -1 : 1;
          drawJigsawPiecePath(ctx, c * sz, r * sz, sz, [topTab, rightTab, botTab, leftTab]);
          if ((r + c) % 3 === 0) {
            ctx.globalAlpha = patAlpha * 0.28;
            ctx.fill();
          }
          ctx.globalAlpha = patAlpha * 0.78;
          ctx.stroke();
        }
      }
    } else if (bg.pattern === "sudoku-matrix") {
      const cell = 0.48 * pScale * pxPerIn;
      const cols = Math.ceil(w / cell) + 1;
      const rows = Math.ceil(h / cell) + 1;
      ctx.font = cssFontString("sans", true, cell * 0.52);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const gx = c * cell;
          const gy = r * cell;
          ctx.lineWidth = r % 3 === 0 || c % 3 === 0 ? Math.max(1.4, 0.016 * pxPerIn) : Math.max(0.6, 0.006 * pxPerIn);
          ctx.globalAlpha = patAlpha * (r % 3 === 0 || c % 3 === 0 ? 0.65 : 0.28);
          ctx.strokeRect(gx, gy, cell, cell);
          if ((r * 5 + c * 7) % 4 === 0) {
            ctx.globalAlpha = patAlpha * 0.62;
            ctx.fillText(String(((r * 3 + c * 2) % 9) + 1), gx + cell / 2, gy + cell * 0.53);
          }
        }
      }
    } else if (bg.pattern === "halftone-pop") {
      const step = 0.28 * pScale * pxPerIn;
      for (let y = step * 0.5; y < h; y += step) {
        const edgeDist = Math.min(y / h, (h - y) / h);
        const factor = Math.max(0, 1 - edgeDist * 2.6);
        if (factor <= 0.04) continue;
        const r = step * 0.44 * factor;
        for (let x = step * 0.5; x < w; x += step) {
          ctx.beginPath();
          ctx.arc(x + ((Math.round(y / step) % 2) * step) / 2, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (bg.pattern === "tartan-plaid") {
      const band = 0.85 * pScale * pxPerIn;
      ctx.globalAlpha = patAlpha * 0.38;
      for (let x = 0; x < w; x += band * 2) {
        ctx.fillRect(x, 0, band * 0.65, h);
      }
      for (let y = 0; y < h; y += band * 2) {
        ctx.fillRect(0, y, w, band * 0.65);
      }
      ctx.globalAlpha = patAlpha * 0.72;
      ctx.lineWidth = Math.max(1, 0.014 * pxPerIn);
      for (let x = band * 1.3; x < w; x += band * 2) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = band * 1.3; y < h; y += band * 2) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    } else if (bg.pattern === "marble-veins") {
      ctx.lineCap = "round";
      for (let v = 0; v < 14; v += 1) {
        ctx.lineWidth = Math.max(0.8, (v % 3 === 0 ? 0.022 : 0.009) * pScale * pxPerIn);
        ctx.globalAlpha = patAlpha * (v % 3 === 0 ? 0.75 : 0.38);
        ctx.beginPath();
        let py = ((v * 17) % 100) / 100 * h;
        ctx.moveTo(0, py);
        for (let seg = 1; seg <= 10; seg += 1) {
          const px = (seg / 10) * w;
          py += Math.sin(v * 2.1 + seg * 1.3) * 0.42 * pScale * pxPerIn;
          ctx.quadraticCurveTo(px - w / 20, py - Math.cos(v + seg) * 0.18 * pxPerIn, px, py);
        }
        ctx.stroke();
      }
    } else if (bg.pattern === "sunburst") {
      const cx = (spec.frontTrim.x + spec.frontTrim.w / 2) * pxPerIn;
      const cy = (spec.frontTrim.y + spec.frontTrim.h * 0.48) * pxPerIn;
      const rays = Math.max(16, Math.round(32 / pScale));
      const maxR = Math.hypot(w, h);
      for (let i = 0; i < rays; i += 2) {
        const a0 = (i / rays) * Math.PI * 2;
        const a1 = ((i + 1) / rays) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, maxR, a0, a1);
        ctx.closePath();
        ctx.fill();
      }
    } else if (bg.pattern === "dots" || bg.pattern === "confetti") {
      const step = 0.48 * pScale * pxPerIn;
      const r = 0.042 * pScale * pxPerIn;
      let idx = 0;
      for (let y = step * 0.4; y < h; y += step) {
        for (let x = step * 0.4; x < w; x += step) {
          idx += 1;
          const ox = bg.pattern === "confetti" ? Math.sin(idx * 1.9) * step * 0.22 : (idx % 2) * step * 0.25;
          ctx.beginPath();
          ctx.arc(x + ox, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (bg.pattern === "geometric" || bg.pattern === "frame-deco") {
      const step = 0.72 * pScale * pxPerIn;
      ctx.lineWidth = Math.max(1, 0.012 * pxPerIn);
      for (let x = -h; x < w + h; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + h, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x + h, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
    } else if (bg.pattern === "linen") {
      const step = 0.16 * pScale * pxPerIn;
      ctx.lineWidth = Math.max(0.7, 0.006 * pxPerIn);
      for (let y = 0; y < h; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    } else if (bg.pattern === "botanical") {
      const step = 1.15 * pScale * pxPerIn;
      ctx.lineWidth = Math.max(1, 0.014 * pxPerIn);
      for (let y = step * 0.5; y < h; y += step) {
        for (let x = step * 0.5; x < w; x += step) {
          ctx.beginPath();
          ctx.ellipse(x, y, step * 0.18, step * 0.07, -Math.PI / 4, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.ellipse(x + step * 0.14, y + step * 0.12, step * 0.16, step * 0.06, Math.PI / 5, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  // 4. Studio Atmospheric Lighting FX Overlay (Bokeh, Stardust, God Rays, Light Leaks, Spotlight, Watercolor, Noir)
  paintBackgroundLightEffect(ctx, bg, spec, w, h, pxPerIn);

  // 5. Subtle Tactile Paper / Canvas Grain
  if (bg.paperGrain && bg.paperGrain > 0) {
    const gAmt = Math.min(0.5, bg.paperGrain);
    ctx.save();
    const step = Math.max(5, 0.12 * pxPerIn);
    let idx = 0;
    for (let gy = 0; gy < h; gy += step) {
      for (let gx = 0; gx < w; gx += step) {
        idx = (idx * 1103515245 + 12345) & 0x7fffffff;
        if (idx % 3 !== 0) continue;
        ctx.fillStyle = idx % 2 === 0 ? `rgba(255,255,255,${(gAmt * 0.22).toFixed(3)})` : `rgba(15,23,42,${(gAmt * 0.24).toFixed(3)})`;
        ctx.fillRect(gx, gy, Math.max(1.2, step * 0.28), Math.max(1.2, step * 0.28));
      }
    }
    ctx.restore();
  }

  // 6. Cinema edge vignette per panel for dramatic bookstore depth!
  const vig = bg.vignetteStrength ?? 0.34;
  if (vig > 0) {
    for (const panel of [spec.backTrim, spec.frontTrim]) {
      const px = panel.x * pxPerIn;
      const py = panel.y * pxPerIn;
      const pw = panel.w * pxPerIn;
      const ph = panel.h * pxPerIn;
      const cx = px + pw / 2;
      const cy = py + ph * 0.44;
      const vg = ctx.createRadialGradient(cx, cy, Math.min(pw, ph) * 0.25, cx, cy, Math.hypot(pw, ph) * 0.65);
      vg.addColorStop(0, "rgba(0,0,0,0)");
      vg.addColorStop(1, `rgba(4, 7, 15, ${Math.min(0.78, vig).toFixed(2)})`);
      ctx.fillStyle = vg;
      ctx.fillRect(px - spec.bleed * pxPerIn, 0, pw + spec.bleed * 2 * pxPerIn, h);
    }
  }

  // Optional spine strip color (extends vertically into top & bottom bleed)
  if (bg.spineColor) {
    ctx.fillStyle = bg.spineColor;
    ctx.fillRect(spec.spineBox.x * pxPerIn, 0, spec.spineBox.w * pxPerIn, h);
  }

  // Lush corner/border decor on Front Cover (and subtle echo on Back Cover)
  if (bg.borderDecor && bg.borderDecor !== "none") {
    paintPanelBorderDecor(ctx, bg.borderDecor, spec.frontTrim, bg.accentColor, pxPerIn);
    if (bg.borderDecor === "gold-filigree" || bg.borderDecor === "autumn-foliage" || bg.borderDecor === "botanical-vines") {
      paintPanelBorderDecor(ctx, bg.borderDecor, spec.backTrim, bg.accentColor, pxPerIn);
    }
  }
}

/** 100% language-neutral, multi-layered bookstore cover illustrations. */
function paintProceduralMotif(
  ctx: CanvasRenderingContext2D,
  motif: CoverIllustrationMotif,
  palette: [string, string, string, string] | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const [c1, c2, c3, c4] = palette ?? ["#1e3a8a", "#0f172a", "#fbbf24", "#fef3c7"];

  // Rich sky-to-horizon gradient
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, c4);
  grad.addColorStop(0.52, c3);
  grad.addColorStop(1, c1);
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  const cx = x + w / 2;
  const cy = y + h / 2;
  const u = Math.min(w, h);

  ctx.save();
  if (motif === "autumn-harvest" || motif === "cozy-cottage") {
    // Warm golden sunset + layered autumn mountains + drifting crimson/gold maple leaves + cozy lantern glow
    const sunG = ctx.createRadialGradient(cx, y + h * 0.36, u * 0.04, cx, y + h * 0.36, u * 0.36);
    sunG.addColorStop(0, "#ffffff");
    sunG.addColorStop(0.45, "#fef08a");
    sunG.addColorStop(1, "rgba(251, 146, 60, 0)");
    ctx.fillStyle = sunG;
    ctx.fillRect(x, y, w, h);

    // Distant hills
    const hills: [number, number, number, string][] = [
      [cx - w * 0.22, y + h * 0.82, w * 0.72, "#c2410c"],
      [cx + w * 0.24, y + h * 0.88, w * 0.75, "#9a3412"],
      [cx, y + h * 0.98, w * 0.85, "#431407"],
    ];
    for (const [hx, hy, hr, col] of hills) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(hx, hy, hr, h * 0.34, 0, Math.PI, 0);
      ctx.fill();
    }

    // Autumn trees & cascading leaves
    const leafSpots: [number, number, number, string][] = [
      [-0.3, -0.22, 0.5, "#dc2626"],
      [0.28, -0.24, -0.6, "#ea580c"],
      [-0.18, -0.06, 0.9, "#f59e0b"],
      [0.2, -0.04, -0.9, "#b91c1c"],
      [0, -0.18, 0.2, "#fbbf24"],
      [-0.28, 0.14, 0.3, "#f97316"],
      [0.27, 0.12, -0.4, "#fde047"],
    ];
    for (const [ox, oy, ang, col] of leafSpots) {
      drawStylizedLeaf(ctx, cx + w * ox, cy + h * oy, u * 0.18, u * 0.068, ang, col, "#fef3c7");
    }

    // Warm cozy mug / pumpkin silhouette in foreground
    roundedRectPath(ctx, cx - u * 0.13, y + h * 0.63, u * 0.26, u * 0.21, u * 0.05);
    ctx.fillStyle = "#fffbeb";
    ctx.fill();
    ctx.strokeStyle = "#7c2d12";
    ctx.lineWidth = Math.max(2, u * 0.015);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + u * 0.13, y + h * 0.73, u * 0.065, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
    // Rising warm steam swirls
    ctx.strokeStyle = "#fef9c3";
    ctx.lineWidth = Math.max(2, u * 0.014);
    for (const sx of [-0.04, 0.04]) {
      ctx.beginPath();
      ctx.moveTo(cx + u * sx, y + h * 0.6);
      ctx.quadraticCurveTo(cx + u * (sx - 0.03), y + h * 0.53, cx + u * (sx + 0.02), y + h * 0.47);
      ctx.stroke();
    }
  } else if (motif === "botanical-garden" || motif === "sunny-citrus") {
    // Sunlit botanical garden conservatory
    ctx.fillStyle = "#fef9c3";
    ctx.beginPath();
    ctx.arc(cx, y + h * 0.32, u * 0.24, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#166534";
    ctx.beginPath();
    ctx.ellipse(cx - w * 0.2, y + h * 0.9, w * 0.65, h * 0.36, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = "#064e3b";
    ctx.beginPath();
    ctx.ellipse(cx + w * 0.22, y + h * 0.96, w * 0.68, h * 0.34, 0, Math.PI, 0);
    ctx.fill();

    // Lush layered blooms
    const flowers = [
      { fx: cx - u * 0.24, fy: cy + u * 0.05, r: u * 0.11, col: "#fb7185", ctr: "#fef08a" },
      { fx: cx, fy: cy - u * 0.06, r: u * 0.145, col: "#fffbeb", ctr: "#f59e0b" },
      { fx: cx + u * 0.24, fy: cy + u * 0.07, r: u * 0.115, col: "#fde047", ctr: "#b45309" },
    ];
    ctx.strokeStyle = "#4ade80";
    ctx.lineWidth = Math.max(2.2, u * 0.018);
    for (const fl of flowers) {
      ctx.beginPath();
      ctx.moveTo(fl.fx, y + h);
      ctx.quadraticCurveTo(fl.fx + u * 0.03, (fl.fy + y + h) / 2, fl.fx, fl.fy);
      ctx.stroke();
      drawStylizedLeaf(ctx, fl.fx - fl.r * 0.6, (fl.fy + y + h) * 0.52, u * 0.14, u * 0.048, -0.5, "#22c55e", "#dcfce7");
      drawStylizedLeaf(ctx, fl.fx + fl.r * 0.6, (fl.fy + y + h) * 0.56, u * 0.14, u * 0.048, 0.5, "#16a34a", "#dcfce7");
      ctx.fillStyle = fl.col;
      for (let p = 0; p < 8; p += 1) {
        const ang = (p / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(
          fl.fx + Math.cos(ang) * fl.r * 0.68,
          fl.fy + Math.sin(ang) * fl.r * 0.68,
          fl.r * 0.5,
          fl.r * 0.28,
          ang,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.fillStyle = fl.ctr;
      ctx.beginPath();
      ctx.arc(fl.fx, fl.fy, fl.r * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (motif === "coastal-travel") {
    ctx.fillStyle = "#fef08a";
    ctx.beginPath();
    ctx.arc(cx + u * 0.12, y + h * 0.32, u * 0.22, 0, Math.PI * 2);
    ctx.fill();
    const waveCols = ["#2dd4bf", "#0d9488", "#115e59"];
    waveCols.forEach((wc, row) => {
      ctx.fillStyle = wc;
      const wy = y + h * (0.6 + row * 0.12);
      ctx.beginPath();
      ctx.moveTo(x, wy);
      for (let sx = 0; sx <= 4; sx += 1) {
        const px = x + (sx / 4) * w;
        ctx.quadraticCurveTo(px - w / 8, wy - u * 0.055, px, wy);
      }
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x, y + h);
      ctx.closePath();
      ctx.fill();
    });
    // Graceful sailboat
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(cx - u * 0.02, y + h * 0.22);
    ctx.lineTo(cx - u * 0.02, y + h * 0.57);
    ctx.lineTo(cx - u * 0.24, y + h * 0.57);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#fb7185";
    ctx.beginPath();
    ctx.moveTo(cx + u * 0.015, y + h * 0.28);
    ctx.lineTo(cx + u * 0.015, y + h * 0.57);
    ctx.lineTo(cx + u * 0.18, y + h * 0.57);
    ctx.closePath();
    ctx.fill();
  } else if (motif === "mystery-noir") {
    const nightG = ctx.createLinearGradient(x, y, x, y + h);
    nightG.addColorStop(0, "#18181b");
    nightG.addColorStop(1, "#450a0a");
    ctx.fillStyle = nightG;
    ctx.fillRect(x, y, w, h);

    ctx.fillStyle = "#fde68a";
    ctx.beginPath();
    ctx.arc(cx + u * 0.22, y + h * 0.26, u * 0.16, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#09090b";
    const blocks = [0.28, 0.46, 0.36, 0.58, 0.42, 0.32];
    blocks.forEach((bh, idx) => {
      const bw = w / blocks.length;
      ctx.fillRect(x + idx * bw, y + h * (1 - bh), bw + 1, h * bh);
    });

    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = Math.max(3, u * 0.038);
    ctx.fillStyle = "rgba(251, 191, 36, 0.2)";
    ctx.beginPath();
    ctx.arc(cx - u * 0.05, cy - u * 0.02, u * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + u * 0.11, cy + u * 0.14);
    ctx.lineTo(cx + u * 0.28, cy + u * 0.31);
    ctx.stroke();
  } else if (motif === "celestial-night") {
    const skyG = ctx.createRadialGradient(cx, cy * 0.9, u * 0.05, cx, cy, u * 0.7);
    skyG.addColorStop(0, "#4338ca");
    skyG.addColorStop(1, "#0f0d2e");
    ctx.fillStyle = skyG;
    ctx.fillRect(x, y, w, h);
    // Golden crescent moon + radiating constellation rings
    ctx.strokeStyle = "rgba(253, 230, 138, 0.35)";
    ctx.lineWidth = Math.max(1.2, u * 0.01);
    ctx.beginPath();
    ctx.arc(cx, cy, u * 0.34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#fde68a";
    ctx.beginPath();
    ctx.arc(cx, cy, u * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#312e81";
    ctx.beginPath();
    ctx.arc(cx + u * 0.08, cy - u * 0.05, u * 0.18, 0, Math.PI * 2);
    ctx.fill();
    for (const [sx, sy, sr] of [
      [-0.28, -0.22, 0.04],
      [0.28, -0.18, 0.035],
      [-0.24, 0.24, 0.03],
      [0.25, 0.22, 0.045],
      [0.05, -0.32, 0.028],
    ]) {
      drawFourPointStar(ctx, cx + u * sx, cy + u * sy, u * sr, "#fef9c3");
    }
  } else {
    // Classic Royal / Sudoku Zen / Playful / Crossword: ornate mandala compass & radiant starburst crest (zero English text!)
    const crestG = ctx.createRadialGradient(cx, cy, u * 0.04, cx, cy, u * 0.58);
    crestG.addColorStop(0, c2);
    crestG.addColorStop(1, c1);
    ctx.fillStyle = crestG;
    ctx.fillRect(x, y, w, h);

    ctx.strokeStyle = c3;
    ctx.lineWidth = Math.max(2, u * 0.016);
    for (const rMul of [0.38, 0.31, 0.18]) {
      ctx.beginPath();
      ctx.arc(cx, cy, u * rMul, 0, Math.PI * 2);
      ctx.stroke();
    }
    // 12-petal gold rosette
    ctx.fillStyle = c4;
    ctx.globalAlpha = 0.9;
    for (let i = 0; i < 12; i += 1) {
      const ang = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(
        cx + Math.cos(ang) * u * 0.22,
        cy + Math.sin(ang) * u * 0.22,
        u * 0.09,
        u * 0.036,
        ang,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawFourPointStar(ctx, cx, cy, u * 0.14, c3);
    drawFourPointStar(ctx, cx, cy, u * 0.08, "#ffffff");
  }
  ctx.restore();
}

interface PositionedGlyph {
  ch: string;
  isSpace: boolean;
  cx: number;
  cy: number;
  rotRad: number;
  charW: number;
  wordStart: boolean;
  nonSpaceIdx: number;
}

function measureSpacedTextWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  letterSpacingPx: number,
  wordSpacingPx: number,
  scaleX: number,
): number {
  const chars = Array.from(text);
  if (!chars.length) return 0;
  let total = 0;
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    total += ctx.measureText(ch).width * scaleX;
    if (ch === " ") total += wordSpacingPx;
    if (i < chars.length - 1) total += letterSpacingPx;
  }
  return total;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  maxWidthPx: number,
  letterSpacingPx = 0,
  wordSpacingPx = 0,
  scaleX = 1,
  verticalStack = false,
): string[] {
  if (verticalStack) {
    const clean = rawText.replace(/\r?\n/g, " ").trim();
    const out: string[] = [];
    for (const ch of Array.from(clean)) {
      if (ch === " ") {
        if (out[out.length - 1] !== "") out.push("");
      } else {
        out.push(ch);
      }
    }
    return out.length ? out : [""];
  }

  const paragraphs = rawText.split(/\r?\n/);
  const lines: string[] = [];
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push("");
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = words[0] ?? "";
    for (let i = 1; i < words.length; i += 1) {
      const candidate = `${current} ${words[i]}`;
      if (measureSpacedTextWidth(ctx, candidate, letterSpacingPx, wordSpacingPx, scaleX) <= maxWidthPx || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function buildTextFillStyle(
  ctx: CanvasRenderingContext2D,
  layer: CoverTextLayer,
  leftX: number,
  topY: number,
  rightX: number,
  bottomY: number,
): string | CanvasGradient {
  const mode = layer.fillMode;
  const baseColor = layer.color;
  if (!mode || mode === "solid") return baseColor;
  if (mode === "custom-gradient") {
    const stops = resolveGradientStops(
      layer.gradientStops,
      baseColor,
      layer.gradientMidColor,
      layer.gradientEndColor || baseColor,
    );
    return createSingleCanvasGradient(ctx, {
      kind: layer.gradientKind ?? "linear",
      stops,
      x: leftX,
      y: topY,
      w: Math.max(4, rightX - leftX),
      h: Math.max(4, bottomY - topY),
      angleDeg: layer.gradientAngleDeg ?? 90,
      centerX: layer.gradientCenterX ?? 0.5,
      centerY: layer.gradientCenterY ?? 0.5,
      radiusScale: layer.gradientRadius ?? 1,
    });
  }
  const cx = (leftX + rightX) / 2;
  const cy = (topY + bottomY) / 2;
  const rx = Math.max(4, (rightX - leftX) / 2);
  const ry = Math.max(4, (bottomY - topY) / 2);
  const rad = (((layer.gradientAngleDeg ?? 90) * Math.PI) / 180);
  const dx = Math.cos(rad) * rx;
  const dy = Math.sin(rad) * ry;
  const g = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
  if (mode === "gold-foil") {
    g.addColorStop(0, "#fffbeb");
    g.addColorStop(0.28, "#fde047");
    g.addColorStop(0.52, "#f59e0b");
    g.addColorStop(0.76, "#fef08a");
    g.addColorStop(1, "#b45309");
    return g;
  }
  if (mode === "silver-foil") {
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.45, "#cbd5e1");
    g.addColorStop(0.72, "#f8fafc");
    g.addColorStop(1, "#64748b");
    return g;
  }
  if (mode === "sunset-gold") {
    g.addColorStop(0, "#fef9c3");
    g.addColorStop(0.45, "#facc15");
    g.addColorStop(1, "#ea580c");
    return g;
  }
  if (mode === "ivory-sheen") {
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.65, "#fffbeb");
    g.addColorStop(1, "#fde68a");
    return g;
  }
  if (mode === "coral-pop") {
    g.addColorStop(0, "#fff1f2");
    g.addColorStop(0.45, "#fda4af");
    g.addColorStop(1, "#f43f5e");
    return g;
  }
  if (mode === "emerald-gold") {
    g.addColorStop(0, "#fef9c3");
    g.addColorStop(0.55, "#6ee7b7");
    g.addColorStop(1, "#10b981");
    return g;
  }
  return baseColor;
}

function layoutLineGlyphs(
  ctx: CanvasRenderingContext2D,
  line: string,
  anchorX: number,
  centerX: number,
  ly: number,
  boxWidthPx: number,
  fontPx: number,
  align: "left" | "center" | "right",
  letterSpacingPx: number,
  wordSpacingPx: number,
  scaleX: number,
  warp: CoverTextLayer["textWarp"],
  curveStrength: number,
): { glyphs: PositionedGlyph[]; lineWidth: number; startX: number } {
  const chars = Array.from(line);
  if (!chars.length) return { glyphs: [], lineWidth: 0, startX: anchorX };
  const widths = chars.map((ch) => ctx.measureText(ch).width * scaleX + (ch === " " ? wordSpacingPx : 0));
  const totalW = widths.reduce((a, b) => a + b, 0) + Math.max(0, chars.length - 1) * letterSpacingPx;

  const activeWarp = warp ?? (Math.abs(curveStrength) >= 4 ? "arch" : "none");
  const strength = Math.max(-100, Math.min(100, curveStrength || 0));

  if (activeWarp === "arch" && Math.abs(strength) >= 4) {
    const sagitta = (Math.abs(strength) / 100) * Math.max(18, boxWidthPx * 0.18);
    const chord = Math.max(totalW, boxWidthPx * 0.65);
    const radius = (chord * chord) / (8 * sagitta) + sagitta / 2;
    const upward = strength > 0;
    const arcCenterY = upward ? ly + radius - sagitta * 0.45 : ly - radius + sagitta * 0.45;
    const totalAngle = totalW / radius;
    let angle = upward ? -Math.PI / 2 - totalAngle / 2 : Math.PI / 2 + totalAngle / 2;
    const glyphs: PositionedGlyph[] = [];
    let nsIdx = 0;
    for (let i = 0; i < chars.length; i += 1) {
      const halfStep = widths[i] / 2 / radius;
      angle += upward ? halfStep : -halfStep;
      const px = centerX + Math.cos(angle) * radius;
      const py = arcCenterY + Math.sin(angle) * radius;
      const isSpace = chars[i] === " ";
      glyphs.push({
        ch: chars[i],
        isSpace,
        cx: px,
        cy: py,
        rotRad: upward ? angle + Math.PI / 2 : angle - Math.PI / 2,
        charW: widths[i],
        wordStart: !isSpace && (i === 0 || chars[i - 1] === " "),
        nonSpaceIdx: isSpace ? -1 : nsIdx++,
      });
      const restStep = (widths[i] / 2 + letterSpacingPx) / radius;
      angle += upward ? restStep : -restStep;
    }
    return { glyphs, lineWidth: totalW, startX: centerX - totalW / 2 };
  }

  const startX = align === "center" ? anchorX - totalW / 2 : align === "right" ? anchorX - totalW : anchorX;
  let cursor = startX;
  const glyphs: PositionedGlyph[] = [];
  let nsIdx = 0;
  const ampPx = (strength / 100) * Math.max(fontPx * 0.65, boxWidthPx * 0.1);

  for (let i = 0; i < chars.length; i += 1) {
    const cx = cursor + widths[i] / 2;
    const u = totalW > 1 ? (cx - startX) / totalW : 0.5;
    let dy = 0;
    let rotRad = 0;
    if (activeWarp === "wave" && Math.abs(strength) >= 2) {
      dy = Math.sin(u * Math.PI * 2) * ampPx * 0.65;
      rotRad = Math.cos(u * Math.PI * 2) * (strength / 100) * 0.18;
    } else if (activeWarp === "rise" && Math.abs(strength) >= 2) {
      dy = (0.5 - u) * ampPx * 1.1;
    } else if (activeWarp === "bounce" && Math.abs(strength) >= 2 && chars[i] !== " ") {
      dy = (nsIdx % 2 === 0 ? -1 : 1) * Math.abs(ampPx) * 0.36;
      rotRad = (nsIdx % 2 === 0 ? -1 : 1) * (strength / 100) * 0.08;
    }
    const isSpace = chars[i] === " ";
    glyphs.push({
      ch: chars[i],
      isSpace,
      cx,
      cy: ly + dy,
      rotRad,
      charW: widths[i],
      wordStart: !isSpace && (i === 0 || chars[i - 1] === " "),
      nonSpaceIdx: isSpace ? -1 : nsIdx++,
    });
    cursor += widths[i] + letterSpacingPx;
  }
  return { glyphs, lineWidth: totalW, startX };
}

function drawPositionedGlyphs(
  ctx: CanvasRenderingContext2D,
  glyphs: PositionedGlyph[],
  ox: number,
  oy: number,
  scaleX: number,
  scaleY: number,
  italic: boolean,
  mode: "fill" | "stroke",
) {
  ctx.textAlign = "center";
  for (const g of glyphs) {
    if (g.isSpace) continue;
    ctx.save();
    ctx.translate(g.cx + ox, g.cy + oy);
    if (g.rotRad) ctx.rotate(g.rotRad);
    if (italic) ctx.transform(1, 0, -0.2, 1, 0, 0);
    if (scaleX !== 1 || scaleY !== 1) ctx.scale(scaleX, scaleY);
    if (mode === "stroke") ctx.strokeText(g.ch, 0, 0);
    else ctx.fillText(g.ch, 0, 0);
    ctx.restore();
  }
}

function paintLetterPlates(
  ctx: CanvasRenderingContext2D,
  glyphs: PositionedGlyph[],
  fontPx: number,
  scaleX: number,
  scaleY: number,
  mode: NonNullable<CoverTextLayer["letterPlateMode"]>,
  fillCol: string,
  borderCol: string,
) {
  if (mode === "none") return;
  const tileW = Math.max(fontPx * 0.92 * scaleX, fontPx * 0.82);
  const tileH = fontPx * 1.08 * scaleY;
  const scores = [1, 3, 2, 4, 1, 8, 2, 5];
  let wordClue = 1;

  for (const g of glyphs) {
    if (g.isSpace) continue;
    ctx.save();
    ctx.translate(g.cx, g.cy);
    if (g.rotRad) ctx.rotate(g.rotRad);

    if (mode === "scrabble-tiles") {
      const r = Math.min(tileW, tileH) * 0.16;
      ctx.shadowColor = "rgba(4, 7, 15, 0.36)";
      ctx.shadowBlur = Math.max(3, tileH * 0.1);
      ctx.shadowOffsetY = Math.max(1.5, tileH * 0.06);
      roundedRectPath(ctx, -tileW / 2, -tileH / 2 + tileH * 0.08, tileW, tileH, r);
      ctx.fillStyle = "#78350f";
      ctx.fill();
      ctx.shadowColor = "transparent";
      roundedRectPath(ctx, -tileW / 2, -tileH / 2, tileW, tileH, r);
      ctx.fillStyle = fillCol;
      ctx.fill();
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = Math.max(1, tileH * 0.045);
      ctx.stroke();
      ctx.fillStyle = "#451a03";
      ctx.font = cssFontString("sans", true, Math.max(4, tileH * 0.17));
      ctx.textAlign = "right";
      ctx.textBaseline = "bottom";
      ctx.fillText(String(scores[g.nonSpaceIdx % scores.length]), tileW * 0.41, tileH * 0.44);
    } else if (mode === "crossword-squares") {
      ctx.shadowColor = "rgba(4, 7, 15, 0.28)";
      ctx.shadowBlur = Math.max(2, tileH * 0.08);
      ctx.shadowOffsetY = Math.max(1, tileH * 0.04);
      ctx.fillStyle = fillCol;
      ctx.fillRect(-tileW / 2, -tileH / 2, tileW, tileH);
      ctx.shadowColor = "transparent";
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = Math.max(1.2, tileH * 0.055);
      ctx.strokeRect(-tileW / 2, -tileH / 2, tileW, tileH);
      if (g.wordStart) {
        ctx.fillStyle = borderCol;
        ctx.font = cssFontString("sans", true, Math.max(4, tileH * 0.18));
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText(String(wordClue++), -tileW * 0.42, -tileH * 0.43);
      }
    } else if (mode === "circle-pills") {
      const rad = Math.max(tileW, tileH) * 0.54;
      ctx.shadowColor = "rgba(4, 7, 15, 0.34)";
      ctx.shadowBlur = Math.max(3, rad * 0.16);
      ctx.shadowOffsetY = Math.max(1.5, rad * 0.08);
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.fillStyle = fillCol;
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = Math.max(1.4, rad * 0.09);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function paintTextBackingPlate(
  ctx: CanvasRenderingContext2D,
  layer: CoverTextLayer,
  x: number,
  y: number,
  w: number,
  h: number,
  pxPerIn: number,
) {
  if (!layer.plateColor) return;
  ctx.save();
  ctx.globalAlpha *= Math.max(0.1, Math.min(1, layer.plateOpacity ?? 1));
  if (layer.shadow) {
    ctx.shadowColor = "rgba(9, 13, 22, 0.35)";
    ctx.shadowBlur = Math.max(3, 0.08 * pxPerIn);
    ctx.shadowOffsetY = Math.max(1.5, 0.03 * pxPerIn);
  }
  const shape = layer.plateShape ?? "rounded";
  const rad = shape === "pill" ? h / 2 : (layer.plateRadiusIn ?? 0.14) * pxPerIn;

  if (shape === "ribbon-notch") {
    const notch = Math.min(h * 0.34, w * 0.06);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w - notch, y + h / 2);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x + notch, y + h / 2);
    ctx.closePath();
  } else if (shape === "slanted-tag") {
    const slant = Math.min(h * 0.32, w * 0.06);
    ctx.beginPath();
    ctx.moveTo(x + slant, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w - slant, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
  } else {
    roundedRectPath(ctx, x, y, w, h, rad);
  }

  ctx.fillStyle = layer.plateColor;
  ctx.fill();
  ctx.shadowColor = "transparent";
  if (layer.plateBorderColor) {
    ctx.strokeStyle = layer.plateBorderColor;
    ctx.lineWidth = Math.max(1.2, (1.8 / PT) * pxPerIn);
    ctx.stroke();
    if (shape === "double-border") {
      const ins = Math.min(w, h) * 0.08;
      roundedRectPath(ctx, x + ins, y + ins, w - ins * 2, h - ins * 2, Math.max(0, rad - ins * 0.6));
      ctx.lineWidth = Math.max(0.8, (1 / PT) * pxPerIn);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Multi-pass bookstore display typography renderer (Glow + Sticker Halo + 3D Extrusion + Letter Tiles + Warps + Foil Gradient). */
function paintTextLayer(ctx: CanvasRenderingContext2D, layer: CoverTextLayer, rect: RectIn, pxPerIn: number) {
  const raw = layer.uppercase ? layer.text.toUpperCase() : layer.text;
  if (!raw.trim()) return;

  const x = rect.x * pxPerIn;
  const y = rect.y * pxPerIn;
  const w = rect.w * pxPerIn;
  const h = rect.h * pxPerIn;
  const fontPx = (layer.fontSizePt / PT) * pxPerIn;
  const scaleX = Math.max(0.55, Math.min(1.65, layer.letterScaleX ?? 1));
  const scaleY = Math.max(0.55, Math.min(1.65, layer.letterScaleY ?? 1));

  ctx.save();
  if (layer.anchor === "spine") {
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate(Math.PI / 2);
    ctx.font = cssFontString(layer.font, layer.bold, fontPx);
    ctx.fillStyle = layer.color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(raw.replace(/\s+/g, " ").trim(), 0, 0, h * 0.96);
    ctx.restore();
    return;
  }

  // Optional background pill/ribbon/tag plate
  paintTextBackingPlate(ctx, layer, x, y, w, h, pxPerIn);

  let activeFontPx = fontPx;
  ctx.font = cssFontString(layer.font, layer.bold, activeFontPx);
  const lineHFactor = layer.lineHeight || (layer.verticalStack ? 1.02 : 1.1);
  const extraTileGapEm =
    layer.letterPlateMode && layer.letterPlateMode !== "none"
      ? Math.max(layer.letterSpacingEm || 0, 0.24)
      : layer.letterSpacingEm || 0;
  let letterSpacingPx = extraTileGapEm * activeFontPx;
  let wordSpacingPx = (layer.wordSpacingEm || 0) * activeFontPx;

  let lines = wrapTextLines(
    ctx,
    raw,
    Math.max(24, w * 0.96),
    letterSpacingPx,
    wordSpacingPx,
    scaleX,
    Boolean(layer.verticalStack),
  );

  // Only auto-shrink initial template text that hasn't had manual spacing/size overrides
  if (!layer.disableAutoShrink && !layer.verticalStack) {
    while (lines.length * activeFontPx * scaleY * lineHFactor > h * 1.16 && activeFontPx > 8 * (pxPerIn / PT)) {
      activeFontPx *= 0.92;
      ctx.font = cssFontString(layer.font, layer.bold, activeFontPx);
      letterSpacingPx = extraTileGapEm * activeFontPx;
      wordSpacingPx = (layer.wordSpacingEm || 0) * activeFontPx;
      lines = wrapTextLines(ctx, raw, Math.max(24, w * 0.96), letterSpacingPx, wordSpacingPx, scaleX, false);
    }
  }

  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;

  const lineStep = activeFontPx * scaleY * lineHFactor;
  const totalBlockH = lines.length * lineStep;
  const startY = y + (h - totalBlockH) / 2 + lineStep / 2;
  const effectiveAlign = layer.verticalStack ? "center" : layer.align;
  const anchorX = effectiveAlign === "left" ? x + w * 0.02 : effectiveAlign === "right" ? x + w * 0.98 : x + w / 2;

  const innerStrokePx = layer.strokeWidthPt && layer.strokeColor ? (layer.strokeWidthPt / PT) * pxPerIn : 0;
  const outerStrokePx =
    layer.outerStrokeWidthPt && layer.outerStrokeColor
      ? ((layer.outerStrokeWidthPt + (layer.strokeWidthPt || 0)) / PT) * pxPerIn
      : 0;
  const extrudePx = layer.extrudeDepthPt ? (layer.extrudeDepthPt / PT) * pxPerIn : 0;
  const extRad = (((layer.extrudeAngleDeg ?? 52) * Math.PI) / 180);
  const extCos = Math.cos(extRad);
  const extSin = Math.sin(extRad);

  let maxLineW = 0;

  lines.forEach((ln, idx) => {
    if (!ln) return;
    const ly = startY + idx * lineStep;
    const { glyphs, lineWidth, startX: lnStartX } = layoutLineGlyphs(
      ctx,
      ln,
      anchorX,
      x + w / 2,
      ly,
      w,
      activeFontPx,
      effectiveAlign,
      letterSpacingPx,
      wordSpacingPx,
      scaleX,
      layer.verticalStack ? "none" : layer.textWarp,
      layer.curveStrength ?? 0,
    );
    if (lineWidth > maxLineW) maxLineW = lineWidth;

    // 0. Optional Individual Letter Tiles (Scrabble 3D tiles, Crossword squares, Circle pills)
    if (layer.letterPlateMode && layer.letterPlateMode !== "none") {
      paintLetterPlates(
        ctx,
        glyphs,
        activeFontPx,
        scaleX,
        scaleY,
        layer.letterPlateMode,
        layer.letterPlateColor || (layer.letterPlateMode === "scrabble-tiles" ? "#fef3c7" : "#ffffff"),
        layer.letterPlateBorderColor || (layer.letterPlateMode === "scrabble-tiles" ? "#d97706" : "#0f172a"),
      );
    }

    const emit = (ox: number, oy: number, mode: "fill" | "stroke") => {
      drawPositionedGlyphs(ctx, glyphs, ox, oy, scaleX, scaleY, Boolean(layer.italic), mode);
    };

    // 1. Ambient / Neon Glow + Drop Shadow base
    if ((layer.glowBlurPt && layer.glowColor) || (layer.shadow && !layer.plateColor && (!layer.letterPlateMode || layer.letterPlateMode === "none"))) {
      ctx.save();
      if (layer.glowBlurPt && layer.glowColor) {
        ctx.shadowColor = layer.glowColor;
        ctx.shadowBlur = (layer.glowBlurPt / PT) * pxPerIn;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
      } else {
        ctx.shadowColor = layer.shadowColor || "rgba(4, 7, 15, 0.55)";
        ctx.shadowBlur =
          layer.shadowBlurPt !== undefined ? (layer.shadowBlurPt / PT) * pxPerIn : Math.max(3, activeFontPx * 0.16);
        ctx.shadowOffsetX = layer.shadowOffsetXPt !== undefined ? (layer.shadowOffsetXPt / PT) * pxPerIn : 0;
        ctx.shadowOffsetY =
          layer.shadowOffsetYPt !== undefined
            ? (layer.shadowOffsetYPt / PT) * pxPerIn
            : Math.max(1.5, activeFontPx * 0.08 + extrudePx * 0.55);
      }
      ctx.fillStyle = layer.extrudeColor || layer.strokeColor || layer.color;
      ctx.strokeStyle = layer.extrudeColor || layer.strokeColor || layer.color;
      ctx.lineWidth = Math.max(2, innerStrokePx);
      emit(extrudePx * extCos * 0.6, extrudePx * extSin * 0.6, layer.hollow ? "stroke" : "fill");
      ctx.restore();
    }

    // 2. Die-cut Outer Sticker Halo (wraps both the 3D extrusion and main glyphs!)
    if (outerStrokePx > 0 && layer.outerStrokeColor) {
      ctx.save();
      ctx.strokeStyle = layer.outerStrokeColor;
      ctx.lineWidth = outerStrokePx;
      if (extrudePx > 0) {
        const steps = Math.max(2, Math.min(18, Math.ceil(extrudePx / 1.5)));
        for (let s = steps; s >= 1; s -= 2) {
          const t = (s / steps) * extrudePx;
          emit(extCos * t, extSin * t, "stroke");
        }
      }
      emit(0, 0, "stroke");
      ctx.restore();
    }

    // 3. Solid 3D Block Extrusion
    if (extrudePx > 0.5) {
      ctx.save();
      const exCol = layer.extrudeColor || "#090d16";
      ctx.fillStyle = exCol;
      ctx.strokeStyle = exCol;
      ctx.lineWidth = Math.max(1, innerStrokePx);
      const steps = Math.max(2, Math.min(26, Math.ceil(extrudePx)));
      for (let s = steps; s >= 1; s -= 1) {
        const t = (s / steps) * extrudePx;
        const ox = extCos * t;
        const oy = extSin * t;
        if (innerStrokePx > 0 || layer.hollow) emit(ox, oy, "stroke");
        if (!layer.hollow) emit(ox, oy, "fill");
      }
      ctx.restore();
    }

    const fillStyle = buildTextFillStyle(
      ctx,
      layer,
      x,
      ly - activeFontPx * scaleY * 0.55,
      x + w,
      ly + activeFontPx * scaleY * 0.55,
    );

    if (layer.hollow) {
      ctx.save();
      const mainRingW = Math.max(2, innerStrokePx || (3 / PT) * pxPerIn);
      ctx.strokeStyle = fillStyle;
      ctx.lineWidth = mainRingW;
      emit(0, 0, "stroke");
      if (layer.strokeColor && layer.strokeColor !== layer.color) {
        ctx.strokeStyle = layer.strokeColor;
        ctx.lineWidth = Math.max(1, mainRingW * 0.36);
        emit(0, 0, "stroke");
      }
      ctx.restore();
    } else {
      // 4. Crisp Inner Contour Stroke
      if (innerStrokePx > 0 && layer.strokeColor) {
        ctx.save();
        ctx.strokeStyle = layer.strokeColor;
        ctx.lineWidth = innerStrokePx;
        emit(0, 0, "stroke");
        ctx.restore();
      }

      // 5. Metallic Foil / Gradient / Solid Letter Fill
      ctx.save();
      ctx.fillStyle = fillStyle;
      emit(0, 0, "fill");
      ctx.restore();
    }

    // 6. Optional Underline / Double-Underline per line
    if (layer.decorLine === "underline" || layer.decorLine === "double-underline") {
      ctx.save();
      const uy = ly + activeFontPx * scaleY * 0.54;
      const rw = Math.max(1.5, activeFontPx * 0.075);
      ctx.strokeStyle = fillStyle;
      ctx.lineWidth = rw;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(lnStartX, uy);
      ctx.lineTo(lnStartX + lineWidth, uy);
      ctx.stroke();
      if (layer.decorLine === "double-underline") {
        ctx.lineWidth = Math.max(1, rw * 0.5);
        ctx.beginPath();
        ctx.moveTo(lnStartX, uy + rw * 1.9);
        ctx.lineTo(lnStartX + lineWidth, uy + rw * 1.9);
        ctx.stroke();
      }
      ctx.restore();
    }
  });

  // Top & Bottom Editorial Title Bars across the whole text block
  if (layer.decorLine === "top-bottom-bars" && lines.length > 0) {
    ctx.save();
    const barW = Math.min(w * 0.96, Math.max(maxLineW * 1.08, w * 0.5));
    const bx0 = effectiveAlign === "left" ? anchorX : effectiveAlign === "right" ? anchorX - barW : x + (w - barW) / 2;
    const topBarY = startY - activeFontPx * scaleY * 0.68;
    const botBarY = startY + (lines.length - 1) * lineStep + activeFontPx * scaleY * 0.68;
    ctx.strokeStyle = layer.plateBorderColor || layer.color;
    ctx.lineWidth = Math.max(1.8, activeFontPx * 0.08);
    ctx.beginPath();
    ctx.moveTo(bx0, topBarY);
    ctx.lineTo(bx0 + barW, topBarY);
    ctx.moveTo(bx0, botBarY);
    ctx.lineTo(bx0 + barW, botBarY);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

function paintBadgeLayer(ctx: CanvasRenderingContext2D, layer: CoverBadgeLayer, rect: RectIn, pxPerIn: number) {
  const x = rect.x * pxPerIn;
  const y = rect.y * pxPerIn;
  const w = rect.w * pxPerIn;
  const h = rect.h * pxPerIn;
  const cx = x + w / 2;
  const cy = y + h / 2;

  ctx.save();
  if (layer.shadow) {
    ctx.shadowColor = "rgba(4, 7, 15, 0.42)";
    ctx.shadowBlur = layer.shadowBlurPt !== undefined ? (layer.shadowBlurPt / PT) * pxPerIn : Math.max(4, 0.1 * pxPerIn);
    ctx.shadowOffsetX = layer.shadowOffsetXPt !== undefined ? (layer.shadowOffsetXPt / PT) * pxPerIn : 0;
    ctx.shadowOffsetY = layer.shadowOffsetYPt !== undefined ? (layer.shadowOffsetYPt / PT) * pxPerIn : Math.max(2, 0.04 * pxPerIn);
  }

  const isCustomBadgeGradient =
    layer.fillMode === "linear" ||
    layer.fillMode === "reflected" ||
    layer.fillMode === "radial" ||
    layer.fillMode === "diamond" ||
    layer.fillMode === "conic";

  // Rich metallic-style sheen on gold/amber seals or themed ribbons
  const useGoldFoil =
    layer.fillMode === "gold-foil" ||
    (!layer.fillMode &&
      (layer.fillColor.toLowerCase() === "#f59e0b" || layer.fillColor.toLowerCase() === "#fbbf24"));
  if (useGoldFoil) {
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, "#fef08a");
    g.addColorStop(0.5, "#f59e0b");
    g.addColorStop(1, "#b45309");
    ctx.fillStyle = g;
  } else if (layer.fillMode === "crimson-ribbon") {
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, "#ef4444");
    g.addColorStop(0.5, "#dc2626");
    g.addColorStop(1, "#991b1b");
    ctx.fillStyle = g;
  } else if (layer.fillMode === "royal-ribbon") {
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, "#3b82f6");
    g.addColorStop(0.5, "#1d4ed8");
    g.addColorStop(1, "#1e3a8a");
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = layer.fillColor;
  }

  const fillBadgePath = (traceBadge: () => void) => {
    if (isCustomBadgeGradient && layer.style !== "outline-pill") {
      const stops = resolveGradientStops(
        layer.gradientStops,
        layer.fillColor,
        undefined,
        layer.secondaryColor || "#0f172a",
      );
      fillRegionWithUniversalGradient(
        ctx,
        {
          kind: layer.fillMode as UniversalGradientKind,
          stops,
          x,
          y,
          w,
          h,
          angleDeg: layer.gradientAngleDeg ?? 90,
          centerX: layer.gradientCenterX ?? 0.5,
          centerY: layer.gradientCenterY ?? 0.5,
          radiusScale: layer.gradientRadius ?? 1,
        },
        traceBadge,
      );
      return;
    }
    traceBadge();
    if (layer.style !== "outline-pill") ctx.fill();
  };

  ctx.strokeStyle = layer.borderColor;
  ctx.lineWidth = Math.max(1.8, (2.4 / PT) * pxPerIn);

  if (layer.style === "starburst" || layer.style === "seal") {
    const points = layer.style === "starburst" ? 22 : 16;
    const outerR = Math.min(w, h) / 2;
    const innerR = outerR * (layer.style === "starburst" ? 0.84 : 0.91);
    const traceSeal = () => {
      ctx.beginPath();
      for (let i = 0; i < points * 2; i += 1) {
        const r = i % 2 === 0 ? outerR : innerR;
        const ang = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
        const px = cx + Math.cos(ang) * r;
        const py = cy + Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    };
    fillBadgePath(traceSeal);
    ctx.shadowColor = "transparent";
    traceSeal();
    ctx.stroke();

    // Inner coin ring for extra polish
    ctx.beginPath();
    ctx.arc(cx, cy, innerR * 0.88, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(0.8, (1 / PT) * pxPerIn);
    ctx.stroke();
  } else if (layer.style === "ribbon") {
    const notch = Math.min(h * 0.34, w * 0.055);
    const traceRibbon = () => {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x + w - notch, cy);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x, y + h);
      ctx.lineTo(x + notch, cy);
      ctx.closePath();
    };
    fillBadgePath(traceRibbon);
    ctx.shadowColor = "transparent";
    traceRibbon();
    ctx.stroke();
  } else {
    const tracePill = () => roundedRectPath(ctx, x, y, w, h, layer.style === "banner" ? 0.08 * pxPerIn : h / 2);
    fillBadgePath(tracePill);
    ctx.shadowColor = "transparent";
    tracePill();
    ctx.stroke();
  }

  const mainFontPx = (layer.fontSizePt / PT) * pxPerIn;
  ctx.fillStyle = layer.textColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  if (layer.subtext && (layer.style === "starburst" || layer.style === "seal")) {
    ctx.font = cssFontString(layer.font, true, mainFontPx);
    ctx.fillText(layer.text.toUpperCase(), cx, cy - mainFontPx * 0.42, w * 0.74);
    ctx.font = cssFontString("legible", true, mainFontPx * 0.64);
    ctx.fillText(layer.subtext.toUpperCase(), cx, cy + mainFontPx * 0.52, w * 0.72);
  } else {
    ctx.font = cssFontString(layer.font, true, mainFontPx);
    ctx.fillText(layer.text.toUpperCase(), cx, cy + mainFontPx * 0.03, w * 0.88);
  }

  ctx.restore();
}

function fillShapeContour(
  ctx: CanvasRenderingContext2D,
  layer: CoverShapeLayer,
  x: number,
  y: number,
  w: number,
  h: number,
  traceContour: () => void,
): void {
  const mode = layer.fillMode ?? "solid";
  if (mode === "gold-foil") {
    const g = ctx.createLinearGradient(x, y, x + w * 0.35, y + h);
    g.addColorStop(0, "#fffbeb");
    g.addColorStop(0.28, "#fde047");
    g.addColorStop(0.52, "#f59e0b");
    g.addColorStop(0.78, "#fef08a");
    g.addColorStop(1, "#b45309");
    traceContour();
    ctx.fillStyle = g;
    ctx.fill();
    return;
  }
  if (
    mode === "linear" ||
    mode === "reflected" ||
    mode === "radial" ||
    mode === "diamond" ||
    mode === "conic"
  ) {
    const stops = resolveGradientStops(
      layer.gradientStops,
      layer.fillColor,
      layer.midColor,
      layer.secondaryColor || layer.strokeColor || "#0f172a",
    );
    fillRegionWithUniversalGradient(
      ctx,
      {
        kind: mode,
        stops,
        x,
        y,
        w,
        h,
        angleDeg: layer.gradientAngleDeg ?? (mode === "reflected" ? 90 : 135),
        centerX: layer.gradientCenterX ?? 0.5,
        centerY: layer.gradientCenterY ?? 0.5,
        radiusScale: layer.gradientRadius ?? 1,
      },
      traceContour,
    );
    return;
  }
  traceContour();
  ctx.fillStyle = layer.fillColor;
  ctx.fill();
}

function applyStrokeDash(ctx: CanvasRenderingContext2D, style: CoverShapeLayer["strokeStyle"], lineW: number) {
  if (style === "dashed") ctx.setLineDash([lineW * 3.2, lineW * 2]);
  else if (style === "dotted") ctx.setLineDash([lineW * 1.1, lineW * 1.8]);
  else ctx.setLineDash([]);
}

export function defaultPuzzlePropColors(shape: CoverShapeKind): {
  fillColor: string;
  secondaryColor: string;
  strokeColor: string;
} {
  switch (shape) {
    case "prop-pencil-classic":
      return { fillColor: "#f472b6", secondaryColor: "#1e293b", strokeColor: "#facc15" };
    case "prop-colored-pencils":
      return { fillColor: "#f43f5e", secondaryColor: "#2563eb", strokeColor: "#f59e0b" };
    case "prop-sharpener-shavings":
      return { fillColor: "#ef4444", secondaryColor: "#1e293b", strokeColor: "#eab308" };
    case "prop-sharpener-metal":
      return { fillColor: "#e2e8f0", secondaryColor: "#334155", strokeColor: "#f59e0b" };
    case "prop-pencil-shavings":
      return { fillColor: "#fde68a", secondaryColor: "#78350f", strokeColor: "#ef4444" };
    case "prop-highlighter-pen":
      return { fillColor: "#fef08a", secondaryColor: "#1e293b", strokeColor: "#facc15" };
    case "prop-fountain-pen":
      return { fillColor: "#f8fafc", secondaryColor: "#0f172a", strokeColor: "#fbbf24" };
    case "prop-eraser-block":
      return { fillColor: "#f472b6", secondaryColor: "#ffffff", strokeColor: "#1e3a8a" };
    case "prop-reading-glasses":
      return { fillColor: "#e0f2fe", secondaryColor: "#29180e", strokeColor: "#fbbf24" };
    case "prop-coffee-mug":
      return { fillColor: "#fffbeb", secondaryColor: "#3b1909", strokeColor: "#d97706" };
    case "prop-paper-crossword":
    case "prop-paper-wordsearch":
    case "prop-paper-sudoku":
    case "prop-spiral-notepad":
      return { fillColor: "#ffffff", secondaryColor: "#0f172a", strokeColor: "#f59e0b" };
    case "prop-paper-graph":
      return { fillColor: "#fffdf7", secondaryColor: "#334155", strokeColor: "#38bdf8" };
    case "prop-sticky-note":
      return { fillColor: "#fef08a", secondaryColor: "#1e293b", strokeColor: "#dc2626" };
    case "prop-washi-tape":
      return { fillColor: "#fde68a", secondaryColor: "#78350f", strokeColor: "#f59e0b" };
    case "prop-paperclip-brass":
      return { fillColor: "#fef9c3", secondaryColor: "#78350f", strokeColor: "#eab308" };
    case "booster-large-print-eye":
      return { fillColor: "#0f172a", secondaryColor: "#ffffff", strokeColor: "#facc15" };
    case "booster-difficulty-meter":
      return { fillColor: "#0f172a", secondaryColor: "#ffffff", strokeColor: "#38bdf8" };
    case "booster-solutions-check":
      return { fillColor: "#064e3b", secondaryColor: "#ffffff", strokeColor: "#34d399" };
    case "booster-gift-bow":
      return { fillColor: "#fffbeb", secondaryColor: "#7f1d1d", strokeColor: "#dc2626" };
    case "booster-trophy-brain":
      return { fillColor: "#fef9c3", secondaryColor: "#1e293b", strokeColor: "#f59e0b" };
    case "booster-spiral-strip":
      return { fillColor: "#e2e8f0", secondaryColor: "#1e293b", strokeColor: "#94a3b8" };
    case "booster-brain-health":
      return { fillColor: "#312e81", secondaryColor: "#ffffff", strokeColor: "#fde047" };
    case "booster-new-release":
      return { fillColor: "#991b1b", secondaryColor: "#ffffff", strokeColor: "#fde047" };
    case "booster-hours-fun":
      return { fillColor: "#0f172a", secondaryColor: "#ffffff", strokeColor: "#fb923c" };
    case "booster-travel-size":
      return { fillColor: "#0c4a6e", secondaryColor: "#ffffff", strokeColor: "#38bdf8" };
    case "fig-maple-leaf":
      return { fillColor: "#dc2626", secondaryColor: "#7f1d1d", strokeColor: "#f59e0b" };
    case "fig-sunflower":
      return { fillColor: "#facc15", secondaryColor: "#451a03", strokeColor: "#d97706" };
    case "fig-rose-bloom":
      return { fillColor: "#e11d48", secondaryColor: "#15803d", strokeColor: "#fda4af" };
    case "fig-monstera-leaf":
      return { fillColor: "#15803d", secondaryColor: "#052e16", strokeColor: "#86efac" };
    case "fig-laurel-wreath":
      return { fillColor: "#fbbf24", secondaryColor: "#78350f", strokeColor: "#fef08a" };
    case "fig-pine-tree":
      return { fillColor: "#166534", secondaryColor: "#78350f", strokeColor: "#4ade80" };
    case "fig-butterfly":
      return { fillColor: "#f97316", secondaryColor: "#1e1b4b", strokeColor: "#fde047" };
    case "fig-cozy-cat":
      return { fillColor: "#334155", secondaryColor: "#0f172a", strokeColor: "#f59e0b" };
    case "fig-paw-print":
      return { fillColor: "#78350f", secondaryColor: "#451a03", strokeColor: "#fbbf24" };
    case "fig-songbird":
      return { fillColor: "#0284c7", secondaryColor: "#0f172a", strokeColor: "#fbbf24" };
    case "fig-snowflake":
      return { fillColor: "#e0f2fe", secondaryColor: "#0284c7", strokeColor: "#38bdf8" };
    case "fig-compass-rose":
      return { fillColor: "#fffbeb", secondaryColor: "#1e293b", strokeColor: "#d97706" };
    case "fig-lighthouse":
      return { fillColor: "#ffffff", secondaryColor: "#1e293b", strokeColor: "#dc2626" };
    case "fig-vintage-key":
      return { fillColor: "#fbbf24", secondaryColor: "#78350f", strokeColor: "#fef08a" };
    case "fig-chess-knight":
      return { fillColor: "#1e293b", secondaryColor: "#0f172a", strokeColor: "#fbbf24" };
    case "fig-brain-gears":
      return { fillColor: "#0d9488", secondaryColor: "#134e4a", strokeColor: "#fbbf24" };
    case "fig-stopwatch":
      return { fillColor: "#f8fafc", secondaryColor: "#0f172a", strokeColor: "#ef4444" };
    case "fig-royal-crown":
      return { fillColor: "#fbbf24", secondaryColor: "#78350f", strokeColor: "#dc2626" };
    case "fig-cozy-teapot":
      return { fillColor: "#38bdf8", secondaryColor: "#1e3a8a", strokeColor: "#fbbf24" };
    case "fig-retro-vinyl":
      return { fillColor: "#1e293b", secondaryColor: "#0f172a", strokeColor: "#f43f5e" };
    case "fig-game-dice":
      return { fillColor: "#ffffff", secondaryColor: "#1e293b", strokeColor: "#dc2626" };
    case "fig-travel-airplane":
      return { fillColor: "#f8fafc", secondaryColor: "#1e3a8a", strokeColor: "#38bdf8" };
    case "fig-daisy-flower":
      return { fillColor: "#ffffff", secondaryColor: "#15803d", strokeColor: "#facc15" };
    case "fig-oak-acorn":
      return { fillColor: "#b45309", secondaryColor: "#451a03", strokeColor: "#65a30d" };
    case "fig-playful-dog":
      return { fillColor: "#d97706", secondaryColor: "#451a03", strokeColor: "#ef4444" };
    case "fig-wise-owl":
      return { fillColor: "#475569", secondaryColor: "#0f172a", strokeColor: "#fbbf24" };
    case "fig-honey-bee":
      return { fillColor: "#facc15", secondaryColor: "#1e1b4b", strokeColor: "#e0f2fe" };
    case "fig-hot-air-balloon":
      return { fillColor: "#ef4444", secondaryColor: "#78350f", strokeColor: "#fde047" };
    case "fig-nautical-anchor":
      return { fillColor: "#1e3a8a", secondaryColor: "#0f172a", strokeColor: "#fbbf24" };
    case "fig-sailboat":
      return { fillColor: "#ffffff", secondaryColor: "#1e3a8a", strokeColor: "#ef4444" };
    case "fig-mystery-padlock":
      return { fillColor: "#fbbf24", secondaryColor: "#1e293b", strokeColor: "#94a3b8" };
    case "fig-idea-bulb":
      return { fillColor: "#fef08a", secondaryColor: "#334155", strokeColor: "#f59e0b" };
    case "fig-hourglass":
      return { fillColor: "#e0f2fe", secondaryColor: "#78350f", strokeColor: "#fbbf24" };
    case "fig-diamond-gem":
      return { fillColor: "#38bdf8", secondaryColor: "#0369a1", strokeColor: "#e0f2fe" };
    case "fig-music-notes":
      return { fillColor: "#f43f5e", secondaryColor: "#881337", strokeColor: "#fde047" };
    case "fig-open-journal":
      return { fillColor: "#fffbeb", secondaryColor: "#1e3a8a", strokeColor: "#ef4444" };
    default:
      return { fillColor: "#fffbeb", secondaryColor: "#0f172a", strokeColor: "#f59e0b" };
  }
}

export function isPuzzleVectorShape(shape: CoverShapeKind): boolean {
  return (
    shape === "crossword-grid" ||
    shape === "crossword-tiles" ||
    shape === "wordsearch-highlight" ||
    shape === "sudoku-grid" ||
    shape === "jigsaw-trio" ||
    shape === "jigsaw-glossy" ||
    shape === "open-book-spread" ||
    shape === "fanned-crosswords-pencil" ||
    shape === "detective-dossier" ||
    shape === "hanging-flag" ||
    shape === "mini-books-bundle" ||
    shape === "magnifier-clue" ||
    shape === "brain-crest" ||
    shape === "pencil-star" ||
    shape.startsWith("prop-") ||
    shape.startsWith("fig-") ||
    shape.startsWith("booster-")
  );
}

function drawJigsawPiecePath(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  sz: number,
  tabs: [number, number, number, number], // top, right, bottom, left: 1=out, -1=in, 0=flat
) {
  const t = sz * 0.22;
  ctx.beginPath();
  ctx.moveTo(px, py);
  // Top edge
  if (tabs[0] === 0) {
    ctx.lineTo(px + sz, py);
  } else {
    const d = -tabs[0] * t;
    ctx.lineTo(px + sz * 0.36, py);
    ctx.bezierCurveTo(px + sz * 0.34, py + d, px + sz * 0.66, py + d, px + sz * 0.64, py);
    ctx.lineTo(px + sz, py);
  }
  // Right edge
  if (tabs[1] === 0) {
    ctx.lineTo(px + sz, py + sz);
  } else {
    const d = tabs[1] * t;
    ctx.lineTo(px + sz, py + sz * 0.36);
    ctx.bezierCurveTo(px + sz + d, py + sz * 0.34, px + sz + d, py + sz * 0.66, px + sz, py + sz * 0.64);
    ctx.lineTo(px + sz, py + sz);
  }
  // Bottom edge
  if (tabs[2] === 0) {
    ctx.lineTo(px, py + sz);
  } else {
    const d = tabs[2] * t;
    ctx.lineTo(px + sz * 0.64, py + sz);
    ctx.bezierCurveTo(px + sz * 0.66, py + sz + d, px + sz * 0.34, py + sz + d, px + sz * 0.36, py + sz);
    ctx.lineTo(px, py + sz);
  }
  // Left edge
  if (tabs[3] === 0) {
    ctx.lineTo(px, py);
  } else {
    const d = -tabs[3] * t;
    ctx.lineTo(px, py + sz * 0.64);
    ctx.bezierCurveTo(px + d, py + sz * 0.66, px + d, py + sz * 0.34, px, py + sz * 0.36);
    ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function paintPuzzleVectorGraphic(
  ctx: CanvasRenderingContext2D,
  layer: CoverShapeLayer,
  x: number,
  y: number,
  w: number,
  h: number,
  pxPerIn: number,
) {
  const cFill = layer.fillColor || "#fffbeb";
  const cSec = layer.secondaryColor || "#0f172a";
  const cAcc = layer.strokeColor || "#f59e0b";
  const u = Math.min(w, h);
  const words = (layer.labelText || "")
    .toUpperCase()
    .split(/[^A-ZÑÁÉÍÓÚÜ0-9]+/)
    .filter(Boolean);

  ctx.save();
  if (layer.shadow !== false) {
    ctx.shadowColor = "rgba(4, 7, 15, 0.4)";
    ctx.shadowBlur =
      layer.shadowBlurPt !== undefined ? (layer.shadowBlurPt / PT) * pxPerIn : Math.max(4, u * 0.055);
    ctx.shadowOffsetX =
      layer.shadowOffsetXPt !== undefined ? (layer.shadowOffsetXPt / PT) * pxPerIn : 0;
    ctx.shadowOffsetY =
      layer.shadowOffsetYPt !== undefined ? (layer.shadowOffsetYPt / PT) * pxPerIn : Math.max(2, u * 0.028);
  }

  if (layer.shape === "crossword-grid") {
    const n = 5;
    const cell = (u * 0.88) / n;
    const gx = x + (w - cell * n) / 2;
    const gy = y + (h - cell * n) / 2;
    const wAcross = (words[0] || "CROSS").padEnd(5, "S").slice(0, 5);
    const wDown = (words[1] || "SMART").padEnd(5, "T").slice(0, 5);
    const blocks = new Set(["0,1", "0,4", "2,0", "2,4", "4,0", "4,3"]);

    // Backing board
    roundedRectPath(ctx, gx - cell * 0.14, gy - cell * 0.14, cell * n + cell * 0.28, cell * n + cell * 0.28, cell * 0.2);
    ctx.fillStyle = cSec;
    ctx.fill();
    ctx.shadowColor = "transparent";

    let clueNum = 1;
    for (let r = 0; r < n; r += 1) {
      for (let c = 0; c < n; c += 1) {
        const cx2 = gx + c * cell;
        const cy2 = gy + r * cell;
        const isBlack = blocks.has(`${r},${c}`);
        if (isBlack) {
          ctx.fillStyle = cSec;
          ctx.fillRect(cx2, cy2, cell, cell);
        } else {
          const isHighlight = r === 1 || c === 2;
          ctx.fillStyle = r === 1 ? cAcc : cFill;
          ctx.fillRect(cx2, cy2, cell, cell);
          ctx.strokeStyle = cSec;
          ctx.lineWidth = Math.max(1, cell * 0.06);
          ctx.strokeRect(cx2, cy2, cell, cell);

          if (r === 0 || c === 0 || blocks.has(`${r - 1},${c}`) || blocks.has(`${r},${c - 1}`)) {
            ctx.fillStyle = r === 1 ? cSec : "#475569";
            ctx.font = cssFontString("sans", true, cell * 0.2);
            ctx.textAlign = "left";
            ctx.textBaseline = "top";
            ctx.fillText(String(clueNum++), cx2 + cell * 0.08, cy2 + cell * 0.06);
          }

          let ch = "";
          const wMini = (words[2] || (layer.labelText === "" ? "" : "FUN")).slice(0, 3);
          if (r === 1) ch = wAcross[c] ?? "";
          else if (c === 2) ch = wDown[r] ?? "";
          else if (r === 3 && c >= 1 && c <= 3) ch = wMini[c - 1] ?? "";
          if (ch) {
            ctx.fillStyle = isHighlight && r === 1 ? cSec : cSec;
            ctx.font = cssFontString("poster", true, cell * 0.56);
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(ch, cx2 + cell / 2, cy2 + cell * 0.56);
          }
        }
      }
    }
    ctx.strokeStyle = cAcc;
    ctx.lineWidth = Math.max(1.5, cell * 0.09);
    roundedRectPath(ctx, gx - cell * 0.14, gy - cell * 0.14, cell * n + cell * 0.28, cell * n + cell * 0.28, cell * 0.2);
    ctx.stroke();
  } else if (layer.shape === "crossword-tiles") {
    // 3D Wooden / Ivory Scrabble-style Intersecting Crossword Tiles!
    const wHoriz = (words[0] || "PUZZLE").slice(0, 6);
    const wVert = (words[1] || "BRAIN").slice(0, 5);
    const cols = Math.max(5, wHoriz.length);
    const rows = Math.max(5, wVert.length);
    const tile = Math.min((w * 0.9) / cols, (h * 0.88) / rows);
    const ox = x + (w - cols * tile) / 2;
    const oy = y + (h - rows * tile) / 2;
    const crossCol = Math.min(cols - 2, 2);
    const crossRow = Math.min(rows - 2, 2);

    const drawTile = (tx: number, ty: number, letter: string, pts: number, gold: boolean) => {
      const pad = tile * 0.05;
      const tw2 = tile - pad * 2;
      // 3D bottom bevel
      roundedRectPath(ctx, tx + pad, ty + pad + tile * 0.09, tw2, tw2, tile * 0.16);
      ctx.fillStyle = gold ? "#92400e" : cSec;
      ctx.fill();
      // Top face
      roundedRectPath(ctx, tx + pad, ty + pad, tw2, tw2, tile * 0.16);
      ctx.fillStyle = gold ? cAcc : cFill;
      ctx.fill();
      ctx.strokeStyle = gold ? "#ffffff" : cAcc;
      ctx.lineWidth = Math.max(1, tile * 0.05);
      ctx.stroke();
      // Letter
      ctx.fillStyle = cSec;
      ctx.font = cssFontString("poster", true, tile * 0.54);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(letter, tx + tile / 2, ty + tile * 0.5);
      // Tile score subscript
      ctx.font = cssFontString("sans", true, tile * 0.18);
      ctx.textAlign = "right";
      ctx.fillText(String(pts), tx + tile - pad * 2.1, ty + tile - pad * 2.2);
    };

    ctx.shadowColor = "transparent";
    const scores = [1, 3, 10, 2, 1, 4, 8];
    for (let r = 0; r < wVert.length; r += 1) {
      if (r === crossRow) continue;
      drawTile(ox + crossCol * tile, oy + r * tile, wVert[r], scores[r % scores.length], false);
    }
    for (let c = 0; c < wHoriz.length; c += 1) {
      drawTile(ox + c * tile, oy + crossRow * tile, wHoriz[c], scores[(c + 2) % scores.length], c === crossCol);
    }
  } else if (layer.shape === "wordsearch-highlight") {
    const n = 6;
    const cell = (u * 0.86) / n;
    const gx = x + (w - cell * n) / 2;
    const gy = y + (h - cell * n) / 2;
    roundedRectPath(ctx, gx - cell * 0.25, gy - cell * 0.25, cell * n + cell * 0.5, cell * n + cell * 0.5, cell * 0.28);
    ctx.fillStyle = cFill;
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = cAcc;
    ctx.lineWidth = Math.max(1.6, cell * 0.1);
    ctx.stroke();

    const wTop = (words[0] || "SEARCH").slice(0, n);
    const wBot = (words[1] || "PUZZLE").slice(0, n);
    const wDiag = (words[2] || words[0] || "SOLVE").slice(0, 5);

    // 3 colorful translucent word-search pill highlights sized to actual words!
    const pills: [number, number, number, number, string][] = [
      [0, 1, Math.max(1, wTop.length - 1), 1, cAcc],
      [1, 0, Math.min(n - 1, Math.max(2, wDiag.length)), Math.min(n - 2, Math.max(1, wDiag.length - 1)), "#10b981"],
      [0, 4, Math.max(1, wBot.length - 1), 4, "#fb7185"],
    ];
    for (const [c1, r1, c2, r2, col] of pills) {
      ctx.save();
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.42;
      ctx.lineCap = "round";
      ctx.lineWidth = cell * 0.74;
      ctx.beginPath();
      ctx.moveTo(gx + (c1 + 0.5) * cell, gy + (r1 + 0.5) * cell);
      ctx.lineTo(gx + (c2 + 0.5) * cell, gy + (r2 + 0.5) * cell);
      ctx.stroke();
      ctx.restore();
    }

    const filler = `${words.join("")}AEIOULRSTNMPDCBFGHJQVZ`;
    ctx.fillStyle = cSec;
    ctx.font = cssFontString("legible", true, cell * 0.52);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let r = 0; r < n; r += 1) {
      for (let c = 0; c < n; c += 1) {
        let ch = filler[(r * 5 + c * 3) % filler.length] || "A";
        if (r === 1 && c < wTop.length) ch = wTop[c];
        else if (r === 4 && c < wBot.length) ch = wBot[c];
        else if (c - r === 1 && r < wDiag.length) ch = wDiag[r];
        ctx.fillText(ch, gx + (c + 0.5) * cell, gy + (r + 0.53) * cell);
      }
    }
  } else if (layer.shape === "sudoku-grid") {
    const n = 9;
    const cell = (u * 0.88) / n;
    const gx = x + (w - cell * n) / 2;
    const gy = y + (h - cell * n) / 2;
    roundedRectPath(ctx, gx - cell * 0.25, gy - cell * 0.25, cell * n + cell * 0.5, cell * n + cell * 0.5, cell * 0.28);
    ctx.fillStyle = cFill;
    ctx.fill();
    ctx.shadowColor = "transparent";

    // Highlight center 3x3 box softly
    ctx.fillStyle = cAcc;
    ctx.globalAlpha = 0.22;
    ctx.fillRect(gx + cell * 3, gy + cell * 3, cell * 3, cell * 3);
    ctx.globalAlpha = 1;

    const digits: Record<string, string> = {
      "0,0": "5", "0,1": "3", "0,4": "7",
      "1,0": "6", "1,3": "1", "1,4": "9", "1,5": "5",
      "2,1": "9", "2,2": "8", "2,7": "6",
      "3,0": "8", "3,4": "6", "3,8": "3",
      "4,0": "4", "4,3": "8", "4,5": "3", "4,8": "1",
      "5,0": "7", "5,4": "2", "5,8": "6",
      "6,1": "6", "6,6": "2", "6,7": "8",
      "7,3": "4", "7,4": "1", "7,5": "9", "7,8": "5",
      "8,4": "8", "8,7": "7", "8,8": "9",
    };

    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = Math.max(0.6, cell * 0.05);
    ctx.font = cssFontString("sans", true, cell * 0.6);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let r = 0; r < 9; r += 1) {
      for (let c = 0; c < 9; c += 1) {
        ctx.strokeRect(gx + c * cell, gy + r * cell, cell, cell);
        const d = digits[`${r},${c}`];
        if (d) {
          ctx.fillStyle = cSec;
          ctx.fillText(d, gx + (c + 0.5) * cell, gy + (r + 0.54) * cell);
        }
      }
    }

    ctx.strokeStyle = cSec;
    ctx.lineWidth = Math.max(1.5, cell * 0.14);
    for (let i = 0; i <= 3; i += 1) {
      ctx.beginPath();
      ctx.moveTo(gx + i * 3 * cell, gy);
      ctx.lineTo(gx + i * 3 * cell, gy + 9 * cell);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(gx, gy + i * 3 * cell);
      ctx.lineTo(gx + 9 * cell, gy + i * 3 * cell);
      ctx.stroke();
    }
  } else if (layer.shape === "jigsaw-trio") {
    const sz = u * 0.36;
    const ox = x + (w - sz * 2) / 2;
    const oy = y + (h - sz * 2) / 2;
    const pieces: [number, number, [number, number, number, number], string, number][] = [
      [ox, oy, [0, 1, 1, 0], cAcc, 0],
      [ox + sz, oy, [0, 0, -1, -1], cFill, 0],
      [ox, oy + sz, [-1, 1, 0, 0], cSec, 0],
      [ox + sz * 1.08, oy + sz * 1.06, [1, 0, 0, -1], "#fb7185", 0.12],
    ];
    for (const [px, py, tabs, col, rot] of pieces) {
      ctx.save();
      if (rot) {
        ctx.translate(px + sz / 2, py + sz / 2);
        ctx.rotate(rot);
        ctx.translate(-(px + sz / 2), -(py + sz / 2));
      }
      drawJigsawPiecePath(ctx, px, py, sz, tabs);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(1.2, sz * 0.045);
      ctx.stroke();
      ctx.restore();
    }
  } else if (layer.shape === "magnifier-clue") {
    const cx = x + w * 0.42;
    const cy = y + h * 0.42;
    const r = u * 0.31;
    // Turned walnut & brass handle
    ctx.save();
    ctx.translate(cx + r * 0.72, cy + r * 0.72);
    ctx.rotate(Math.PI / 4);
    const hw = r * 0.36;
    const hl = r * 1.18;
    const hg = ctx.createLinearGradient(0, -hw / 2, 0, hw / 2);
    hg.addColorStop(0, "#7c3f18");
    hg.addColorStop(0.32, "#b46532");
    hg.addColorStop(0.8, "#3b1908");
    hg.addColorStop(1, "#230e04");
    roundedRectPath(ctx, 0, -hw / 2, hl, hw, hw * 0.42);
    ctx.fillStyle = hg;
    ctx.fill();
    ctx.shadowColor = "transparent";
    // Brass ferrule & end pommel
    ctx.fillStyle = cAcc || "#f59e0b";
    ctx.fillRect(0, -hw * 0.46, hl * 0.18, hw * 0.92);
    roundedRectPath(ctx, hl * 0.84, -hw * 0.48, hl * 0.16, hw * 0.96, hw * 0.3);
    ctx.fill();
    ctx.restore();

    // Optical glass lens + magnified clue grid inside
    const lg = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.28, r * 0.08, cx, cy, r);
    lg.addColorStop(0, "#ffffff");
    lg.addColorStop(0.7, cFill || "#f0f9ff");
    lg.addColorStop(1, "#bae6fd");
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = lg;
    ctx.fill();
    ctx.clip();
    ctx.strokeStyle = "rgba(100, 116, 139, 0.28)";
    ctx.lineWidth = Math.max(0.8, r * 0.03);
    const gStep = r * 0.42;
    for (let gx2 = cx - r; gx2 <= cx + r; gx2 += gStep) {
      ctx.beginPath();
      ctx.moveTo(gx2, cy - r);
      ctx.lineTo(gx2, cy + r);
      ctx.stroke();
    }
    for (let gy2 = cy - r; gy2 <= cy + r; gy2 += gStep) {
      ctx.beginPath();
      ctx.moveTo(cx - r, gy2);
      ctx.lineTo(cx + r, gy2);
      ctx.stroke();
    }
    // Clue word (never chops "PISTA"!)
    const clueText = layer.labelText === "" ? "" : (words[0] || "CLUE").slice(0, 8);
    if (clueText) {
      const cluePx = Math.min(r * 0.72, (r * 1.56) / Math.max(3, clueText.length * 0.68));
      ctx.fillStyle = cSec || "#0f172a";
      ctx.font = cssFontString("poster", true, cluePx);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(clueText, cx, cy + r * 0.04, r * 1.62);
    }
    ctx.restore();

    // 3D Bevelled Brass Rim + Specular Lens Reflection
    const rg = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    rg.addColorStop(0, "#fef08a");
    rg.addColorStop(0.45, cAcc || "#f59e0b");
    rg.addColorStop(0.8, "#92400e");
    rg.addColorStop(1, "#fde047");
    ctx.strokeStyle = rg;
    ctx.lineWidth = r * 0.22;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.82)";
    ctx.lineCap = "round";
    ctx.lineWidth = r * 0.085;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.74, -Math.PI * 0.82, -Math.PI * 0.36);
    ctx.stroke();
  } else if (layer.shape === "brain-crest") {
    const cx = x + w / 2;
    const cy = y + h * 0.48;
    const r = u * 0.28;
    // Radiant rays
    ctx.strokeStyle = cAcc;
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(1.6, u * 0.032);
    for (let i = 0; i < 9; i += 1) {
      const a = -Math.PI - 0.15 + (i / 8) * (Math.PI + 0.3);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 1.22, cy + Math.sin(a) * r * 1.22);
      ctx.lineTo(cx + Math.cos(a) * r * 1.48, cy + Math.sin(a) * r * 1.48);
      ctx.stroke();
    }
    // Bulb globe
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = cFill;
    ctx.fill();
    ctx.strokeStyle = cAcc;
    ctx.lineWidth = Math.max(2, u * 0.04);
    ctx.stroke();
    // Screw base
    roundedRectPath(ctx, cx - r * 0.45, cy + r * 0.85, r * 0.9, r * 0.42, r * 0.12);
    ctx.fillStyle = cSec;
    ctx.fill();
    // Inner puzzle star
    drawFourPointStar(ctx, cx, cy, r * 0.55, cAcc);
  } else if (layer.shape === "pencil-star") {
    const cx = x + w / 2;
    const cy = y + h / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-Math.PI / 5);
    const pw = u * 0.17;
    const ph = u * 0.78;
    // 3-facet hexagonal body
    ctx.fillStyle = cAcc || "#f59e0b";
    ctx.fillRect(-pw / 2, -ph * 0.34, pw, ph * 0.64);
    ctx.shadowColor = "transparent";
    ctx.fillStyle = "rgba(255,255,255,0.34)";
    ctx.fillRect(-pw / 2, -ph * 0.34, pw * 0.32, ph * 0.64);
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    ctx.fillRect(pw * 0.18, -ph * 0.34, pw * 0.32, ph * 0.64);
    // Chrome ferrule + bevelled eraser
    roundedRectPath(ctx, -pw / 2, -ph * 0.55, pw, ph * 0.16, pw * 0.28);
    ctx.fillStyle = "#f472b6";
    ctx.fill();
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(-pw / 2, -ph * 0.42, pw, ph * 0.09);
    // Cedar wood cone + graphite point
    ctx.beginPath();
    ctx.moveTo(-pw / 2, ph * 0.3);
    ctx.lineTo(pw / 2, ph * 0.3);
    ctx.lineTo(0, ph * 0.55);
    ctx.closePath();
    ctx.fillStyle = "#fde68a";
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-pw * 0.2, ph * 0.45);
    ctx.lineTo(pw * 0.2, ph * 0.45);
    ctx.lineTo(0, ph * 0.55);
    ctx.closePath();
    ctx.fillStyle = cSec || "#1e293b";
    ctx.fill();
    ctx.restore();
    drawFourPointStar(ctx, x + w * 0.22, y + h * 0.24, u * 0.11, cAcc || "#f59e0b");
    drawFourPointStar(ctx, x + w * 0.78, y + h * 0.72, u * 0.13, "#fde047");
  } else if (layer.shape === "open-book-spread") {
    // Realistic 3D open 2-page paperback puzzle book + colored pencils (like NEW 2027 10,000 UNIQUE WORDS!)
    const cx = x + w / 2;
    const cy = y + h * 0.54;
    const bw = w * 0.92;
    const bh = h * 0.82;
    const halfW = bw * 0.48;
    const archH = bh * 0.08;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.045);

    // Outer hardcover/paperback jacket rim peeking underneath
    ctx.fillStyle = cSec;
    roundedRectPath(ctx, -halfW - bw * 0.022, -bh * 0.44, bw * 1.005, bh * 0.92, u * 0.03);
    ctx.fill();
    ctx.shadowColor = "transparent";

    // Stacked paper thickness layers on left & right outer edges
    for (let s = 3; s >= 1; s -= 1) {
      const off = s * (bh * 0.018);
      ctx.fillStyle = s % 2 === 0 ? "#cbd5e1" : "#f1f5f9";
      ctx.beginPath();
      ctx.moveTo(0, -bh * 0.42 + off);
      ctx.quadraticCurveTo(-halfW * 0.5, -bh * 0.42 - archH + off, -halfW, -bh * 0.36 + off);
      ctx.lineTo(-halfW, bh * 0.42 + off);
      ctx.quadraticCurveTo(-halfW * 0.5, bh * 0.36 - archH + off, 0, bh * 0.44 + off);
      ctx.quadraticCurveTo(halfW * 0.5, bh * 0.36 - archH + off, halfW, bh * 0.42 + off);
      ctx.lineTo(halfW, -bh * 0.36 + off);
      ctx.quadraticCurveTo(halfW * 0.5, -bh * 0.42 - archH + off, 0, -bh * 0.42 + off);
      ctx.closePath();
      ctx.fill();
    }

    // Top open left & right pages
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(0, -bh * 0.42);
      ctx.quadraticCurveTo(dir * halfW * 0.48, -bh * 0.42 - archH, dir * halfW, -bh * 0.36);
      ctx.lineTo(dir * halfW, bh * 0.4);
      ctx.quadraticCurveTo(dir * halfW * 0.48, bh * 0.34 - archH, 0, bh * 0.42);
      ctx.closePath();
      const pg = ctx.createLinearGradient(0, 0, dir * halfW, 0);
      pg.addColorStop(0, "#e2e8f0");
      pg.addColorStop(0.14, cFill);
      pg.addColorStop(0.88, "#ffffff");
      pg.addColorStop(1, "#f1f5f9");
      ctx.fillStyle = pg;
      ctx.fill();
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = Math.max(1, u * 0.008);
      ctx.stroke();

      // Miniature word-search grid printed on each open page!
      const gCols = 9;
      const gRows = 8;
      const cell = Math.min((halfW * 0.76) / gCols, (bh * 0.54) / gRows);
      const gx0 = dir < 0 ? -halfW * 0.88 : halfW * 0.12;
      const gy0 = -bh * 0.3;

      // Page header rule
      ctx.fillStyle = cAcc;
      ctx.fillRect(gx0, gy0 - cell * 0.85, cell * gCols, cell * 0.42);

      const pageHeroWord = (dir < 0 ? words[0] : words[1] || words[0] || "").slice(0, 7);
      const pageDiagWord = (dir < 0 ? words[1] || words[0] : words[2] || words[0] || "").slice(0, 5);
      const heroEndCol = Math.max(2, Math.min(gCols - 1, 1 + Math.max(3, pageHeroWord.length) - 1));

      // Circled found words on page (sized to match the actual highlighted word!)
      ctx.save();
      ctx.strokeStyle = dir < 0 ? cAcc : "#3b82f6";
      ctx.globalAlpha = 0.42;
      ctx.lineCap = "round";
      ctx.lineWidth = cell * 0.68;
      ctx.beginPath();
      ctx.moveTo(gx0 + cell * 1.5, gy0 + cell * 1.5);
      ctx.lineTo(gx0 + cell * (heroEndCol + 0.5), gy0 + cell * 1.5);
      ctx.stroke();
      ctx.strokeStyle = "#10b981";
      ctx.beginPath();
      ctx.moveTo(gx0 + cell * 2.5, gy0 + cell * 2.5);
      ctx.lineTo(gx0 + cell * 6.5, gy0 + cell * 6.5);
      ctx.stroke();
      ctx.restore();

      const sampleStr = `${words.join("")}AEIOULRSTNMPDCBFGHJQVZ`;
      ctx.fillStyle = "#1e293b";
      ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
      ctx.lineWidth = Math.max(0.5, cell * 0.04);
      ctx.font = cssFontString("legible", true, cell * 0.56);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let r = 0; r < gRows; r += 1) {
        for (let c = 0; c < gCols; c += 1) {
          const px2 = gx0 + c * cell;
          const py2 = gy0 + r * cell + Math.sin(((c + 0.5) / gCols) * Math.PI) * (-archH * 0.28);
          ctx.strokeRect(px2, py2, cell, cell);
          let ch = sampleStr[(r * 5 + c * 3 + (dir > 0 ? 7 : 0)) % sampleStr.length] || "A";
          if (pageHeroWord && r === 1 && c >= 1 && c < 1 + pageHeroWord.length) {
            ch = pageHeroWord[c - 1];
          } else if (pageDiagWord && r >= 2 && r < 2 + pageDiagWord.length && c === r) {
            ch = pageDiagWord[r - 2];
          }
          ctx.fillText(ch, px2 + cell / 2, py2 + cell * 0.54);
        }
      }

      // Word list lines at bottom of each page
      ctx.fillStyle = "#64748b";
      for (let col = 0; col < 3; col += 1) {
        for (let ln = 0; ln < 2; ln += 1) {
          ctx.fillRect(
            gx0 + col * (cell * 3.1),
            gy0 + gRows * cell + cell * (0.45 + ln * 0.42),
            cell * 2.3,
            Math.max(1.2, cell * 0.14),
          );
        }
      }
    }

    // Center spine crease line
    ctx.strokeStyle = "rgba(71, 85, 105, 0.55)";
    ctx.lineWidth = Math.max(1.2, u * 0.01);
    ctx.beginPath();
    ctx.moveTo(0, -bh * 0.42);
    ctx.lineTo(0, bh * 0.42);
    ctx.stroke();

    // Two realistic colored pencils resting diagonally on the left page!
    for (const [pxOff, pyOff, rot, bodyCol, stripeCol] of [
      [-halfW * 0.62, bh * 0.12, -0.52, "#d97706", "#fef08a"],
      [-halfW * 0.44, bh * 0.2, -0.38, "#2563eb", "#93c5fd"],
    ] as const) {
      ctx.save();
      ctx.translate(pxOff, pyOff);
      ctx.rotate(rot);
      const pw = u * 0.048;
      const plen = bh * 0.68;
      ctx.shadowColor = "rgba(15, 23, 42, 0.35)";
      ctx.shadowBlur = pw * 0.8;
      ctx.shadowOffsetY = pw * 0.35;
      ctx.fillStyle = bodyCol;
      ctx.fillRect(-pw / 2, -plen * 0.4, pw, plen * 0.75);
      ctx.shadowColor = "transparent";
      ctx.fillStyle = stripeCol;
      ctx.fillRect(-pw * 0.16, -plen * 0.4, pw * 0.32, plen * 0.75);
      // Sharpened cedar wood cone + colored lead tip
      ctx.beginPath();
      ctx.moveTo(-pw / 2, -plen * 0.4);
      ctx.lineTo(pw / 2, -plen * 0.4);
      ctx.lineTo(0, -plen * 0.58);
      ctx.closePath();
      ctx.fillStyle = "#fde68a";
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-pw * 0.2, -plen * 0.51);
      ctx.lineTo(pw * 0.2, -plen * 0.51);
      ctx.lineTo(0, -plen * 0.58);
      ctx.closePath();
      ctx.fillStyle = bodyCol;
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  } else if (layer.shape === "fanned-crosswords-pencil") {
    // 3 Fanned Symmetric Newspaper Crossword Sheets + Realistic Yellow #2 Pencil (#1 Best Seller Crossword style!)
    const cx = x + w / 2;
    const cy = y + h * 0.53;
    const sheetSz = Math.min(w * 0.64, h * 0.82);
    const n = 11;
    const symmetricBlocks = new Set([
      "0,3", "0,7",
      "1,3", "1,7",
      "2,5",
      "3,0", "3,1", "3,6", "3,10",
      "4,2", "4,8",
      "5,4", "5,6",
      "6,2", "6,8",
      "7,0", "7,4", "7,9", "7,10",
      "8,5",
      "9,3", "9,7",
      "10,3", "10,7",
    ]);

    const drawNewspaperSheet = (ox: number, oy: number, rotDeg: number, scale: number, hero: boolean) => {
      ctx.save();
      ctx.translate(cx + ox, cy + oy);
      ctx.rotate((rotDeg * Math.PI) / 180);
      const sz = sheetSz * scale;
      const pad = sz * 0.055;
      ctx.shadowColor = "rgba(4, 7, 15, 0.36)";
      ctx.shadowBlur = Math.max(4, sz * 0.05);
      ctx.shadowOffsetY = Math.max(2, sz * 0.025);
      ctx.fillStyle = cFill || "#ffffff";
      ctx.fillRect(-sz / 2, -sz / 2, sz, sz);
      ctx.shadowColor = "transparent";
      ctx.strokeStyle = cSec || "#0f172a";
      ctx.lineWidth = Math.max(1.4, sz * 0.014);
      ctx.strokeRect(-sz / 2, -sz / 2, sz, sz);

      const gridSz = sz - pad * 2;
      const cell = gridSz / n;
      const gx0 = -gridSz / 2;
      const gy0 = -gridSz / 2;
      let clue = 1;
      const heroWord = (words[0] || "").slice(0, 8);

      for (let r = 0; r < n; r += 1) {
        for (let c = 0; c < n; c += 1) {
          const px2 = gx0 + c * cell;
          const py2 = gy0 + r * cell;
          const isHeroLetterCell = hero && Boolean(heroWord) && r === 2 && c < heroWord.length;
          const blk = !isHeroLetterCell && symmetricBlocks.has(`${r},${c}`);
          if (blk) {
            ctx.fillStyle = cSec || "#0f172a";
            ctx.fillRect(px2, py2, cell, cell);
          } else {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(px2, py2, cell, cell);
            ctx.strokeStyle = "#334155";
            ctx.lineWidth = Math.max(0.6, cell * 0.06);
            ctx.strokeRect(px2, py2, cell, cell);
            if (hero && (r === 0 || c === 0 || symmetricBlocks.has(`${r - 1},${c}`) || symmetricBlocks.has(`${r},${c - 1}`))) {
              ctx.fillStyle = "#475569";
              ctx.font = cssFontString("sans", true, Math.max(3.5, cell * 0.24));
              ctx.textAlign = "left";
              ctx.textBaseline = "top";
              ctx.fillText(String(clue++), px2 + cell * 0.08, py2 + cell * 0.06);
            }
            if (hero && heroWord && r === 2 && c < heroWord.length) {
              ctx.fillStyle = cSec || "#0f172a";
              ctx.font = cssFontString("poster", true, cell * 0.62);
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText(heroWord[c], px2 + cell / 2, py2 + cell * 0.56);
            }
          }
        }
      }
      ctx.strokeStyle = cSec || "#0f172a";
      ctx.lineWidth = Math.max(1.4, cell * 0.14);
      ctx.strokeRect(gx0, gy0, gridSz, gridSz);
      ctx.restore();
    };

    ctx.shadowColor = "transparent";
    drawNewspaperSheet(-w * 0.21, h * 0.02, -8, 0.84, false);
    drawNewspaperSheet(w * 0.21, h * 0.03, 7.5, 0.84, false);
    drawNewspaperSheet(0, 0, 0, 1, true);

    // Realistic angled #2 Yellow Hexagonal Wooden Pencil across front crossword!
    ctx.save();
    ctx.translate(cx + w * 0.03, cy + h * 0.04);
    ctx.rotate(-0.68);
    const pw = u * 0.062;
    const plen = sheetSz * 0.92;
    ctx.shadowColor = "rgba(4, 7, 15, 0.42)";
    ctx.shadowBlur = pw * 0.85;
    ctx.shadowOffsetY = pw * 0.45;
    // Hexagonal 3-stripe yellow shaft
    ctx.fillStyle = cAcc || "#facc15";
    ctx.fillRect(-plen * 0.38, -pw / 2, plen * 0.72, pw);
    ctx.shadowColor = "transparent";
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(-plen * 0.38, -pw / 2, plen * 0.72, pw * 0.32);
    ctx.fillStyle = "#ca8a04";
    ctx.fillRect(-plen * 0.38, pw * 0.18, plen * 0.72, pw * 0.32);
    // Silver aluminum ferrule + pink eraser
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(plen * 0.34, -pw / 2, plen * 0.08, pw);
    ctx.strokeStyle = "#64748b";
    ctx.lineWidth = Math.max(0.8, pw * 0.08);
    ctx.strokeRect(plen * 0.34, -pw / 2, plen * 0.08, pw);
    roundedRectPath(ctx, plen * 0.41, -pw / 2, plen * 0.1, pw, pw * 0.3);
    ctx.fillStyle = "#f472b6";
    ctx.fill();
    // Sharpened wood cone + dark #2 graphite tip
    ctx.beginPath();
    ctx.moveTo(-plen * 0.38, -pw / 2);
    ctx.lineTo(-plen * 0.38, pw / 2);
    ctx.lineTo(-plen * 0.54, 0);
    ctx.closePath();
    ctx.fillStyle = "#fde68a";
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-plen * 0.48, -pw * 0.19);
    ctx.lineTo(-plen * 0.48, pw * 0.19);
    ctx.lineTo(-plen * 0.54, 0);
    ctx.closePath();
    ctx.fillStyle = "#1e293b";
    ctx.fill();
    ctx.restore();
  } else if (layer.shape === "detective-dossier") {
    // Murder Mystery / Crime Files Case Sheet + Red Hand-Circled Clue + Kraft Evidence Tag (#1 Kill Grid style!)
    const sheetW = w * 0.82;
    const sheetH = h * 0.88;
    const sx = x + w * 0.04;
    const sy = y + (h - sheetH) / 2;

    ctx.fillStyle = cFill || "#faf5e8";
    ctx.fillRect(sx, sy, sheetW, sheetH);
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = cSec || "#1c1917";
    ctx.lineWidth = Math.max(1.5, u * 0.012);
    ctx.strokeRect(sx, sy, sheetW, sheetH);

    const clueWord = (words[0] || "MYSTERY").slice(0, 7);
    const cols = 10;
    const rows = 8;
    const pad = sheetW * 0.07;
    const cell = Math.min((sheetW - pad * 2) / cols, (sheetH - pad * 2) / rows);
    const gx0 = sx + (sheetW - cell * cols) / 2;
    const gy0 = sy + (sheetH - cell * rows) / 2;
    const clueRow = 4;
    const clueStartCol = Math.max(1, Math.floor((cols - clueWord.length) / 2));
    const filler = "ZHLBTCCIADKBYIEQYUUPBSMUGTUBBKFM";

    ctx.fillStyle = cSec || "#1c1917";
    ctx.font = cssFontString("mono", true, cell * 0.58);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        let ch = filler[(r * 7 + c * 3) % filler.length];
        if (r === clueRow && c >= clueStartCol && c < clueStartCol + clueWord.length) {
          ch = clueWord[c - clueStartCol];
        }
        ctx.fillText(ch, gx0 + (c + 0.5) * cell, gy0 + (r + 0.52) * cell);
      }
    }

    // Hand-drawn double-stroke crimson marker oval circling the clue word!
    const cxOval = gx0 + (clueStartCol + clueWord.length / 2) * cell;
    const cyOval = gy0 + (clueRow + 0.5) * cell;
    const rxOval = (clueWord.length * cell) / 2 + cell * 0.35;
    const ryOval = cell * 0.54;
    ctx.strokeStyle = cAcc || "#b91c1c";
    ctx.lineWidth = Math.max(1.8, cell * 0.11);
    for (const [rot, scaleX, scaleY] of [
      [-0.025, 1, 1],
      [0.02, 1.03, 0.94],
    ] as const) {
      ctx.beginPath();
      ctx.ellipse(cxOval, cyOval, rxOval * scaleX, ryOval * scaleY, rot, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Hanging Kraft Manila Evidence Tag on the right side!
    const tagW = w * 0.24;
    const tagH = h * 0.48;
    ctx.save();
    ctx.translate(x + w * 0.84, y + h * 0.54);
    ctx.rotate(0.11);
    // Twine string going up
    ctx.strokeStyle = "#92400e";
    ctx.lineWidth = Math.max(1.5, u * 0.012);
    ctx.beginPath();
    ctx.moveTo(0, -tagH * 0.44);
    ctx.quadraticCurveTo(tagW * 0.15, -tagH * 0.85, -tagW * 0.05, -tagH * 1.05);
    ctx.stroke();

    ctx.shadowColor = "rgba(4, 7, 15, 0.38)";
    ctx.shadowBlur = Math.max(4, u * 0.04);
    ctx.shadowOffsetY = Math.max(2, u * 0.02);
    const cham = tagW * 0.22;
    ctx.beginPath();
    ctx.moveTo(-tagW / 2 + cham, -tagH / 2);
    ctx.lineTo(tagW / 2 - cham, -tagH / 2);
    ctx.lineTo(tagW / 2, -tagH / 2 + cham);
    ctx.lineTo(tagW / 2, tagH / 2);
    ctx.lineTo(-tagW / 2, tagH / 2);
    ctx.lineTo(-tagW / 2, -tagH / 2 + cham);
    ctx.closePath();
    ctx.fillStyle = "#d6b384";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "#78350f";
    ctx.lineWidth = Math.max(1.2, u * 0.008);
    ctx.stroke();

    // Reinforced eyelet hole
    ctx.beginPath();
    ctx.arc(0, -tagH * 0.36, tagW * 0.11, 0, Math.PI * 2);
    ctx.fillStyle = "#451a03";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -tagH * 0.36, tagW * 0.055, 0, Math.PI * 2);
    ctx.fillStyle = cFill || "#faf5e8";
    ctx.fill();

    // Tag text (e.g. "120" / "CASES")
    const tagTop = words[1] || "100";
    const tagBot = words[2] || "CASES";
    ctx.fillStyle = "#1c1917";
    ctx.font = cssFontString("condensed", true, tagW * 0.56);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(tagTop, 0, tagH * 0.02, tagW * 0.86);
    ctx.font = cssFontString("condensed", true, tagW * 0.3);
    ctx.fillText(tagBot, 0, tagH * 0.3, tagW * 0.86);
    ctx.restore();
  } else if (layer.shape === "hanging-flag") {
    // Top-edge Hanging Bookmark Ribbon Flag (NEW 2027 / 2027 / 3000 WORDS / 100 PUZZLES)
    const notchH = Math.min(h * 0.22, w * 0.3);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h - notchH);
    ctx.lineTo(x + w / 2, y + h);
    ctx.lineTo(x, y + h - notchH);
    ctx.closePath();
    const fg = ctx.createLinearGradient(x, y, x, y + h);
    fg.addColorStop(0, cFill);
    fg.addColorStop(1, cSec || cFill);
    ctx.fillStyle = fg;
    ctx.fill();
    ctx.shadowColor = "transparent";

    // Inner stitched / metallic keyline border
    const ins = Math.min(w, h) * 0.065;
    ctx.beginPath();
    ctx.moveTo(x + ins, y + ins);
    ctx.lineTo(x + w - ins, y + ins);
    ctx.lineTo(x + w - ins, y + h - notchH - ins * 0.5);
    ctx.lineTo(x + w / 2, y + h - ins * 1.15);
    ctx.lineTo(x + ins, y + h - notchH - ins * 0.5);
    ctx.closePath();
    ctx.strokeStyle = cAcc || "#fde047";
    ctx.lineWidth = Math.max(1.2, u * 0.018);
    ctx.stroke();

    const rawLabel = (layer.labelText || "2027").trim().toUpperCase();
    const parts = rawLabel.includes("|")
      ? rawLabel.split("|").map((s) => s.trim()).filter(Boolean)
      : rawLabel.split(/\s+/).filter(Boolean);
    const bodyH = h - notchH * 0.85;
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (parts.length >= 2) {
      const f1 = Math.min(w * 0.42, bodyH * 0.36);
      const f2 = Math.min(w * 0.4, bodyH * 0.34);
      ctx.font = cssFontString("condensed", true, f1);
      ctx.fillText(parts[0], x + w / 2, y + bodyH * 0.36, w * 0.82);
      ctx.fillStyle = cAcc || "#fde047";
      ctx.font = cssFontString("condensed", true, f2);
      ctx.fillText(parts.slice(1).join(" "), x + w / 2, y + bodyH * 0.72, w * 0.82);
    } else {
      const f1 = Math.min(w * 0.56, bodyH * 0.55);
      ctx.font = cssFontString("poster", true, f1);
      ctx.fillText(parts[0] || "2027", x + w / 2, y + bodyH * 0.52, w * 0.84);
    }
  } else if (layer.shape === "mini-books-bundle") {
    // 4-in-1 / Multi-Volume Mini Puzzle Book Bundle Showcase (like 4 in 1 HUGE WORD SEARCH & KAPPA Pack!)
    const jackets = [
      { col: "#1d4ed8", acc: "#facc15", ang: -7, ox: -0.34, tag: words[0] || "VOL 1" },
      { col: "#047857", acc: "#fde047", ang: -2.4, ox: -0.11, tag: words[1] || "VOL 2" },
      { col: "#b91c1c", acc: "#fef08a", ang: 2.4, ox: 0.11, tag: words[2] || "VOL 3" },
      { col: "#6d28d9", acc: "#f472b6", ang: 7, ox: 0.34, tag: words[3] || "VOL 4" },
    ];
    const bw = w * 0.25;
    const bh = h * 0.82;
    const cy = y + h * 0.52;
    ctx.shadowColor = "transparent";
    for (const jk of jackets) {
      ctx.save();
      ctx.translate(x + w / 2 + w * jk.ox, cy);
      ctx.rotate((jk.ang * Math.PI) / 180);
      ctx.shadowColor = "rgba(4, 7, 15, 0.42)";
      ctx.shadowBlur = Math.max(4, bw * 0.14);
      ctx.shadowOffsetY = Math.max(2, bw * 0.08);
      // 3D white page-block edge on right
      ctx.fillStyle = "#e2e8f0";
      roundedRectPath(ctx, -bw / 2 + bw * 0.06, -bh / 2 + bh * 0.02, bw, bh * 0.96, bw * 0.06);
      ctx.fill();
      // Mini cover front
      roundedRectPath(ctx, -bw / 2, -bh / 2, bw, bh, bw * 0.06);
      ctx.fillStyle = jk.col;
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(1, bw * 0.03);
      ctx.stroke();
      // Spine crease
      ctx.strokeStyle = "rgba(0,0,0,0.28)";
      ctx.beginPath();
      ctx.moveTo(-bw * 0.38, -bh / 2);
      ctx.lineTo(-bw * 0.38, bh / 2);
      ctx.stroke();
      // Mini title banner + mini puzzle grid
      ctx.fillStyle = jk.acc;
      ctx.fillRect(-bw * 0.32, -bh * 0.38, bw * 0.72, bh * 0.16);
      ctx.fillStyle = "#0f172a";
      ctx.font = cssFontString("condensed", true, bh * 0.11);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(jk.tag, bw * 0.04, -bh * 0.3, bw * 0.68);

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(-bw * 0.3, -bh * 0.14, bw * 0.68, bh * 0.5);
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = Math.max(0.5, bw * 0.015);
      for (let i = 1; i < 4; i += 1) {
        ctx.beginPath();
        ctx.moveTo(-bw * 0.3 + (i * bw * 0.68) / 4, -bh * 0.14);
        ctx.lineTo(-bw * 0.3 + (i * bw * 0.68) / 4, bh * 0.36);
        ctx.moveTo(-bw * 0.3, -bh * 0.14 + (i * bh * 0.5) / 4);
        ctx.lineTo(bw * 0.38, -bh * 0.14 + (i * bh * 0.5) / 4);
        ctx.stroke();
      }
      ctx.restore();
    }
  } else if (layer.shape === "jigsaw-glossy") {
    // High-detail 3D Glossy Bevelled Jigsaw Puzzle Pieces
    const sz = u * 0.38;
    const ox = x + (w - sz * 2.05) / 2;
    const oy = y + (h - sz * 2.05) / 2;
    const pieces: [number, number, [number, number, number, number], string, string, number][] = [
      [ox, oy, [0, 1, 1, 0], cAcc || "#f59e0b", "#fef08a", -0.04],
      [ox + sz * 0.98, oy - sz * 0.04, [0, 0, -1, -1], cFill || "#38bdf8", "#e0f2fe", 0.05],
      [ox - sz * 0.02, oy + sz * 0.98, [-1, 1, 0, 0], "#10b981", "#bbf7d0", 0.03],
      [ox + sz * 1.08, oy + sz * 1.06, [1, 0, 0, -1], cSec || "#ec4899", "#fbcfe8", 0.16],
    ];
    for (const [px2, py2, tabs, colMain, colHi, rot] of pieces) {
      ctx.save();
      ctx.translate(px2 + sz / 2, py2 + sz / 2);
      ctx.rotate(rot);
      ctx.translate(-(px2 + sz / 2), -(py2 + sz / 2));
      ctx.shadowColor = "rgba(4, 7, 15, 0.42)";
      ctx.shadowBlur = Math.max(4, sz * 0.12);
      ctx.shadowOffsetY = Math.max(2, sz * 0.07);
      drawJigsawPiecePath(ctx, px2, py2, sz, tabs);
      const jg = ctx.createLinearGradient(px2, py2, px2 + sz, py2 + sz);
      jg.addColorStop(0, colHi);
      jg.addColorStop(0.45, colMain);
      jg.addColorStop(1, "#0f172a");
      ctx.fillStyle = jg;
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      ctx.lineWidth = Math.max(1.2, sz * 0.04);
      ctx.stroke();
      ctx.restore();
    }
  } else if (layer.shape === "prop-pencil-classic") {
    // Individual High-Detail Hexagonal #2 Wooden Pencil (point left, ferrule + eraser right)
    const cy = y + h / 2;
    const pw = Math.min(h * 0.68, w * 0.19);
    const tipX = x + w * 0.03;
    const woodEndX = x + w * 0.21;
    const ferruleX = x + w * 0.80;
    const eraserX = x + w * 0.89;
    const endX = x + w * 0.97;

    // Eraser rounded cap
    roundedRectPath(ctx, eraserX - pw * 0.12, cy - pw / 2, endX - eraserX + pw * 0.12, pw, pw * 0.34);
    ctx.fillStyle = cFill || "#f472b6";
    ctx.fill();

    // Hexagonal painted barrel
    ctx.fillStyle = cAcc || "#facc15";
    ctx.fillRect(woodEndX, cy - pw / 2, ferruleX - woodEndX, pw);
    ctx.shadowColor = "transparent";
    // Top highlight facet + bottom shaded facet (adapts to any barrel color!)
    ctx.fillStyle = "rgba(255, 255, 255, 0.36)";
    ctx.fillRect(woodEndX, cy - pw / 2, ferruleX - woodEndX, pw * 0.28);
    ctx.fillStyle = "rgba(0, 0, 0, 0.2)";
    ctx.fillRect(woodEndX, cy + pw * 0.22, ferruleX - woodEndX, pw * 0.28);

    // Subtle HB #2 imprint (or custom label; blank if cleared to "")
    const pencilImprint = layer.labelText === "" ? "" : layer.labelText?.trim() || "HB  #2";
    if (pw >= 9 && pencilImprint) {
      ctx.fillStyle = cSec || "#1e293b";
      ctx.globalAlpha *= 0.65;
      ctx.font = cssFontString("condensed", true, pw * 0.38);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(pencilImprint, (woodEndX + ferruleX) * 0.54, cy + pw * 0.02, (ferruleX - woodEndX) * 0.7);
      ctx.globalAlpha = layer.opacity ?? 1;
    }

    // Crimped silver aluminum ferrule
    const fg = ctx.createLinearGradient(0, cy - pw / 2, 0, cy + pw / 2);
    fg.addColorStop(0, "#f8fafc");
    fg.addColorStop(0.45, "#cbd5e1");
    fg.addColorStop(0.75, "#64748b");
    fg.addColorStop(1, "#e2e8f0");
    ctx.fillStyle = fg;
    ctx.fillRect(ferruleX, cy - pw / 2, eraserX - ferruleX, pw);
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = Math.max(0.8, pw * 0.06);
    ctx.strokeRect(ferruleX, cy - pw / 2, eraserX - ferruleX, pw);
    for (const f of [0.32, 0.68]) {
      const gx2 = ferruleX + (eraserX - ferruleX) * f;
      ctx.beginPath();
      ctx.moveTo(gx2, cy - pw / 2);
      ctx.lineTo(gx2, cy + pw / 2);
      ctx.stroke();
    }

    // Shaved cedar wood cone with scalloped paint collar
    const wg = ctx.createLinearGradient(0, cy - pw / 2, 0, cy + pw / 2);
    wg.addColorStop(0, "#fef3c7");
    wg.addColorStop(0.55, "#fcd34d");
    wg.addColorStop(1, "#d97706");
    ctx.beginPath();
    ctx.moveTo(tipX, cy);
    ctx.lineTo(woodEndX, cy - pw / 2);
    ctx.quadraticCurveTo(woodEndX - pw * 0.16, cy - pw * 0.25, woodEndX, cy);
    ctx.quadraticCurveTo(woodEndX - pw * 0.16, cy + pw * 0.25, woodEndX, cy + pw / 2);
    ctx.closePath();
    ctx.fillStyle = wg;
    ctx.fill();

    // Sharp #2 graphite lead tip
    const leadEndX = tipX + (woodEndX - tipX) * 0.36;
    ctx.beginPath();
    ctx.moveTo(tipX, cy);
    ctx.lineTo(leadEndX, cy - pw * 0.18);
    ctx.quadraticCurveTo(leadEndX - pw * 0.05, cy, leadEndX, cy + pw * 0.18);
    ctx.closePath();
    ctx.fillStyle = cSec || "#1e293b";
    ctx.fill();
  } else if (layer.shape === "prop-colored-pencils") {
    // Trio of Fanned Artist Colored Pencils
    const pivotX = x + w / 2;
    const pivotY = y + h * 0.96;
    const plen = Math.min(h * 0.88, w * 0.95);
    const pw = Math.min(w * 0.17, plen * 0.16);
    const specs: [number, string][] = [
      [-0.28, cFill || "#f43f5e"],
      [0, cAcc || "#f59e0b"],
      [0.28, cSec || "#2563eb"],
    ];
    for (const [ang, col] of specs) {
      ctx.save();
      ctx.translate(pivotX, pivotY);
      ctx.rotate(ang);
      ctx.fillStyle = col;
      roundedRectPath(ctx, -pw / 2, -plen * 0.78, pw, plen * 0.74, pw * 0.14);
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.fillStyle = "rgba(255,255,255,0.32)";
      ctx.fillRect(-pw / 2, -plen * 0.76, pw * 0.32, plen * 0.7);
      ctx.fillStyle = "rgba(0,0,0,0.2)";
      ctx.fillRect(pw * 0.18, -plen * 0.76, pw * 0.32, plen * 0.7);
      // Wood cone + matching colored core
      ctx.beginPath();
      ctx.moveTo(-pw / 2, -plen * 0.76);
      ctx.lineTo(pw / 2, -plen * 0.76);
      ctx.lineTo(0, -plen);
      ctx.closePath();
      ctx.fillStyle = "#fde68a";
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-pw * 0.21, -plen * 0.9);
      ctx.lineTo(pw * 0.21, -plen * 0.9);
      ctx.lineTo(0, -plen);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
      ctx.restore();
    }
  } else if (layer.shape === "prop-sharpener-shavings" || layer.shape === "prop-pencil-shavings") {
    const withBody = layer.shape === "prop-sharpener-shavings";
    // Realistic scalloped spiral fan of cedar wood & colored pigment pencil shavings
    const fanCx = withBody ? x + w * 0.63 : x + w * 0.5;
    const fanCy = withBody ? y + h * 0.42 : y + h * 0.52;
    const outerR = withBody ? Math.min(w * 0.34, h * 0.44) : u * 0.42;
    const innerR = outerR * 0.24;
    const petals = 7;
    const startA = -Math.PI * 0.88;
    const sweep = Math.PI * 1.38;

    for (let i = 0; i < petals; i += 1) {
      const a0 = startA + (i / petals) * sweep;
      const a1 = a0 + (sweep / petals) * 1.16;
      const am = (a0 + a1) / 2;
      ctx.beginPath();
      ctx.moveTo(fanCx + Math.cos(a0) * innerR, fanCy + Math.sin(a0) * innerR);
      ctx.lineTo(fanCx + Math.cos(a0) * outerR * 0.94, fanCy + Math.sin(a0) * outerR * 0.94);
      ctx.quadraticCurveTo(
        fanCx + Math.cos(am) * outerR * 1.12,
        fanCy + Math.sin(am) * outerR * 1.12,
        fanCx + Math.cos(a1) * outerR * 0.94,
        fanCy + Math.sin(a1) * outerR * 0.94,
      );
      ctx.lineTo(fanCx + Math.cos(a1) * innerR, fanCy + Math.sin(a1) * innerR);
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0 ? "#fde68a" : "#fcd34d";
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.strokeStyle = "#d97706";
      ctx.lineWidth = Math.max(0.8, outerR * 0.025);
      ctx.stroke();

      // Outer colored pencil paint crust along each scallop!
      ctx.beginPath();
      ctx.arc(fanCx, fanCy, outerR * 0.95, a0 + 0.03, a1 - 0.03);
      ctx.strokeStyle = withBody ? (cFill || "#ef4444") : (cAcc || "#ef4444");
      ctx.lineWidth = Math.max(2, outerR * 0.11);
      ctx.stroke();
    }

    // Scattered tiny graphite & pigment crumbs
    for (const [dx, dy, cr, col] of [
      [0.34, 0.36, 0.045, cSec || "#1e293b"],
      [0.18, 0.44, 0.038, cAcc || "#eab308"],
      [-0.12, 0.42, 0.032, cSec || "#1e293b"],
    ] as const) {
      ctx.beginPath();
      ctx.arc(fanCx + dx * outerR * 2, fanCy + dy * outerR * 2, Math.max(1.4, outerR * cr), 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
    }

    if (withBody) {
      // Angled prism pencil sharpener body on lower-left
      ctx.save();
      ctx.translate(x + w * 0.31, y + h * 0.62);
      ctx.rotate(-0.24);
      const sw = w * 0.44;
      const sh = h * 0.46;
      ctx.shadowColor = "rgba(4, 7, 15, 0.38)";
      ctx.shadowBlur = Math.max(3, u * 0.05);
      ctx.shadowOffsetY = Math.max(1.5, u * 0.03);
      roundedRectPath(ctx, -sw / 2, -sh / 2, sw, sh, Math.min(sw, sh) * 0.16);
      ctx.fillStyle = cFill || "#ef4444";
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.strokeStyle = cSec || "#1e293b";
      ctx.lineWidth = Math.max(1.2, u * 0.018);
      ctx.stroke();

      // Ergonomic side thumb indents
      ctx.fillStyle = "rgba(0,0,0,0.16)";
      ctx.beginPath();
      ctx.ellipse(0, -sh * 0.48, sw * 0.3, sh * 0.11, 0, 0, Math.PI);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(0, sh * 0.48, sw * 0.3, sh * 0.11, 0, Math.PI, Math.PI * 2);
      ctx.fill();

      // Angled brushed-steel blade + dark shaving slot + slotted brass screw
      ctx.beginPath();
      ctx.moveTo(-sw * 0.36, -sh * 0.24);
      ctx.lineTo(sw * 0.38, -sh * 0.12);
      ctx.lineTo(sw * 0.38, sh * 0.24);
      ctx.lineTo(-sw * 0.36, sh * 0.14);
      ctx.closePath();
      const bg2 = ctx.createLinearGradient(-sw * 0.36, -sh * 0.24, sw * 0.38, sh * 0.24);
      bg2.addColorStop(0, "#f8fafc");
      bg2.addColorStop(0.5, "#cbd5e1");
      bg2.addColorStop(1, "#94a3b8");
      ctx.fillStyle = bg2;
      ctx.fill();
      ctx.strokeStyle = "#475569";
      ctx.lineWidth = Math.max(0.8, u * 0.012);
      ctx.stroke();

      // Dark blade gap
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.moveTo(-sw * 0.32, -sh * 0.22);
      ctx.lineTo(sw * 0.34, -sh * 0.11);
      ctx.lineTo(sw * 0.34, -sh * 0.03);
      ctx.lineTo(-sw * 0.32, -sh * 0.14);
      ctx.closePath();
      ctx.fill();

      // Brass screw
      ctx.beginPath();
      ctx.arc(-sw * 0.04, sh * 0.06, Math.min(sw, sh) * 0.11, 0, Math.PI * 2);
      ctx.fillStyle = cAcc || "#eab308";
      ctx.fill();
      ctx.strokeStyle = "#713f12";
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-sw * 0.11, sh * 0.02);
      ctx.lineTo(sw * 0.03, sh * 0.1);
      ctx.stroke();
      ctx.restore();
    }
  } else if (layer.shape === "prop-sharpener-metal") {
    // Classic Standalone Double-Hole Brushed Metal Wedge Sharpener
    const sw = w * 0.88;
    const sh = h * 0.82;
    const sx = x + (w - sw) / 2;
    const sy = y + (h - sh) / 2;
    const mg = ctx.createLinearGradient(sx, sy, sx + sw, sy + sh);
    mg.addColorStop(0, "#f8fafc");
    mg.addColorStop(0.42, cFill || "#e2e8f0");
    mg.addColorStop(1, "#94a3b8");
    roundedRectPath(ctx, sx, sy, sw, sh, Math.min(sw, sh) * 0.14);
    ctx.fillStyle = mg;
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = cSec || "#334155";
    ctx.lineWidth = Math.max(1.3, u * 0.022);
    ctx.stroke();

    // Twin sharpening chambers (standard + jumbo)
    for (const [oxFrac, bladeH] of [
      [0.1, 0.34],
      [0.1, 0.72],
    ] as const) {
      const by = sy + sh * bladeH - sh * 0.14;
      const bh2 = sh * 0.26;
      const bw2 = sw * 0.8;
      const bx = sx + sw * oxFrac;
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(bx, by, bw2, bh2);
      ctx.strokeStyle = "#475569";
      ctx.lineWidth = Math.max(0.8, u * 0.012);
      ctx.strokeRect(bx, by, bw2, bh2);
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(bx + bw2 * 0.04, by + bh2 * 0.12, bw2 * 0.92, bh2 * 0.22);
      // Brass screw
      const scx = bx + bw2 * 0.5;
      const scy = by + bh2 * 0.66;
      const sr = Math.min(bw2, bh2) * 0.22;
      ctx.beginPath();
      ctx.arc(scx, scy, sr, 0, Math.PI * 2);
      ctx.fillStyle = cAcc || "#f59e0b";
      ctx.fill();
      ctx.stroke();
    }
  } else if (layer.shape === "prop-highlighter-pen") {
    // Chisel Highlighter Marker + Glowing Translucent Swipe
    const cy = y + h * 0.52;
    const ph = Math.min(h * 0.46, w * 0.16);
    // Glowing highlighter ink swipe on left/bottom
    ctx.save();
    ctx.shadowColor = "transparent";
    ctx.globalAlpha *= 0.45;
    ctx.fillStyle = cAcc || "#facc15";
    ctx.beginPath();
    ctx.moveTo(x + w * 0.03, cy + ph * 0.15);
    ctx.lineTo(x + w * 0.42, cy + ph * 0.15);
    ctx.lineTo(x + w * 0.39, cy + ph * 0.92);
    ctx.lineTo(x + w * 0.01, cy + ph * 0.92);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Angled chisel felt nib
    ctx.beginPath();
    ctx.moveTo(x + w * 0.14, cy + ph * 0.35);
    ctx.lineTo(x + w * 0.24, cy - ph * 0.28);
    ctx.lineTo(x + w * 0.24, cy + ph * 0.32);
    ctx.closePath();
    ctx.fillStyle = cAcc || "#facc15";
    ctx.fill();

    // Dark grip nozzle
    ctx.beginPath();
    ctx.moveTo(x + w * 0.24, cy - ph * 0.34);
    ctx.lineTo(x + w * 0.36, cy - ph * 0.5);
    ctx.lineTo(x + w * 0.36, cy + ph * 0.5);
    ctx.lineTo(x + w * 0.24, cy + ph * 0.34);
    ctx.closePath();
    ctx.fillStyle = cSec || "#1e293b";
    ctx.fill();
    ctx.shadowColor = "transparent";

    // Bright barrel + glossy highlight
    roundedRectPath(ctx, x + w * 0.35, cy - ph * 0.52, w * 0.61, ph * 1.04, ph * 0.32);
    ctx.fillStyle = cAcc || "#facc15";
    ctx.fill();
    ctx.strokeStyle = cSec || "#1e293b";
    ctx.lineWidth = Math.max(1, ph * 0.07);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.48)";
    roundedRectPath(ctx, x + w * 0.38, cy - ph * 0.38, w * 0.54, ph * 0.24, ph * 0.12);
    ctx.fill();
  } else if (layer.shape === "prop-fountain-pen") {
    // Executive Crossword Ink Fountain Pen
    const cy = y + h / 2;
    const pw = Math.min(h * 0.62, w * 0.16);
    const nibTipX = x + w * 0.03;
    const collarX = x + w * 0.22;
    const bandX = x + w * 0.54;
    const endX = x + w * 0.97;

    // Gold nib on left
    const ng = ctx.createLinearGradient(nibTipX, cy - pw * 0.35, collarX, cy + pw * 0.35);
    ng.addColorStop(0, "#fef08a");
    ng.addColorStop(0.5, cAcc || "#fbbf24");
    ng.addColorStop(1, "#b45309");
    ctx.beginPath();
    ctx.moveTo(nibTipX, cy);
    ctx.lineTo(collarX, cy - pw * 0.34);
    ctx.lineTo(collarX, cy + pw * 0.34);
    ctx.closePath();
    ctx.fillStyle = ng;
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "#78350f";
    ctx.lineWidth = Math.max(0.8, pw * 0.06);
    ctx.stroke();
    // Ink slit + breather hole
    ctx.beginPath();
    ctx.moveTo(nibTipX, cy);
    ctx.lineTo(collarX - pw * 0.28, cy);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(collarX - pw * 0.28, cy, Math.max(1, pw * 0.09), 0, Math.PI * 2);
    ctx.fillStyle = "#1e293b";
    ctx.fill();

    // Lacquered barrel + cap
    roundedRectPath(ctx, collarX, cy - pw / 2, endX - collarX, pw, pw * 0.42);
    ctx.fillStyle = cSec || "#0f172a";
    ctx.fill();
    // Gold center ring + gold pocket clip
    ctx.fillStyle = ng;
    ctx.fillRect(bandX, cy - pw / 2, pw * 0.26, pw);
    ctx.fillRect(collarX, cy - pw * 0.44, pw * 0.16, pw * 0.88);
    roundedRectPath(ctx, bandX + pw * 0.6, cy - pw * 0.68, (endX - bandX) * 0.68, pw * 0.18, pw * 0.09);
    ctx.fill();
    // Glossy specular sheen
    ctx.fillStyle = "rgba(255,255,255,0.28)";
    roundedRectPath(ctx, collarX + pw * 0.3, cy - pw * 0.32, endX - collarX - pw * 0.7, pw * 0.16, pw * 0.08);
    ctx.fill();
  } else if (layer.shape === "prop-eraser-block") {
    // 3D Bevelled Pink/White Rubber Block Eraser with Paper Sleeve
    const ew = w * 0.88;
    const eh = h * 0.74;
    const ex = x + (w - ew) / 2;
    const ey = y + (h - eh) / 2;
    const depth = eh * 0.16;

    // 3D bottom rubber edge
    roundedRectPath(ctx, ex, ey + depth, ew, eh, eh * 0.18);
    ctx.fillStyle = "rgba(15, 23, 42, 0.32)";
    ctx.fill();
    roundedRectPath(ctx, ex, ey + depth * 0.75, ew, eh, eh * 0.18);
    ctx.fillStyle = cFill || "#f472b6";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.fill();

    // Top rubber face
    roundedRectPath(ctx, ex, ey, ew, eh, eh * 0.18);
    ctx.fillStyle = cFill || "#f472b6";
    ctx.fill();

    // Crisp cardboard sleeve around middle
    const sx = ex + ew * 0.24;
    const sw2 = ew * 0.56;
    ctx.fillStyle = cAcc || "#1e3a8a";
    ctx.fillRect(sx, ey - 0.5, sw2, eh + depth * 0.78);
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.fillRect(sx, ey + eh, sw2, depth * 0.78);
    ctx.strokeStyle = cSec || "#ffffff";
    ctx.lineWidth = Math.max(1, u * 0.02);
    ctx.strokeRect(sx, ey, sw2, eh);

    ctx.fillStyle = cSec || "#ffffff";
    ctx.font = cssFontString("condensed", true, eh * 0.44);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText((layer.labelText || "PUZZLE").trim().toUpperCase(), sx + sw2 / 2, ey + eh * 0.52, sw2 * 0.86);
  } else if (layer.shape === "prop-reading-glasses") {
    // Classic Tortoiseshell / Bookstore Reading Glasses (Signals LARGE PRINT / Easy on Eyes!)
    const cy = y + h * 0.52;
    const lw = w * 0.37;
    const lh = h * 0.72;
    const lx1 = x + w * 0.08;
    const lx2 = x + w - w * 0.08 - lw;
    const rimW = Math.max(2.2, u * 0.09);

    // Gold nose bridge
    ctx.strokeStyle = cAcc || "#fbbf24";
    ctx.lineWidth = Math.max(2, rimW * 0.65);
    ctx.beginPath();
    ctx.moveTo(lx1 + lw, cy - lh * 0.08);
    ctx.quadraticCurveTo(x + w / 2, cy - lh * 0.32, lx2, cy - lh * 0.08);
    ctx.stroke();

    // Left & right lenses + bold frames + temple hinges
    for (const [lx, side] of [
      [lx1, -1],
      [lx2, 1],
    ] as const) {
      roundedRectPath(ctx, lx, cy - lh / 2, lw, lh, Math.min(lw, lh) * 0.36);
      ctx.save();
      ctx.globalAlpha *= 0.34;
      ctx.fillStyle = cFill || "#e0f2fe";
      ctx.fill();
      ctx.restore();
      ctx.shadowColor = "transparent";
      ctx.strokeStyle = cSec || "#29180e";
      ctx.lineWidth = rimW;
      ctx.stroke();

      // Anti-glare diagonal white specular streaks
      ctx.save();
      roundedRectPath(ctx, lx, cy - lh / 2, lw, lh, Math.min(lw, lh) * 0.36);
      ctx.clip();
      ctx.strokeStyle = "rgba(255,255,255,0.65)";
      ctx.lineWidth = rimW * 0.7;
      ctx.beginPath();
      ctx.moveTo(lx + lw * 0.18, cy + lh * 0.42);
      ctx.lineTo(lx + lw * 0.55, cy - lh * 0.42);
      ctx.stroke();
      ctx.lineWidth = rimW * 0.32;
      ctx.beginPath();
      ctx.moveTo(lx + lw * 0.42, cy + lh * 0.42);
      ctx.lineTo(lx + lw * 0.76, cy - lh * 0.42);
      ctx.stroke();
      ctx.restore();

      // Outer hinge lug + gold rivet
      const hx = side < 0 ? lx - w * 0.05 : lx + lw;
      roundedRectPath(ctx, hx, cy - lh * 0.24, w * 0.055, lh * 0.22, 2);
      ctx.fillStyle = cSec || "#29180e";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(hx + w * 0.027, cy - lh * 0.13, Math.max(1.2, rimW * 0.22), 0, Math.PI * 2);
      ctx.fillStyle = cAcc || "#fbbf24";
      ctx.fill();
    }
  } else if (layer.shape === "prop-coffee-mug") {
    // Cozy Top-Down Ceramic Coffee Mug on Saucer with Latte Swirl
    const cx = x + w * 0.46;
    const cy = y + h / 2;
    const rSaucer = u * 0.45;
    const rMug = rSaucer * 0.72;

    // Saucer
    ctx.beginPath();
    ctx.arc(cx, cy, rSaucer, 0, Math.PI * 2);
    ctx.fillStyle = cFill || "#fffbeb";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = cAcc || "#d97706";
    ctx.lineWidth = Math.max(1.2, rSaucer * 0.05);
    ctx.stroke();

    // Ceramic mug handle on right
    ctx.strokeStyle = cFill || "#fffbeb";
    ctx.lineWidth = Math.max(3, rMug * 0.24);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx + rMug * 0.85, cy - rMug * 0.22);
    ctx.quadraticCurveTo(cx + rSaucer * 1.18, cy, cx + rMug * 0.85, cy + rMug * 0.22);
    ctx.stroke();
    ctx.strokeStyle = "rgba(15,23,42,0.22)";
    ctx.lineWidth = Math.max(1, rMug * 0.05);
    ctx.stroke();

    // Mug rim
    ctx.beginPath();
    ctx.arc(cx, cy, rMug, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = "rgba(15,23,42,0.18)";
    ctx.lineWidth = Math.max(1.2, rMug * 0.06);
    ctx.stroke();

    // Rich roast coffee + golden crema + cream latte heart
    ctx.beginPath();
    ctx.arc(cx, cy, rMug * 0.84, 0, Math.PI * 2);
    ctx.fillStyle = cSec || "#3b1909";
    ctx.fill();
    ctx.strokeStyle = cAcc || "#d97706";
    ctx.lineWidth = Math.max(1.5, rMug * 0.09);
    ctx.stroke();

    // Latte art swirl/heart
    ctx.fillStyle = "#fef3c7";
    ctx.beginPath();
    ctx.moveTo(cx, cy + rMug * 0.34);
    ctx.bezierCurveTo(cx - rMug * 0.45, cy - rMug * 0.05, cx - rMug * 0.22, cy - rMug * 0.44, cx, cy - rMug * 0.16);
    ctx.bezierCurveTo(cx + rMug * 0.22, cy - rMug * 0.44, cx + rMug * 0.45, cy - rMug * 0.05, cx, cy + rMug * 0.34);
    ctx.fill();
  } else if (layer.shape === "prop-paper-crossword") {
    // Individual Crisp Single Newspaper Crossword Paper Sheet (No attached pencil!)
    const padOuter = u * 0.04;
    const sx = x + padOuter;
    const sy = y + padOuter;
    const sw = w - padOuter * 2;
    const sh = h - padOuter * 2;

    ctx.fillStyle = cFill || "#ffffff";
    ctx.fillRect(sx, sy, sw, sh);
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = cSec || "#0f172a";
    ctx.lineWidth = Math.max(1.4, u * 0.014);
    ctx.strokeRect(sx, sy, sw, sh);

    // Top newspaper masthead bar
    const headH = sh * 0.09;
    ctx.fillStyle = cAcc || "#f59e0b";
    ctx.fillRect(sx + sw * 0.06, sy + sh * 0.04, sw * 0.88, headH * 0.55);

    const n = 11;
    const gridSz = Math.min(sw * 0.88, sh * 0.82);
    const cell = gridSz / n;
    const gx0 = sx + (sw - gridSz) / 2;
    const gy0 = sy + sh * 0.12 + (sh * 0.84 - gridSz) / 2;
    const symmetricBlocks = new Set([
      "0,3", "0,7", "1,3", "1,7", "2,5",
      "3,0", "3,1", "3,6", "3,10", "4,2", "4,8",
      "5,4", "5,6", "6,2", "6,8", "7,0", "7,4", "7,9", "7,10",
      "8,5", "9,3", "9,7", "10,3", "10,7",
    ]);
    const heroWord = (words[0] || "").slice(0, 8);
    let clue = 1;
    for (let r = 0; r < n; r += 1) {
      for (let c = 0; c < n; c += 1) {
        const px2 = gx0 + c * cell;
        const py2 = gy0 + r * cell;
        const isWordCell = Boolean(heroWord) && r === 2 && c < heroWord.length;
        if (!isWordCell && symmetricBlocks.has(`${r},${c}`)) {
          ctx.fillStyle = cSec || "#0f172a";
          ctx.fillRect(px2, py2, cell, cell);
        } else {
          ctx.fillStyle = isWordCell ? "rgba(250, 204, 21, 0.28)" : "#ffffff";
          ctx.fillRect(px2, py2, cell, cell);
          ctx.strokeStyle = "#334155";
          ctx.lineWidth = Math.max(0.5, cell * 0.06);
          ctx.strokeRect(px2, py2, cell, cell);
          if (r === 0 || c === 0 || symmetricBlocks.has(`${r - 1},${c}`) || symmetricBlocks.has(`${r},${c - 1}`)) {
            ctx.fillStyle = "#64748b";
            ctx.font = cssFontString("sans", true, Math.max(3, cell * 0.23));
            ctx.textAlign = "left";
            ctx.textBaseline = "top";
            ctx.fillText(String(clue++), px2 + cell * 0.08, py2 + cell * 0.06);
          }
          if (isWordCell) {
            ctx.fillStyle = cSec || "#0f172a";
            ctx.font = cssFontString("poster", true, cell * 0.62);
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(heroWord[c], px2 + cell / 2, py2 + cell * 0.56);
          }
        }
      }
    }
    ctx.strokeStyle = cSec || "#0f172a";
    ctx.lineWidth = Math.max(1.2, cell * 0.12);
    ctx.strokeRect(gx0, gy0, gridSz, gridSz);
  } else if (layer.shape === "prop-paper-wordsearch") {
    // Individual Crisp Word-Search Paper Sheet with Highlighted Word & Mini Word Bank
    const padOuter = u * 0.04;
    const sx = x + padOuter;
    const sy = y + padOuter;
    const sw = w - padOuter * 2;
    const sh = h - padOuter * 2;

    ctx.fillStyle = cFill || "#ffffff";
    ctx.fillRect(sx, sy, sw, sh);
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = cSec || "#0f172a";
    ctx.lineWidth = Math.max(1.3, u * 0.013);
    ctx.strokeRect(sx, sy, sw, sh);

    // Header banner
    ctx.fillStyle = cAcc || "#f59e0b";
    ctx.fillRect(sx + sw * 0.07, sy + sh * 0.05, sw * 0.86, sh * 0.07);

    const cols = 8;
    const rows = 7;
    const cell = Math.min((sw * 0.84) / cols, (sh * 0.62) / rows);
    const gx0 = sx + (sw - cols * cell) / 2;
    const gy0 = sy + sh * 0.16;
    const hero = (words[0] || "PUZZLE").slice(0, cols);

    // Translucent highlighter pills
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineWidth = cell * 0.72;
    ctx.globalAlpha *= 0.44;
    ctx.strokeStyle = cAcc || "#f59e0b";
    ctx.beginPath();
    ctx.moveTo(gx0 + cell * 0.5, gy0 + cell * 1.5);
    ctx.lineTo(gx0 + cell * (Math.max(2, hero.length) - 0.5), gy0 + cell * 1.5);
    ctx.stroke();
    ctx.strokeStyle = "#10b981";
    ctx.beginPath();
    ctx.moveTo(gx0 + cell * 1.5, gy0 + cell * 2.5);
    ctx.lineTo(gx0 + cell * 5.5, gy0 + cell * 5.5);
    ctx.stroke();
    ctx.restore();

    const filler = "SMARTBRAINRELAXCALMSOLVEJOYFOCUSMIND";
    ctx.fillStyle = cSec || "#0f172a";
    ctx.strokeStyle = "rgba(148,163,184,0.45)";
    ctx.lineWidth = Math.max(0.5, cell * 0.05);
    ctx.font = cssFontString("legible", true, cell * 0.56);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const px2 = gx0 + c * cell;
        const py2 = gy0 + r * cell;
        ctx.strokeRect(px2, py2, cell, cell);
        const ch = r === 1 && c < hero.length ? hero[c] : filler[(r * 7 + c * 3) % filler.length];
        ctx.fillText(ch, px2 + cell / 2, py2 + cell * 0.54);
      }
    }

    // Mini 3-column word checklist at bottom
    const listY = gy0 + rows * cell + sh * 0.04;
    ctx.fillStyle = "#64748b";
    for (let col = 0; col < 3; col += 1) {
      for (let ln = 0; ln < 2; ln += 1) {
        ctx.fillRect(
          gx0 + col * ((cols * cell) / 3),
          listY + ln * (sh * 0.045),
          (cols * cell) / 3.8,
          Math.max(1.4, sh * 0.018),
        );
      }
    }
  } else if (layer.shape === "prop-paper-sudoku") {
    // Individual Crisp Single 9x9 Sudoku Paper Sheet
    const padOuter = u * 0.04;
    const sx = x + padOuter;
    const sy = y + padOuter;
    const sw = w - padOuter * 2;
    const sh = h - padOuter * 2;

    ctx.fillStyle = cFill || "#ffffff";
    ctx.fillRect(sx, sy, sw, sh);
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = cSec || "#0f172a";
    ctx.lineWidth = Math.max(1.3, u * 0.013);
    ctx.strokeRect(sx, sy, sw, sh);

    ctx.fillStyle = cAcc || "#f59e0b";
    ctx.fillRect(sx + sw * 0.07, sy + sh * 0.04, sw * 0.36, sh * 0.055);

    const n = 9;
    const gridSz = Math.min(sw * 0.86, sh * 0.8);
    const cell = gridSz / n;
    const gx0 = sx + (sw - gridSz) / 2;
    const gy0 = sy + sh * 0.13 + (sh * 0.82 - gridSz) / 2;

    // Soft alternating center & corner 3x3 tint
    ctx.save();
    ctx.fillStyle = cAcc || "#f59e0b";
    ctx.globalAlpha *= 0.14;
    ctx.fillRect(gx0 + cell * 3, gy0 + cell * 3, cell * 3, cell * 3);
    ctx.restore();

    const digits: Record<string, string> = {
      "0,0": "5", "0,1": "3", "0,4": "7", "1,0": "6", "1,3": "1", "1,4": "9", "1,5": "5",
      "2,1": "9", "2,2": "8", "2,7": "6", "3,0": "8", "3,4": "6", "3,8": "3",
      "4,0": "4", "4,3": "8", "4,5": "3", "4,8": "1", "5,0": "7", "5,4": "2", "5,8": "6",
      "6,1": "6", "6,6": "2", "6,7": "8", "7,3": "4", "7,4": "1", "7,5": "9", "7,8": "5",
      "8,4": "8", "8,7": "7", "8,8": "9",
    };
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = Math.max(0.5, cell * 0.05);
    ctx.font = cssFontString("sans", true, cell * 0.58);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let r = 0; r < n; r += 1) {
      for (let c = 0; c < n; c += 1) {
        ctx.strokeRect(gx0 + c * cell, gy0 + r * cell, cell, cell);
        const d = digits[`${r},${c}`];
        if (d) {
          ctx.fillStyle = cSec || "#0f172a";
          ctx.fillText(d, gx0 + (c + 0.5) * cell, gy0 + (r + 0.54) * cell);
        }
      }
    }
    ctx.strokeStyle = cSec || "#0f172a";
    ctx.lineWidth = Math.max(1.4, cell * 0.13);
    for (let i = 0; i <= 3; i += 1) {
      ctx.beginPath();
      ctx.moveTo(gx0 + i * 3 * cell, gy0);
      ctx.lineTo(gx0 + i * 3 * cell, gy0 + gridSz);
      ctx.moveTo(gx0, gy0 + i * 3 * cell);
      ctx.lineTo(gx0 + gridSz, gy0 + i * 3 * cell);
      ctx.stroke();
    }
  } else if (layer.shape === "prop-paper-graph") {
    // Realistic 3D Stacked Engineering Graph Paper Sheet with Curved Rolled Dog-Ear & Soft Curl Shadow
    const padOuter = u * 0.035;
    const sx = x + padOuter;
    const sy = y + padOuter;
    const sw = w - padOuter * 2;
    const sh = h - padOuter * 2;
    const fold = Math.min(sw, sh) * 0.16;

    // Subtle angled second sheet peeking behind
    ctx.save();
    ctx.translate(sx + sw / 2, sy + sh / 2);
    ctx.rotate(-0.032);
    ctx.fillStyle = "#ebe6da";
    ctx.fillRect(-sw / 2 - u * 0.01, -sh / 2 + u * 0.012, sw, sh);
    ctx.restore();

    // Main ivory-white paper gradient
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + sw - fold, sy);
    ctx.lineTo(sx + sw, sy + fold);
    ctx.lineTo(sx + sw, sy + sh);
    ctx.lineTo(sx, sy + sh);
    ctx.closePath();
    const pg = ctx.createLinearGradient(sx, sy, sx + sw * 0.6, sy + sh);
    pg.addColorStop(0, cFill || "#ffffff");
    pg.addColorStop(1, "#f4f0e6");
    ctx.fillStyle = pg;
    ctx.fill();
    ctx.shadowColor = "transparent";

    // Clip to sheet to draw major & minor engineering quad grid + double crimson margin rule + curl shadow
    ctx.save();
    ctx.clip();
    const step = Math.max(5.5, Math.min(sw, sh) / 18);
    ctx.strokeStyle = cAcc || "#38bdf8";
    let gIdx = 0;
    for (let gx2 = sx + sw * 0.13; gx2 < sx + sw; gx2 += step) {
      const major = gIdx % 5 === 0;
      ctx.globalAlpha = (layer.opacity ?? 1) * (major ? 0.52 : 0.24);
      ctx.lineWidth = Math.max(0.45, step * (major ? 0.085 : 0.045));
      ctx.beginPath();
      ctx.moveTo(gx2, sy);
      ctx.lineTo(gx2, sy + sh);
      ctx.stroke();
      gIdx += 1;
    }
    gIdx = 0;
    for (let gy2 = sy + step * 1.4; gy2 < sy + sh; gy2 += step) {
      const major = gIdx % 5 === 0;
      ctx.globalAlpha = (layer.opacity ?? 1) * (major ? 0.52 : 0.24);
      ctx.lineWidth = Math.max(0.45, step * (major ? 0.085 : 0.045));
      ctx.beginPath();
      ctx.moveTo(sx, gy2);
      ctx.lineTo(sx + sw, gy2);
      ctx.stroke();
      gIdx += 1;
    }
    // Double crimson margin rules
    ctx.strokeStyle = "#f43f5e";
    ctx.globalAlpha = (layer.opacity ?? 1) * 0.62;
    ctx.lineWidth = Math.max(0.9, step * 0.08);
    for (const mxOff of [0, step * 0.22]) {
      ctx.beginPath();
      ctx.moveTo(sx + sw * 0.13 + mxOff, sy);
      ctx.lineTo(sx + sw * 0.13 + mxOff, sy + sh);
      ctx.stroke();
    }

    // Soft cast shadow underneath the 3D rolled dog-ear corner
    const csh = ctx.createLinearGradient(sx + sw - fold * 1.15, sy + fold * 1.15, sx + sw, sy);
    csh.addColorStop(0, "rgba(15, 23, 42, 0)");
    csh.addColorStop(0.55, "rgba(15, 23, 42, 0.22)");
    csh.addColorStop(1, "rgba(15, 23, 42, 0.35)");
    ctx.globalAlpha = layer.opacity ?? 1;
    ctx.fillStyle = csh;
    ctx.beginPath();
    ctx.moveTo(sx + sw - fold, sy);
    ctx.quadraticCurveTo(sx + sw - fold * 1.18, sy + fold * 1.18, sx + sw, sy + fold * 1.12);
    ctx.lineTo(sx + sw, sy + fold);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Recessed binder punch holes with inner rim
    for (const fy of [0.2, 0.5, 0.8]) {
      const hr = Math.max(2.2, u * 0.023);
      const hx = sx + sw * 0.065;
      const hy = sy + sh * fy;
      ctx.beginPath();
      ctx.arc(hx, hy, hr, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(30, 41, 59, 0.32)";
      ctx.fill();
      ctx.strokeStyle = "rgba(148, 163, 184, 0.55)";
      ctx.lineWidth = Math.max(0.7, hr * 0.22);
      ctx.stroke();
    }

    // Subtle hairline paper edge (no thick cartoon border!)
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + sw - fold, sy);
    ctx.lineTo(sx + sw, sy + fold);
    ctx.lineTo(sx + sw, sy + sh);
    ctx.lineTo(sx, sy + sh);
    ctx.closePath();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.65)";
    ctx.lineWidth = Math.max(0.8, u * 0.005);
    ctx.stroke();

    // 3D Rolled Cylindrical Paper Curl Flap
    const fg = ctx.createLinearGradient(sx + sw - fold, sy + fold, sx + sw - fold * 0.35, sy + fold * 0.35);
    fg.addColorStop(0, "#d6d3c9");
    fg.addColorStop(0.45, "#ffffff");
    fg.addColorStop(1, "#e5e2d9");
    ctx.beginPath();
    ctx.moveTo(sx + sw - fold, sy);
    ctx.quadraticCurveTo(sx + sw - fold * 0.96, sy + fold * 0.96, sx + sw - fold * 0.88, sy + fold);
    ctx.lineTo(sx + sw, sy + fold);
    ctx.closePath();
    ctx.fillStyle = fg;
    ctx.fill();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.5)";
    ctx.stroke();
  } else if (layer.shape === "prop-spiral-notepad") {
    // Wire-O Top-Spiral Tear-Off Puzzle / Notes Pad
    const sx = x + w * 0.04;
    const sy = y + h * 0.1;
    const sw = w * 0.92;
    const sh = h * 0.86;

    // Backing cardboard peeking below
    roundedRectPath(ctx, sx + sw * 0.015, sy + sh * 0.02, sw, sh, u * 0.03);
    ctx.fillStyle = cSec || "#0f172a";
    ctx.fill();
    ctx.shadowColor = "transparent";

    // White notepad page
    roundedRectPath(ctx, sx, sy, sw, sh, u * 0.025);
    ctx.fillStyle = cFill || "#ffffff";
    ctx.fill();
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = Math.max(1, u * 0.01);
    ctx.stroke();

    // Ruled grid lines inside notepad
    const step = Math.max(6, Math.min(sw, sh) / 11);
    ctx.save();
    roundedRectPath(ctx, sx, sy, sw, sh, u * 0.025);
    ctx.clip();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
    ctx.lineWidth = Math.max(0.6, step * 0.06);
    for (let gy2 = sy + sh * 0.22; gy2 < sy + sh - step * 0.4; gy2 += step) {
      ctx.beginPath();
      ctx.moveTo(sx + sw * 0.06, gy2);
      ctx.lineTo(sx + sw * 0.94, gy2);
      ctx.stroke();
    }
    for (let gx2 = sx + sw * 0.06; gx2 < sx + sw * 0.95; gx2 += step) {
      ctx.beginPath();
      ctx.moveTo(gx2, sy + sh * 0.22);
      ctx.lineTo(gx2, sy + sh - step * 0.4);
      ctx.stroke();
    }
    ctx.restore();

    // Accent header bar + optional custom heading
    ctx.fillStyle = cAcc || "#f59e0b";
    ctx.fillRect(sx + sw * 0.06, sy + sh * 0.13, sw * 0.88, Math.max(2, sh * 0.025));
    if (layer.labelText?.trim()) {
      ctx.fillStyle = cSec || "#0f172a";
      ctx.font = cssFontString("condensed", true, sh * 0.075);
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      ctx.fillText(layer.labelText.trim().toUpperCase(), sx + sw * 0.07, sy + sh * 0.125, sw * 0.86);
    }

    // 9 Metallic twin-wire spiral rings along top
    const rings = 9;
    const ringH = h * 0.13;
    for (let i = 0; i < rings; i += 1) {
      const rx = sx + sw * (0.1 + (i / (rings - 1)) * 0.8);
      ctx.beginPath();
      ctx.arc(rx, sy + sh * 0.055, Math.max(2, sw * 0.022), 0, Math.PI * 2);
      ctx.fillStyle = "#1e293b";
      ctx.fill();
      for (const dx of [-sw * 0.009, sw * 0.009]) {
        ctx.strokeStyle = "#64748b";
        ctx.lineWidth = Math.max(1.4, sw * 0.014);
        ctx.beginPath();
        ctx.moveTo(rx + dx, sy + sh * 0.055);
        ctx.lineTo(rx + dx, sy - ringH * 0.48);
        ctx.stroke();
        ctx.strokeStyle = "#f8fafc";
        ctx.lineWidth = Math.max(0.7, sw * 0.006);
        ctx.stroke();
      }
    }
  } else if (layer.shape === "prop-sticky-note") {
    // Canary Sticky Note with Lifted Curl Shadow & 3D Glossy Pushpin
    const sx = x + w * 0.06;
    const sy = y + h * 0.1;
    const sw = w * 0.88;
    const sh = h * 0.84;

    // Lifted corner shadow under lower-right
    ctx.save();
    ctx.shadowColor = "transparent";
    ctx.fillStyle = "rgba(4, 7, 15, 0.28)";
    ctx.beginPath();
    ctx.moveTo(sx + sw * 0.45, sy + sh * 0.94);
    ctx.lineTo(sx + sw * 1.02, sy + sh * 1.03);
    ctx.lineTo(sx + sw * 0.96, sy + sh * 0.72);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Note sheet with slight lower-right peel curve
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + sw, sy);
    ctx.quadraticCurveTo(sx + sw * 0.99, sy + sh * 0.75, sx + sw * 0.95, sy + sh * 0.97);
    ctx.quadraticCurveTo(sx + sw * 0.5, sy + sh, sx, sy + sh);
    ctx.closePath();
    ctx.fillStyle = cFill || "#fef08a";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "rgba(180, 83, 9, 0.35)";
    ctx.lineWidth = Math.max(0.9, u * 0.01);
    ctx.stroke();

    // Top darker adhesive tint strip
    ctx.fillStyle = "rgba(0,0,0,0.045)";
    ctx.fillRect(sx, sy, sw, sh * 0.16);

    // Note text (supports | or spaces/newlines; respects explicit empty "")
    const rawNote = (layer.labelText === undefined ? "100+ PUZZLES!" : layer.labelText).trim();
    if (rawNote) {
      const lines = rawNote.includes("|")
        ? rawNote.split("|").map((s) => s.trim()).filter(Boolean)
        : rawNote.includes("\n")
          ? rawNote.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
          : wrapTextLines(ctx, rawNote, sw * 0.8, 0, 0, 1, false).slice(0, 3);
      const fPx = Math.min(sh * (lines.length >= 3 ? 0.18 : 0.23), sw * 0.22);
      ctx.fillStyle = cSec || "#1e293b";
      ctx.font = cssFontString("chunky", true, fPx);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      lines.forEach((ln, idx) => {
        const ly2 = sy + sh * 0.54 + (idx - (lines.length - 1) / 2) * (fPx * 1.18);
        ctx.fillText(ln, sx + sw * 0.49, ly2, sw * 0.82);
      });
    }

    // 3D Glossy Pushpin at top center
    const px2 = sx + sw * 0.5;
    const py2 = sy + sh * 0.12;
    const pr = Math.min(sw, sh) * 0.11;
    ctx.fillStyle = "rgba(15,23,42,0.28)";
    ctx.beginPath();
    ctx.ellipse(px2 + pr * 0.35, py2 + pr * 0.55, pr * 0.85, pr * 0.5, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px2, py2, pr, 0, Math.PI * 2);
    ctx.fillStyle = cAcc || "#dc2626";
    ctx.fill();
    ctx.strokeStyle = "#7f1d1d";
    ctx.lineWidth = Math.max(0.8, pr * 0.12);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px2 - pr * 0.3, py2 - pr * 0.3, pr * 0.32, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.65)";
    ctx.fill();
  } else if (layer.shape === "prop-washi-tape") {
    // Semi-Translucent Torn-End Masking / Washi Tape Strip
    const tx = x + w * 0.03;
    const ty = y + h * 0.14;
    const tw = w * 0.94;
    const th = h * 0.72;
    const teeth = 5;

    ctx.save();
    ctx.globalAlpha *= 0.88;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx + tw, ty);
    for (let i = 0; i < teeth; i += 1) {
      const yMid = ty + ((i + 0.5) / teeth) * th;
      const yNext = ty + ((i + 1) / teeth) * th;
      ctx.lineTo(tx + tw - tw * 0.035, yMid);
      ctx.lineTo(tx + tw, yNext);
    }
    ctx.lineTo(tx, ty + th);
    for (let i = teeth - 1; i >= 0; i -= 1) {
      const yMid = ty + ((i + 0.5) / teeth) * th;
      const yPrev = ty + (i / teeth) * th;
      ctx.lineTo(tx + tw * 0.035, yMid);
      ctx.lineTo(tx, yPrev);
    }
    ctx.closePath();
    ctx.fillStyle = cFill || "#fde68a";
    ctx.fill();
    ctx.shadowColor = "transparent";

    // Diagonal decorative washi stripes clipped inside tape
    ctx.clip();
    ctx.strokeStyle = cAcc || "#f59e0b";
    ctx.globalAlpha *= 0.38;
    ctx.lineWidth = Math.max(2, th * 0.16);
    for (let sx2 = tx - th; sx2 < tx + tw + th; sx2 += th * 0.65) {
      ctx.beginPath();
      ctx.moveTo(sx2, ty + th);
      ctx.lineTo(sx2 + th, ty);
      ctx.stroke();
    }
    ctx.restore();
  } else if (layer.shape === "prop-paperclip-brass") {
    // Realistic Looped Metallic Wire Paperclip
    const cx = x + w / 2;
    const cw = w * 0.58;
    const ch = h * 0.86;
    const topY = y + (h - ch) / 2;
    const rOuter = cw / 2;
    const rInner = cw * 0.31;
    const wireW = Math.max(2, cw * 0.14);

    const drawClipPath = () => {
      ctx.beginPath();
      ctx.moveTo(cx - rOuter, topY + ch * 0.25);
      ctx.lineTo(cx - rOuter, topY + ch - rOuter);
      ctx.arc(cx, topY + ch - rOuter, rOuter, Math.PI, 0, true);
      ctx.lineTo(cx + rOuter, topY + rOuter);
      ctx.arc(cx, topY + rOuter, rOuter, 0, Math.PI, true);
      ctx.lineTo(cx - rOuter + (rOuter - rInner) * 0.15, topY + ch * 0.72);
      ctx.arc(cx, topY + ch * 0.72, rInner, Math.PI, 0, true);
      ctx.lineTo(cx + rInner, topY + ch * 0.26);
    };

    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    drawClipPath();
    ctx.strokeStyle = cAcc || "#eab308";
    ctx.lineWidth = wireW;
    ctx.stroke();
    ctx.shadowColor = "transparent";
    drawClipPath();
    ctx.strokeStyle = "rgba(255,255,255,0.58)";
    ctx.lineWidth = Math.max(0.8, wireW * 0.32);
    ctx.stroke();
  } else if (layer.shape === "booster-large-print-eye") {
    // High-CTR "LARGE PRINT · EASY ON EYES" Bookstore Plaque with Eyeglasses Icon
    const rad = Math.min(h * 0.48, w * 0.14);
    roundedRectPath(ctx, x, y, w, h, rad);
    ctx.fillStyle = cFill || "#0f172a";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = cAcc || "#facc15";
    ctx.lineWidth = Math.max(1.8, h * 0.065);
    ctx.stroke();

    // Left yellow circle + glasses icon
    const badgeR = h * 0.36;
    const bx = x + badgeR + h * 0.16;
    const by = y + h / 2;
    ctx.beginPath();
    ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
    ctx.fillStyle = cAcc || "#facc15";
    ctx.fill();
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = Math.max(1.4, badgeR * 0.13);
    ctx.beginPath();
    ctx.arc(bx - badgeR * 0.38, by, badgeR * 0.28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(bx + badgeR * 0.38, by, badgeR * 0.28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bx - badgeR * 0.1, by);
    ctx.lineTo(bx + badgeR * 0.1, by);
    ctx.stroke();

    const raw = (layer.labelText === undefined ? "LARGE PRINT|EASY ON EYES" : layer.labelText).trim().toUpperCase();
    const parts = raw ? (raw.includes("|") ? raw.split("|").map((s) => s.trim()) : raw.split(/\r?\n/).map((s) => s.trim())) : [];
    const textX = bx + badgeR + (w - (bx - x + badgeR)) * 0.48;
    const availW = w - (bx - x + badgeR) - h * 0.24;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (parts.length >= 2 && parts[1]) {
      ctx.fillStyle = cSec || "#ffffff";
      ctx.font = cssFontString("poster", true, h * 0.38);
      ctx.fillText(parts[0], textX, y + h * 0.37, availW);
      ctx.fillStyle = cAcc || "#facc15";
      ctx.font = cssFontString("condensed", true, h * 0.24);
      ctx.fillText(parts[1], textX, y + h * 0.74, availW);
    } else {
      ctx.fillStyle = cSec || "#ffffff";
      ctx.font = cssFontString("poster", true, h * 0.46);
      ctx.fillText(parts[0], textX, y + h * 0.52, availW);
    }
  } else if (layer.shape === "booster-difficulty-meter") {
    // 4-Bar Progressive Skill Gauge Plaque ("EASY TO HARD")
    roundedRectPath(ctx, x, y, w, h, h * 0.48);
    ctx.fillStyle = cFill || "#0f172a";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = cAcc || "#38bdf8";
    ctx.lineWidth = Math.max(1.6, h * 0.06);
    ctx.stroke();

    const barColors = ["#22c55e", "#eab308", "#f97316", "#ef4444"];
    const barW = Math.min(h * 0.16, w * 0.05);
    const gap = barW * 0.45;
    const bx0 = x + h * 0.34;
    for (let i = 0; i < 4; i += 1) {
      const bh2 = h * (0.26 + i * 0.13);
      roundedRectPath(ctx, bx0 + i * (barW + gap), y + h * 0.76 - bh2, barW, bh2, barW * 0.3);
      ctx.fillStyle = barColors[i];
      ctx.fill();
    }

    const tx0 = bx0 + 4 * (barW + gap) + h * 0.1;
    const availW = x + w - tx0 - h * 0.24;
    ctx.fillStyle = cSec || "#ffffff";
    ctx.font = cssFontString("condensed", true, h * 0.46);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const diffLabel = (layer.labelText === undefined ? "EASY TO HARD" : layer.labelText).trim().toUpperCase();
    if (diffLabel) {
      ctx.fillText(diffLabel, tx0 + availW / 2, y + h * 0.53, availW);
    }
  } else if (layer.shape === "booster-solutions-check") {
    // Verified Checkmark "SOLUTIONS INCLUDED" Conversion Plaque
    roundedRectPath(ctx, x, y, w, h, h * 0.48);
    ctx.fillStyle = cFill || "#064e3b";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = cAcc || "#34d399";
    ctx.lineWidth = Math.max(1.6, h * 0.06);
    ctx.stroke();

    const r = h * 0.34;
    const cx2 = x + r + h * 0.16;
    const cy2 = y + h / 2;
    ctx.beginPath();
    ctx.arc(cx2, cy2, r, 0, Math.PI * 2);
    ctx.fillStyle = cAcc || "#34d399";
    ctx.fill();

    ctx.strokeStyle = "#064e3b";
    ctx.lineWidth = Math.max(1.8, r * 0.22);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(cx2 - r * 0.42, cy2 + r * 0.04);
    ctx.lineTo(cx2 - r * 0.1, cy2 + r * 0.36);
    ctx.lineTo(cx2 + r * 0.46, cy2 - r * 0.32);
    ctx.stroke();

    const tx0 = cx2 + r + h * 0.08;
    const availW = x + w - tx0 - h * 0.22;
    ctx.fillStyle = cSec || "#ffffff";
    ctx.font = cssFontString("condensed", true, h * 0.44);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const solLabel = (layer.labelText === undefined ? "SOLUTIONS INCLUDED" : layer.labelText).trim().toUpperCase();
    if (solLabel) {
      ctx.fillText(solLabel, tx0 + availW / 2, y + h * 0.53, availW);
    }
  } else if (layer.shape === "booster-gift-bow") {
    // Luxury Satin Gift Bow + Notched Ribbon Tails + Gift Pill Tag
    const cx = x + w / 2;
    const cy = y + h * 0.4;
    const br = u * 0.34;

    // Two V-notched trailing ribbon tails
    ctx.shadowColor = "transparent";
    for (const dir of [-1, 1] as const) {
      ctx.save();
      ctx.translate(cx, cy + br * 0.1);
      ctx.rotate(dir * 0.36);
      const tw = br * 0.48;
      const tl = br * 1.32;
      ctx.beginPath();
      ctx.moveTo(-tw / 2, 0);
      ctx.lineTo(tw / 2, 0);
      ctx.lineTo(tw / 2, tl);
      ctx.lineTo(0, tl * 0.8);
      ctx.lineTo(-tw / 2, tl);
      ctx.closePath();
      ctx.fillStyle = cSec || "#991b1b";
      ctx.fill();
      ctx.restore();
    }

    // 6 glossy satin bow loops
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.ellipse(br * 0.54, 0, br * 0.52, br * 0.26, 0, 0, Math.PI * 2);
      ctx.fillStyle = i % 2 === 0 ? (cAcc || "#dc2626") : (cSec || "#991b1b");
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.4)";
      ctx.lineWidth = Math.max(0.8, br * 0.04);
      ctx.stroke();
      ctx.restore();
    }

    // Center gold knot
    ctx.beginPath();
    ctx.arc(cx, cy, br * 0.24, 0, Math.PI * 2);
    ctx.fillStyle = "#fde047";
    ctx.fill();
    ctx.strokeStyle = "#b45309";
    ctx.lineWidth = Math.max(1, br * 0.06);
    ctx.stroke();

    // Optional mini gift tag banner at bottom
    if (layer.labelText?.trim()) {
      const tagW = w * 0.88;
      const tagH = h * 0.22;
      roundedRectPath(ctx, cx - tagW / 2, y + h - tagH - h * 0.03, tagW, tagH, tagH * 0.45);
      ctx.fillStyle = cFill || "#fffbeb";
      ctx.fill();
      ctx.strokeStyle = cAcc || "#dc2626";
      ctx.lineWidth = Math.max(1, tagH * 0.09);
      ctx.stroke();
      ctx.fillStyle = cSec || "#7f1d1d";
      ctx.font = cssFontString("condensed", true, tagH * 0.62);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(layer.labelText.trim().toUpperCase(), cx, y + h - tagH * 0.48 - h * 0.03, tagW * 0.88);
    }
  } else if (layer.shape === "booster-trophy-brain") {
    // Gleaming Gold #1 Brain Championship Trophy Cup
    const cx = x + w / 2;
    const cupW = w * 0.56;
    const cupH = h * 0.46;
    const cupTop = y + h * 0.08;

    const tg = ctx.createLinearGradient(cx - cupW / 2, cupTop, cx + cupW / 2, cupTop + cupH);
    tg.addColorStop(0, "#fef9c3");
    tg.addColorStop(0.45, cAcc || "#f59e0b");
    tg.addColorStop(1, "#b45309");

    // Left & right handles
    ctx.strokeStyle = tg;
    ctx.lineWidth = Math.max(2, u * 0.055);
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(cx + dir * (cupW * 0.46), cupTop + cupH * 0.16);
      ctx.bezierCurveTo(
        cx + dir * (cupW * 0.88),
        cupTop + cupH * 0.12,
        cx + dir * (cupW * 0.82),
        cupTop + cupH * 0.72,
        cx + dir * (cupW * 0.28),
        cupTop + cupH * 0.68,
      );
      ctx.stroke();
    }

    // Cup bowl
    ctx.beginPath();
    ctx.moveTo(cx - cupW / 2, cupTop);
    ctx.lineTo(cx + cupW / 2, cupTop);
    ctx.quadraticCurveTo(cx + cupW * 0.46, cupTop + cupH, cx, cupTop + cupH);
    ctx.quadraticCurveTo(cx - cupW * 0.46, cupTop + cupH, cx - cupW / 2, cupTop);
    ctx.closePath();
    ctx.fillStyle = tg;
    ctx.fill();
    ctx.shadowColor = "transparent";

    // Stem + collar + pedestal base
    ctx.fillRect(cx - cupW * 0.1, cupTop + cupH, cupW * 0.2, h * 0.16);
    roundedRectPath(ctx, cx - cupW * 0.34, cupTop + cupH + h * 0.14, cupW * 0.68, h * 0.07, 3);
    ctx.fill();
    roundedRectPath(ctx, cx - cupW * 0.46, cupTop + cupH + h * 0.2, cupW * 0.92, h * 0.16, 4);
    ctx.fillStyle = cSec || "#1e293b";
    ctx.fill();
    ctx.fillStyle = tg;
    ctx.fillRect(cx - cupW * 0.32, cupTop + cupH + h * 0.24, cupW * 0.64, h * 0.08);

    // Engraved label (#1 / IQ / custom up to 8 chars)
    const trophyLabel = (layer.labelText === undefined ? "#1" : layer.labelText).trim().slice(0, 8).toUpperCase();
    if (trophyLabel) {
      ctx.fillStyle = cSec || "#1e293b";
      ctx.font = cssFontString("poster", true, cupH * (trophyLabel.length > 3 ? 0.32 : 0.46));
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(trophyLabel, cx, cupTop + cupH * 0.46, cupW * 0.78);
    }
  } else if (layer.shape === "booster-spiral-strip") {
    // Movable Vertical Wire-O Spiral Binding Strip
    const rings = Math.max(5, Math.min(22, Math.round(h / Math.max(w * 0.52, 12))));
    const stepY = h / rings;
    const holeX = x + w * 0.74;
    const holeR = Math.min(w * 0.18, stepY * 0.22);
    ctx.shadowColor = "transparent";
    for (let i = 0; i < rings; i += 1) {
      const ry = y + (i + 0.5) * stepY;
      ctx.beginPath();
      ctx.arc(holeX, ry, holeR, 0, Math.PI * 2);
      ctx.fillStyle = cSec || "#1e293b";
      ctx.fill();

      for (const dy of [-holeR * 0.42, holeR * 0.42]) {
        ctx.strokeStyle = cAcc || "#64748b";
        ctx.lineWidth = Math.max(1.4, holeR * 0.46);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x + w * 0.06, ry + dy);
        ctx.quadraticCurveTo(x + w * 0.42, ry + dy - holeR * 0.45, holeX, ry + dy * 0.65);
        ctx.stroke();

        ctx.strokeStyle = cFill || "#f8fafc";
        ctx.lineWidth = Math.max(0.7, holeR * 0.2);
        ctx.stroke();
      }
    }
  } else if (
    layer.shape === "booster-brain-health" ||
    layer.shape === "booster-new-release" ||
    layer.shape === "booster-hours-fun" ||
    layer.shape === "booster-travel-size"
  ) {
    // High-CTR Retail Conversion Plaques (Brain Health, New 2027 Edition, Hours of Fun, Travel Size)
    const rad = Math.min(h * 0.48, w * 0.14);
    roundedRectPath(ctx, x, y, w, h, rad);
    ctx.fillStyle = cFill || "#1e1b4b";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = cAcc || "#fde047";
    ctx.lineWidth = Math.max(1.6, h * 0.062);
    ctx.stroke();

    const badgeR = h * 0.35;
    const bx = x + badgeR + h * 0.16;
    const by = y + h / 2;
    ctx.beginPath();
    ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
    ctx.fillStyle = cAcc || "#fde047";
    ctx.fill();

    // Distinct vector icon inside emblem circle
    ctx.save();
    ctx.strokeStyle = cFill || "#0f172a";
    ctx.fillStyle = cFill || "#0f172a";
    ctx.lineWidth = Math.max(1.4, badgeR * 0.14);
    ctx.lineCap = "round";
    if (layer.shape === "booster-brain-health") {
      // Twin brain hemispheres + center crease
      ctx.beginPath();
      ctx.arc(bx - badgeR * 0.22, by - badgeR * 0.06, badgeR * 0.34, Math.PI * 0.4, Math.PI * 1.65);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(bx + badgeR * 0.22, by - badgeR * 0.06, badgeR * 0.34, -Math.PI * 0.65, Math.PI * 0.6);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(bx, by - badgeR * 0.46);
      ctx.lineTo(bx, by + badgeR * 0.44);
      ctx.stroke();
    } else if (layer.shape === "booster-new-release") {
      drawFourPointStar(ctx, bx, by, badgeR * 0.68, cFill || "#991b1b");
    } else if (layer.shape === "booster-hours-fun") {
      // Clock face + hands
      ctx.beginPath();
      ctx.arc(bx, by, badgeR * 0.62, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(bx, by - badgeR * 0.38);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx + badgeR * 0.3, by + badgeR * 0.16);
      ctx.stroke();
    } else {
      // Compass diamond / airplane dart
      ctx.beginPath();
      ctx.moveTo(bx + badgeR * 0.52, by - badgeR * 0.32);
      ctx.lineTo(bx - badgeR * 0.5, by - badgeR * 0.04);
      ctx.lineTo(bx - badgeR * 0.1, by + badgeR * 0.12);
      ctx.lineTo(bx + badgeR * 0.06, by + badgeR * 0.52);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    const defaultCopy =
      layer.shape === "booster-brain-health"
        ? "MEMORY & FOCUS|BRAIN WORKOUT"
        : layer.shape === "booster-new-release"
          ? "NEW 2027 EDITION|FRESH PUZZLES"
          : layer.shape === "booster-hours-fun"
            ? "HOURS OF FUN|RELAX & UNWIND"
            : "TRAVEL EDITION|TAKE ANYWHERE";
    const raw = (layer.labelText === undefined ? defaultCopy : layer.labelText).trim().toUpperCase();
    const parts = raw ? (raw.includes("|") ? raw.split("|").map((s) => s.trim()) : raw.split(/\r?\n/).map((s) => s.trim())) : [];
    const textX = bx + badgeR + (w - (bx - x + badgeR)) * 0.48;
    const availW = w - (bx - x + badgeR) - h * 0.24;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (parts.length >= 2 && parts[1]) {
      ctx.fillStyle = cSec || "#ffffff";
      ctx.font = cssFontString("poster", true, h * 0.37);
      ctx.fillText(parts[0], textX, y + h * 0.37, availW);
      ctx.fillStyle = cAcc || "#fde047";
      ctx.font = cssFontString("condensed", true, h * 0.24);
      ctx.fillText(parts[1], textX, y + h * 0.74, availW);
    } else {
      ctx.fillStyle = cSec || "#ffffff";
      ctx.font = cssFontString("poster", true, h * 0.44);
      ctx.fillText(parts[0], textX, y + h * 0.52, availW);
    }
  } else if (layer.shape === "fig-maple-leaf") {
    // 5-Lobe Autumn Maple Leaf with Golden Veins
    const cx = x + w / 2;
    const cy = y + h * 0.52;
    const r = u * 0.44;
    const lobes: [number, number][] = [
      [-Math.PI / 2, 1.05],
      [-Math.PI / 2 + 0.34, 0.58],
      [-Math.PI / 2 + 0.78, 0.96],
      [-Math.PI / 2 + 1.12, 0.52],
      [-Math.PI / 2 + 1.62, 0.78],
      [-Math.PI / 2 + 2.15, 0.38],
      [Math.PI / 2, 0.3],
      [-Math.PI / 2 - 2.15, 0.38],
      [-Math.PI / 2 - 1.62, 0.78],
      [-Math.PI / 2 - 1.12, 0.52],
      [-Math.PI / 2 - 0.78, 0.96],
      [-Math.PI / 2 - 0.34, 0.58],
    ];
    const lg = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
    lg.addColorStop(0, cAcc || "#f59e0b");
    lg.addColorStop(0.35, cFill || "#dc2626");
    lg.addColorStop(1, cSec || "#7f1d1d");
    ctx.beginPath();
    lobes.forEach(([ang, mag], idx) => {
      const px2 = cx + Math.cos(ang) * r * mag;
      const py2 = cy + Math.sin(ang) * r * mag;
      if (idx === 0) ctx.moveTo(px2, py2);
      else ctx.lineTo(px2, py2);
    });
    ctx.closePath();
    ctx.fillStyle = lg;
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = cAcc || "#fde047";
    ctx.lineWidth = Math.max(1.2, r * 0.045);
    ctx.lineCap = "round";
    ctx.stroke();
    // Stem & veins
    for (const [ang, mag] of [
      [-Math.PI / 2, 0.86],
      [-Math.PI / 2 + 0.78, 0.76],
      [-Math.PI / 2 - 0.78, 0.76],
      [-Math.PI / 2 + 1.62, 0.58],
      [-Math.PI / 2 - 1.62, 0.58],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + r * 0.24);
      ctx.lineTo(cx + Math.cos(ang) * r * mag, cy + Math.sin(ang) * r * mag);
      ctx.stroke();
    }
    ctx.lineWidth = Math.max(2, r * 0.08);
    ctx.strokeStyle = cSec || "#7f1d1d";
    ctx.beginPath();
    ctx.moveTo(cx, cy + r * 0.25);
    ctx.quadraticCurveTo(cx + r * 0.06, cy + r * 0.65, cx - r * 0.05, cy + r * 0.96);
    ctx.stroke();
  } else if (layer.shape === "fig-sunflower") {
    // Golden 2-Tier Botanical Sunflower
    const cx = x + w / 2;
    const cy = y + h / 2;
    const r = u * 0.45;
    const petals = 16;
    for (let ring = 0; ring < 2; ring += 1) {
      for (let i = 0; i < petals; i += 1) {
        const a = (i / petals) * Math.PI * 2 + (ring === 0 ? Math.PI / petals : 0);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(a);
        ctx.beginPath();
        ctx.moveTo(r * 0.32, 0);
        ctx.quadraticCurveTo(r * 0.68, -r * 0.16, r * (ring === 0 ? 0.94 : 1), 0);
        ctx.quadraticCurveTo(r * 0.68, r * 0.16, r * 0.32, 0);
        ctx.closePath();
        ctx.fillStyle = ring === 0 ? (cAcc || "#d97706") : (cFill || "#facc15");
        ctx.fill();
        ctx.shadowColor = "transparent";
        ctx.restore();
      }
    }
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.38, 0, Math.PI * 2);
    ctx.fillStyle = cSec || "#451a03";
    ctx.fill();
    ctx.strokeStyle = cAcc || "#d97706";
    ctx.lineWidth = Math.max(1.5, r * 0.06);
    ctx.stroke();
    // Seed dots
    ctx.fillStyle = cFill || "#facc15";
    for (let i = 0; i < 18; i += 1) {
      const a = i * 2.39996;
      const sr = Math.sqrt((i + 1) / 19) * r * 0.28;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * sr, cy + Math.sin(a) * sr, Math.max(1, r * 0.032), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (layer.shape === "fig-rose-bloom") {
    // Layered Botanical Rose Bloom with Twin Emerald Leaves
    const cx = x + w / 2;
    const cy = y + h * 0.48;
    const r = u * 0.38;
    drawStylizedLeaf(ctx, cx - r * 0.32, cy + r * 0.36, r * 1.05, r * 0.44, Math.PI * 0.78, cSec || "#15803d", "#bbf7d0");
    drawStylizedLeaf(ctx, cx + r * 0.32, cy + r * 0.36, r * 1.05, r * 0.44, Math.PI * 0.22, cSec || "#15803d", "#bbf7d0");
    ctx.shadowColor = "transparent";
    // Outer petals
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 7) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * r * 0.34, cy + Math.sin(a) * r * 0.34, r * 0.54, 0, Math.PI * 2);
      ctx.fillStyle = i % 2 === 0 ? (cFill || "#e11d48") : "#be123c";
      ctx.fill();
    }
    // Inner spiral rose petals
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.56, 0, Math.PI * 2);
    ctx.fillStyle = cFill || "#e11d48";
    ctx.fill();
    ctx.strokeStyle = cAcc || "#fda4af";
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    ctx.lineCap = "round";
    for (let s = 0; s < 3; s += 1) {
      const rr = r * (0.48 - s * 0.14);
      ctx.beginPath();
      ctx.arc(cx, cy, rr, s * 1.4, s * 1.4 + Math.PI * 1.35);
      ctx.stroke();
    }
  } else if (layer.shape === "fig-monstera-leaf") {
    // Tropical Monstera Leaf with Signature Slit Cutouts
    const cx = x + w / 2;
    const cy = y + h * 0.5;
    const r = u * 0.44;
    const mg = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    mg.addColorStop(0, "#22c55e");
    mg.addColorStop(0.5, cFill || "#15803d");
    mg.addColorStop(1, cSec || "#052e16");
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.96);
    ctx.bezierCurveTo(cx + r * 0.95, cy - r * 0.68, cx + r * 1.02, cy + r * 0.38, cx, cy + r * 0.88);
    ctx.bezierCurveTo(cx - r * 1.02, cy + r * 0.38, cx - r * 0.95, cy - r * 0.68, cx, cy - r * 0.96);
    ctx.closePath();
    ctx.fillStyle = mg;
    ctx.fill();
    ctx.shadowColor = "transparent";
    // Leaf ribs + fenestration slits
    ctx.strokeStyle = cAcc || "#86efac";
    ctx.lineWidth = Math.max(1.6, r * 0.06);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.84);
    ctx.lineTo(cx, cy + r * 0.98);
    ctx.stroke();
    for (const dy of [-0.42, -0.06, 0.3] as const) {
      for (const dir of [-1, 1] as const) {
        ctx.strokeStyle = cAcc || "#86efac";
        ctx.lineWidth = Math.max(1.2, r * 0.04);
        ctx.beginPath();
        ctx.moveTo(cx, cy + r * dy);
        ctx.quadraticCurveTo(cx + dir * r * 0.36, cy + r * (dy - 0.12), cx + dir * r * 0.68, cy + r * (dy - 0.06));
        ctx.stroke();
        // Fenestration notch
        ctx.fillStyle = "rgba(5, 46, 22, 0.55)";
        ctx.beginPath();
        ctx.ellipse(cx + dir * r * 0.52, cy + r * (dy + 0.1), r * 0.22, r * 0.075, dir * -0.25, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (layer.shape === "fig-laurel-wreath") {
    // Award Laurel Wreath + Crossed Ribbon Tie + Optional Center Emblem Text
    const cx = x + w / 2;
    const cy = y + h * 0.5;
    const r = u * 0.38;
    ctx.strokeStyle = cFill || "#fbbf24";
    ctx.lineWidth = Math.max(1.6, r * 0.065);
    ctx.lineCap = "round";
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      if (dir < 0) ctx.arc(cx, cy, r, Math.PI * 0.62, Math.PI * 1.38);
      else ctx.arc(cx, cy, r, -Math.PI * 0.38, Math.PI * 0.38);
      ctx.stroke();
      for (let i = 0; i < 7; i += 1) {
        const t = i / 6;
        const a = dir < 0 ? Math.PI * (0.66 + t * 0.68) : Math.PI * (0.34 - t * 0.68);
        const lx = cx + Math.cos(a) * r;
        const ly = cy + Math.sin(a) * r;
        drawStylizedLeaf(ctx, lx, ly, r * 0.34, r * 0.14, a + dir * 0.72, cFill || "#fbbf24", cAcc || "#fef08a");
        drawStylizedLeaf(ctx, lx, ly, r * 0.28, r * 0.12, a - dir * 0.85, cAcc || "#fde047", "#ffffff");
      }
    }
    ctx.shadowColor = "transparent";
    // Ribbon tie at bottom
    ctx.strokeStyle = cSec || "#78350f";
    ctx.lineWidth = Math.max(2, r * 0.1);
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.26, cy + r * 0.98);
    ctx.lineTo(cx + r * 0.24, cy + r * 0.78);
    ctx.moveTo(cx + r * 0.26, cy + r * 0.98);
    ctx.lineTo(cx - r * 0.24, cy + r * 0.78);
    ctx.stroke();
    if (layer.labelText?.trim()) {
      ctx.fillStyle = cFill || "#fbbf24";
      ctx.font = cssFontString("poster", true, r * 0.62);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(layer.labelText.trim().toUpperCase(), cx, cy, r * 1.25);
    }
  } else if (layer.shape === "fig-pine-tree") {
    // 4-Tier Evergreen Forest Pine Tree
    const cx = x + w / 2;
    const topY = y + h * 0.06;
    const botY = y + h * 0.94;
    const th = botY - topY;
    // Trunk
    roundedRectPath(ctx, cx - w * 0.07, topY + th * 0.78, w * 0.14, th * 0.22, 3);
    ctx.fillStyle = cSec || "#78350f";
    ctx.fill();
    ctx.shadowColor = "transparent";
    const tiers: [number, number, number][] = [
      [0.8, 0.36, 0.44],
      [0.64, 0.22, 0.38],
      [0.48, 0.1, 0.32],
      [0.32, 0, 0.26],
    ];
    for (const [wFrac, yTop, tierH] of tiers) {
      const tw2 = w * wFrac;
      const ty0 = topY + th * yTop;
      const ty1 = ty0 + th * tierH;
      ctx.beginPath();
      ctx.moveTo(cx, ty0);
      ctx.lineTo(cx + tw2 / 2, ty1);
      ctx.quadraticCurveTo(cx, ty1 - th * 0.04, cx - tw2 / 2, ty1);
      ctx.closePath();
      const pg = ctx.createLinearGradient(cx, ty0, cx, ty1);
      pg.addColorStop(0, cAcc || "#4ade80");
      pg.addColorStop(0.45, cFill || "#166534");
      pg.addColorStop(1, "#052e16");
      ctx.fillStyle = pg;
      ctx.fill();
    }
  } else if (layer.shape === "fig-butterfly") {
    // Symmetrical Monarch / Garden Butterfly with Spotted Velvet Wings
    const cx = x + w / 2;
    const cy = y + h * 0.52;
    const rx = w * 0.45;
    const ry = h * 0.42;
    for (const dir of [-1, 1] as const) {
      // Forewing
      ctx.beginPath();
      ctx.moveTo(cx, cy - ry * 0.1);
      ctx.bezierCurveTo(cx + dir * rx * 0.45, cy - ry * 1.15, cx + dir * rx * 1.08, cy - ry * 0.82, cx + dir * rx * 0.88, cy + ry * 0.08);
      ctx.quadraticCurveTo(cx + dir * rx * 0.45, cy + ry * 0.22, cx, cy + ry * 0.05);
      ctx.closePath();
      ctx.fillStyle = cSec || "#1e1b4b";
      ctx.fill();
      ctx.shadowColor = "transparent";
      // Inner vivid forewing panel
      ctx.save();
      ctx.translate(cx + dir * rx * 0.06, cy - ry * 0.04);
      ctx.scale(0.8, 0.78);
      ctx.translate(-(cx + dir * rx * 0.06), -(cy - ry * 0.04));
      const wg = ctx.createRadialGradient(cx, cy, rx * 0.05, cx + dir * rx * 0.5, cy - ry * 0.3, rx * 0.9);
      wg.addColorStop(0, cAcc || "#fde047");
      wg.addColorStop(1, cFill || "#f97316");
      ctx.fillStyle = wg;
      ctx.fill();
      ctx.restore();

      // Hindwing
      ctx.beginPath();
      ctx.moveTo(cx, cy + ry * 0.05);
      ctx.bezierCurveTo(cx + dir * rx * 0.82, cy + ry * 0.12, cx + dir * rx * 0.76, cy + ry * 0.98, cx + dir * rx * 0.26, cy + ry * 0.88);
      ctx.quadraticCurveTo(cx + dir * rx * 0.05, cy + ry * 0.55, cx, cy + ry * 0.25);
      ctx.closePath();
      ctx.fillStyle = cSec || "#1e1b4b";
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx + dir * rx * 0.36, cy + ry * 0.46, rx * 0.24, ry * 0.28, dir * -0.35, 0, Math.PI * 2);
      ctx.fillStyle = cFill || "#f97316";
      ctx.fill();
      // Marginal white/gold spots
      ctx.fillStyle = "#ffffff";
      for (const [sx, sy, sr] of [
        [0.78, -0.46, 0.05],
        [0.82, -0.22, 0.04],
        [0.54, 0.74, 0.042],
      ] as const) {
        ctx.beginPath();
        ctx.arc(cx + dir * rx * sx, cy + ry * sy, Math.max(1.2, u * sr), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Body + antennae
    roundedRectPath(ctx, cx - u * 0.045, cy - ry * 0.42, u * 0.09, ry * 1.1, u * 0.045);
    ctx.fillStyle = cSec || "#1e1b4b";
    ctx.fill();
    ctx.strokeStyle = cSec || "#1e1b4b";
    ctx.lineWidth = Math.max(1.2, u * 0.025);
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(cx, cy - ry * 0.4);
      ctx.quadraticCurveTo(cx + dir * rx * 0.18, cy - ry * 0.86, cx + dir * rx * 0.32, cy - ry * 0.82);
      ctx.stroke();
    }
  } else if (layer.shape === "fig-cozy-cat") {
    // Cozy Bookstore Sitting Cat with Curled Tail, Collar Bell & Whiskers
    const cx = x + w * 0.46;
    const botY = y + h * 0.92;
    const rHead = u * 0.22;
    const headY = y + h * 0.3;
    // Curled tail on right
    ctx.strokeStyle = cFill || "#334155";
    ctx.lineWidth = Math.max(4, u * 0.11);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx + u * 0.14, botY - u * 0.08);
    ctx.bezierCurveTo(cx + u * 0.56, botY - u * 0.04, cx + u * 0.54, botY - u * 0.48, cx + u * 0.34, botY - u * 0.42);
    ctx.stroke();
    ctx.shadowColor = "transparent";
    // Plump sitting body
    ctx.beginPath();
    ctx.ellipse(cx, botY - u * 0.26, u * 0.25, u * 0.3, 0, 0, Math.PI * 2);
    ctx.fillStyle = cFill || "#334155";
    ctx.fill();
    // Pointed ears
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(cx + dir * rHead * 0.24, headY - rHead * 0.65);
      ctx.lineTo(cx + dir * rHead * 0.88, headY - rHead * 1.28);
      ctx.lineTo(cx + dir * rHead * 0.96, headY - rHead * 0.2);
      ctx.closePath();
      ctx.fillStyle = cFill || "#334155";
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx + dir * rHead * 0.38, headY - rHead * 0.68);
      ctx.lineTo(cx + dir * rHead * 0.78, headY - rHead * 1.1);
      ctx.lineTo(cx + dir * rHead * 0.82, headY - rHead * 0.36);
      ctx.closePath();
      ctx.fillStyle = "#fda4af";
      ctx.fill();
    }
    // Head
    ctx.beginPath();
    ctx.arc(cx, headY, rHead, 0, Math.PI * 2);
    ctx.fillStyle = cFill || "#334155";
    ctx.fill();
    // Amber eyes + nose + whiskers
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.ellipse(cx + dir * rHead * 0.38, headY - rHead * 0.06, rHead * 0.16, rHead * 0.13, 0, 0, Math.PI * 2);
      ctx.fillStyle = cAcc || "#f59e0b";
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx + dir * rHead * 0.38, headY - rHead * 0.06, rHead * 0.05, rHead * 0.11, 0, 0, Math.PI * 2);
      ctx.fillStyle = cSec || "#0f172a";
      ctx.fill();
    }
    // Collar + golden bell
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = Math.max(2, rHead * 0.18);
    ctx.beginPath();
    ctx.moveTo(cx - rHead * 0.68, headY + rHead * 0.86);
    ctx.quadraticCurveTo(cx, headY + rHead * 1.05, cx + rHead * 0.68, headY + rHead * 0.86);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, headY + rHead * 1.05, rHead * 0.2, 0, Math.PI * 2);
    ctx.fillStyle = cAcc || "#fbbf24";
    ctx.fill();
  } else if (layer.shape === "fig-paw-print") {
    // Pet Paw Print (Main Heart Pad + 4 Toe Beans)
    const cx = x + w / 2;
    const cy = y + h * 0.56;
    const r = u * 0.42;
    ctx.fillStyle = cFill || "#78350f";
    ctx.strokeStyle = cAcc || "#fbbf24";
    ctx.lineWidth = Math.max(1.2, r * 0.05);
    // Main tri-lobed pad
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.22);
    ctx.bezierCurveTo(cx + r * 0.48, cy - r * 0.22, cx + r * 0.68, cy + r * 0.46, cx + r * 0.32, cy + r * 0.64);
    ctx.quadraticCurveTo(cx, cy + r * 0.52, cx - r * 0.32, cy + r * 0.64);
    ctx.bezierCurveTo(cx - r * 0.68, cy + r * 0.46, cx - r * 0.48, cy - r * 0.22, cx, cy - r * 0.22);
    ctx.closePath();
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.stroke();
    // 4 Toe beans
    for (const [ox, oy, rot] of [
      [-0.64, -0.22, -0.38],
      [-0.24, -0.62, -0.14],
      [0.24, -0.62, 0.14],
      [0.64, -0.22, 0.38],
    ] as const) {
      ctx.beginPath();
      ctx.ellipse(cx + r * ox, cy + r * oy, r * 0.19, r * 0.28, rot, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (layer.shape === "fig-songbird") {
    // Perched Songbird Illustration
    const cx = x + w * 0.48;
    const cy = y + h * 0.52;
    const r = u * 0.36;
    // Tail feathers on left
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.5, cy + r * 0.1);
    ctx.lineTo(cx - r * 1.24, cy + r * 0.56);
    ctx.lineTo(cx - r * 1.08, cy + r * 0.82);
    ctx.lineTo(cx - r * 0.35, cy + r * 0.35);
    ctx.closePath();
    ctx.fillStyle = cSec || "#0f172a";
    ctx.fill();
    ctx.shadowColor = "transparent";
    // Plump body + head
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.12, r * 0.72, r * 0.54, -0.22, 0, Math.PI * 2);
    ctx.fillStyle = cFill || "#0284c7";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + r * 0.48, cy - r * 0.34, r * 0.38, 0, Math.PI * 2);
    ctx.fill();
    // Warm chest highlight + folded wing
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.08, cy + r * 0.06, r * 0.48, r * 0.26, -0.3, 0, Math.PI * 2);
    ctx.fillStyle = cSec || "#0f172a";
    ctx.fill();
    ctx.strokeStyle = cAcc || "#fbbf24";
    ctx.lineWidth = Math.max(1.4, r * 0.07);
    ctx.stroke();
    // Golden beak + eye
    ctx.beginPath();
    ctx.moveTo(cx + r * 0.82, cy - r * 0.42);
    ctx.lineTo(cx + r * 1.18, cy - r * 0.32);
    ctx.lineTo(cx + r * 0.82, cy - r * 0.22);
    ctx.closePath();
    ctx.fillStyle = cAcc || "#fbbf24";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + r * 0.58, cy - r * 0.38, Math.max(1.5, r * 0.08), 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
  } else if (layer.shape === "fig-snowflake") {
    // 6-Branch Winter Crystal Snowflake
    const cx = x + w / 2;
    const cy = y + h / 2;
    const r = u * 0.44;
    ctx.strokeStyle = cFill || "#e0f2fe";
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(2, r * 0.085);
    for (let i = 0; i < 6; i += 1) {
      const a = (i * Math.PI) / 3 - Math.PI / 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(r, 0);
      ctx.stroke();
      ctx.shadowColor = "transparent";
      for (const f of [0.46, 0.74] as const) {
        const bl = r * (0.34 - f * 0.16);
        ctx.beginPath();
        ctx.moveTo(r * f + bl * 0.7, -bl);
        ctx.lineTo(r * f, 0);
        ctx.lineTo(r * f + bl * 0.7, bl);
        ctx.stroke();
      }
      ctx.restore();
    }
    // Center hexagonal crystal
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.16, 0, Math.PI * 2);
    ctx.fillStyle = cAcc || "#38bdf8";
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = Math.max(1.2, r * 0.04);
    ctx.stroke();
  } else if (layer.shape === "fig-compass-rose") {
    // 8-Point Two-Tone Nautical Compass Rose
    const cx = x + w / 2;
    const cy = y + h / 2;
    const r = u * 0.45;
    // Outer brass degree ring
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.74, 0, Math.PI * 2);
    ctx.fillStyle = cFill || "#fffbeb";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = cAcc || "#d97706";
    ctx.lineWidth = Math.max(1.8, r * 0.07);
    ctx.stroke();

    const drawCompassPoints = (count: number, offsetRad: number, tipR: number, baseR: number) => {
      for (let i = 0; i < count; i += 1) {
        const a = offsetRad + (i / count) * Math.PI * 2;
        const aL = a - Math.PI / count;
        const aR = a + Math.PI / count;
        const tx = cx + Math.cos(a) * tipR;
        const ty = cy + Math.sin(a) * tipR;
        // Left bevel
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(aL) * baseR, cy + Math.sin(aL) * baseR);
        ctx.lineTo(tx, ty);
        ctx.closePath();
        ctx.fillStyle = cAcc || "#d97706";
        ctx.fill();
        // Right shaded bevel
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(tx, ty);
        ctx.lineTo(cx + Math.cos(aR) * baseR, cy + Math.sin(aR) * baseR);
        ctx.closePath();
        ctx.fillStyle = cSec || "#1e293b";
        ctx.fill();
      }
    };
    drawCompassPoints(4, Math.PI / 4, r * 0.7, r * 0.16);
    drawCompassPoints(4, -Math.PI / 2, r, r * 0.22);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.12, 0, Math.PI * 2);
    ctx.fillStyle = "#fde047";
    ctx.fill();
    ctx.strokeStyle = cSec || "#1e293b";
    ctx.lineWidth = Math.max(1, r * 0.04);
    ctx.stroke();
  } else if (layer.shape === "fig-lighthouse") {
    // Striped Coastal Lighthouse with Twin Golden Beacon Beams
    const cx = x + w / 2;
    const topY = y + h * 0.08;
    const botY = y + h * 0.92;
    const th = botY - topY;
    const lanternY = topY + th * 0.18;

    // Glowing golden light beams
    ctx.save();
    ctx.shadowColor = "transparent";
    ctx.globalAlpha *= 0.45;
    ctx.fillStyle = "#fde047";
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(cx, lanternY);
      ctx.lineTo(cx + dir * w * 0.48, lanternY - th * 0.14);
      ctx.lineTo(cx + dir * w * 0.48, lanternY + th * 0.14);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Tapered tower with crimson & white stripes
    const topW = w * 0.2;
    const botW = w * 0.36;
    const towerTop = topY + th * 0.28;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - topW / 2, towerTop);
    ctx.lineTo(cx + topW / 2, towerTop);
    ctx.lineTo(cx + botW / 2, botY);
    ctx.lineTo(cx - botW / 2, botY);
    ctx.closePath();
    ctx.fillStyle = cFill || "#ffffff";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.clip();
    ctx.fillStyle = cAcc || "#dc2626";
    for (const fy of [0.16, 0.56] as const) {
      ctx.fillRect(cx - botW, towerTop + (botY - towerTop) * fy, botW * 2, (botY - towerTop) * 0.22);
    }
    ctx.restore();
    ctx.strokeStyle = cSec || "#1e293b";
    ctx.lineWidth = Math.max(1.3, u * 0.02);
    ctx.stroke();

    // Gallery balcony + glowing lantern room + cupola dome
    ctx.fillStyle = cSec || "#1e293b";
    ctx.fillRect(cx - topW * 0.66, towerTop - th * 0.04, topW * 1.32, th * 0.045);
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(cx - topW * 0.44, topY + th * 0.11, topW * 0.88, th * 0.13);
    ctx.strokeRect(cx - topW * 0.44, topY + th * 0.11, topW * 0.88, th * 0.13);
    ctx.beginPath();
    ctx.arc(cx, topY + th * 0.11, topW * 0.5, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = cAcc || "#dc2626";
    ctx.fill();
  } else if (layer.shape === "fig-vintage-key") {
    // Ornate Brass Mystery Skeleton Key
    const cy = y + h / 2;
    const bowCx = x + w * 0.23;
    const bowR = Math.min(h * 0.36, w * 0.19);
    const kg = ctx.createLinearGradient(x, cy - bowR, x + w, cy + bowR);
    kg.addColorStop(0, cAcc || "#fef08a");
    kg.addColorStop(0.5, cFill || "#fbbf24");
    kg.addColorStop(1, cSec || "#78350f");

    // Shaft + collar rings + warded teeth on right
    const shaftH = Math.max(3, bowR * 0.24);
    roundedRectPath(ctx, bowCx + bowR * 0.82, cy - shaftH / 2, w * 0.7 - bowR * 0.8, shaftH, shaftH * 0.45);
    ctx.fillStyle = kg;
    ctx.fill();
    ctx.shadowColor = "transparent";
    // Bit teeth hanging down on right
    const bitX = x + w * 0.74;
    const bitW = w * 0.17;
    const bitH = bowR * 0.86;
    ctx.fillRect(bitX, cy + shaftH * 0.3, bitW * 0.28, bitH);
    ctx.fillRect(bitX + bitW * 0.42, cy + shaftH * 0.3, bitW * 0.26, bitH * 0.72);
    ctx.fillRect(bitX + bitW * 0.76, cy + shaftH * 0.3, bitW * 0.28, bitH);
    ctx.fillRect(bitX, cy + shaftH * 0.3 + bitH * 0.74, bitW * 1.04, bitH * 0.26);
    // Trefoil clover bow rings on left
    ctx.strokeStyle = kg;
    ctx.lineWidth = Math.max(2.2, bowR * 0.22);
    ctx.beginPath();
    ctx.arc(bowCx, cy, bowR, 0, Math.PI * 2);
    ctx.stroke();
    for (const a of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
      ctx.beginPath();
      ctx.arc(bowCx + Math.cos(a) * bowR * 0.34, cy + Math.sin(a) * bowR * 0.34, bowR * 0.32, 0, Math.PI * 2);
      ctx.lineWidth = Math.max(1.4, bowR * 0.13);
      ctx.stroke();
    }
  } else if (layer.shape === "fig-chess-knight") {
    // Grandmaster Staunton Chess Knight Piece
    const cx = x + w / 2;
    const topY = y + h * 0.06;
    const botY = y + h * 0.94;
    const kh = botY - topY;
    const kw = Math.min(w * 0.74, kh * 0.72);

    // Sculpted knight silhouette
    ctx.beginPath();
    ctx.moveTo(cx - kw * 0.36, topY + kh * 0.76);
    ctx.quadraticCurveTo(cx - kw * 0.44, topY + kh * 0.46, cx - kw * 0.18, topY + kh * 0.22);
    ctx.lineTo(cx - kw * 0.14, topY + kh * 0.04); // Ear
    ctx.lineTo(cx + kw * 0.04, topY + kh * 0.14);
    ctx.quadraticCurveTo(cx + kw * 0.44, topY + kh * 0.2, cx + kw * 0.46, topY + kh * 0.36); // Muzzle
    ctx.lineTo(cx + kw * 0.34, topY + kh * 0.44);
    ctx.lineTo(cx + kw * 0.1, topY + kh * 0.38); // Jaw notch
    ctx.quadraticCurveTo(cx + kw * 0.28, topY + kh * 0.56, cx + kw * 0.34, topY + kh * 0.76);
    ctx.closePath();
    const ng = ctx.createLinearGradient(cx - kw / 2, topY, cx + kw / 2, botY);
    ng.addColorStop(0, "#475569");
    ng.addColorStop(0.5, cFill || "#1e293b");
    ng.addColorStop(1, cSec || "#0f172a");
    ctx.fillStyle = ng;
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = cAcc || "#fbbf24";
    ctx.lineWidth = Math.max(1.3, u * 0.022);
    ctx.stroke();
    // Eye + weighted pedestal base
    ctx.beginPath();
    ctx.arc(cx + kw * 0.08, topY + kh * 0.24, Math.max(1.4, kw * 0.045), 0, Math.PI * 2);
    ctx.fillStyle = cAcc || "#fbbf24";
    ctx.fill();
    roundedRectPath(ctx, cx - kw * 0.42, topY + kh * 0.76, kw * 0.84, kh * 0.09, 4);
    ctx.fillStyle = cAcc || "#fbbf24";
    ctx.fill();
    roundedRectPath(ctx, cx - kw * 0.5, topY + kh * 0.84, kw, kh * 0.14, 5);
    ctx.fillStyle = cSec || "#0f172a";
    ctx.fill();
    ctx.stroke();
  } else if (layer.shape === "fig-brain-gears") {
    // Twin Interlocking Logic & Mind Gears
    const drawGear = (gx2: number, gy2: number, gr: number, teeth: number, col: string, hubCol: string, phase: number) => {
      const innerR = gr * 0.78;
      ctx.beginPath();
      for (let i = 0; i < teeth * 2; i += 1) {
        const a0 = phase + (i * Math.PI) / teeth;
        const a1 = phase + ((i + 0.75) * Math.PI) / teeth;
        const rad = i % 2 === 0 ? gr : innerR;
        if (i === 0) ctx.moveTo(gx2 + Math.cos(a0) * rad, gy2 + Math.sin(a0) * rad);
        else ctx.lineTo(gx2 + Math.cos(a0) * rad, gy2 + Math.sin(a0) * rad);
        ctx.lineTo(gx2 + Math.cos(a1) * rad, gy2 + Math.sin(a1) * rad);
      }
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.beginPath();
      ctx.arc(gx2, gy2, gr * 0.36, 0, Math.PI * 2);
      ctx.fillStyle = hubCol;
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(1, gr * 0.07);
      ctx.stroke();
    };
    drawGear(x + w * 0.38, y + h * 0.54, u * 0.34, 10, cFill || "#0d9488", cSec || "#134e4a", 0);
    drawGear(x + w * 0.72, y + h * 0.34, u * 0.24, 8, cAcc || "#fbbf24", cSec || "#134e4a", 0.24);
  } else if (layer.shape === "fig-stopwatch") {
    // Speed-Challenge Stopwatch Timer
    const cx = x + w / 2;
    const cy = y + h * 0.56;
    const r = u * 0.38;
    // Top crown ring + stem + side button
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = Math.max(2, r * 0.12);
    ctx.beginPath();
    ctx.arc(cx, cy - r * 1.24, r * 0.18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = cSec || "#0f172a";
    ctx.fillRect(cx - r * 0.12, cy - r * 1.12, r * 0.24, r * 0.18);
    ctx.save();
    ctx.translate(cx + r * 0.74, cy - r * 0.74);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-r * 0.1, -r * 0.18, r * 0.2, r * 0.2);
    ctx.restore();

    // Bezel + face
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = cFill || "#f8fafc";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = cSec || "#0f172a";
    ctx.lineWidth = Math.max(2.2, r * 0.13);
    ctx.stroke();
    // Shaded active elapsed wedge
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r * 0.76, -Math.PI / 2, Math.PI * 0.18);
    ctx.closePath();
    ctx.fillStyle = "rgba(239, 68, 68, 0.22)";
    ctx.fill();
    // 12 tick marks + red sweep hand
    ctx.strokeStyle = cSec || "#0f172a";
    ctx.lineWidth = Math.max(1, r * 0.05);
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.74, cy + Math.sin(a) * r * 0.74);
      ctx.lineTo(cx + Math.cos(a) * r * 0.88, cy + Math.sin(a) * r * 0.88);
      ctx.stroke();
    }
    ctx.strokeStyle = cAcc || "#ef4444";
    ctx.lineWidth = Math.max(1.8, r * 0.09);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(Math.PI * 0.18) * r * 0.68, cy + Math.sin(Math.PI * 0.18) * r * 0.68);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.1, 0, Math.PI * 2);
    ctx.fillStyle = cSec || "#0f172a";
    ctx.fill();
  } else if (layer.shape === "fig-royal-crown") {
    // 5-Pointed Jeweled Royal Gold Crown
    const cx = x + w / 2;
    const topY = y + h * 0.16;
    const botY = y + h * 0.86;
    const cw = w * 0.88;
    const ch = botY - topY;
    const tips: [number, number][] = [
      [cx - cw * 0.48, topY + ch * 0.18],
      [cx - cw * 0.24, topY + ch * 0.06],
      [cx, topY],
      [cx + cw * 0.24, topY + ch * 0.06],
      [cx + cw * 0.48, topY + ch * 0.18],
    ];
    ctx.beginPath();
    ctx.moveTo(cx - cw * 0.38, botY - ch * 0.18);
    ctx.lineTo(tips[0][0], tips[0][1]);
    ctx.quadraticCurveTo(cx - cw * 0.34, topY + ch * 0.52, tips[1][0], tips[1][1]);
    ctx.quadraticCurveTo(cx - cw * 0.12, topY + ch * 0.48, tips[2][0], tips[2][1]);
    ctx.quadraticCurveTo(cx + cw * 0.12, topY + ch * 0.48, tips[3][0], tips[3][1]);
    ctx.quadraticCurveTo(cx + cw * 0.34, topY + ch * 0.52, tips[4][0], tips[4][1]);
    ctx.lineTo(cx + cw * 0.38, botY - ch * 0.18);
    ctx.closePath();
    const cg = ctx.createLinearGradient(cx - cw / 2, topY, cx + cw / 2, botY);
    cg.addColorStop(0, "#fef9c3");
    cg.addColorStop(0.5, cFill || "#fbbf24");
    cg.addColorStop(1, "#b45309");
    ctx.fillStyle = cg;
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = cSec || "#78350f";
    ctx.lineWidth = Math.max(1.4, u * 0.025);
    ctx.stroke();

    // Base band + tip pearls & ruby jewels
    roundedRectPath(ctx, cx - cw * 0.4, botY - ch * 0.2, cw * 0.8, ch * 0.2, ch * 0.08);
    ctx.fillStyle = cSec || "#78350f";
    ctx.fill();
    ctx.strokeStyle = "#fde047";
    ctx.stroke();
    for (const [tx2, ty2] of tips) {
      ctx.beginPath();
      ctx.arc(tx2, ty2, Math.max(2, u * 0.052), 0, Math.PI * 2);
      ctx.fillStyle = cAcc || "#dc2626";
      ctx.fill();
      ctx.strokeStyle = "#fef9c3";
      ctx.lineWidth = Math.max(0.8, u * 0.015);
      ctx.stroke();
    }
  } else if (layer.shape === "fig-cozy-teapot") {
    // Vintage Porcelain Teapot with Curved Spout, Gold Trim & Steam
    const cx = x + w * 0.48;
    const cy = y + h * 0.62;
    const rx = w * 0.3;
    const ry = h * 0.26;
    // Handle on left + curved spout on right
    ctx.strokeStyle = cFill || "#38bdf8";
    ctx.lineWidth = Math.max(3, u * 0.09);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(cx - rx * 0.92, cy - ry * 0.05, ry * 0.58, Math.PI * 0.45, Math.PI * 1.55);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + rx * 0.78, cy + ry * 0.15);
    ctx.bezierCurveTo(cx + rx * 1.38, cy + ry * 0.1, cx + rx * 1.28, cy - ry * 0.88, cx + rx * 1.52, cy - ry * 0.82);
    ctx.stroke();
    ctx.shadowColor = "transparent";

    // Plump porcelain pot body + foot + lid + finial
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    const tg = ctx.createRadialGradient(cx - rx * 0.3, cy - ry * 0.3, rx * 0.08, cx, cy, rx);
    tg.addColorStop(0, "#e0f2fe");
    tg.addColorStop(0.55, cFill || "#38bdf8");
    tg.addColorStop(1, cSec || "#1e3a8a");
    ctx.fillStyle = tg;
    ctx.fill();
    roundedRectPath(ctx, cx - rx * 0.55, cy + ry * 0.82, rx * 1.1, ry * 0.22, 3);
    ctx.fillStyle = cAcc || "#fbbf24";
    ctx.fill();
    // Lid dome + gold knob
    ctx.beginPath();
    ctx.arc(cx, cy - ry * 0.82, rx * 0.52, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = cFill || "#38bdf8";
    ctx.fill();
    ctx.strokeStyle = cAcc || "#fbbf24";
    ctx.lineWidth = Math.max(1.5, u * 0.03);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy - ry * 1.4, Math.max(2, u * 0.055), 0, Math.PI * 2);
    ctx.fillStyle = cAcc || "#fbbf24";
    ctx.fill();
    // Rising steam curls from spout
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = Math.max(1.3, u * 0.025);
    for (const dx of [0, 0.14] as const) {
      ctx.beginPath();
      ctx.moveTo(cx + rx * (1.46 + dx), cy - ry * 1.05);
      ctx.bezierCurveTo(cx + rx * (1.32 + dx), cy - ry * 1.45, cx + rx * (1.62 + dx), cy - ry * 1.72, cx + rx * (1.48 + dx), cy - ry * 2.05);
      ctx.stroke();
    }
  } else if (layer.shape === "fig-retro-vinyl") {
    // Nostalgic 50s–80s Vinyl Record with Specular Grooves & Center Label
    const cx = x + w / 2;
    const cy = y + h / 2;
    const r = u * 0.46;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = cSec || "#0f172a";
    ctx.fill();
    ctx.shadowColor = "transparent";
    // Diagonal vinyl sheen wedge
    ctx.save();
    ctx.globalAlpha *= 0.22;
    ctx.fillStyle = "#ffffff";
    for (const a0 of [-Math.PI * 0.78, Math.PI * 0.22] as const) {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r * 0.98, a0, a0 + 0.34);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    // Concentric micro-grooves
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = Math.max(0.8, r * 0.02);
    for (const f of [0.54, 0.68, 0.82]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * f, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Coral/gold center label + spindle hole
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.36, 0, Math.PI * 2);
    ctx.fillStyle = cAcc || "#f43f5e";
    ctx.fill();
    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = Math.max(1.2, r * 0.04);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.075, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
  } else if (layer.shape === "fig-game-dice") {
    // Pair of Tumbling Rounded Game Dice (5 & 6 Pips)
    const sz = u * 0.48;
    const drawDie = (dx2: number, dy2: number, rotDeg: number, pips: [number, number][], pipCol: string) => {
      ctx.save();
      ctx.translate(dx2, dy2);
      ctx.rotate((rotDeg * Math.PI) / 180);
      ctx.shadowColor = "rgba(4, 7, 15, 0.36)";
      ctx.shadowBlur = Math.max(3, sz * 0.12);
      ctx.shadowOffsetY = Math.max(1.5, sz * 0.06);
      roundedRectPath(ctx, -sz / 2, -sz / 2, sz, sz, sz * 0.2);
      ctx.fillStyle = cFill || "#ffffff";
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.strokeStyle = cSec || "#1e293b";
      ctx.lineWidth = Math.max(1.2, sz * 0.05);
      ctx.stroke();
      ctx.fillStyle = pipCol;
      for (const [px2, py2] of pips) {
        ctx.beginPath();
        ctx.arc(px2 * sz, py2 * sz, Math.max(1.4, sz * 0.088), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };
    ctx.shadowColor = "transparent";
    drawDie(
      x + w * 0.34,
      y + h * 0.44,
      -12,
      [[-0.24, -0.24], [0.24, -0.24], [0, 0], [-0.24, 0.24], [0.24, 0.24]],
      cAcc || "#dc2626",
    );
    drawDie(
      x + w * 0.68,
      y + h * 0.58,
      14,
      [[-0.24, -0.26], [0.24, -0.26], [-0.24, 0], [0.24, 0], [-0.24, 0.26], [0.24, 0.26]],
      cSec || "#1e293b",
    );
  } else if (layer.shape === "fig-travel-airplane") {
    // Sleek Travel Jetliner Banking Across Sky Contrail Arc
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = cAcc || "#38bdf8";
    ctx.lineWidth = Math.max(1.6, u * 0.045);
    ctx.setLineDash([u * 0.08, u * 0.06]);
    ctx.beginPath();
    ctx.moveTo(x + w * 0.06, y + h * 0.84);
    ctx.quadraticCurveTo(x + w * 0.34, y + h * 0.78, x + w * 0.52, y + h * 0.48);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.save();
    ctx.translate(x + w * 0.6, y + h * 0.38);
    ctx.rotate(-0.55);
    const L = u * 0.66;
    // Swept main wings + tailplane
    ctx.fillStyle = cSec || "#1e3a8a";
    ctx.beginPath();
    ctx.moveTo(L * 0.08, 0);
    ctx.lineTo(-L * 0.22, -L * 0.48);
    ctx.lineTo(-L * 0.34, -L * 0.44);
    ctx.lineTo(-L * 0.14, 0);
    ctx.lineTo(-L * 0.34, L * 0.44);
    ctx.lineTo(-L * 0.22, L * 0.48);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-L * 0.34, 0);
    ctx.lineTo(-L * 0.5, -L * 0.22);
    ctx.lineTo(-L * 0.56, -L * 0.18);
    ctx.lineTo(-L * 0.46, 0);
    ctx.lineTo(-L * 0.56, L * 0.18);
    ctx.lineTo(-L * 0.5, L * 0.22);
    ctx.closePath();
    ctx.fill();
    // Fuselage
    ctx.beginPath();
    ctx.ellipse(0, 0, L * 0.52, L * 0.095, 0, 0, Math.PI * 2);
    ctx.fillStyle = cFill || "#f8fafc";
    ctx.fill();
    ctx.strokeStyle = cSec || "#1e3a8a";
    ctx.lineWidth = Math.max(1, L * 0.025);
    ctx.stroke();
    ctx.restore();
  } else if (layer.shape === "fig-daisy-flower") {
    // Crisp 12-Petal White/Ivory Wildflower Daisy with Golden Center & Twin Leaves
    const cx = x + w / 2;
    const cy = y + h * 0.48;
    const r = u * 0.43;
    drawStylizedLeaf(ctx, cx - r * 0.28, cy + r * 0.56, r * 0.9, r * 0.34, Math.PI * 0.78, cSec || "#15803d", "#bbf7d0");
    drawStylizedLeaf(ctx, cx + r * 0.28, cy + r * 0.56, r * 0.9, r * 0.34, Math.PI * 0.22, cSec || "#15803d", "#bbf7d0");
    ctx.shadowColor = "transparent";
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.ellipse(r * 0.56, 0, r * 0.38, r * 0.14, 0, 0, Math.PI * 2);
      ctx.fillStyle = cFill || "#ffffff";
      ctx.fill();
      ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
      ctx.lineWidth = Math.max(0.7, r * 0.025);
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = cAcc || "#facc15";
    ctx.fill();
    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = Math.max(1.2, r * 0.05);
    ctx.stroke();
  } else if (layer.shape === "fig-oak-acorn") {
    // Woodland Acorn + Oak Leaf Sprig
    const cx = x + w * 0.48;
    const cy = y + h * 0.52;
    const r = u * 0.4;
    drawStylizedLeaf(ctx, cx + r * 0.38, cy - r * 0.26, r * 0.95, r * 0.42, -0.45, cAcc || "#65a30d", "#ecfccb");
    ctx.shadowColor = "transparent";
    // Glossy nut body
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.56, cy - r * 0.1);
    ctx.bezierCurveTo(cx - r * 0.62, cy + r * 0.65, cx - r * 0.12, cy + r * 0.94, cx, cy + r * 1.04);
    ctx.bezierCurveTo(cx + r * 0.12, cy + r * 0.94, cx + r * 0.62, cy + r * 0.65, cx + r * 0.56, cy - r * 0.1);
    ctx.closePath();
    const ng = ctx.createLinearGradient(cx - r * 0.5, cy, cx + r * 0.5, cy + r);
    ng.addColorStop(0, "#fbbf24");
    ng.addColorStop(0.45, cFill || "#b45309");
    ng.addColorStop(1, cSec || "#451a03");
    ctx.fillStyle = ng;
    ctx.fill();
    // Textured acorn cap + stem
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.08, r * 0.64, Math.PI, 0);
    ctx.quadraticCurveTo(cx, cy + r * 0.08, cx - r * 0.64, cy - r * 0.08);
    ctx.closePath();
    ctx.fillStyle = cSec || "#451a03";
    ctx.fill();
    ctx.strokeStyle = "#92400e";
    ctx.lineWidth = Math.max(1.2, r * 0.05);
    ctx.stroke();
    ctx.lineWidth = Math.max(2, r * 0.1);
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.72);
    ctx.quadraticCurveTo(cx + r * 0.08, cy - r * 0.98, cx + r * 0.22, cy - r * 1.02);
    ctx.stroke();
  } else if (layer.shape === "fig-playful-dog") {
    // Friendly Golden Puppy Face with Floppy Ears & Red Collar Tag
    const cx = x + w / 2;
    const cy = y + h * 0.48;
    const r = u * 0.34;
    // Floppy ears
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.ellipse(cx + dir * r * 0.92, cy + r * 0.05, r * 0.34, r * 0.68, dir * 0.28, 0, Math.PI * 2);
      ctx.fillStyle = cSec || "#78350f";
      ctx.fill();
    }
    ctx.shadowColor = "transparent";
    // Head & muzzle
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.88, 0, Math.PI * 2);
    ctx.fillStyle = cFill || "#d97706";
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.26, r * 0.52, r * 0.38, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#fef3c7";
    ctx.fill();
    // Eyes + dark nose + happy smile
    ctx.fillStyle = "#0f172a";
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.arc(cx + dir * r * 0.34, cy - r * 0.18, r * 0.12, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.14, r * 0.18, r * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
    // Collar + golden tag
    roundedRectPath(ctx, cx - r * 0.62, cy + r * 0.76, r * 1.24, r * 0.22, r * 0.1);
    ctx.fillStyle = cAcc || "#ef4444";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy + r * 1.04, r * 0.16, 0, Math.PI * 2);
    ctx.fillStyle = "#facc15";
    ctx.fill();
  } else if (layer.shape === "fig-wise-owl") {
    // Wise Bookstore Owl with Spectacle Eyes & Scalloped Feathers
    const cx = x + w / 2;
    const cy = y + h * 0.54;
    const rx = u * 0.36;
    const ry = u * 0.42;
    // Ear tufts
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(cx + dir * rx * 0.3, cy - ry * 0.65);
      ctx.lineTo(cx + dir * rx * 0.92, cy - ry * 1.08);
      ctx.lineTo(cx + dir * rx * 0.85, cy - ry * 0.35);
      ctx.closePath();
      ctx.fillStyle = cSec || "#0f172a";
      ctx.fill();
    }
    ctx.shadowColor = "transparent";
    // Plump owl body + folded wings
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = cFill || "#475569";
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, cy + ry * 0.24, rx * 0.62, ry * 0.54, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#e2e8f0";
    ctx.fill();
    // Big golden spectacle eyes + dark pupils + golden beak
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.arc(cx + dir * rx * 0.42, cy - ry * 0.32, rx * 0.38, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = cAcc || "#fbbf24";
      ctx.lineWidth = Math.max(1.5, rx * 0.1);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + dir * rx * 0.4, cy - ry * 0.32, rx * 0.18, 0, Math.PI * 2);
      ctx.fillStyle = cSec || "#0f172a";
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(cx - rx * 0.14, cy - ry * 0.16);
    ctx.lineTo(cx + rx * 0.14, cy - ry * 0.16);
    ctx.lineTo(cx, cy + ry * 0.06);
    ctx.closePath();
    ctx.fillStyle = cAcc || "#fbbf24";
    ctx.fill();
  } else if (layer.shape === "fig-honey-bee") {
    // Striped Golden Honeybee with Gossamer Wings
    const cx = x + w / 2;
    const cy = y + h * 0.54;
    const r = u * 0.38;
    // Translucent wings
    ctx.save();
    ctx.globalAlpha *= 0.82;
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.ellipse(cx + dir * r * 0.52, cy - r * 0.42, r * 0.54, r * 0.28, dir * -0.45, 0, Math.PI * 2);
      ctx.fillStyle = cAcc || "#e0f2fe";
      ctx.fill();
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = Math.max(1, r * 0.04);
      ctx.stroke();
    }
    ctx.restore();
    ctx.shadowColor = "transparent";
    // Striped abdomen
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.08, r * 0.48, r * 0.64, 0, 0, Math.PI * 2);
    ctx.fillStyle = cFill || "#facc15";
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = cSec || "#1e1b4b";
    for (const fy of [-0.36, 0.04, 0.42] as const) {
      ctx.fillRect(cx - r, cy + r * fy, r * 2, r * 0.2);
    }
    ctx.restore();
    // Head + antennae
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.56, r * 0.26, 0, Math.PI * 2);
    ctx.fillStyle = cSec || "#1e1b4b";
    ctx.fill();
    ctx.strokeStyle = cSec || "#1e1b4b";
    ctx.lineWidth = Math.max(1.2, r * 0.06);
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(cx + dir * r * 0.1, cy - r * 0.76);
      ctx.quadraticCurveTo(cx + dir * r * 0.28, cy - r * 1.06, cx + dir * r * 0.42, cy - r * 0.98);
      ctx.stroke();
    }
  } else if (layer.shape === "fig-hot-air-balloon") {
    // Colorful Striped Hot-Air Balloon + Wicker Basket
    const cx = x + w / 2;
    const topY = y + h * 0.06;
    const r = u * 0.36;
    const bcy = topY + r;
    // Balloon envelope
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, bcy, r, Math.PI * 0.85, Math.PI * 0.15, false);
    ctx.lineTo(cx + r * 0.34, bcy + r * 1.24);
    ctx.lineTo(cx - r * 0.34, bcy + r * 1.24);
    ctx.closePath();
    ctx.fillStyle = cFill || "#ef4444";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.clip();
    // Center vertical gold gore stripe
    ctx.beginPath();
    ctx.ellipse(cx, bcy + r * 0.1, r * 0.44, r * 1.22, 0, 0, Math.PI * 2);
    ctx.fillStyle = cAcc || "#fde047";
    ctx.fill();
    ctx.restore();
    // Rigging ropes + wicker basket
    ctx.strokeStyle = cSec || "#78350f";
    ctx.lineWidth = Math.max(1.1, r * 0.045);
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(cx + dir * r * 0.26, bcy + r * 1.24);
      ctx.lineTo(cx + dir * r * 0.22, bcy + r * 1.54);
      ctx.stroke();
    }
    roundedRectPath(ctx, cx - r * 0.28, bcy + r * 1.52, r * 0.56, r * 0.38, r * 0.08);
    ctx.fillStyle = cSec || "#78350f";
    ctx.fill();
  } else if (layer.shape === "fig-nautical-anchor") {
    // Maritime Nautical Anchor with Gold Ring & Flukes
    const cx = x + w / 2;
    const topY = y + h * 0.1;
    const botY = y + h * 0.9;
    const ah = botY - topY;
    const col = cFill || "#1e3a8a";
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(2.6, u * 0.1);
    // Top ring + vertical shank + crossbar stock
    ctx.beginPath();
    ctx.arc(cx, topY + ah * 0.12, ah * 0.11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowColor = "transparent";
    ctx.beginPath();
    ctx.moveTo(cx, topY + ah * 0.23);
    ctx.lineTo(cx, botY - ah * 0.06);
    ctx.moveTo(cx - u * 0.26, topY + ah * 0.36);
    ctx.lineTo(cx + u * 0.26, topY + ah * 0.36);
    ctx.stroke();
    // Curved bottom arms + pointed flukes
    ctx.beginPath();
    ctx.arc(cx, topY + ah * 0.56, u * 0.38, Math.PI * 0.14, Math.PI * 0.86);
    ctx.stroke();
    // Gold rope band accent
    ctx.beginPath();
    ctx.arc(cx, topY + ah * 0.36, u * 0.075, 0, Math.PI * 2);
    ctx.fillStyle = cAcc || "#fbbf24";
    ctx.fill();
  } else if (layer.shape === "fig-sailboat") {
    // Coastal Sailboat with Billowing Sails & Waves
    const cx = x + w / 2;
    const hullY = y + h * 0.72;
    const mastTop = y + h * 0.08;
    // Mast
    ctx.strokeStyle = cSec || "#1e3a8a";
    ctx.lineWidth = Math.max(1.8, u * 0.035);
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.03, mastTop);
    ctx.lineTo(cx - w * 0.03, hullY);
    ctx.stroke();
    // Main white sail + red jib sail
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.01, mastTop + h * 0.02);
    ctx.quadraticCurveTo(cx + w * 0.38, (mastTop + hullY) * 0.52, cx + w * 0.36, hullY - h * 0.05);
    ctx.lineTo(cx - w * 0.01, hullY - h * 0.05);
    ctx.closePath();
    ctx.fillStyle = cFill || "#ffffff";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.06, mastTop + h * 0.1);
    ctx.quadraticCurveTo(cx - w * 0.34, (mastTop + hullY) * 0.56, cx - w * 0.36, hullY - h * 0.05);
    ctx.lineTo(cx - w * 0.06, hullY - h * 0.05);
    ctx.closePath();
    ctx.fillStyle = cAcc || "#ef4444";
    ctx.fill();
    // Hull + ocean wave line
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.42, hullY);
    ctx.lineTo(cx + w * 0.42, hullY);
    ctx.lineTo(cx + w * 0.28, hullY + h * 0.15);
    ctx.lineTo(cx - w * 0.28, hullY + h * 0.15);
    ctx.closePath();
    ctx.fillStyle = cSec || "#1e3a8a";
    ctx.fill();
  } else if (layer.shape === "fig-mystery-padlock") {
    // Heavy Brass Mystery Padlock with Keyhole
    const cx = x + w / 2;
    const bodyW = w * 0.68;
    const bodyH = h * 0.52;
    const bodyY = y + h * 0.4;
    // Steel U-shackle
    ctx.strokeStyle = cAcc || "#94a3b8";
    ctx.lineWidth = Math.max(3, u * 0.11);
    ctx.beginPath();
    ctx.arc(cx, bodyY - bodyH * 0.16, bodyW * 0.32, Math.PI, 0);
    ctx.lineTo(cx + bodyW * 0.32, bodyY + bodyH * 0.05);
    ctx.moveTo(cx - bodyW * 0.32, bodyY - bodyH * 0.16);
    ctx.lineTo(cx - bodyW * 0.32, bodyY + bodyH * 0.05);
    ctx.stroke();
    ctx.shadowColor = "transparent";
    // Brass lock body + keyhole
    const lg = ctx.createLinearGradient(cx - bodyW / 2, bodyY, cx + bodyW / 2, bodyY + bodyH);
    lg.addColorStop(0, "#fef08a");
    lg.addColorStop(0.5, cFill || "#fbbf24");
    lg.addColorStop(1, "#b45309");
    roundedRectPath(ctx, cx - bodyW / 2, bodyY, bodyW, bodyH, bodyW * 0.16);
    ctx.fillStyle = lg;
    ctx.fill();
    ctx.strokeStyle = "#78350f";
    ctx.lineWidth = Math.max(1.2, u * 0.025);
    ctx.stroke();
    ctx.fillStyle = cSec || "#1e293b";
    ctx.beginPath();
    ctx.arc(cx, bodyY + bodyH * 0.4, bodyH * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx - bodyH * 0.07, bodyY + bodyH * 0.45);
    ctx.lineTo(cx + bodyH * 0.07, bodyY + bodyH * 0.45);
    ctx.lineTo(cx + bodyH * 0.11, bodyY + bodyH * 0.76);
    ctx.lineTo(cx - bodyH * 0.11, bodyY + bodyH * 0.76);
    ctx.closePath();
    ctx.fill();
  } else if (layer.shape === "fig-idea-bulb") {
    // Glowing Idea Filament Lightbulb with Rays
    const cx = x + w / 2;
    const cy = y + h * 0.44;
    const r = u * 0.3;
    ctx.strokeStyle = cAcc || "#f59e0b";
    ctx.lineWidth = Math.max(1.6, u * 0.035);
    ctx.lineCap = "round";
    for (let i = 0; i < 7; i += 1) {
      const a = -Math.PI + (i / 6) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 1.24, cy + Math.sin(a) * r * 1.24);
      ctx.lineTo(cx + Math.cos(a) * r * 1.5, cy + Math.sin(a) * r * 1.5);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 0.78, Math.PI * 0.22, false);
    ctx.lineTo(cx + r * 0.44, cy + r * 1.15);
    ctx.lineTo(cx - r * 0.44, cy + r * 1.15);
    ctx.closePath();
    ctx.fillStyle = cFill || "#fef08a";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = cAcc || "#f59e0b";
    ctx.stroke();
    // Filament + screw base
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.22, cy + r * 0.8);
    ctx.lineTo(cx - r * 0.18, cy + r * 0.1);
    ctx.lineTo(cx, cy - r * 0.1);
    ctx.lineTo(cx + r * 0.18, cy + r * 0.1);
    ctx.lineTo(cx + r * 0.22, cy + r * 0.8);
    ctx.stroke();
    roundedRectPath(ctx, cx - r * 0.44, cy + r * 1.15, r * 0.88, r * 0.44, r * 0.12);
    ctx.fillStyle = cSec || "#334155";
    ctx.fill();
  } else if (layer.shape === "fig-hourglass") {
    // Vintage Brass-Framed Sand Hourglass
    const cx = x + w / 2;
    const topY = y + h * 0.1;
    const botY = y + h * 0.9;
    const hw = w * 0.58;
    const hh = botY - topY;
    // Top & bottom glass bulbs
    ctx.beginPath();
    ctx.moveTo(cx - hw * 0.44, topY + hh * 0.08);
    ctx.quadraticCurveTo(cx - hw * 0.44, topY + hh * 0.46, cx, topY + hh * 0.5);
    ctx.quadraticCurveTo(cx + hw * 0.44, topY + hh * 0.46, cx + hw * 0.44, topY + hh * 0.08);
    ctx.closePath();
    ctx.moveTo(cx, topY + hh * 0.5);
    ctx.quadraticCurveTo(cx - hw * 0.44, topY + hh * 0.54, cx - hw * 0.44, botY - hh * 0.08);
    ctx.lineTo(cx + hw * 0.44, botY - hh * 0.08);
    ctx.quadraticCurveTo(cx + hw * 0.44, topY + hh * 0.54, cx, topY + hh * 0.5);
    ctx.closePath();
    ctx.fillStyle = cFill || "#e0f2fe";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = cSec || "#78350f";
    ctx.lineWidth = Math.max(1.4, u * 0.025);
    ctx.stroke();
    // Golden sand mound + falling stream
    ctx.fillStyle = cAcc || "#fbbf24";
    ctx.beginPath();
    ctx.moveTo(cx - hw * 0.36, botY - hh * 0.09);
    ctx.quadraticCurveTo(cx, botY - hh * 0.34, cx + hw * 0.36, botY - hh * 0.09);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(cx - 1, topY + hh * 0.34, 2, hh * 0.44);
    // Top & bottom wooden/brass caps
    roundedRectPath(ctx, cx - hw * 0.54, topY, hw * 1.08, hh * 0.1, 4);
    ctx.fillStyle = cSec || "#78350f";
    ctx.fill();
    roundedRectPath(ctx, cx - hw * 0.54, botY - hh * 0.1, hw * 1.08, hh * 0.1, 4);
    ctx.fill();
  } else if (layer.shape === "fig-diamond-gem") {
    // Faceted Brilliant-Cut Luxury Diamond Gem
    const cx = x + w / 2;
    const topY = y + h * 0.12;
    const crownY = y + h * 0.36;
    const botY = y + h * 0.9;
    const gw = w * 0.84;
    ctx.beginPath();
    ctx.moveTo(cx - gw * 0.3, topY);
    ctx.lineTo(cx + gw * 0.3, topY);
    ctx.lineTo(cx + gw / 2, crownY);
    ctx.lineTo(cx, botY);
    ctx.lineTo(cx - gw / 2, crownY);
    ctx.closePath();
    const dg = ctx.createLinearGradient(cx - gw / 2, topY, cx + gw / 2, botY);
    dg.addColorStop(0, cAcc || "#e0f2fe");
    dg.addColorStop(0.45, cFill || "#38bdf8");
    dg.addColorStop(1, cSec || "#0369a1");
    ctx.fillStyle = dg;
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = Math.max(1.3, u * 0.025);
    ctx.stroke();
    // Internal brilliant facets
    ctx.beginPath();
    ctx.moveTo(cx - gw / 2, crownY);
    ctx.lineTo(cx + gw / 2, crownY);
    ctx.moveTo(cx - gw * 0.3, topY);
    ctx.lineTo(cx - gw * 0.16, crownY);
    ctx.lineTo(cx, botY);
    ctx.lineTo(cx + gw * 0.16, crownY);
    ctx.lineTo(cx + gw * 0.3, topY);
    ctx.stroke();
  } else if (layer.shape === "fig-music-notes") {
    // Beamed Double Eighth Music Notes
    const col = cFill || "#f43f5e";
    const x1 = x + w * 0.3;
    const x2 = x + w * 0.74;
    const y1 = y + h * 0.76;
    const y2 = y + h * 0.68;
    const top1 = y + h * 0.22;
    const top2 = y + h * 0.12;
    const nr = u * 0.15;
    ctx.fillStyle = col;
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(2.6, u * 0.08);
    // Stems + slanted top beam
    ctx.beginPath();
    ctx.moveTo(x1 + nr * 0.75, y1);
    ctx.lineTo(x1 + nr * 0.75, top1);
    ctx.lineTo(x2 + nr * 0.75, top2);
    ctx.lineTo(x2 + nr * 0.75, y2);
    ctx.stroke();
    ctx.shadowColor = "transparent";
    ctx.beginPath();
    ctx.moveTo(x1 + nr * 0.6, top1);
    ctx.lineTo(x2 + nr * 0.9, top2);
    ctx.lineTo(x2 + nr * 0.9, top2 + h * 0.12);
    ctx.lineTo(x1 + nr * 0.6, top1 + h * 0.12);
    ctx.closePath();
    ctx.fill();
    // Note heads
    for (const [nx, ny] of [[x1, y1], [x2, y2]] as const) {
      ctx.beginPath();
      ctx.ellipse(nx, ny, nr * 1.15, nr * 0.82, -0.35, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (layer.shape === "fig-open-journal") {
    // Cozy Open Hardcover Journal with Red Bookmark Ribbon
    const cx = x + w / 2;
    const cy = y + h * 0.5;
    const bw = w * 0.88;
    const bh = h * 0.72;
    const hw = bw * 0.48;
    roundedRectPath(ctx, cx - hw - bw * 0.02, cy - bh / 2, bw * 1.04, bh * 1.06, u * 0.04);
    ctx.fillStyle = cSec || "#1e3a8a";
    ctx.fill();
    ctx.shadowColor = "transparent";
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(cx, cy - bh * 0.46);
      ctx.quadraticCurveTo(cx + dir * hw * 0.5, cy - bh * 0.54, cx + dir * hw, cy - bh * 0.44);
      ctx.lineTo(cx + dir * hw, cy + bh * 0.44);
      ctx.quadraticCurveTo(cx + dir * hw * 0.5, cy + bh * 0.36, cx, cy + bh * 0.46);
      ctx.closePath();
      ctx.fillStyle = cFill || "#fffbeb";
      ctx.fill();
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = Math.max(0.8, u * 0.015);
      ctx.stroke();
      // Ruled lines
      for (let i = 1; i <= 5; i += 1) {
        const ly = cy - bh * 0.34 + i * (bh * 0.12);
        ctx.beginPath();
        ctx.moveTo(cx + dir * hw * 0.14, ly);
        ctx.lineTo(cx + dir * hw * 0.86, ly);
        ctx.stroke();
      }
    }
    // Red satin bookmark ribbon tail
    ctx.beginPath();
    ctx.moveTo(cx + hw * 0.18, cy - bh * 0.46);
    ctx.lineTo(cx + hw * 0.3, cy - bh * 0.46);
    ctx.lineTo(cx + hw * 0.3, cy + bh * 0.62);
    ctx.lineTo(cx + hw * 0.24, cy + bh * 0.54);
    ctx.lineTo(cx + hw * 0.18, cy + bh * 0.62);
    ctx.closePath();
    ctx.fillStyle = cAcc || "#ef4444";
    ctx.fill();
  }

  // Universal fallback label overlay for any prop / vector figure without its own native text painter
  if (layer.labelText?.trim() && !NATIVE_PROP_LABEL_SHAPES.has(layer.shape)) {
    paintCenteredShapeOverlayLabel(ctx, layer, x, y, w, h);
  }

  ctx.restore();
  void pxPerIn;
}

const NATIVE_PROP_LABEL_SHAPES = new Set<CoverShapeKind>([
  "crossword-grid",
  "crossword-tiles",
  "wordsearch-highlight",
  "magnifier-clue",
  "open-book-spread",
  "fanned-crosswords-pencil",
  "detective-dossier",
  "hanging-flag",
  "mini-books-bundle",
  "prop-pencil-classic",
  "prop-eraser-block",
  "prop-paper-crossword",
  "prop-paper-wordsearch",
  "prop-spiral-notepad",
  "prop-sticky-note",
  "booster-large-print-eye",
  "booster-difficulty-meter",
  "booster-solutions-check",
  "booster-gift-bow",
  "booster-trophy-brain",
  "booster-brain-health",
  "booster-new-release",
  "booster-hours-fun",
  "booster-travel-size",
  "fig-laurel-wreath",
]);

function shapeHexLuminance(hex: string): number {
  const clean = (hex || "").replace(/^#/, "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  if (!/^[0-9a-f]{6}$/i.test(full)) return 0.5;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function paintCenteredShapeOverlayLabel(
  ctx: CanvasRenderingContext2D,
  layer: CoverShapeLayer,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const raw = (layer.labelText || "").trim();
  if (!raw || w < 10 || h < 8) return;
  const lines = (raw.includes("|") ? raw.split("|") : raw.split(/\r?\n/))
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 4);
  if (lines.length === 0) return;

  const hasVisibleFill = (layer.fillOpacity ?? 1) > 0.15;
  const lum = hasVisibleFill ? shapeHexLuminance(layer.fillColor || "#f59e0b") : 0.15;
  const textCol = hasVisibleFill ? (lum < 0.54 ? "#ffffff" : "#0f172a") : layer.strokeColor || "#ffffff";

  // Account for visual center shifts on speech bubbles, hanging pennants, and scroll banners
  const cyShift =
    layer.shape === "speech-bubble" || layer.shape === "thought-bubble"
      ? -h * 0.08
      : layer.shape === "pennant-flag"
        ? -h * 0.06
        : layer.shape === "scroll-banner"
          ? -h * 0.05
          : 0;
  const padX =
    layer.shape === "swallowtail-ribbon" || layer.shape === "scroll-banner"
      ? w * 0.18
      : w * 0.12;
  const availW = Math.max(8, w - padX * 2);
  const availH = Math.max(8, h * 0.72);
  const longestLen = Math.max(...lines.map((l) => l.length), 3);
  const fontPx = Math.max(
    7,
    Math.min(
      availH / (lines.length * 1.18),
      (availW / Math.max(2.6, longestLen * 0.56)),
      Math.min(w, h) * 0.44,
    ),
  );

  ctx.save();
  ctx.font = cssFontString("poster", true, fontPx);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (textCol === "#ffffff") {
    ctx.shadowColor = "rgba(4, 7, 15, 0.5)";
    ctx.shadowBlur = Math.max(2, fontPx * 0.14);
    ctx.shadowOffsetY = Math.max(1, fontPx * 0.06);
  }
  ctx.fillStyle = textCol;
  const centerY = y + h / 2 + cyShift;
  const lineStep = fontPx * 1.16;
  lines.forEach((ln, idx) => {
    const ly = centerY + (idx - (lines.length - 1) / 2) * lineStep;
    ctx.fillText(ln, x + w / 2, ly, availW);
  });
  ctx.restore();
}

function buildCustomShapePath(
  ctx: CanvasRenderingContext2D,
  shape: CoverShapeKind,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const u = Math.min(w, h);
  if (shape === "pill-shape") {
    roundedRectPath(ctx, x, y, w, h, u / 2);
    return;
  }
  if (shape === "gothic-arch") {
    const shoulderY = y + Math.min(h * 0.48, w * 0.58);
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, shoulderY);
    ctx.quadraticCurveTo(x, y + (shoulderY - y) * 0.18, cx, y);
    ctx.quadraticCurveTo(x + w, y + (shoulderY - y) * 0.18, x + w, shoulderY);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    return;
  }
  if (shape === "pentagon") {
    ctx.beginPath();
    for (let i = 0; i < 5; i += 1) {
      const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
      const px = cx + Math.cos(a) * (w / 2);
      const py = cy + Math.sin(a) * (h / 2);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    return;
  }
  if (shape === "triangle") {
    ctx.beginPath();
    ctx.moveTo(cx, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    return;
  }
  if (shape === "parallelogram") {
    const skew = Math.min(w * 0.2, h * 0.42);
    ctx.beginPath();
    ctx.moveTo(x + skew, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w - skew, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    return;
  }
  if (shape === "trapezoid") {
    const ins = w * 0.16;
    ctx.beginPath();
    ctx.moveTo(x + ins, y);
    ctx.lineTo(x + w - ins, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    return;
  }
  if (shape === "octagon") {
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const px = cx + Math.cos(a) * (w / 2);
      const py = cy + Math.sin(a) * (h / 2);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    return;
  }
  if (shape === "sparkle-4") {
    ctx.beginPath();
    ctx.moveTo(cx, y);
    ctx.quadraticCurveTo(cx + w * 0.06, cy - h * 0.06, x + w, cy);
    ctx.quadraticCurveTo(cx + w * 0.06, cy + h * 0.06, cx, y + h);
    ctx.quadraticCurveTo(cx - w * 0.06, cy + h * 0.06, x, cy);
    ctx.quadraticCurveTo(cx - w * 0.06, cy - h * 0.06, cx, y);
    ctx.closePath();
    return;
  }
  if (
    shape === "star-5" ||
    shape === "star-6" ||
    shape === "star-8" ||
    shape === "star-12" ||
    shape === "starburst-16" ||
    shape === "seal-24"
  ) {
    const spikes =
      shape === "star-5"
        ? 5
        : shape === "star-6"
          ? 6
          : shape === "star-8"
            ? 8
            : shape === "star-12"
              ? 12
              : shape === "starburst-16"
                ? 16
                : 24;
    const innerRatio =
      shape === "star-5"
        ? 0.42
        : shape === "star-6"
          ? 0.55
          : shape === "star-8"
            ? 0.46
            : shape === "star-12"
              ? 0.56
              : shape === "starburst-16"
                ? 0.78
                : 0.9;
    const rx = w / 2;
    const ry = h / 2;
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i += 1) {
      const ratio = i % 2 === 0 ? 1 : innerRatio;
      const a = (i * Math.PI) / spikes - Math.PI / 2;
      const px = cx + Math.cos(a) * rx * ratio;
      const py = cy + Math.sin(a) * ry * ratio;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    return;
  }
  if (shape === "heart") {
    ctx.beginPath();
    ctx.moveTo(cx, y + h * 0.26);
    ctx.bezierCurveTo(cx - w * 0.12, y - h * 0.02, x - w * 0.04, y + h * 0.08, x + w * 0.02, y + h * 0.38);
    ctx.bezierCurveTo(x + w * 0.08, y + h * 0.66, cx - w * 0.14, y + h * 0.82, cx, y + h * 0.96);
    ctx.bezierCurveTo(cx + w * 0.14, y + h * 0.82, x + w * 0.92, y + h * 0.66, x + w * 0.98, y + h * 0.38);
    ctx.bezierCurveTo(x + w * 1.04, y + h * 0.08, cx + w * 0.12, y - h * 0.02, cx, y + h * 0.26);
    ctx.closePath();
    return;
  }
  if (shape === "crescent-moon") {
    const rM = u * 0.46;
    const mCx = cx + rM * 0.08;
    const topX = mCx + Math.cos(-Math.PI * 0.36) * rM;
    const topY = cy + Math.sin(-Math.PI * 0.36) * rM;
    ctx.beginPath();
    ctx.arc(mCx, cy, rM, -Math.PI * 0.36, Math.PI * 0.36, true);
    ctx.bezierCurveTo(mCx - rM * 0.34, cy + rM * 0.52, mCx - rM * 0.34, cy - rM * 0.52, topX, topY);
    ctx.closePath();
    return;
  }
  if (shape === "cloud" || shape === "thought-bubble") {
    const ch = shape === "thought-bubble" ? h * 0.8 : h;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.22, y + ch * 0.84);
    ctx.bezierCurveTo(x + w * 0.02, y + ch * 0.84, x + w * 0.02, y + ch * 0.46, x + w * 0.2, y + ch * 0.44);
    ctx.bezierCurveTo(x + w * 0.18, y + ch * 0.14, x + w * 0.44, y + ch * 0.04, x + w * 0.54, y + ch * 0.24);
    ctx.bezierCurveTo(x + w * 0.66, y + ch * 0.06, x + w * 0.88, y + ch * 0.18, x + w * 0.84, y + ch * 0.44);
    ctx.bezierCurveTo(x + w * 0.99, y + ch * 0.46, x + w * 0.98, y + ch * 0.84, x + w * 0.78, y + ch * 0.84);
    ctx.closePath();
    if (shape === "thought-bubble") {
      const r1 = u * 0.075;
      const r2 = u * 0.048;
      ctx.moveTo(x + w * 0.28 + r1, y + h * 0.82);
      ctx.arc(x + w * 0.28, y + h * 0.82, r1, 0, Math.PI * 2);
      ctx.moveTo(x + w * 0.18 + r2, y + h * 0.94);
      ctx.arc(x + w * 0.18, y + h * 0.94, r2, 0, Math.PI * 2);
    }
    return;
  }
  if (shape === "lightning-bolt") {
    ctx.beginPath();
    ctx.moveTo(x + w * 0.58, y);
    ctx.lineTo(x + w * 0.16, y + h * 0.54);
    ctx.lineTo(x + w * 0.48, y + h * 0.54);
    ctx.lineTo(x + w * 0.36, y + h);
    ctx.lineTo(x + w * 0.84, y + h * 0.42);
    ctx.lineTo(x + w * 0.52, y + h * 0.42);
    ctx.closePath();
    return;
  }
  if (shape === "clover-4") {
    const lr = u * 0.25;
    const off = u * 0.2;
    const k = 0.184;
    ctx.beginPath();
    ctx.arc(cx, cy - off, lr, -Math.PI + k, -k);
    ctx.arc(cx + off, cy, lr, -Math.PI / 2 + k, Math.PI / 2 - k);
    ctx.arc(cx, cy + off, lr, k, Math.PI - k);
    ctx.arc(cx - off, cy, lr, Math.PI / 2 + k, Math.PI * 1.5 - k);
    ctx.closePath();
    return;
  }
  if (shape === "teardrop") {
    ctx.beginPath();
    ctx.moveTo(cx, y);
    ctx.bezierCurveTo(cx + w * 0.44, y + h * 0.36, x + w, y + h * 0.56, x + w * 0.88, y + h * 0.76);
    ctx.bezierCurveTo(x + w * 0.76, y + h * 0.98, x + w * 0.24, y + h * 0.98, x + w * 0.12, y + h * 0.76);
    ctx.bezierCurveTo(x, y + h * 0.56, cx - w * 0.44, y + h * 0.36, cx, y);
    ctx.closePath();
    return;
  }
  if (shape === "cross-plus") {
    const armX = w * 0.33;
    const armY = h * 0.33;
    ctx.beginPath();
    ctx.moveTo(cx - armX / 2, y);
    ctx.lineTo(cx + armX / 2, y);
    ctx.lineTo(cx + armX / 2, cy - armY / 2);
    ctx.lineTo(x + w, cy - armY / 2);
    ctx.lineTo(x + w, cy + armY / 2);
    ctx.lineTo(cx + armX / 2, cy + armY / 2);
    ctx.lineTo(cx + armX / 2, y + h);
    ctx.lineTo(cx - armX / 2, y + h);
    ctx.lineTo(cx - armX / 2, cy + armY / 2);
    ctx.lineTo(x, cy + armY / 2);
    ctx.lineTo(x, cy - armY / 2);
    ctx.lineTo(cx - armX / 2, cy - armY / 2);
    ctx.closePath();
    return;
  }
  if (shape === "swallowtail-ribbon") {
    const notch = Math.min(w * 0.14, h * 0.48);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w - notch, cy);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x + notch, cy);
    ctx.closePath();
    return;
  }
  if (shape === "scroll-banner") {
    const wing = w * 0.14;
    const notch = Math.min(w * 0.08, h * 0.36);
    const drop = h * 0.18;
    ctx.beginPath();
    ctx.moveTo(x, y + drop);
    ctx.lineTo(x + wing, y + drop);
    ctx.lineTo(x + wing, y);
    ctx.lineTo(x + w - wing, y);
    ctx.lineTo(x + w - wing, y + drop);
    ctx.lineTo(x + w, y + drop);
    ctx.lineTo(x + w - notch, y + drop + (h - drop) / 2);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x + w - wing - notch * 0.6, y + h);
    ctx.lineTo(x + w - wing - notch * 0.6, y + h - drop);
    ctx.lineTo(x + wing + notch * 0.6, y + h - drop);
    ctx.lineTo(x + wing + notch * 0.6, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x + notch, y + drop + (h - drop) / 2);
    ctx.closePath();
    return;
  }
  if (shape === "diagonal-band") {
    const slant = Math.min(h * 0.42, w * 0.22);
    ctx.beginPath();
    ctx.moveTo(x, y + slant);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h - slant);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    return;
  }
  if (shape === "wave-banner") {
    const amp = h * 0.16;
    ctx.beginPath();
    ctx.moveTo(x, y + amp);
    ctx.bezierCurveTo(x + w * 0.33, y - amp, x + w * 0.66, y + amp * 2.2, x + w, y + amp * 0.6);
    ctx.lineTo(x + w, y + h - amp);
    ctx.bezierCurveTo(x + w * 0.66, y + h + amp, x + w * 0.33, y + h - amp * 2.2, x, y + h - amp * 0.6);
    ctx.closePath();
    return;
  }
  if (shape === "price-tag") {
    const tip = Math.min(w * 0.26, h * 0.56);
    const holeR = Math.min(h * 0.12, tip * 0.24);
    const hx = x + tip * 0.7;
    ctx.beginPath();
    ctx.moveTo(x, cy);
    ctx.lineTo(x + tip, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x + tip, y + h);
    ctx.closePath();
    ctx.moveTo(hx + holeR, cy);
    ctx.arc(hx, cy, holeR, 0, Math.PI * 2, true);
    return;
  }
  if (shape === "pennant-flag") {
    const notch = Math.min(h * 0.24, w * 0.38);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(cx, y + h - notch);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    return;
  }
  if (shape === "corner-ribbon-tr") {
    const band = Math.min(w, h) * 0.34;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + band, y);
    ctx.lineTo(x + w, y + h - band);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    return;
  }
  if (shape === "corner-ribbon-tl") {
    const band = Math.min(w, h) * 0.34;
    ctx.beginPath();
    ctx.moveTo(x + w - band, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + h - band);
    ctx.closePath();
    return;
  }
  if (shape === "speech-bubble") {
    const bh = h * 0.78;
    const rr = Math.min(r || u * 0.16, w * 0.24, bh * 0.36);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + bh - rr);
    ctx.quadraticCurveTo(x + w, y + bh, x + w - rr, y + bh);
    ctx.lineTo(x + w * 0.42, y + bh);
    ctx.lineTo(x + w * 0.18, y + h);
    ctx.lineTo(x + w * 0.24, y + bh);
    ctx.lineTo(x + rr, y + bh);
    ctx.quadraticCurveTo(x, y + bh, x, y + bh - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
    return;
  }
  if (shape === "arrow-right") {
    const headW = Math.min(w * 0.38, h * 0.9);
    const shaftH = h * 0.46;
    ctx.beginPath();
    ctx.moveTo(x, cy - shaftH / 2);
    ctx.lineTo(x + w - headW, cy - shaftH / 2);
    ctx.lineTo(x + w - headW, y);
    ctx.lineTo(x + w, cy);
    ctx.lineTo(x + w - headW, y + h);
    ctx.lineTo(x + w - headW, cy + shaftH / 2);
    ctx.lineTo(x, cy + shaftH / 2);
    ctx.closePath();
    return;
  }
  if (shape === "chevron-right") {
    const d = Math.min(w * 0.34, h * 0.56);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w - d, y);
    ctx.lineTo(x + w, cy);
    ctx.lineTo(x + w - d, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x + d, cy);
    ctx.closePath();
    return;
  }
  if (shape === "crest-plaque") {
    ctx.beginPath();
    ctx.moveTo(cx, y);
    ctx.quadraticCurveTo(x + w * 0.78, y + h * 0.08, x + w, y + h * 0.06);
    ctx.quadraticCurveTo(x + w * 0.92, y + h * 0.26, x + w, y + h * 0.44);
    ctx.bezierCurveTo(x + w, y + h * 0.76, cx + w * 0.24, y + h * 0.9, cx, y + h);
    ctx.bezierCurveTo(cx - w * 0.24, y + h * 0.9, x, y + h * 0.76, x, y + h * 0.44);
    ctx.quadraticCurveTo(x + w * 0.08, y + h * 0.26, x, y + h * 0.06);
    ctx.quadraticCurveTo(x + w * 0.22, y + h * 0.08, cx, y);
    ctx.closePath();
    return;
  }
  if (shape === "ornate-signboard") {
    const earW = w * 0.08;
    const domeH = h * 0.16;
    ctx.beginPath();
    ctx.moveTo(x + earW, y + domeH);
    ctx.quadraticCurveTo(cx, y - domeH * 0.65, x + w - earW, y + domeH);
    ctx.lineTo(x + w, y + domeH * 1.45);
    ctx.lineTo(x + w, y + h - domeH * 1.45);
    ctx.lineTo(x + w - earW, y + h - domeH);
    ctx.quadraticCurveTo(cx, y + h + domeH * 0.65, x + earW, y + h - domeH);
    ctx.lineTo(x, y + h - domeH * 1.45);
    ctx.lineTo(x, y + domeH * 1.45);
    ctx.closePath();
    return;
  }
  if (shape === "scallop-frame") {
    const cut = Math.min(w, h) * 0.1;
    ctx.beginPath();
    ctx.moveTo(x + cut, y);
    ctx.lineTo(x + w - cut, y);
    ctx.quadraticCurveTo(x + w - cut, y + cut, x + w, y + cut);
    ctx.lineTo(x + w, y + h - cut);
    ctx.quadraticCurveTo(x + w - cut, y + h - cut, x + w - cut, y + h);
    ctx.lineTo(x + cut, y + h);
    ctx.quadraticCurveTo(x + cut, y + h - cut, x, y + h - cut);
    ctx.lineTo(x, y + cut);
    ctx.quadraticCurveTo(x + cut, y + cut, x + cut, y);
    ctx.closePath();
    return;
  }
  if (shape === "postage-stamp") {
    const nx = Math.max(4, Math.round(w / Math.max(12, u * 0.18)));
    const ny = Math.max(3, Math.round(h / Math.max(12, u * 0.18)));
    const sx = w / nx;
    const sy = h / ny;
    const pr = Math.min(sx, sy) * 0.26;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let i = 0; i < nx; i += 1) {
      const mx = x + (i + 0.5) * sx;
      ctx.lineTo(mx - pr, y);
      ctx.arc(mx, y, pr, Math.PI, 0, true);
    }
    ctx.lineTo(x + w, y);
    for (let i = 0; i < ny; i += 1) {
      const my = y + (i + 0.5) * sy;
      ctx.lineTo(x + w, my - pr);
      ctx.arc(x + w, my, pr, -Math.PI / 2, Math.PI / 2, true);
    }
    ctx.lineTo(x + w, y + h);
    for (let i = nx - 1; i >= 0; i -= 1) {
      const mx = x + (i + 0.5) * sx;
      ctx.lineTo(mx + pr, y + h);
      ctx.arc(mx, y + h, pr, 0, Math.PI, true);
    }
    ctx.lineTo(x, y + h);
    for (let i = ny - 1; i >= 0; i -= 1) {
      const my = y + (i + 0.5) * sy;
      ctx.lineTo(x, my + pr);
      ctx.arc(x, my, pr, Math.PI / 2, -Math.PI / 2, true);
    }
    ctx.closePath();
    return;
  }
  if (shape === "cloud-plaque") {
    const lobes = 12;
    const rx = w * 0.42;
    const ry = h * 0.4;
    ctx.beginPath();
    for (let i = 0; i < lobes; i += 1) {
      const a0 = (i / lobes) * Math.PI * 2;
      const a1 = ((i + 1) / lobes) * Math.PI * 2;
      const am = (a0 + a1) / 2;
      const p0x = cx + Math.cos(a0) * rx;
      const p0y = cy + Math.sin(a0) * ry;
      const cpx = cx + Math.cos(am) * (rx * 1.24);
      const cpy = cy + Math.sin(am) * (ry * 1.26);
      const p1x = cx + Math.cos(a1) * rx;
      const p1y = cy + Math.sin(a1) * ry;
      if (i === 0) ctx.moveTo(p0x, p0y);
      ctx.quadraticCurveTo(cpx, cpy, p1x, p1y);
    }
    ctx.closePath();
    return;
  }
  if (shape === "keyhole-arch") {
    const dr = Math.min(w * 0.42, h * 0.34);
    const dcy = y + dr;
    const ang = 0.52;
    ctx.beginPath();
    ctx.arc(cx, dcy, dr, Math.PI - ang, ang, false);
    ctx.lineTo(x + w * 0.88, y + h);
    ctx.lineTo(x + w * 0.12, y + h);
    ctx.closePath();
    return;
  }
  if (shape === "octagon-plaque") {
    const cut = u * 0.24;
    ctx.beginPath();
    ctx.moveTo(x + cut, y);
    ctx.lineTo(x + w - cut, y);
    ctx.lineTo(x + w, y + cut);
    ctx.lineTo(x + w, y + h - cut);
    ctx.lineTo(x + w - cut, y + h);
    ctx.lineTo(x + cut, y + h);
    ctx.lineTo(x, y + h - cut);
    ctx.lineTo(x, y + cut);
    ctx.closePath();
    return;
  }
  if (shape === "book-arch-plaque") {
    const dip = h * 0.12;
    ctx.beginPath();
    ctx.moveTo(x, y + dip);
    ctx.quadraticCurveTo(x + w * 0.25, y - dip * 0.5, cx, y + dip);
    ctx.quadraticCurveTo(x + w * 0.75, y - dip * 0.5, x + w, y + dip);
    ctx.lineTo(x + w, y + h - dip * 0.5);
    ctx.quadraticCurveTo(x + w * 0.75, y + h - dip * 1.4, cx, y + h);
    ctx.quadraticCurveTo(x + w * 0.25, y + h - dip * 1.4, x, y + h - dip * 0.5);
    ctx.closePath();
    return;
  }

  if (shape === "imperial-plaque") {
    const step = u * 0.15;
    ctx.beginPath();
    ctx.moveTo(x + step, y);
    ctx.lineTo(x + w - step, y);
    ctx.lineTo(x + w - step, y + step);
    ctx.lineTo(x + w, y + step);
    ctx.lineTo(x + w, y + h - step);
    ctx.lineTo(x + w - step, y + h - step);
    ctx.lineTo(x + w - step, y + h);
    ctx.lineTo(x + step, y + h);
    ctx.lineTo(x + step, y + h - step);
    ctx.lineTo(x, y + h - step);
    ctx.lineTo(x, y + step);
    ctx.lineTo(x + step, y + step);
    ctx.closePath();
    return;
  }

  const mask: CoverMaskShape =
    shape === "arch" || shape === "arch-frame"
      ? "arch"
      : shape === "circle"
        ? "circle"
        : shape === "oval"
          ? "oval"
          : shape === "diamond"
            ? "diamond"
            : shape === "hexagon"
              ? "hexagon"
              : shape === "shield"
                ? "shield"
                : shape === "rounded" ||
                    shape === "double-frame" ||
                    shape === "deco-frame" ||
                    shape === "filigree-frame" ||
                    shape === "stitch-frame" ||
                    shape === "corner-flourish-frame"
                  ? "rounded"
                  : "rect";
  applyMaskPath(ctx, mask, x, y, w, h, r);
}

function paintShapeLayer(ctx: CanvasRenderingContext2D, layer: CoverShapeLayer, rect: RectIn, pxPerIn: number) {
  const x = rect.x * pxPerIn;
  const y = rect.y * pxPerIn;
  const w = rect.w * pxPerIn;
  const h = rect.h * pxPerIn;
  const r = (layer.cornerRadiusIn || 0) * pxPerIn;

  if (isPuzzleVectorShape(layer.shape)) {
    paintPuzzleVectorGraphic(ctx, layer, x, y, w, h, pxPerIn);
    return;
  }

  ctx.save();
  if (layer.shadow && (layer.fillOpacity > 0 || layer.strokeWidthPt > 0)) {
    ctx.shadowColor = "rgba(4, 7, 15, 0.3)";
    ctx.shadowBlur = layer.shadowBlurPt !== undefined ? (layer.shadowBlurPt / PT) * pxPerIn : Math.max(4, 0.1 * pxPerIn);
    ctx.shadowOffsetX = layer.shadowOffsetXPt !== undefined ? (layer.shadowOffsetXPt / PT) * pxPerIn : 0;
    ctx.shadowOffsetY = layer.shadowOffsetYPt !== undefined ? (layer.shadowOffsetYPt / PT) * pxPerIn : Math.max(2, 0.04 * pxPerIn);
  }

  // Drawn Lines, Line Presets & Point-Edited Custom Vector Figures
  const hasCustomPts = Array.isArray(layer.customPoints) && layer.customPoints.length >= 2;
  const isLinePreset = isLinePresetShape(layer.shape);
  if (hasCustomPts || isLinePreset) {
    const resolved = hasCustomPts
      ? {
          points: layer.customPoints!,
          closed: layer.customClosed !== undefined ? layer.customClosed : !isLinePreset,
          smooth: Boolean(layer.customSmooth),
        }
      : shapeToEditablePoints(layer.shape);

    if (resolved.closed && layer.fillOpacity > 0) {
      ctx.save();
      ctx.globalAlpha *= layer.fillOpacity;
      fillShapeContour(ctx, layer, x, y, w, h, () =>
        traceCustomPointsPath(ctx, resolved.points, x, y, w, h, true, resolved.smooth),
      );
      ctx.restore();
      ctx.shadowColor = "transparent";
    }

    if (layer.strokeWidthPt > 0) {
      traceCustomPointsPath(ctx, resolved.points, x, y, w, h, resolved.closed, resolved.smooth);
      const lw = (layer.strokeWidthPt / PT) * pxPerIn;
      const strokeCol = layer.strokeColor || layer.fillColor || "#f8fafc";
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = lw;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      applyStrokeDash(ctx, layer.strokeStyle, lw);
      ctx.stroke();
      ctx.setLineDash([]);
      if (!resolved.closed) {
        const defCaps = defaultLineCapsForShape(layer.shape);
        paintLineCapMarkers(
          ctx,
          resolved.points,
          x,
          y,
          w,
          h,
          lw,
          strokeCol,
          layer.lineStartCap ?? defCaps.start,
          layer.lineEndCap ?? defCaps.end,
        );
      }
      ctx.shadowColor = "transparent";
    }
    if (resolved.closed && layer.labelText?.trim()) {
      paintCenteredShapeOverlayLabel(ctx, layer, x, y, w, h);
    }
    ctx.restore();
    return;
  }

  // Ornamental Dividers
  if (
    layer.shape === "divider" ||
    layer.shape === "divider-fleuron" ||
    layer.shape === "divider-stars" ||
    layer.shape === "divider-scroll"
  ) {
    const cy = y + h / 2;
    const cx = x + w / 2;
    const lw = Math.max(1.2, ((layer.strokeWidthPt || 2) / PT) * pxPerIn);
    ctx.strokeStyle = layer.strokeColor || layer.fillColor;
    ctx.fillStyle = layer.strokeColor || layer.fillColor;
    ctx.lineWidth = lw;
    applyStrokeDash(ctx, layer.strokeStyle, lw);

    const gap = Math.min(w * 0.24, Math.max(18, h * 0.9));
    ctx.beginPath();
    ctx.moveTo(x, cy);
    ctx.lineTo(cx - gap, cy);
    ctx.moveTo(cx + gap, cy);
    ctx.lineTo(x + w, cy);
    ctx.stroke();
    ctx.setLineDash([]);

    if (layer.shape === "divider") {
      const dm = Math.max(4, lw * 2.6);
      ctx.beginPath();
      ctx.moveTo(cx, cy - dm);
      ctx.lineTo(cx + dm, cy);
      ctx.lineTo(cx, cy + dm);
      ctx.lineTo(cx - dm, cy);
      ctx.closePath();
      ctx.fill();
    } else if (layer.shape === "divider-stars") {
      const sr = Math.max(5, lw * 3);
      drawFourPointStar(ctx, cx, cy, sr, layer.strokeColor || layer.fillColor);
      drawFourPointStar(ctx, cx - gap * 0.58, cy, sr * 0.62, layer.strokeColor || layer.fillColor);
      drawFourPointStar(ctx, cx + gap * 0.58, cy, sr * 0.62, layer.strokeColor || layer.fillColor);
    } else if (layer.shape === "divider-scroll") {
      const sr = Math.max(5, lw * 2.8);
      for (const dir of [-1, 1] as const) {
        ctx.beginPath();
        ctx.moveTo(cx + dir * sr * 0.5, cy);
        ctx.bezierCurveTo(
          cx + dir * gap * 0.45,
          cy - sr * 1.45,
          cx + dir * gap * 0.85,
          cy + sr * 1.35,
          cx + dir * gap * 0.92,
          cy,
        );
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(cx, cy - sr * 0.85);
      ctx.lineTo(cx + sr * 0.65, cy);
      ctx.lineTo(cx, cy + sr * 0.85);
      ctx.lineTo(cx - sr * 0.65, cy);
      ctx.closePath();
      ctx.fill();
    } else {
      const sr = Math.max(5, lw * 2.8);
      drawStylizedLeaf(ctx, cx - sr * 0.9, cy, sr * 1.4, sr * 0.55, Math.PI, layer.strokeColor, "#ffffff");
      drawStylizedLeaf(ctx, cx + sr * 0.9, cy, sr * 1.4, sr * 0.55, 0, layer.strokeColor, "#ffffff");
      ctx.beginPath();
      ctx.arc(cx, cy, sr * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (layer.fillOpacity > 0) {
    ctx.save();
    ctx.globalAlpha *= layer.fillOpacity;
    fillShapeContour(ctx, layer, x, y, w, h, () => buildCustomShapePath(ctx, layer.shape, x, y, w, h, r));
    // Subtle 3D ribbon fold shadow under scroll-banner steps
    if (layer.shape === "scroll-banner") {
      const wing = w * 0.14;
      const notch = Math.min(w * 0.08, h * 0.36);
      const drop = h * 0.18;
      ctx.fillStyle = "rgba(15, 23, 42, 0.34)";
      ctx.beginPath();
      ctx.moveTo(x + wing, y + h - drop);
      ctx.lineTo(x + wing + notch * 0.6, y + h - drop);
      ctx.lineTo(x + wing + notch * 0.6, y + h);
      ctx.closePath();
      ctx.moveTo(x + w - wing, y + h - drop);
      ctx.lineTo(x + w - wing - notch * 0.6, y + h - drop);
      ctx.lineTo(x + w - wing - notch * 0.6, y + h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.shadowColor = "transparent";
  }

  if (layer.strokeWidthPt > 0) {
    buildCustomShapePath(ctx, layer.shape, x, y, w, h, r);
    const lw = (layer.strokeWidthPt / PT) * pxPerIn;
    ctx.strokeStyle = layer.strokeColor;
    ctx.lineWidth = lw;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    applyStrokeDash(ctx, layer.strokeStyle, lw);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.shadowColor = "transparent";

    if (
      layer.shape === "double-frame" ||
      layer.shape === "deco-frame" ||
      layer.shape === "filigree-frame" ||
      layer.shape === "stitch-frame" ||
      layer.shape === "arch-frame" ||
      layer.shape === "corner-flourish-frame"
    ) {
      const inset = Math.min(w * 0.08, h * 0.08, 0.085 * pxPerIn);
      if (w > inset * 3 && h > inset * 3) {
        buildCustomShapePath(
          ctx,
          layer.shape === "arch-frame" ? "arch" : "rounded",
          x + inset,
          y + inset,
          w - inset * 2,
          h - inset * 2,
          Math.max(0, r - inset * 0.6),
        );
        ctx.lineWidth = Math.max(0.8, lw * (layer.shape === "stitch-frame" ? 0.68 : 0.55));
        if (layer.shape === "stitch-frame") {
          ctx.setLineDash([Math.max(4, lw * 2.6), Math.max(3, lw * 1.9)]);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (layer.shape === "deco-frame") {
        const cr = Math.min(w, h) * 0.09;
        for (const [cx2, cy2] of [
          [x + inset, y + inset],
          [x + w - inset, y + inset],
          [x + w - inset, y + h - inset],
          [x + inset, y + h - inset],
        ]) {
          ctx.strokeRect(cx2 - cr * 0.35, cy2 - cr * 0.35, cr * 0.7, cr * 0.7);
        }
      } else if (layer.shape === "filigree-frame") {
        const cr = Math.min(w, h) * 0.075;
        ctx.fillStyle = layer.strokeColor;
        for (const [cx2, cy2] of [
          [x + inset * 1.05, y + inset * 1.05],
          [x + w - inset * 1.05, y + inset * 1.05],
          [x + w - inset * 1.05, y + h - inset * 1.05],
          [x + inset * 1.05, y + h - inset * 1.05],
        ]) {
          drawFourPointStar(ctx, cx2, cy2, cr * 0.72, layer.strokeColor);
        }
      } else if (layer.shape === "corner-flourish-frame") {
        const arm = Math.min(w, h) * 0.14;
        ctx.lineWidth = Math.max(1, lw * 0.8);
        for (const [cx2, cy2, dx, dy] of [
          [x + inset * 1.4, y + inset * 1.4, 1, 1],
          [x + w - inset * 1.4, y + inset * 1.4, -1, 1],
          [x + w - inset * 1.4, y + h - inset * 1.4, -1, -1],
          [x + inset * 1.4, y + h - inset * 1.4, 1, -1],
        ] as const) {
          ctx.beginPath();
          ctx.moveTo(cx2, cy2 + dy * arm);
          ctx.lineTo(cx2, cy2);
          ctx.lineTo(cx2 + dx * arm, cy2);
          ctx.stroke();
        }
      }
    }
  }
  if (layer.labelText?.trim()) {
    paintCenteredShapeOverlayLabel(ctx, layer, x, y, w, h);
  }
  ctx.restore();
}

function paintImageLayer(
  ctx: CanvasRenderingContext2D,
  layer: CoverImageLayer,
  rect: RectIn,
  pxPerIn: number,
  loadedImages: Map<string, HTMLImageElement>,
) {
  const x = rect.x * pxPerIn;
  const y = rect.y * pxPerIn;
  const w = rect.w * pxPerIn;
  const h = rect.h * pxPerIn;
  const r = (layer.cornerRadiusIn || 0) * pxPerIn;

  ctx.save();
  // Transparent RGBA Studio Cutout Props: render with true alpha contour shadow and zero backing box!
  if (layer.isCutout) {
    const f = layer.filters;
    const hueDeg = f?.hueRotateDeg ?? 0;
    const sepiaPct = f?.sepia ?? 0;
    const hasFilter =
      f &&
      (f.brightness !== 100 ||
        f.contrast !== 100 ||
        f.saturation !== 100 ||
        f.blurPx > 0 ||
        hueDeg !== 0 ||
        sepiaPct > 0);
    if (hasFilter && "filter" in ctx) {
      ctx.filter = `brightness(${f.brightness}%) contrast(${f.contrast}%) saturate(${f.saturation}%) hue-rotate(${hueDeg}deg) sepia(${sepiaPct}%) blur(${(f.blurPx * (pxPerIn / 96)).toFixed(1)}px)`;
    }
    if (layer.shadow) {
      ctx.shadowColor = "rgba(4, 7, 15, 0.34)";
      ctx.shadowBlur =
        layer.shadowBlurPt !== undefined ? (layer.shadowBlurPt / PT) * pxPerIn : Math.max(4, 0.09 * pxPerIn);
      ctx.shadowOffsetX = layer.shadowOffsetXPt !== undefined ? (layer.shadowOffsetXPt / PT) * pxPerIn : 0;
      ctx.shadowOffsetY =
        layer.shadowOffsetYPt !== undefined ? (layer.shadowOffsetYPt / PT) * pxPerIn : Math.max(2, 0.04 * pxPerIn);
    }
    const cutEl = layer.src ? loadedImages.get(layer.src) : null;
    if (cutEl && cutEl.naturalWidth > 0 && cutEl.naturalHeight > 0) {
      const imgAspect = cutEl.naturalWidth / cutEl.naturalHeight;
      const boxAspect = w / h;
      let drawW = w;
      let drawH = h;
      if (imgAspect > boxAspect) {
        drawW = w;
        drawH = w / imgAspect;
      } else {
        drawH = h;
        drawW = h * imgAspect;
      }
      const dx = x + (w - drawW) / 2;
      const dy = y + (h - drawH) / 2;
      ctx.drawImage(cutEl, dx, dy, drawW, drawH);
    }
    ctx.filter = "none";
    ctx.restore();
    return;
  }

  if (layer.shadow && layer.mask !== "full-bleed") {
    ctx.shadowColor = "rgba(4, 7, 15, 0.42)";
    ctx.shadowBlur = layer.shadowBlurPt !== undefined ? (layer.shadowBlurPt / PT) * pxPerIn : Math.max(5, 0.14 * pxPerIn);
    ctx.shadowOffsetX = layer.shadowOffsetXPt !== undefined ? (layer.shadowOffsetXPt / PT) * pxPerIn : 0;
    ctx.shadowOffsetY = layer.shadowOffsetYPt !== undefined ? (layer.shadowOffsetYPt / PT) * pxPerIn : Math.max(2.5, 0.055 * pxPerIn);
    applyMaskPath(ctx, layer.mask, x, y, w, h, r);
    ctx.fillStyle = "rgba(15, 23, 42, 0.55)";
    ctx.fill();
    ctx.shadowColor = "transparent";
  }

  ctx.save();
  applyMaskPath(ctx, layer.mask, x, y, w, h, r);
  ctx.clip();

  const f = layer.filters;
  const hueDeg = f?.hueRotateDeg ?? 0;
  const sepiaPct = f?.sepia ?? 0;
  const hasFilter =
    f &&
    (f.brightness !== 100 ||
      f.contrast !== 100 ||
      f.saturation !== 100 ||
      f.blurPx > 0 ||
      hueDeg !== 0 ||
      sepiaPct > 0);
  if (hasFilter && "filter" in ctx) {
    ctx.filter = `brightness(${f.brightness}%) contrast(${f.contrast}%) saturate(${f.saturation}%) hue-rotate(${hueDeg}deg) sepia(${sepiaPct}%) blur(${(f.blurPx * (pxPerIn / 96)).toFixed(1)}px)`;
  }

  const resolvedImgSrc = layer.src || hdPhotoForMotif(layer.motif)?.src;
  const imgEl = resolvedImgSrc ? loadedImages.get(resolvedImgSrc) : null;
  if (imgEl && imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0) {
    const scale = Math.max(1, layer.cropScale || 1);
    const imgAspect = imgEl.naturalWidth / imgEl.naturalHeight;
    const boxAspect = w / h;
    let drawW = w;
    let drawH = h;
    if (imgAspect > boxAspect) {
      drawH = h * scale;
      drawW = drawH * imgAspect;
    } else {
      drawW = w * scale;
      drawH = drawW / imgAspect;
    }
    const dx = x + (w - drawW) / 2 + (layer.cropOffsetX || 0) * w;
    const dy = y + (h - drawH) / 2 + (layer.cropOffsetY || 0) * h;
    ctx.drawImage(imgEl, dx, dy, drawW, drawH);
  } else {
    paintProceduralMotif(ctx, layer.motif ?? "autumn-harvest", layer.motifPalette, x, y, w, h);
  }

  ctx.filter = "none";
  if (f?.tintColor && f.tintOpacity && f.tintOpacity > 0) {
    ctx.globalAlpha *= Math.min(0.75, f.tintOpacity);
    ctx.fillStyle = f.tintColor;
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();

  if (layer.borderWidthPt && layer.borderWidthPt > 0 && layer.borderColor && layer.mask !== "full-bleed") {
    applyMaskPath(ctx, layer.mask, x, y, w, h, r);
    ctx.strokeStyle = layer.borderColor;
    ctx.lineWidth = (layer.borderWidthPt / PT) * pxPerIn;
    ctx.stroke();
  }
  ctx.restore();
}

function paintPuzzleCardLayer(
  ctx: CanvasRenderingContext2D,
  layer: CoverPuzzleCardLayer,
  rect: RectIn,
  pxPerIn: number,
  samples: SamplePuzzleSnapshot[],
) {
  const x = rect.x * pxPerIn;
  const y = rect.y * pxPerIn;
  const w = rect.w * pxPerIn;
  const h = rect.h * pxPerIn;
  const pad = Math.min(w, h) * 0.065;
  const rad = Math.min(w, h) * 0.045;

  const sample: SamplePuzzleSnapshot = samples[layer.puzzleIndex % Math.max(1, samples.length)] ?? {
    kind: "word-search",
    title: "1",
    grid: [
      ["S", "O", "L", "A", "R", "M", "A", "R"],
      ["J", "A", "R", "D", "I", "N", "L", "M"],
      ["C", "A", "L", "M", "A", "L", "U", "Z"],
      ["B", "R", "I", "S", "A", "P", "A", "Z"],
      ["F", "L", "O", "R", "E", "S", "S", "O"],
      ["O", "T", "O", "Ñ", "O", "F", "E", "L"],
      ["B", "O", "S", "Q", "U", "E", "T", "R"],
      ["V", "I", "D", "A", "E", "D", "A", "Y"],
    ],
    wordsOrClues: ["JARDIN", "CALMA", "BRISA", "FLORES", "OTOÑO", "BOSQUE"],
  };

  ctx.save();

  // Optional 3D fanned under-pages for realistic physical book-sheet depth!
  if (layer.stacked3d) {
    for (const [ang, ox, oy, tone] of [
      [-6.5, -w * 0.035, h * 0.015, "#e2e8f0"],
      [4.5, w * 0.03, h * 0.012, "#f8fafc"],
    ] as const) {
      ctx.save();
      ctx.translate(x + w / 2 + ox, y + h / 2 + oy);
      ctx.rotate((ang * Math.PI) / 180);
      ctx.shadowColor = "rgba(4, 7, 15, 0.28)";
      ctx.shadowBlur = Math.max(4, 0.09 * pxPerIn);
      ctx.shadowOffsetY = Math.max(2, 0.035 * pxPerIn);
      roundedRectPath(ctx, -w / 2, -h / 2, w, h, rad);
      ctx.fillStyle = tone;
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = Math.max(1, (1.2 / PT) * pxPerIn);
      ctx.stroke();
      ctx.restore();
    }
  }

  if (layer.shadow) {
    ctx.shadowColor = "rgba(4, 7, 15, 0.4)";
    ctx.shadowBlur = Math.max(5, 0.13 * pxPerIn);
    ctx.shadowOffsetY = Math.max(2.5, 0.05 * pxPerIn);
  }
  roundedRectPath(ctx, x, y, w, h, rad);
  ctx.fillStyle = layer.cardBgColor || "#ffffff";
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = layer.accentColor || "#1e3a8a";
  ctx.lineWidth = Math.max(1.8, (2.4 / PT) * pxPerIn);
  ctx.stroke();

  // Header bar inside sample puzzle card
  const headH = Math.max(14, h * 0.115);
  roundedRectPath(ctx, x + pad, y + pad * 0.82, w - pad * 2, headH, headH * 0.35);
  ctx.fillStyle = layer.accentColor || "#1e3a8a";
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = cssFontString("display", true, headH * 0.5);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText((layer.caption || sample.title).toUpperCase(), x + w / 2, y + pad * 0.82 + headH / 2, w - pad * 2.6);

  // Puzzle grid box
  const listRatio = layer.showWordList && sample.wordsOrClues.length > 0 ? 0.22 : 0.04;
  const availW = w - pad * 2.2;
  const availH = h - pad * 2.2 - headH - h * listRatio;
  const rows = Math.max(1, Math.min(12, sample.grid.length));
  const cols = Math.max(1, Math.min(12, sample.grid[0]?.length ?? rows));
  const cell = Math.min(availW / cols, availH / rows);
  const gridW = cell * cols;
  const gridH = cell * rows;
  const gx = x + (w - gridW) / 2;
  const gy = y + pad * 1.42 + headH;

  // Dual found-word highlights on word-search previews for authentic bookstore charm!
  if ((sample.kind === "word-search" || sample.kind === "mystery") && cols >= 5 && rows >= 5) {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineWidth = cell * 0.72;
    ctx.strokeStyle = layer.accentColor || "#f59e0b";
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.moveTo(gx + cell * 0.5, gy + cell * 1.5);
    ctx.lineTo(gx + cell * (Math.min(cols - 1, 5) + 0.5), gy + cell * 1.5);
    ctx.stroke();

    ctx.strokeStyle = "#10b981";
    ctx.globalAlpha = 0.24;
    ctx.beginPath();
    ctx.moveTo(gx + cell * 1.5, gy + cell * 0.5);
    ctx.lineTo(gx + cell * (Math.min(cols - 1, 4) + 0.5), gy + cell * (Math.min(rows - 1, 3) + 0.5));
    ctx.stroke();
    ctx.restore();
  }

  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = Math.max(0.6, cell * 0.045);
  ctx.font = cssFontString(sample.kind === "sudoku" ? "sans" : "legible", true, cell * 0.58);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const cx2 = gx + c * cell;
      const cy2 = gy + r * cell;
      const val = sample.grid[r]?.[c] ?? "";
      if (sample.kind === "crossword" && !val) {
        ctx.fillStyle = "#1e293b";
        ctx.fillRect(cx2, cy2, cell, cell);
      } else {
        ctx.strokeRect(cx2, cy2, cell, cell);
        if (val && val.trim()) {
          ctx.fillStyle = layer.inkColor || "#0f172a";
          ctx.fillText(val.toUpperCase(), cx2 + cell / 2, cy2 + cell / 2 + cell * 0.03);
        }
      }
    }
  }

  if (sample.kind === "sudoku" && rows === 9 && cols === 9) {
    ctx.strokeStyle = layer.inkColor || "#0f172a";
    ctx.lineWidth = Math.max(1.5, cell * 0.1);
    for (let i = 0; i <= 3; i += 1) {
      ctx.beginPath();
      ctx.moveTo(gx + i * 3 * cell, gy);
      ctx.lineTo(gx + i * 3 * cell, gy + gridH);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(gx, gy + i * 3 * cell);
      ctx.lineTo(gx + gridW, gy + i * 3 * cell);
      ctx.stroke();
    }
  } else {
    ctx.strokeStyle = layer.inkColor || "#0f172a";
    ctx.lineWidth = Math.max(1.2, cell * 0.08);
    ctx.strokeRect(gx, gy, gridW, gridH);
  }

  // Mini word / clue strip underneath grid
  if (layer.showWordList && sample.wordsOrClues.length > 0) {
    const listTop = gy + gridH + pad * 0.52;
    const items = sample.wordsOrClues.slice(0, 6);
    const colsCount = sample.kind === "crossword" ? 1 : 3;
    const colW = (w - pad * 2.2) / colsCount;
    const fontSz = Math.max(
      6,
      Math.min(cell * 0.46, ((h - (listTop - y) - pad * 0.5) / Math.ceil(items.length / colsCount)) * 0.75),
    );
    ctx.font = cssFontString("legible", true, fontSz);
    ctx.fillStyle = "#334155";
    ctx.textAlign = "left";
    items.forEach((word, idx) => {
      const r = Math.floor(idx / colsCount);
      const c = idx % colsCount;
      const wx = x + pad * 1.15 + c * colW;
      const wy = listTop + r * (fontSz * 1.35) + fontSz * 0.5;
      if (wy + fontSz * 0.5 <= y + h - pad * 0.35) {
        ctx.fillText(`□ ${word}`, wx, wy, colW - 4);
      }
    });
  }

  // Sleek brass magnifying glass detail on 3D hero cards!
  if (layer.stacked3d) {
    const mr = Math.min(w, h) * 0.15;
    const mx = gx + gridW * 0.74;
    const my = gy + gridH * 0.68;
    ctx.save();
    ctx.shadowColor = "rgba(4, 7, 15, 0.32)";
    ctx.shadowBlur = mr * 0.35;
    ctx.shadowOffsetY = mr * 0.14;
    // Handle
    ctx.strokeStyle = "#78350f";
    ctx.lineCap = "round";
    ctx.lineWidth = mr * 0.32;
    ctx.beginPath();
    ctx.moveTo(mx + mr * 0.68, my + mr * 0.68);
    ctx.lineTo(mx + mr * 1.48, my + mr * 1.48);
    ctx.stroke();
    // Lens glass + gold rim
    ctx.fillStyle = "rgba(254, 249, 195, 0.35)";
    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = mr * 0.22;
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

function paintBarcodeReserveBox(
  ctx: CanvasRenderingContext2D,
  spec: KdpCoverSpec,
  pxPerIn: number,
  showGuideLabel: boolean,
) {
  const b = spec.barcodeBox;
  const x = b.x * pxPerIn;
  const y = b.y * pxPerIn;
  const w = b.w * pxPerIn;
  const h = b.h * pxPerIn;
  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(x, y, w, h);
  if (showGuideLabel) {
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = Math.max(1, 0.014 * pxPerIn);
    ctx.setLineDash([0.06 * pxPerIn, 0.04 * pxPerIn]);
    ctx.strokeRect(x, y, w, h);
    ctx.setLineDash([]);
    ctx.fillStyle = "#475569";
    ctx.font = cssFontString("sans", true, 0.105 * pxPerIn);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("KDP ISBN BARCODE", x + w / 2, y + h * 0.42);
    ctx.font = cssFontString("sans", false, 0.082 * pxPerIn);
    ctx.fillText('2.0" × 1.2" reserved', x + w / 2, y + h * 0.64);
  }
  ctx.restore();
}

export function paintKdpGuidesOverlay(ctx: CanvasRenderingContext2D, spec: KdpCoverSpec, pxPerIn: number) {
  const fullW = spec.fullWidth * pxPerIn;
  const fullH = spec.fullHeight * pxPerIn;
  const bleedPx = spec.bleed * pxPerIn;

  ctx.save();
  ctx.fillStyle = "rgba(239, 68, 68, 0.16)";
  ctx.fillRect(0, 0, fullW, bleedPx);
  ctx.fillRect(0, fullH - bleedPx, fullW, bleedPx);
  ctx.fillRect(0, bleedPx, bleedPx, fullH - 2 * bleedPx);
  ctx.fillRect(fullW - bleedPx, bleedPx, bleedPx, fullH - 2 * bleedPx);

  ctx.strokeStyle = "rgba(220, 38, 38, 0.85)";
  ctx.lineWidth = Math.max(1, 0.012 * pxPerIn);
  ctx.setLineDash([0.08 * pxPerIn, 0.05 * pxPerIn]);
  ctx.strokeRect(
    spec.trimBox.x * pxPerIn,
    spec.trimBox.y * pxPerIn,
    spec.trimBox.w * pxPerIn,
    spec.trimBox.h * pxPerIn,
  );

  ctx.strokeStyle = "rgba(245, 158, 11, 0.95)";
  ctx.beginPath();
  ctx.moveTo(spec.spineBox.x * pxPerIn, 0);
  ctx.lineTo(spec.spineBox.x * pxPerIn, fullH);
  ctx.moveTo((spec.spineBox.x + spec.spineBox.w) * pxPerIn, 0);
  ctx.lineTo((spec.spineBox.x + spec.spineBox.w) * pxPerIn, fullH);
  ctx.stroke();

  ctx.strokeStyle = "rgba(16, 185, 129, 0.85)";
  ctx.setLineDash([0.05 * pxPerIn, 0.04 * pxPerIn]);
  for (const s of [spec.backSafe, spec.frontSafe]) {
    ctx.strokeRect(s.x * pxPerIn, s.y * pxPerIn, s.w * pxPerIn, s.h * pxPerIn);
  }
  if (spec.spineAllowed && spec.spineSafe.w > 0) {
    ctx.strokeRect(
      spec.spineSafe.x * pxPerIn,
      spec.spineSafe.y * pxPerIn,
      spec.spineSafe.w * pxPerIn,
      spec.spineSafe.h * pxPerIn,
    );
  }
  ctx.restore();
}

export interface RenderCoverOptions {
  pxPerIn: number;
  samples: SamplePuzzleSnapshot[];
  loadedImages: Map<string, HTMLImageElement>;
  showGuides?: boolean;
  frontOnly?: boolean;
}

export function renderCoverToCanvas(
  canvas: HTMLCanvasElement,
  doc: CoverDocument,
  spec: KdpCoverSpec,
  opts: RenderCoverOptions,
) {
  const { pxPerIn, samples, loadedImages, showGuides = false, frontOnly = false } = opts;
  const targetW = Math.max(1, Math.round((frontOnly ? spec.trimWidth : spec.fullWidth) * pxPerIn));
  const targetH = Math.max(1, Math.round((frontOnly ? spec.trimHeight : spec.fullHeight) * pxPerIn));
  if (canvas.width !== targetW) canvas.width = targetW;
  if (canvas.height !== targetH) canvas.height = targetH;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.save();
  ctx.clearRect(0, 0, targetW, targetH);
  if (frontOnly) {
    ctx.translate(-spec.frontTrim.x * pxPerIn, -spec.frontTrim.y * pxPerIn);
  }

  const seedCoverWords = [
    ...doc.layers
      .filter(
        (l) =>
          l.kind === "text" &&
          l.visible &&
          (l.role === "front-title" || l.role === "front-title-accent" || l.anchor === "front"),
      )
      .map((l) => (l.kind === "text" ? l.text : "")),
    doc.copy.title,
  ].join(" ");

  paintBackground(ctx, doc.background, spec, pxPerIn, loadedImages, seedCoverWords);

  for (const layer of doc.layers) {
    if (!layer.visible) continue;
    if (layer.anchor === "spine" && !spec.spineAllowed) continue;

    const rect = layerSpreadRect(layer, spec);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity ?? 1));
    if (layer.blendMode && layer.blendMode !== "source-over") {
      ctx.globalCompositeOperation = layer.blendMode;
    }

    if ((layer.rotationDeg || layer.skewXDeg || layer.flipX || layer.flipY) && layer.anchor !== "spine") {
      const cx = (rect.x + rect.w / 2) * pxPerIn;
      const cy = (rect.y + rect.h / 2) * pxPerIn;
      ctx.translate(cx, cy);
      if (layer.rotationDeg) ctx.rotate((layer.rotationDeg * Math.PI) / 180);
      if (layer.skewXDeg) ctx.transform(1, 0, Math.tan((layer.skewXDeg * Math.PI) / 180), 1, 0, 0);
      if (layer.flipX || layer.flipY) ctx.scale(layer.flipX ? -1 : 1, layer.flipY ? -1 : 1);
      ctx.translate(-cx, -cy);
    }

    if (layer.kind === "shape") {
      paintShapeLayer(ctx, layer, rect, pxPerIn);
    } else if (layer.kind === "image") {
      paintImageLayer(ctx, layer, rect, pxPerIn, loadedImages);
    } else if (layer.kind === "puzzle-card") {
      paintPuzzleCardLayer(ctx, layer, rect, pxPerIn, samples);
    } else if (layer.kind === "badge") {
      paintBadgeLayer(ctx, layer, rect, pxPerIn);
    } else if (layer.kind === "text") {
      paintTextLayer(ctx, layer, rect, pxPerIn);
    }
    ctx.restore();
  }

  if (!doc.includeCustomBarcode && !frontOnly) {
    paintBarcodeReserveBox(ctx, spec, pxPerIn, showGuides);
  }

  if (showGuides && !frontOnly) {
    paintKdpGuidesOverlay(ctx, spec, pxPerIn);
  }

  ctx.restore();
}

/** Paint a live miniature preview of any built-in theme illustration for the Studio Art gallery. */
export function renderMotifThumbnail(
  canvas: HTMLCanvasElement,
  motif: CoverIllustrationMotif,
  palette?: [string, string, string, string],
  width = 160,
  height = 110,
): void {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);
  paintProceduralMotif(ctx, motif, palette, 0, 0, width, height);
  const hd = hdPhotoForMotif(motif);
  if (hd) {
    void loadCoverImageElement(hd.src).then((el) => {
      if (!el || !el.naturalWidth || !el.naturalHeight) return;
      const c2 = canvas.getContext("2d");
      if (!c2) return;
      const ia = el.naturalWidth / el.naturalHeight;
      const ba = width / height;
      let dw = width;
      let dh = height;
      if (ia > ba) {
        dh = height;
        dw = dh * ia;
      } else {
        dw = width;
        dh = dw / ia;
      }
      c2.clearRect(0, 0, width, height);
      c2.drawImage(el, (width - dw) / 2, (height - dh) / 2, dw, dh);
    });
  }
}

/** Paint a live miniature preview of any shape or puzzle vector graphic for the Studio Shapes & Puzzles dock. */
export function renderShapeThumbnail(
  canvas: HTMLCanvasElement,
  shape: CoverShapeKind,
  opts?: {
    fillColor?: string;
    secondaryColor?: string;
    strokeColor?: string;
    fillMode?: CoverShapeLayer["fillMode"];
    fillOpacity?: number;
    labelText?: string;
    width?: number;
    height?: number;
  },
): void {
  const width = opts?.width ?? 128;
  const height = opts?.height ?? 88;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);

  const isFrame =
    shape === "double-frame" ||
    shape === "deco-frame" ||
    shape === "filigree-frame" ||
    shape === "stitch-frame" ||
    shape === "arch-frame" ||
    shape === "corner-flourish-frame" ||
    shape === "scallop-frame";
  const isDivider =
    shape === "divider" ||
    shape === "divider-fleuron" ||
    shape === "divider-stars" ||
    shape === "divider-scroll";
  const isLine = isLinePresetShape(shape);
  const isSlimHoriz =
    shape === "prop-pencil-classic" ||
    shape === "prop-highlighter-pen" ||
    shape === "prop-fountain-pen" ||
    shape === "prop-washi-tape" ||
    shape === "prop-reading-glasses" ||
    shape === "fig-vintage-key" ||
    shape === "swallowtail-ribbon" ||
    shape === "scroll-banner" ||
    shape === "price-tag" ||
    shape === "booster-large-print-eye" ||
    shape === "booster-difficulty-meter" ||
    shape === "booster-solutions-check" ||
    shape === "booster-brain-health" ||
    shape === "booster-new-release" ||
    shape === "booster-hours-fun" ||
    shape === "booster-travel-size";
  const isSlimVert = shape === "booster-spiral-strip" || shape === "prop-paperclip-brass";
  const padX = isDivider || isLine ? 12 : isSlimVert ? width * 0.34 : isSlimHoriz ? 10 : 16;
  const padY = isDivider ? height * 0.28 : isLine ? height * 0.24 : isSlimHoriz ? height * 0.25 : 10;
  const propDefaults = isPuzzleVectorShape(shape) ? defaultPuzzlePropColors(shape) : null;
  const mockLayer: CoverShapeLayer = {
    id: "thumb",
    name: "Thumb",
    kind: "shape",
    anchor: "front",
    x: padX / 72,
    y: padY / 72,
    w: (width - padX * 2) / 72,
    h: (height - padY * 2) / 72,
    rotationDeg: shape === "prop-pencil-classic" || shape === "prop-fountain-pen" ? -18 : 0,
    opacity: 1,
    visible: true,
    locked: false,
    shape,
    fillColor: opts?.fillColor ?? (propDefaults ? propDefaults.fillColor : "#4f46e5"),
    secondaryColor: opts?.secondaryColor ?? (propDefaults ? propDefaults.secondaryColor : "#0f172a"),
    fillMode: opts?.fillMode ?? "solid",
    fillOpacity: opts?.fillOpacity ?? (isLine ? 0 : isFrame ? 0.12 : 1),
    strokeColor: opts?.strokeColor ?? (propDefaults ? propDefaults.strokeColor : isLine ? "#4338ca" : "#1e1b4b"),
    strokeWidthPt: isLine ? 3.4 : isFrame || isDivider ? 2.5 : 2,
    cornerRadiusIn: 0.14,
    labelText: opts?.labelText,
    shadow: false,
  };
  ctx.save();
  if (mockLayer.rotationDeg) {
    ctx.translate(width / 2, height / 2);
    ctx.rotate((mockLayer.rotationDeg * Math.PI) / 180);
    ctx.translate(-width / 2, -height / 2);
  }
  paintShapeLayer(
    ctx,
    mockLayer,
    { x: mockLayer.x, y: mockLayer.y, w: mockLayer.w, h: mockLayer.h },
    72,
  );
  ctx.restore();
}

/** Paint a live miniature preview of any Background FX preset for the Studio Background gallery. */
export function renderBackgroundThumbnail(
  canvas: HTMLCanvasElement,
  bg: CoverBackground,
  width = 148,
  height = 96,
): void {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);
  const pxPerIn = 22;
  const wIn = width / pxPerIn;
  const hIn = height / pxPerIn;
  const mockSpec: KdpCoverSpec = {
    trim: "8.5x11",
    trimLabel: "8.5 × 11 in",
    paperStock: "bw-white",
    paperLabel: "White",
    pageCount: 100,
    trimWidth: wIn,
    trimHeight: hIn,
    bleed: 0,
    spineWidth: 0,
    fullWidth: wIn,
    fullHeight: hIn,
    pixelWidth: width,
    pixelHeight: height,
    ptWidth: wIn * 72,
    ptHeight: hIn * 72,
    spineAllowed: false,
    trimBox: { x: 0, y: 0, w: wIn, h: hIn },
    backTrim: { x: -wIn, y: 0, w: wIn, h: hIn },
    backSafe: { x: -wIn, y: 0, w: wIn, h: hIn },
    spineBox: { x: 0, y: 0, w: 0, h: hIn },
    spineSafe: { x: 0, y: 0, w: 0, h: hIn },
    frontTrim: { x: 0, y: 0, w: wIn, h: hIn },
    frontSafe: { x: 0, y: 0, w: wIn, h: hIn },
    barcodeBox: { x: -2, y: 0, w: 1, h: 1 },
  };
  paintBackground(ctx, bg, mockSpec, pxPerIn);
}
