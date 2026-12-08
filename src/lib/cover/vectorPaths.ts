/**
 * Interactive Vector Line, Path & Shape Node Editing Engine.
 *
 * Powers:
 *  - Drawing straight lines, arrows, polylines, custom closed polygons, and smooth freehand strokes
 *  - Double-clicking ANY built-in shape (arch, star, heart, pentagon, hexagon, shield, banner, plaque, circle, etc.)
 *    to decompose it into live draggable/removable/insertable vector points (`customPoints`)
 *  - Smooth Catmull-Rom cubic spline rendering & sharp polygon rendering on 2D `<canvas>` and 300-DPI PDF/PNG export
 *  - Automatic tight bounding-box renormalization so edited figures stay crisp inside KDP safe-zone preflight
 */
import type { RectIn } from "./kdpCover";
import type { CoverLineCapMarker, CoverPathPoint, CoverShapeKind, CoverShapeLayer } from "./types";

function r4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function isLinePresetShape(shape: CoverShapeKind): boolean {
  return (
    shape === "line" ||
    shape === "line-arrow" ||
    shape === "line-double-arrow" ||
    shape === "line-curve" ||
    shape === "line-zigzag" ||
    shape === "line-wave"
  );
}

export function isOpenLineLayer(layer: Pick<CoverShapeLayer, "shape" | "customPoints" | "customClosed">): boolean {
  if (layer.customPoints && layer.customPoints.length >= 2) {
    return layer.customClosed === false;
  }
  return isLinePresetShape(layer.shape);
}

export function defaultLineCapsForShape(shape: CoverShapeKind): {
  start: CoverLineCapMarker;
  end: CoverLineCapMarker;
} {
  if (shape === "line-arrow") return { start: "none", end: "arrow" };
  if (shape === "line-double-arrow") return { start: "arrow", end: "arrow" };
  return { start: "none", end: "none" };
}

function regularPolygonPoints(sides: number, rotRad = -Math.PI / 2): CoverPathPoint[] {
  const pts: CoverPathPoint[] = [];
  for (let i = 0; i < sides; i += 1) {
    const a = rotRad + (i * Math.PI * 2) / sides;
    pts.push({ x: r4(0.5 + Math.cos(a) * 0.5), y: r4(0.5 + Math.sin(a) * 0.5) });
  }
  return pts;
}

function starPoints(spikes: number, innerRatio: number): CoverPathPoint[] {
  const pts: CoverPathPoint[] = [];
  for (let i = 0; i < spikes * 2; i += 1) {
    const rad = i % 2 === 0 ? 0.5 : 0.5 * innerRatio;
    const a = (i * Math.PI) / spikes - Math.PI / 2;
    pts.push({ x: r4(0.5 + Math.cos(a) * rad), y: r4(0.5 + Math.sin(a) * rad) });
  }
  return pts;
}

/**
 * Converts ANY built-in `CoverShapeKind` into editable normalized `[0..1]` anchor points
 * so double-clicking any shape lets the user drag, delete, or insert vertices freely!
 */
