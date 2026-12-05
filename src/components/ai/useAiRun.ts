"use client";
import { useCallback, useRef, useState } from "react";
import { AiFail, asFail } from "./api";

export type Phase = "prompt" | "generating" | "error" | "usedup" | "preview";

export interface RunCtx {
  signal: AbortSignal;
  /** Which generating step is working now (0-based). */
  step: (i: number) => void;
  /** The run id to send (undefined = start a new run, 1 credit when it works). */
  runId?: string;
  /** Call with the runId from the first answer: the credit is used from then on. */
  started: (runId?: string) => void;
}

/**
 * One Create-with-AI run: prompt → generating → preview, or the gentle error / used-up states.
 * "Try again" after a failure reuses the run when its credit was already used, so it stays free.
 */
export function useAiRun() {
  const [phase, setPhase] = useState<Phase>("prompt");
  const [genStep, setGenStep] = useState(0);
  const [charged, setCharged] = useState(false);
  const ctrl = useRef<AbortController | null>(null);
  const runRef = useRef<string | undefined>(undefined);

  const start = useCallback(async <R,>(job: (ctx: RunCtx) => Promise<R>, done: (r: R) => void, opts: { fresh?: boolean; from?: Phase } = {}) => {
    if (opts.fresh) {
      runRef.current = undefined;
      setCharged(false);
    }
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    const back = opts.from ?? "prompt";
    setGenStep(0);
    setPhase("generating");
    try {
      const r = await job({
        signal: c.signal,
        step: (i) => !c.signal.aborted && setGenStep(i),
        runId: runRef.current,
        started: (id) => {
          if (id) runRef.current = id;
          setCharged(true);
        },
      });
      if (c.signal.aborted) return;
      done(r);
      setPhase("preview");
    } catch (e) {
      if (c.signal.aborted) return;
      const f = asFail(e);
      setPhase(f.kind === "credits" ? "usedup" : f.kind === "cancelled" ? back : "error");
    } finally {
      if (ctrl.current === c) ctrl.current = null;
    }
  }, []);

  const cancel = useCallback((to: Phase = "prompt") => {
    ctrl.current?.abort();
    ctrl.current = null;
    setPhase(to);
  }, []);

  return { phase, setPhase, genStep, charged, start, cancel, runId: () => runRef.current };
}

/** Run one free single-item regenerate. Resolves "ok", "limit" (free regenerates used) or "failed". */
export async function single<R>(job: () => Promise<R>, apply: (r: R) => boolean): Promise<"ok" | "limit" | "failed"> {
  try {
    const r = await job();
    return apply(r) ? "ok" : "failed";
  } catch (e) {
    const f = e instanceof AiFail ? e : asFail(e);
    return f.kind === "regenerates" ? "limit" : "failed";
  }
}
