"use client";
import React, { useEffect, useRef } from "react";
import {
  clamp01,
  gradientStopsToCssBar,
  hexToRgba,
  sampleGradientStopAt,
  type UniversalGradientKind,
} from "@/lib/cover/gradients";
import type { CoverGradientStop } from "@/lib/cover/types";

export interface GradientModeOption<T extends string = string> {
  value: T;
  label: string;
}

interface GradientStopEditorProps<T extends string = string> {
  /** Current mode value (e.g. "linear", "reflected", "radial", "diamond", "conic", "solid", etc.) */
  mode: T;
  modeOptions: GradientModeOption<T>[];
  onModeChange: (nextMode: T) => void;
  /** Resolved >= 2 stops. */
  stops: CoverGradientStop[];
  selectedStopIdx: number;
  onSelectStopIdx: (idx: number) => void;
  onStopsChange: (nextStops: CoverGradientStop[], recordHistory?: boolean) => void;
  angleDeg: number;
  onAngleChange: (deg: number) => void;
  centerX: number;
  centerY: number;
  onCenterChange: (cx: number, cy: number) => void;
  radiusScale: number;
  onRadiusChange: (r: number) => void;
  /** Quick palette colors so user can pick any palette color for the active stop in 1 click. */
  paletteColors: string[];
  /** Whether the draggable on-canvas "Ball in the Middle" handle is shown. */
  showCanvasBall?: boolean;
  onToggleCanvasBall?: () => void;
  testIdPrefix?: string;
}

function isUniversalGradientMode(m: string): m is UniversalGradientKind {
  return m === "linear" || m === "reflected" || m === "radial" || m === "diamond" || m === "conic";
}

