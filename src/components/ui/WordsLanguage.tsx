"use client";
import React, { useSyncExternalStore } from "react";
import { DEFAULT_WORDS_LANG, WORDS_LANGS, WORDS_LANG_LABEL, parseWordsLang, type WordsLang } from "@/lib/wordsLang";

/**
 * Book language (English or Spanish) for one tool: everything printed in the book follows it.
 * The app UI stays in English. There is no saved project file in this app, so the choice is kept
 * per tool in the browser (localStorage) and shared live by every control on the page: the guided
 * "Book language" step and the "Book language: English | Spanish" toggles always agree.
 * English until someone picks Spanish.
 */
export type WordsTool = "word-search" | "crossword" | "sudoku";

const NEW_KEY = (tool: WordsTool) => `puzzle-generator.book-language.v1.${tool}`;
const OLD_KEY = (tool: WordsTool) => `puzzle-generator.words-language.v1.${tool}`;
const listeners = new Set<() => void>();
const memory: Partial<Record<WordsTool, WordsLang | null>> = {};

function read(tool: WordsTool): WordsLang | null {
  if (tool in memory) return memory[tool] ?? null;
  let v: WordsLang | null = null;
  try {
    if (typeof window !== "undefined") {
      const raw = window.localStorage.getItem(NEW_KEY(tool)) ?? (tool === "sudoku" ? null : window.localStorage.getItem(OLD_KEY(tool)));
      if (raw === "en" || raw === "es") {
        v = raw;
        if (!window.localStorage.getItem(NEW_KEY(tool))) window.localStorage.setItem(NEW_KEY(tool), raw);
      }
    }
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
    window.localStorage.setItem(NEW_KEY(tool), memory[tool]!);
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
    if (e.key?.startsWith("puzzle-generator.book-language.v1.") || e.key?.startsWith("puzzle-generator.words-language.v1.")) resetWordsLanguageCache();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
};

export function useWordsLanguage(tool: string): { lang: WordsLang; explicit: boolean; setLang: (l: WordsLang) => void } {
  const supported = tool === "word-search" || tool === "crossword" || tool === "sudoku";
  const stored = useSyncExternalStore(
    subscribe,
    () => (supported ? read(tool) : null),
    () => null,
  );
  return {
    lang: stored ?? DEFAULT_WORDS_LANG,
    explicit: stored !== null,
    setLang: (l) => {
      if (supported) setWordsLanguage(tool, l);
    },
  };
}

/** "Book language  [English | Spanish]": the segmented control for the language of the printed book. */
export function WordsLanguageToggle({ tool, className = "" }: { tool: WordsTool; className?: string }) {
  const { lang, setLang } = useWordsLanguage(tool);
  return (
    <div className={`pg-words-lang ${className}`} data-testid="words-language-toggle">
      <span className="pg-words-lang-label" id={`words-lang-${tool}`}>
        Book language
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
