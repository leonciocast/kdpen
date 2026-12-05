"use client";
/**
 * Browser side of Create with AI (word search, crossword, sudoku). Calm, fixed copy only: whatever the
 * server says, the member never sees a raw error. No secrets here, and no dollar amounts anywhere.
 */
import { useCallback, useEffect, useState } from "react";

export interface AiCredits {
  creditsLeft: number;
  monthlyCredits: number;
  /** ISO date the credits refresh (the 1st of next month). */
  resetDate: string;
  singleRegeneratesLeft: number;
}
export interface AiUsage extends AiCredits {
  /** False while Create with AI is switched off on the server (BEDROCK_DISABLED=1). */
  enabled: boolean;
  pictures: boolean;
}

export type AiFailKind = "credits" | "regenerates" | "off" | "cancelled" | "error";
export class AiFail extends Error {
  constructor(public kind: AiFailKind) {
    super(kind);
  }
}

/** Server code → what the screen shows. Every other answer is the gentle error state. */
export function failKindOf(status: number, code?: string): AiFailKind {
  if (code === "limit-credits" || code === "limit-month") return "credits";
  if (code === "limit-regenerates") return "regenerates";
  if (code === "not-configured") return "off";
  void status;
  return "error";
}

const OFF: AiUsage = { enabled: false, pictures: false, creditsLeft: 0, monthlyCredits: 40, resetDate: "", singleRegeneratesLeft: 0 };

let cached: AiUsage | null = null;
let inflight: Promise<AiUsage> | null = null;
const listeners = new Set<(u: AiUsage) => void>();
const publish = (u: AiUsage) => {
  cached = u;
  listeners.forEach((f) => f(u));
};

export async function fetchUsage(): Promise<AiUsage> {
  try {
    const r = await fetch("/api/ai/usage", { cache: "no-store" });
    if (!r.ok) return OFF;
    const j = (await r.json()) as Partial<AiUsage>;
    if (typeof j.creditsLeft !== "number") return OFF;
    return { ...OFF, ...j, enabled: j.enabled === true } as AiUsage;
  } catch {
    return OFF;
  }
}

/** The member's credits, shared by every AI screen on the page. Stays "off" until the server says otherwise. */
export function useAiUsage(): { usage: AiUsage | null; refresh: () => void } {
  const [usage, setUsage] = useState<AiUsage | null>(cached);
  const refresh = useCallback(() => {
    inflight = fetchUsage().then((u) => {
      publish(u);
      inflight = null;
      return u;
    });
  }, []);
  useEffect(() => {
    listeners.add(setUsage);
    if (!cached && !inflight) refresh();
    return () => {
      listeners.delete(setUsage);
    };
  }, [refresh]);
  return { usage, refresh };
}

/** Every AI answer carries the member's credits; keep the meter in step without another request. */
export function applyCredits(c?: Partial<AiCredits>) {
  if (!c || typeof c.creditsLeft !== "number") return;
  publish({ ...(cached ?? { ...OFF, enabled: true }), ...c } as AiUsage);
}

/** POST to an AI route. Resolves with the JSON answer, or throws AiFail (never the server's words). */
export async function aiPost<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T & { runId?: string }> {
  let r: Response;
  try {
    r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  } catch (e) {
    throw new AiFail(signal?.aborted || (e as Error)?.name === "AbortError" ? "cancelled" : "error");
  }
  let j: (T & { runId?: string; credits?: AiCredits; code?: string }) | null = null;
  try {
    j = await r.json();
  } catch {
    /* not JSON (a proxy page): treated as an error below */
  }
  if (j && typeof j === "object" && "credits" in j) applyCredits(j.credits);
  if (!r.ok || !j) {
    const kind = failKindOf(r.status, j?.code);
    // The server turned AI off (or AWS refused it): hide the entry until the next page load.
    if (kind === "off" || j?.code === "ai-config") publish({ ...(cached ?? OFF), enabled: false } as AiUsage);
    if (kind === "credits") applyCredits({ creditsLeft: 0 });
    if (kind === "regenerates") applyCredits({ singleRegeneratesLeft: 0 });
    throw new AiFail(kind);
  }
  return j;
}

export const asFail = (e: unknown): AiFail => (e instanceof AiFail ? e : new AiFail((e as Error)?.name === "AbortError" ? "cancelled" : "error"));

/** Split a list into batches of n. */
export const batches = <T,>(list: T[], n: number): T[][] => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

let uid = 1;
export const nextId = () => uid++;

export const THEME_CHIPS = ["Ocean animals", "Farm animals", "Space", "Dinosaurs", "Sports", "Food", "Travel", "Holidays"];
export const AUDIENCES = [
  { value: "kids", label: "Kids 6–9" },
  { value: "teens", label: "Teens" },
  { value: "adults", label: "Adults" },
  { value: "seniors", label: "Seniors" },
] as const;
export type Audience = (typeof AUDIENCES)[number]["value"];
export const PRICING_URL = "https://booktol.com/frontend-pages/pricing";
