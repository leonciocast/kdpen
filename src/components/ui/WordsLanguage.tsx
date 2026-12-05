"use client";
import React, { useSyncExternalStore } from "react";
import { DEFAULT_WORDS_LANG, WORDS_LANGS, WORDS_LANG_LABEL, parseWordsLang, type WordsLang } from "@/lib/wordsLang";

/**
 * Words language (English or Spanish) for one tool: the language of the puzzle words and grid answers only.
 * There is no saved project file in this app, so the choice is kept per tool in the browser (localStorage) and shared
 * live by every control on the page: the guided "Words language" step and the "Words: English | Spanish" toggles
 * always agree. English until someone picks Spanish.
 */
export type WordsTool = "word-search" | "crossword";

const key = (tool: WordsTool) => `puzzle-generator.words-language.v1.${tool}`;
const listeners = new Set<() => void>();
const memory: Partial<Record<WordsTool, WordsLang | null>> = {};

function read(tool: WordsTool): WordsLang | null {
  if (tool in memory) return memory[tool] ?? null;
  let v: WordsLang | null = null;
  try {
    const raw = typeof window !== "undefined" ? window.localStorage.getItem(key(tool)) : null;
    if (raw === "en" || raw === "es") v = raw;
  } catch {
    /* private mode: keep it in memory only */
  }
  memory[tool] = v;
  return v;
}

/** The current choice for a tool (outside React). */
export function getWordsLanguage(tool: WordsTool): { lang: WordsLang; explicit: boolean } {
  const v = read(tool);
  return { lang: v ?? DEFAULT_WORDS_LANG, explicit: v !== null };
}

/** Listen for changes made anywhere on the page. Returns the unsubscribe. */
export function onWordsLanguage(cb: () => void): () => void {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}

export function setWordsLanguage(tool: WordsTool, lang: WordsLang): void {
  memory[tool] = parseWordsLang(lang);
  try {
    window.localStorage.setItem(key(tool), memory[tool]!);
  } catch {
    /* private mode */
  }
  listeners.forEach((l) => l());
}

/** Test helper: forget the in-memory copy so the next read goes to localStorage again. */
export function resetWordsLanguageCache(): void {
  for (const k of Object.keys(memory)) delete memory[k as WordsTool];
  listeners.forEach((l) => l());
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key?.startsWith("puzzle-generator.words-language.v1.")) resetWordsLanguageCache();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
};

export function useWordsLanguage(tool: WordsTool): { lang: WordsLang; explicit: boolean; setLang: (l: WordsLang) => void } {
  const stored = useSyncExternalStore(
    subscribe,
    () => read(tool),
    () => null
  );
  return { lang: stored ?? DEFAULT_WORDS_LANG, explicit: stored !== null, setLang: (l) => setWordsLanguage(tool, l) };
}

/** "Words  [English | Spanish]": the segmented control for the language of the puzzle words. */
export function WordsLanguageToggle({ tool, className = "" }: { tool: WordsTool; className?: string }) {
  const { lang, setLang } = useWordsLanguage(tool);
  return (
    <div className={`pg-words-lang ${className}`} data-testid="words-language-toggle">
      <span className="pg-words-lang-label" id={`words-lang-${tool}`}>
        Words
      </span>
      <div className="pg-words-lang-segs" role="radiogroup" aria-labelledby={`words-lang-${tool}`}>
        {WORDS_LANGS.map((l) => (
          <button key={l} type="button" role="radio" aria-checked={lang === l} className={lang === l ? "on" : ""} onClick={() => setLang(l)} data-testid={`words-lang-${l}`}>
            {WORDS_LANG_LABEL[l]}
          </button>
        ))}
      </div>
    </div>
  );
}
