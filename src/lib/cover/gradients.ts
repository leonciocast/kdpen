import type { CoverGradientStop } from "./types";

export type UniversalGradientKind = "linear" | "reflected" | "radial" | "diamond" | "conic";

export function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

export function parseHexRgb(hex: string): [number, number, number] {
  const clean = String(hex || "#000000")
    .replace(/^#/, "")
    .trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0").slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [15, 23, 42];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const to2 = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${to2(r)}${to2(g)}${to2(b)}`;
}

export function hexToRgba(hex: string, opacity = 1): string {
  const a = clamp01(opacity);
  const [r, g, b] = parseHexRgb(hex);
  if (a >= 0.999) return rgbToHex(r, g, b);
  return `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`;
}

export function interpolateHexColor(hexA: string, hexB: string, t: number): string {
  const u = clamp01(t);
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  return rgbToHex(r1 + (r2 - r1) * u, g1 + (g2 - g1) * u, b1 + (b2 - b1) * u);
}

/**
 * Normalizes and sorts multi-stop gradient stops, falling back seamlessly
 * to 2-stop or 3-stop (start / mid / end) legacy colors when `stops` is unset.
 */
export function resolveGradientStops(
  stops: CoverGradientStop[] | undefined,
  startColor: string,
  midColor?: string,
  endColor?: string,
): CoverGradientStop[] {
  if (Array.isArray(stops) && stops.length >= 2) {
    return [...stops]
      .map((s) => ({
        pos: Number(clamp01(s.pos).toFixed(4)),
        color: s.color || startColor || "#1e3a8a",
        opacity: Number(clamp01(s.opacity ?? 1).toFixed(3)),
      }))
      .sort((a, b) => a.pos - b.pos);
  }
  const c0 = startColor || "#1e3a8a";
  const c1 = endColor || c0;
  if (midColor) {
    return [
      { pos: 0, color: c0, opacity: 1 },
      { pos: 0.5, color: midColor, opacity: 1 },
      { pos: 1, color: c1, opacity: 1 },
    ];
  }
  return [
    { pos: 0, color: c0, opacity: 1 },
    { pos: 1, color: c1, opacity: 1 },
  ];
}

export function hasTransparentGradientStop(stops: CoverGradientStop[] | undefined): boolean {
  if (!Array.isArray(stops)) return false;
  return stops.some((s) => (s.opacity ?? 1) < 0.995);
}

/** Samples color and opacity at normalized position `pos` (0..1) to insert a new stop smoothly. */
export function sampleGradientStopAt(stops: CoverGradientStop[], pos: number): CoverGradientStop {
  const p = Number(clamp01(pos).toFixed(3));
  const sorted = [...stops].sort((a, b) => a.pos - b.pos);
  if (sorted.length === 0) return { pos: p, color: "#fde047", opacity: 1 };
  if (p <= sorted[0].pos) return { pos: p, color: sorted[0].color, opacity: sorted[0].opacity };
  const last = sorted[sorted.length - 1];
  if (p >= last.pos) return { pos: p, color: last.color, opacity: last.opacity };

  for (let i = 0; i < sorted.length - 1; i += 1) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (p >= a.pos && p <= b.pos) {
      const span = Math.max(0.0001, b.pos - a.pos);
      const t = (p - a.pos) / span;
      return {
        pos: p,
        color: interpolateHexColor(a.color, b.color, t),
        opacity: Number((a.opacity + (b.opacity - a.opacity) * t).toFixed(3)),
      };
    }
  }
  return { pos: p, color: last.color, opacity: last.opacity };
}

/** Builds a CSS `linear-gradient(90deg, ...)` preview string for the interactive Gradient Ramp Bar. */
export function gradientStopsToCssBar(stops: CoverGradientStop[], reflected = false): string {
  const sorted = [...stops].sort((a, b) => a.pos - b.pos);
  if (!sorted.length) return "linear-gradient(90deg, #1e3a8a, #0f172a)";
  if (reflected) {
    const leftHalf = [...sorted]
      .reverse()
      .map((s) => `${hexToRgba(s.color, s.opacity)} ${((0.5 - s.pos * 0.5) * 100).toFixed(1)}%`);
    const rightHalf = sorted.map(
      (s) => `${hexToRgba(s.color, s.opacity)} ${((0.5 + s.pos * 0.5) * 100).toFixed(1)}%`,
    );
    return `linear-gradient(90deg, ${[...leftHalf, ...rightHalf].join(", ")})`;
  }
  const parts = sorted.map((s) => `${hexToRgba(s.color, s.opacity)} ${(s.pos * 100).toFixed(1)}%`);
  return `linear-gradient(90deg, ${parts.join(", ")})`;
}

export interface GradientRenderBoxOptions {
  kind: UniversalGradientKind;
  stops: CoverGradientStop[];
  x: number;
  y: number;
  w: number;
  h: number;
  /** Angle in degrees (0 = left-to-right, 90 = top-to-bottom). */
  angleDeg?: number;
  /** Focal center X (0..1 within [x, x+w]). Defaults to 0.5. */
  centerX?: number;
  /** Focal center Y (0..1 within [y, y+h]). Defaults to 0.5. */
  centerY?: number;
  /** Radius / spread scale (0.2..1.8). Defaults to 1. */
  radiusScale?: number;
}