export function shapeToEditablePoints(shape: CoverShapeKind): {
  points: CoverPathPoint[];
  closed: boolean;
  smooth: boolean;
} {
  switch (shape) {
    case "line":
    case "line-arrow":
    case "line-double-arrow":
      return {
        points: [
          { x: 0.04, y: 0.5 },
          { x: 0.5, y: 0.5 },
          { x: 0.96, y: 0.5 },
        ],
        closed: false,
        smooth: false,
      };
    case "line-curve":
      return {
        points: [
          { x: 0.04, y: 0.78 },
          { x: 0.5, y: 0.16 },
          { x: 0.96, y: 0.78 },
        ],
        closed: false,
        smooth: true,
      };
    case "line-zigzag":
      return {
        points: [
          { x: 0.03, y: 0.78 },
          { x: 0.22, y: 0.22 },
          { x: 0.41, y: 0.78 },
          { x: 0.6, y: 0.22 },
          { x: 0.79, y: 0.78 },
          { x: 0.97, y: 0.22 },
        ],
        closed: false,
        smooth: false,
      };
    case "line-wave":
      return {
        points: [
          { x: 0.03, y: 0.5 },
          { x: 0.26, y: 0.18 },
          { x: 0.5, y: 0.5 },
          { x: 0.74, y: 0.82 },
          { x: 0.97, y: 0.5 },
        ],
        closed: false,
        smooth: true,
      };
    case "divider":
    case "divider-fleuron":
    case "divider-stars":
    case "divider-scroll":
      return {
        points: [
          { x: 0, y: 0.5 },
          { x: 0.5, y: 0.5 },
          { x: 1, y: 0.5 },
        ],
        closed: false,
        smooth: false,
      };
    case "rect":
    case "double-frame":
    case "deco-frame":
    case "filigree-frame":
    case "stitch-frame":
    case "corner-flourish-frame":
      return {
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ],
        closed: true,
        smooth: false,
      };
    case "rounded":
      return {
        points: [
          { x: 0.12, y: 0 },
          { x: 0.88, y: 0 },
          { x: 1, y: 0.16 },
          { x: 1, y: 0.84 },
          { x: 0.88, y: 1 },
          { x: 0.12, y: 1 },
          { x: 0, y: 0.84 },
          { x: 0, y: 0.16 },
        ],
        closed: true,
        smooth: false,
      };
    case "pill-shape":
      return {
        points: [
          { x: 0.22, y: 0 },
          { x: 0.78, y: 0 },
          { x: 0.96, y: 0.2 },
          { x: 1, y: 0.5 },
          { x: 0.96, y: 0.8 },
          { x: 0.78, y: 1 },
          { x: 0.22, y: 1 },
          { x: 0.04, y: 0.8 },
          { x: 0, y: 0.5 },
          { x: 0.04, y: 0.2 },
        ],
        closed: true,
        smooth: true,
      };
    case "circle":
    case "oval":
      return {
        points: regularPolygonPoints(8, -Math.PI / 2),
        closed: true,
        smooth: true,
      };
    case "arch":
    case "arch-frame":
      return {
        points: [
          { x: 0, y: 1 },
          { x: 0, y: 0.42 },
          { x: 0.15, y: 0.12 },
          { x: 0.5, y: 0 },
          { x: 0.85, y: 0.12 },
          { x: 1, y: 0.42 },
          { x: 1, y: 1 },
        ],
        closed: true,
        smooth: false,
      };
    case "gothic-arch":
      return {
        points: [
          { x: 0, y: 1 },
          { x: 0, y: 0.46 },
          { x: 0.18, y: 0.18 },
          { x: 0.5, y: 0 },
          { x: 0.82, y: 0.18 },
          { x: 1, y: 0.46 },
          { x: 1, y: 1 },
        ],
        closed: true,
        smooth: false,
      };
    case "triangle":
      return {
        points: [
          { x: 0.5, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ],
        closed: true,
        smooth: false,
      };
    case "diamond":
      return {
        points: [
          { x: 0.5, y: 0 },
          { x: 1, y: 0.5 },
          { x: 0.5, y: 1 },
          { x: 0, y: 0.5 },
        ],
        closed: true,
        smooth: false,
      };
    case "parallelogram":
      return {
        points: [
          { x: 0.18, y: 0 },
          { x: 1, y: 0 },
          { x: 0.82, y: 1 },
          { x: 0, y: 1 },
        ],
        closed: true,
        smooth: false,
      };
    case "trapezoid":
      return {
        points: [
          { x: 0.16, y: 0 },
          { x: 0.84, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ],
        closed: true,
        smooth: false,
      };
    case "pentagon":
      return { points: regularPolygonPoints(5, -Math.PI / 2), closed: true, smooth: false };
    case "hexagon":
      return { points: regularPolygonPoints(6, -Math.PI / 2), closed: true, smooth: false };
    case "octagon":
      return { points: regularPolygonPoints(8, Math.PI / 8), closed: true, smooth: false };
    case "sparkle-4":
      return { points: starPoints(4, 0.24), closed: true, smooth: false };
    case "star-5":
      return { points: starPoints(5, 0.42), closed: true, smooth: false };
    case "star-6":
      return { points: starPoints(6, 0.55), closed: true, smooth: false };
    case "star-8":
      return { points: starPoints(8, 0.46), closed: true, smooth: false };
    case "star-12":
      return { points: starPoints(12, 0.56), closed: true, smooth: false };
    case "starburst-16":
      return { points: starPoints(16, 0.78), closed: true, smooth: false };
    case "seal-24":
      return { points: starPoints(24, 0.88), closed: true, smooth: false };
    case "heart":
      return {
        points: [
          { x: 0.5, y: 0.24 },
          { x: 0.76, y: 0.04 },
          { x: 0.98, y: 0.28 },
          { x: 0.86, y: 0.64 },
          { x: 0.5, y: 0.96 },
          { x: 0.14, y: 0.64 },
          { x: 0.02, y: 0.28 },
          { x: 0.24, y: 0.04 },
        ],
        closed: true,
        smooth: false,
      };
    case "crescent-moon":
      return {
        points: [
          { x: 0.72, y: 0.06 },
          { x: 0.34, y: 0.12 },
          { x: 0.08, y: 0.5 },
          { x: 0.34, y: 0.88 },
          { x: 0.72, y: 0.94 },
          { x: 0.44, y: 0.72 },
          { x: 0.36, y: 0.5 },
          { x: 0.44, y: 0.28 },
        ],
        closed: true,
        smooth: true,
      };
    case "cloud":
    case "thought-bubble":
    case "cloud-plaque":
      return {
        points: [
          { x: 0.2, y: 0.82 },
          { x: 0.05, y: 0.62 },
          { x: 0.18, y: 0.38 },
          { x: 0.38, y: 0.16 },
          { x: 0.56, y: 0.22 },
          { x: 0.76, y: 0.16 },
          { x: 0.88, y: 0.4 },
          { x: 0.96, y: 0.64 },
          { x: 0.8, y: 0.82 },
        ],
        closed: true,
        smooth: true,
      };
    case "lightning-bolt":
      return {
        points: [
          { x: 0.58, y: 0 },
          { x: 0.16, y: 0.54 },
          { x: 0.48, y: 0.54 },
          { x: 0.36, y: 1 },
          { x: 0.84, y: 0.42 },
          { x: 0.52, y: 0.42 },
        ],
        closed: true,
        smooth: false,
      };
    case "clover-4":
      return {
        points: [
          { x: 0.5, y: 0.04 },
          { x: 0.68, y: 0.32 },
          { x: 0.96, y: 0.5 },
          { x: 0.68, y: 0.68 },
          { x: 0.5, y: 0.96 },
          { x: 0.32, y: 0.68 },
          { x: 0.04, y: 0.5 },
          { x: 0.32, y: 0.32 },
        ],
        closed: true,
        smooth: true,
      };
    case "teardrop":
      return {
        points: [
          { x: 0.5, y: 0 },
          { x: 0.84, y: 0.48 },
          { x: 0.9, y: 0.76 },
          { x: 0.5, y: 0.98 },
          { x: 0.1, y: 0.76 },
          { x: 0.16, y: 0.48 },
        ],
        closed: true,
        smooth: true,
      };
    case "cross-plus":
      return {
        points: [
          { x: 0.34, y: 0 },
          { x: 0.66, y: 0 },
          { x: 0.66, y: 0.34 },
          { x: 1, y: 0.34 },
          { x: 1, y: 0.66 },
          { x: 0.66, y: 0.66 },
          { x: 0.66, y: 1 },
          { x: 0.34, y: 1 },
          { x: 0.34, y: 0.66 },
          { x: 0, y: 0.66 },
          { x: 0, y: 0.34 },
          { x: 0.34, y: 0.34 },
        ],
        closed: true,
        smooth: false,
      };
    case "swallowtail-ribbon":
    case "scroll-banner":
      return {
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 0.88, y: 0.5 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
          { x: 0.12, y: 0.5 },
        ],
        closed: true,
        smooth: false,
      };
    case "diagonal-band":
      return {
        points: [
          { x: 0, y: 0.24 },
          { x: 1, y: 0 },
          { x: 1, y: 0.76 },
          { x: 0, y: 1 },
        ],
        closed: true,
        smooth: false,
      };
    case "wave-banner":
      return {
        points: [
          { x: 0, y: 0.18 },
          { x: 0.34, y: 0.04 },
          { x: 0.68, y: 0.24 },
          { x: 1, y: 0.1 },
          { x: 1, y: 0.88 },
          { x: 0.68, y: 0.98 },
          { x: 0.34, y: 0.78 },
          { x: 0, y: 0.92 },
        ],
        closed: true,
        smooth: true,
      };
    case "price-tag":
      return {
        points: [
          { x: 0, y: 0.5 },
          { x: 0.24, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0.24, y: 1 },
        ],
        closed: true,
        smooth: false,
      };
    case "pennant-flag":
      return {
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0.5, y: 0.76 },
          { x: 0, y: 1 },
        ],
        closed: true,
        smooth: false,
      };
    case "corner-ribbon-tr":
      return {
        points: [
          { x: 0, y: 0 },
          { x: 0.34, y: 0 },
          { x: 1, y: 0.66 },
          { x: 1, y: 1 },
        ],
        closed: true,
        smooth: false,
      };
    case "corner-ribbon-tl":
      return {
        points: [
          { x: 0.66, y: 0 },
          { x: 1, y: 0 },
          { x: 0, y: 1 },
          { x: 0, y: 0.66 },
        ],
        closed: true,
        smooth: false,
      };
    case "speech-bubble":
      return {
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 0.76 },
          { x: 0.42, y: 0.76 },
          { x: 0.18, y: 1 },
          { x: 0.24, y: 0.76 },
          { x: 0, y: 0.76 },
        ],
        closed: true,
        smooth: false,
      };
    case "arrow-right":
      return {
        points: [
          { x: 0, y: 0.26 },
          { x: 0.64, y: 0.26 },
          { x: 0.64, y: 0 },
          { x: 1, y: 0.5 },
          { x: 0.64, y: 1 },
          { x: 0.64, y: 0.74 },
          { x: 0, y: 0.74 },
        ],
        closed: true,
        smooth: false,
      };
    case "chevron-right":
      return {
        points: [
          { x: 0, y: 0 },
          { x: 0.68, y: 0 },
          { x: 1, y: 0.5 },
          { x: 0.68, y: 1 },
          { x: 0, y: 1 },
          { x: 0.32, y: 0.5 },
        ],
        closed: true,
        smooth: false,
      };
    case "shield":
    case "crest-plaque":
      return {
        points: [
          { x: 0.5, y: 0 },
          { x: 1, y: 0.1 },
          { x: 0.96, y: 0.54 },
          { x: 0.76, y: 0.82 },
          { x: 0.5, y: 1 },
          { x: 0.24, y: 0.82 },
          { x: 0.04, y: 0.54 },
          { x: 0, y: 0.1 },
        ],
        closed: true,
        smooth: false,
      };
    case "octagon-plaque":
    case "scallop-frame":
      return {
        points: [
          { x: 0.14, y: 0 },
          { x: 0.86, y: 0 },
          { x: 1, y: 0.2 },
          { x: 1, y: 0.8 },
          { x: 0.86, y: 1 },
          { x: 0.14, y: 1 },
          { x: 0, y: 0.8 },
          { x: 0, y: 0.2 },
        ],
        closed: true,
        smooth: false,
      };
    case "imperial-plaque":
    case "ornate-signboard":
      return {
        points: [
          { x: 0.1, y: 0 },
          { x: 0.9, y: 0 },
          { x: 0.9, y: 0.16 },
          { x: 1, y: 0.16 },
          { x: 1, y: 0.84 },
          { x: 0.9, y: 0.84 },
          { x: 0.9, y: 1 },
          { x: 0.1, y: 1 },
          { x: 0.1, y: 0.84 },
          { x: 0, y: 0.84 },
          { x: 0, y: 0.16 },
          { x: 0.1, y: 0.16 },
        ],
        closed: true,
        smooth: false,
      };
    case "keyhole-arch":
      return {
        points: [
          { x: 0.5, y: 0 },
          { x: 0.88, y: 0.22 },
          { x: 0.76, y: 0.52 },
          { x: 0.88, y: 1 },
          { x: 0.12, y: 1 },
          { x: 0.24, y: 0.52 },
          { x: 0.12, y: 0.22 },
        ],
        closed: true,
        smooth: false,
      };
    case "book-arch-plaque":
      return {
        points: [
          { x: 0, y: 0.12 },
          { x: 0.25, y: 0 },
          { x: 0.5, y: 0.12 },
          { x: 0.75, y: 0 },
          { x: 1, y: 0.12 },
          { x: 1, y: 0.92 },
          { x: 0.75, y: 0.84 },
          { x: 0.5, y: 1 },
          { x: 0.25, y: 0.84 },
          { x: 0, y: 0.92 },
        ],
        closed: true,
        smooth: false,
      };
    default:
      return {
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ],
        closed: true,
        smooth: false,
      };
  }
}