export default function GradientStopEditor<T extends string = string>({
  mode,
  modeOptions,
  onModeChange,
  stops,
  selectedStopIdx,
  onSelectStopIdx,
  onStopsChange,
  angleDeg,
  onAngleChange,
  centerX,
  centerY,
  onCenterChange,
  radiusScale,
  onRadiusChange,
  paletteColors,
  showCanvasBall,
  onToggleCanvasBall,
  testIdPrefix = "grad",
}: GradientStopEditorProps<T>) {
  const barRef = useRef<HTMLDivElement | null>(null);
  const dragStopRef = useRef<{ idx: number; latestStops: CoverGradientStop[]; moved: boolean } | null>(null);
  const stopsRef = useRef(stops);
  useEffect(() => {
    stopsRef.current = stops;
  }, [stops]);

  const onStopChangeRef = useRef(onStopsChange);
  useEffect(() => {
    onStopChangeRef.current = onStopsChange;
  }, [onStopsChange]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = dragStopRef.current;
      const bar = barRef.current;
      if (!drag || !bar) return;
      const rect = bar.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pos = Number(clamp01((e.clientX - rect.left) / rect.width).toFixed(3));
      drag.moved = true;
      const updated = drag.latestStops.map((s, idx) => (idx === drag.idx ? { ...s, pos } : s));
      drag.latestStops = updated;
      onStopChangeRef.current(updated, false);
    };
    const onUp = () => {
      const drag = dragStopRef.current;
      if (!drag) return;
      dragStopRef.current = null;
      if (drag.moved) {
        onStopChangeRef.current(drag.latestStops, true);
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, []);

  const safeIdx = Math.max(0, Math.min(stops.length - 1, selectedStopIdx));
  const activeStop = stops[safeIdx] ?? stops[0] ?? { pos: 0, color: "#fde047", opacity: 1 };
  const isGrad = isUniversalGradientMode(mode) || mode === "conic-burst" || mode === "split-duotone";
  const isReflected = mode === "reflected";
  const showAngle =
    mode === "linear" || mode === "reflected" || mode === "diamond" || mode === "conic" || mode === "conic-burst" || mode === "split-duotone";
  const showFocalAndSpread = isUniversalGradientMode(mode);

  const insertNewColorStop = (targetPos?: number) => {
    const cur = [...stops].sort((a, b) => a.pos - b.pos);
    let insertPos = targetPos;
    if (insertPos === undefined) {
      // Find largest gap between existing stops so clicking "+ Add Color" always places cleanly in between!
      let bestGap = -1;
      let bestMid = 0.5;
      for (let i = 0; i < cur.length - 1; i += 1) {
        const gap = cur[i + 1].pos - cur[i].pos;
        if (gap > bestGap) {
          bestGap = gap;
          bestMid = (cur[i].pos + cur[i + 1].pos) / 2;
        }
      }
      insertPos = Number(bestMid.toFixed(3));
    }
    const sampled = sampleGradientStopAt(cur, insertPos);
    const next = [...cur, sampled].sort((a, b) => a.pos - b.pos);
    const newIdx = next.findIndex((s) => Math.abs(s.pos - sampled.pos) < 0.001 && s.color === sampled.color);
    onStopsChange(next, true);
    onSelectStopIdx(newIdx >= 0 ? newIdx : next.length - 1);
  };

  const updateActiveStop = (patch: Partial<CoverGradientStop>, recordHistory = true) => {
    const next = stops.map((s, idx) => (idx === safeIdx ? { ...s, ...patch } : s));
    onStopsChange(next, recordHistory);
  };

  const removeActiveStop = () => {
    if (stops.length <= 2) return;
    const next = stops.filter((_, idx) => idx !== safeIdx);
    onStopsChange(next, true);
    onSelectStopIdx(Math.max(0, Math.min(safeIdx, next.length - 1)));
  };

  const reverseStops = () => {
    const reversed = stops
      .map((s) => ({ ...s, pos: Number((1 - s.pos).toFixed(3)) }))
      .sort((a, b) => a.pos - b.pos);
    onStopsChange(reversed, true);
    onSelectStopIdx(Math.max(0, stops.length - 1 - safeIdx));
  };

  return (
    <div className="pg-grad-editor" data-testid={`${testIdPrefix}-gradient-editor`}>
      {/* 1. Gradient Type Selector */}
      <div className="d-flex justify-content-between align-items-center mb-1">
        <span className="fw-bold text-dark" style={{ fontSize: "0.72rem" }}>
          Gradient Type
        </span>
        {isGrad && (
          <button
            type="button"
            className="pg-grad-add-lbl-btn"
            onClick={() => insertNewColorStop()}
            title="Click to add a 3rd, 4th, 5th… color stop to this gradient"
            data-testid={`${testIdPrefix}-add-stop-btn`}
          >
            + Add Color ({stops.length})
          </button>
        )}
      </div>

      <select
        aria-label="Gradient style"
        className="form-select form-select-sm mb-2"
        value={mode}
        onChange={(e) => onModeChange(e.target.value as T)}
        data-testid={`${testIdPrefix}-mode-select`}
      >
        {modeOptions.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>

      {isGrad && (
        <>
          {/* 2. Interactive Multi-Stop Gradient Bar (Click bar to add stop, drag balls to position) */}
          <div className="d-flex justify-content-between align-items-center mb-1">
            <button
              type="button"
              className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold text-start"
              style={{ fontSize: "0.68rem", color: "#4338ca" }}
              onClick={() => insertNewColorStop()}
              title="Click here or anywhere on the gradient bar below to add another color"
            >
              Gradient Colors · Click bar to + add
            </button>
            <button
              type="button"
              className="btn btn-light border btn-sm py-0 px-1 fw-semibold"
              style={{ fontSize: "0.64rem", height: 20 }}
              onClick={reverseStops}
              title="Reverse gradient color direction"
              data-testid={`${testIdPrefix}-reverse-btn`}
            >
              ⇄ Flip
            </button>
          </div>

          <div
            ref={barRef}
            className="pg-grad-ramp-wrap"
            title="Click anywhere on this gradient bar to add a new color stop"
            onClick={(e) => {
              if ((e.target as HTMLElement).closest("[data-grad-stop-handle]")) return;
              const rect = e.currentTarget.getBoundingClientRect();
              if (rect.width <= 0) return;
              const clickPos = clamp01((e.clientX - rect.left) / rect.width);
              const actualPos = isReflected ? clamp01(Math.abs(clickPos - 0.5) * 2) : clickPos;
              insertNewColorStop(Number(actualPos.toFixed(3)));
            }}
            data-testid={`${testIdPrefix}-ramp-bar`}
          >
            <div
              className="pg-grad-ramp-fill"
              style={{ backgroundImage: gradientStopsToCssBar(stops, isReflected) }}
            />
            {stops.map((s, idx) => {
              const visualPct = isReflected ? (0.5 + s.pos * 0.5) * 100 : s.pos * 100;
              return (
                <button
                  key={idx}
                  type="button"
                  data-grad-stop-handle
                  data-testid={`${testIdPrefix}-stop-handle-${idx}`}
                  className={`pg-grad-stop-knob ${idx === safeIdx ? "is-active" : ""}`}
                  style={{
                    left: `${visualPct}%`,
                    backgroundColor: hexToRgba(s.color, Math.max(0.18, s.opacity)),
                  }}
                  title={`Color #${idx + 1} (${Math.round(s.pos * 100)}%, ${Math.round(s.opacity * 100)}% opacity) · Drag to slide`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectStopIdx(idx);
                    dragStopRef.current = {
                      idx,
                      latestStops: [...stopsRef.current],
                      moved: false,
                    };
                  }}
                />
              );
            })}
          </div>

          {/* 3. Selected Color Stop Inspector: Color, Palette Click, Transparent Mode & Opacity Slider */}
          <div className="pg-grad-stop-card mt-2">
            <div className="d-flex align-items-center justify-content-between gap-1 mb-1">
              <div className="d-flex align-items-center gap-1">
                <input
                  type="color"
                  aria-label={`Color stop ${safeIdx + 1}`}
                  className="form-control form-control-color form-control-sm pg-ctx-color"
                  value={activeStop.color}
                  onChange={(e) => updateActiveStop({ color: e.target.value })}
                  data-testid={`${testIdPrefix}-stop-color-input`}
                />
                <span className="fw-bold" style={{ fontSize: "0.7rem", color: "#1e293b" }}>
                  Color #{safeIdx + 1} of {stops.length}
                </span>
              </div>

              <div className="d-flex align-items-center gap-1">
                <button
                  type="button"
                  className={`btn btn-sm py-0 px-2 fw-bold ${
                    activeStop.opacity <= 0.02 ? "btn-primary" : "btn-outline-secondary"
                  }`}
                  style={{ fontSize: "0.64rem", height: 22 }}
                  onClick={() =>
                    updateActiveStop({ opacity: activeStop.opacity <= 0.02 ? 1 : 0 })
                  }
                  title="Put this gradient color stop into 100% Transparent fade mode (or restore solid)"
                  data-testid={`${testIdPrefix}-stop-transparent-btn`}
                >
                  {activeStop.opacity <= 0.02 ? "✓ Transparent" : "Transparent"}
                </button>
                {stops.length > 2 && (
                  <button
                    type="button"
                    className="btn btn-outline-danger btn-sm py-0 px-1 fw-bold"
                    style={{ fontSize: "0.65rem", height: 22 }}
                    onClick={removeActiveStop}
                    title="Remove this color stop"
                    data-testid={`${testIdPrefix}-remove-stop-btn`}
                  >
                    ×
                  </button>
                )}
              </div>
            </div>

            {/* Opacity / Transparency Degrade Slider */}
            <div className="mb-1">
              <div className="d-flex justify-content-between" style={{ fontSize: "0.67rem" }}>
                <span>Opacity / Fade</span>
                <strong>
                  {activeStop.opacity <= 0.01
                    ? "0% (Transparent)"
                    : `${Math.round(activeStop.opacity * 100)}%`}
                </strong>
              </div>
              <input
                type="range"
                className="form-range"
                min={0}
                max={1}
                step={0.02}
                value={activeStop.opacity}
                onChange={(e) => updateActiveStop({ opacity: Number(e.target.value) })}
                data-testid={`${testIdPrefix}-stop-opacity-slider`}
              />
            </div>

            {/* Inline Quick Palette Dots for 1-click recoloring of the active stop */}
            <div className="pg-grad-mini-palette" role="group" aria-label="Pick stop color from palette">
              {paletteColors.slice(0, 10).map((hex) => (
                <button
                  key={hex}
                  type="button"
                  className={`pg-grad-mini-swatch ${activeStop.color.toLowerCase() === hex.toLowerCase() ? "active" : ""}`}
                  style={{ background: hex }}
                  title={`Set Color #${safeIdx + 1} to ${hex}`}
                  onClick={() => updateActiveStop({ color: hex })}
                />
              ))}
            </div>
          </div>

          {/* 4. On-Canvas "Ball in the Middle" Position, Angle & Spread Controls */}
          {showFocalAndSpread && (
            <div className="mt-2 pt-2 border-top d-grid gap-1">
              <div className="d-flex justify-content-between align-items-center">
                <span className="fw-semibold" style={{ fontSize: "0.69rem", color: "#334155" }}>
                  {mode === "radial" || mode === "diamond"
                    ? "Center Ball Position"
                    : mode === "reflected"
                      ? "Middle Band Position"
                      : "Gradient Focus & Angle"}
                </span>
                <div className="d-flex gap-1">
                  {onToggleCanvasBall && (
                    <button
                      type="button"
                      className={`btn btn-sm py-0 px-2 fw-bold ${
                        showCanvasBall ? "btn-primary" : "btn-outline-primary"
                      }`}
                      style={{ fontSize: "0.63rem", height: 21 }}
                      onClick={onToggleCanvasBall}
                      title="Show draggable gradient ball directly on the cover so you can move it anywhere"
                      data-testid={`${testIdPrefix}-toggle-canvas-ball`}
                    >
                      {showCanvasBall ? "● Ball On Cover" : "○ Ball On Cover"}
                    </button>
                  )}
                  {(Math.abs(centerX - 0.5) > 0.02 || Math.abs(centerY - 0.5) > 0.02) && (
                    <button
                      type="button"
                      className="btn btn-light border btn-sm py-0 px-1"
                      style={{ fontSize: "0.62rem", height: 21 }}
                      onClick={() => onCenterChange(0.5, 0.5)}
                      title="Snap gradient ball back to exact middle (50%, 50%)"
                    >
                      Center
                    </button>
                  )}
                </div>
              </div>

              {showAngle && (
                <div>
                  <div className="d-flex justify-content-between" style={{ fontSize: "0.68rem" }}>
                    <span>Angle / Direction</span>
                    <strong>{Math.round(angleDeg)}°</strong>
                  </div>
                  <input
                    type="range"
                    className="form-range"
                    min={0}
                    max={360}
                    step={5}
                    value={angleDeg}
                    onChange={(e) => onAngleChange(Number(e.target.value))}
                    data-testid={`${testIdPrefix}-angle-slider`}
                  />
                </div>
              )}

              <div>
                <div className="d-flex justify-content-between" style={{ fontSize: "0.68rem" }}>
                  <span>{mode === "reflected" ? "Middle Band Width" : "Gradient Spread / Size"}</span>
                  <strong>{Math.round(radiusScale * 100)}%</strong>
                </div>
                <input
                  type="range"
                  className="form-range"
                  min={0.2}
                  max={1.8}
                  step={0.05}
                  value={radiusScale}
                  onChange={(e) => onRadiusChange(Number(e.target.value))}
                  data-testid={`${testIdPrefix}-spread-slider`}
                />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