function addStopsToCanvasGradient(
  grad: CanvasGradient,
  stops: CoverGradientStop[],
  reflected = false,
): CanvasGradient {
  const sorted = [...stops].sort((a, b) => a.pos - b.pos);
  if (!reflected) {
    for (const s of sorted) {
      grad.addColorStop(clamp01(s.pos), hexToRgba(s.color, s.opacity));
    }
    return grad;
  }
  // Reflected ("Linear in the Middle"): pos=0 sits at 0.5 (the middle band), pos=1 mirrors out to 0.0 and 1.0!
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const s = sorted[i];
    grad.addColorStop(clamp01(0.5 - s.pos * 0.5), hexToRgba(s.color, s.opacity));
  }
  for (let i = 0; i < sorted.length; i += 1) {
    const s = sorted[i];
    grad.addColorStop(clamp01(0.5 + s.pos * 0.5), hexToRgba(s.color, s.opacity));
  }
  return grad;
}

/**
 * Builds a single-pass CanvasGradient (for text glyph fills or single-fill strokes/shapes).
 * For `diamond` (which uses 4 exact quadrants when filling regions), returns a radial approximation
 * when a single CanvasGradient object is required (e.g. `ctx.fillText`), while `fillPathWithUniversalGradient`
 * renders the true 4-quadrant crisp diamond on backgrounds, shapes, and badges!
 */
export function createSingleCanvasGradient(
  ctx: CanvasRenderingContext2D,
  opts: GradientRenderBoxOptions,
): string | CanvasGradient {
  const { kind, stops, x, y, w, h } = opts;
  if (!stops.length) return "#1e3a8a";
  const cx = x + (opts.centerX ?? 0.5) * w;
  const cy = y + (opts.centerY ?? 0.5) * h;
  const rScale = Math.max(0.15, Math.min(2.2, opts.radiusScale ?? 1));
  const rad = (((opts.angleDeg ?? 135) * Math.PI) / 180);

  if (kind === "linear" || kind === "reflected") {
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);
    const halfSpan = Math.max(4, ((Math.abs(cosA) * w + Math.abs(sinA) * h) / 2) * rScale);
    const g = ctx.createLinearGradient(
      cx - cosA * halfSpan,
      cy - sinA * halfSpan,
      cx + cosA * halfSpan,
      cy + sinA * halfSpan,
    );
    return addStopsToCanvasGradient(g, stops, kind === "reflected");
  }

  if (kind === "conic" && typeof ctx.createConicGradient === "function") {
    const g = ctx.createConicGradient(rad, cx, cy);
    return addStopsToCanvasGradient(g, stops, false);
  }

  // radial (and single-object fallback for diamond / headless conic)
  const outerR = Math.max(6, Math.hypot(w, h) * 0.62 * rScale);
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, outerR);
  return addStopsToCanvasGradient(g, stops, false);
}

/**
 * Fills either a rectangular region (when `tracePath` is omitted) or an arbitrary traced vector path
 * with any of the 5 universal multi-stop alpha gradient types (`linear`, `reflected`, `radial`, `diamond`, `conic`).
 */
export function fillRegionWithUniversalGradient(
  ctx: CanvasRenderingContext2D,
  opts: GradientRenderBoxOptions,
  tracePath?: () => void,
): void {
  const { kind, stops, x, y, w, h } = opts;
  if (!stops.length) return;
  const cx = x + (opts.centerX ?? 0.5) * w;
  const cy = y + (opts.centerY ?? 0.5) * h;
  const rScale = Math.max(0.15, Math.min(2.2, opts.radiusScale ?? 1));
  const rad = (((opts.angleDeg ?? 0) * Math.PI) / 180);

  // 1. Exact 300-DPI 4-Quadrant Vector Diamond Gradient (zero banding, full alpha stop support!)
  if (kind === "diamond") {
    const reach = Math.max(8, Math.hypot(w, h) * 0.72 * rScale);
    const big = Math.hypot(w, h) * 2.4;
    ctx.save();
    if (tracePath) {
      tracePath();
      ctx.clip();
    } else {
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
    }
    ctx.translate(cx, cy);
    if (rad) ctx.rotate(rad);
    for (const [sx, sy] of [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ] as const) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(sx > 0 ? 0 : -big, sy > 0 ? 0 : -big, big, big);
      ctx.clip();
      const g = ctx.createLinearGradient(0, 0, sx * reach * 0.5, sy * reach * 0.5);
      addStopsToCanvasGradient(g, stops, false);
      ctx.fillStyle = g;
      ctx.fillRect(sx > 0 ? -1 : -big, sy > 0 ? -1 : -big, big + 2, big + 2);
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  // 2. Conic fallback when running in a headless Node canvas without native createConicGradient
  if (kind === "conic" && typeof ctx.createConicGradient !== "function") {
    const slices = 96;
    const maxR = Math.hypot(w, h) * 1.35;
    ctx.save();
    if (tracePath) {
      tracePath();
      ctx.clip();
    } else {
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
    }
    for (let i = 0; i < slices; i += 1) {
      const t = i / slices;
      const s = sampleGradientStopAt(stops, t);
      const a0 = rad + t * Math.PI * 2;
      const a1 = rad + ((i + 1.35) / slices) * Math.PI * 2;
      ctx.fillStyle = hexToRgba(s.color, s.opacity);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, maxR, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  // 3. Linear, Reflected (Center Band), Radial (Ball in Middle), and native Conic
  const style = createSingleCanvasGradient(ctx, opts);
  ctx.save();
  ctx.fillStyle = style;
  if (tracePath) {
    tracePath();
    ctx.fill();
  } else {
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
}