/**
 * Trace either sharp polyline/polygon segments or smooth Catmull-Rom cubic splines through `pts`.
 */
export function traceCustomPointsPath(
  ctx: CanvasRenderingContext2D,
  pts: CoverPathPoint[],
  x: number,
  y: number,
  w: number,
  h: number,
  closed: boolean,
  smooth: boolean,
): void {
  ctx.beginPath();
  if (!pts.length) return;
  const px = (i: number) => x + pts[i].x * w;
  const py = (i: number) => y + pts[i].y * h;

  if (!smooth || pts.length < 3) {
    ctx.moveTo(px(0), py(0));
    for (let i = 1; i < pts.length; i += 1) {
      ctx.lineTo(px(i), py(i));
    }
    if (closed && pts.length >= 3) {
      ctx.closePath();
    }
    return;
  }

  const n = pts.length;
  const getPt = (idx: number): { x: number; y: number } => {
    if (closed) {
      const wrapped = ((idx % n) + n) % n;
      return { x: px(wrapped), y: py(wrapped) };
    }
    const clamped = Math.max(0, Math.min(n - 1, idx));
    return { x: px(clamped), y: py(clamped) };
  };

  const first = getPt(0);
  ctx.moveTo(first.x, first.y);
  const segCount = closed ? n : n - 1;
  const tension = 0.5;
  for (let i = 0; i < segCount; i += 1) {
    const p0 = getPt(i - 1);
    const p1 = getPt(i);
    const p2 = getPt(i + 1);
    const p3 = getPt(i + 2);
    const cp1x = p1.x + ((p2.x - p0.x) / 6) * (tension * 2);
    const cp1y = p1.y + ((p2.y - p0.y) / 6) * (tension * 2);
    const cp2x = p2.x - ((p3.x - p1.x) / 6) * (tension * 2);
    const cp2y = p2.y - ((p3.y - p1.y) / 6) * (tension * 2);
    ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
  }
  if (closed) {
    ctx.closePath();
  }
}

/**
 * Paint directional arrowheads, dots, or diamond end-caps on open vector lines/paths.
 */
export function paintLineCapMarkers(
  ctx: CanvasRenderingContext2D,
  pts: CoverPathPoint[],
  x: number,
  y: number,
  w: number,
  h: number,
  lw: number,
  color: string,
  startCap: CoverLineCapMarker = "none",
  endCap: CoverLineCapMarker = "none",
): void {
  if (pts.length < 2) return;
  if (startCap === "none" && endCap === "none") return;

  const drawCap = (tipX: number, tipY: number, fromX: number, fromY: number, kind: CoverLineCapMarker) => {
    if (kind === "none") return;
    const ang = Math.atan2(tipY - fromY, tipX - fromX);
    const sz = Math.max(7, lw * 2.75);
    ctx.save();
    ctx.translate(tipX, tipY);
    ctx.rotate(ang);
    ctx.fillStyle = color;
    if (kind === "arrow") {
      ctx.beginPath();
      ctx.moveTo(sz * 0.35, 0);
      ctx.lineTo(-sz * 0.95, -sz * 0.56);
      ctx.lineTo(-sz * 0.65, 0);
      ctx.lineTo(-sz * 0.95, sz * 0.56);
      ctx.closePath();
      ctx.fill();
    } else if (kind === "dot") {
      ctx.beginPath();
      ctx.arc(0, 0, sz * 0.44, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === "diamond") {
      ctx.beginPath();
      ctx.moveTo(sz * 0.55, 0);
      ctx.lineTo(0, -sz * 0.48);
      ctx.lineTo(-sz * 0.55, 0);
      ctx.lineTo(0, sz * 0.48);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  };

  if (startCap !== "none") {
    const p0x = x + pts[0].x * w;
    const p0y = y + pts[0].y * h;
    const p1x = x + pts[1].x * w;
    const p1y = y + pts[1].y * h;
    drawCap(p0x, p0y, p1x, p1y, startCap);
  }
  if (endCap !== "none") {
    const last = pts.length - 1;
    const pNx = x + pts[last].x * w;
    const pNy = y + pts[last].y * h;
    const pPrevX = x + pts[last - 1].x * w;
    const pPrevY = y + pts[last - 1].y * h;
    drawCap(pNx, pNy, pPrevX, pPrevY, endCap);
  }
}

/**
 * Convert an array of raw full-spread inch points into a tightly fitted `RectIn` + normalized `[0..1]` points.
 * Safely pads purely horizontal or purely vertical lines to `minSpanIn` so they never divide by zero.
 */
export function spreadPointsToNormalizedLayer(
  spreadPts: { x: number; y: number }[],
  minSpanIn = 0.16,
): { rect: RectIn; points: CoverPathPoint[] } {
  if (!spreadPts.length) {
    return {
      rect: { x: 1, y: 1, w: 1, h: 1 },
      points: [
        { x: 0, y: 0.5 },
        { x: 1, y: 0.5 },
      ],
    };
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of spreadPts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  let spanW = maxX - minX;
  let spanH = maxY - minY;
  if (spanW < minSpanIn) {
    const cx = (minX + maxX) / 2;
    minX = cx - minSpanIn / 2;
    spanW = minSpanIn;
  }
  if (spanH < minSpanIn) {
    const cy = (minY + maxY) / 2;
    minY = cy - minSpanIn / 2;
    spanH = minSpanIn;
  }
  const points = spreadPts.map((p) => ({
    x: r4((p.x - minX) / spanW),
    y: r4((p.y - minY) / spanH),
  }));
  return {
    rect: {
      x: r4(minX),
      y: r4(minY),
      w: r4(spanW),
      h: r4(spanH),
    },
    points,
  };
}

/**
 * Re-fit a layer's spread bounding box after dragging or deleting any point so `customPoints` stay cleanly in `[0..1]`.
 */
export function renormalizeCustomLayerBounds(
  currentSpreadRect: RectIn,
  pts: CoverPathPoint[],
  minSpanIn = 0.16,
): { rect: RectIn; points: CoverPathPoint[] } {
  const spreadPts = pts.map((p) => ({
    x: currentSpreadRect.x + p.x * currentSpreadRect.w,
    y: currentSpreadRect.y + p.y * currentSpreadRect.h,
  }));
  return spreadPointsToNormalizedLayer(spreadPts, minSpanIn);
}

/**
 * Ramer-Douglas-Peucker simplification for smooth freehand pencil/marker strokes.
 */
export function simplifyFreehandPoints(
  pts: { x: number; y: number }[],
  toleranceIn = 0.032,
): { x: number; y: number }[] {
  if (pts.length <= 3) return pts;

  const perpDist = (p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-8) return Math.hypot(p.x - a.x, p.y - a.y);
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  };

  const rdp = (slice: { x: number; y: number }[]): { x: number; y: number }[] => {
    if (slice.length <= 2) return slice;
    let maxD = 0;
    let maxIdx = 0;
    const first = slice[0];
    const last = slice[slice.length - 1];
    for (let i = 1; i < slice.length - 1; i += 1) {
      const d = perpDist(slice[i], first, last);
      if (d > maxD) {
        maxD = d;
        maxIdx = i;
      }
    }
    if (maxD > toleranceIn) {
      const left = rdp(slice.slice(0, maxIdx + 1));
      const right = rdp(slice.slice(maxIdx));
      return [...left.slice(0, -1), ...right];
    }
    return [first, last];
  };

  return rdp(pts);
}
