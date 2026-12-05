"use client";
/** The editable AI theme panels for word search (two columns of words) and crossword (word + clue rows). */
import React from "react";
import { IconBtn, ItemRow, RowState, TextBtn } from "./parts";
import { nextId } from "./api";

export interface DraftItem {
  id: number;
  word: string;
  clue?: string;
  state: RowState;
  draft?: string;
  labelDraft?: string;
  /** Added by hand and not saved yet: Cancel removes it. */
  fresh?: boolean;
}
export interface DraftList {
  id: number;
  title: string;
  items: DraftItem[];
  renaming?: boolean;
  titleDraft?: string;
}

export const toDraft = (title: string, items: { word: string; clue?: string }[]): DraftList => ({ id: nextId(), title, items: items.map((x) => ({ id: nextId(), word: x.word, clue: x.clue, state: "default" })) });

interface Props {
  lists: DraftList[];
  setLists: React.Dispatch<React.SetStateAction<DraftList[]>>;
  kind: "words" | "clues";
  canRegenerate: boolean;
  onRegenerateItem: (list: DraftList, item: DraftItem) => void;
  onRegenerateList: (list: DraftList) => void;
  /** Tidy a typed word; returns "" when it can't be used. */
  tidyWord: (w: string) => string;
}

export default function ThemeLists({ lists, setLists, kind, canRegenerate, onRegenerateItem, onRegenerateList, tidyWord }: Props) {
  const patchList = (id: number, f: (l: DraftList) => DraftList | null) => setLists((prev) => prev.flatMap((l) => (l.id === id ? (f(l) ?? []) : [l])));
  const patchItem = (lid: number, iid: number, f: (x: DraftItem) => DraftItem | null) => patchList(lid, (l) => ({ ...l, items: l.items.flatMap((x) => (x.id === iid ? (f(x) ?? []) : [x])) }));
  const clues = kind === "clues";

  const save = (l: DraftList, x: DraftItem) =>
    patchItem(l.id, x.id, (it) => {
      if (clues) {
        const word = it.fresh ? tidyWord(it.labelDraft ?? "") : it.word;
        const clue = (it.draft ?? "").trim();
        if (!word || !clue) return it.fresh && !word && !clue ? null : it;
        return { ...it, word, clue, state: "default", fresh: false };
      }
      const word = tidyWord(it.draft ?? "");
      if (!word) return it.fresh ? null : { ...it, state: "default" };
      return { ...it, word, state: "default", fresh: false };
    });

  const row = (l: DraftList, x: DraftItem) => (
    <ItemRow
      key={x.id}
      name={clues ? `the clue for ${x.word || "the new word"}` : x.word || "the new word"}
      label={clues ? x.word : undefined}
      value={clues ? (x.clue ?? "") : x.word}
      state={x.state}
      draft={x.draft}
      onDraft={(v) => patchItem(l.id, x.id, (it) => ({ ...it, draft: v }))}
      labelDraft={x.labelDraft}
      onLabelDraft={x.fresh && clues ? (v) => patchItem(l.id, x.id, (it) => ({ ...it, labelDraft: v })) : undefined}
      canRegenerate={canRegenerate}
      onRegenerate={() => onRegenerateItem(l, x)}
      onEdit={() => patchItem(l.id, x.id, (it) => ({ ...it, state: "editing", draft: clues ? it.clue : it.word }))}
      onRemove={() => patchItem(l.id, x.id, () => null)}
      onSave={() => save(l, x)}
      onCancel={() => patchItem(l.id, x.id, (it) => (it.fresh ? null : { ...it, state: "default" }))}
      testId={`ai-item-${x.word || "new"}`}
    />
  );

  return (
    <div className="ai-themes">
      {lists.map((l, n) => {
        const half = Math.ceil(l.items.length / 2);
        const regen = (
          <TextBtn icon="refresh" onClick={() => onRegenerateList(l)} disabled={!canRegenerate || l.items.some((x) => x.state === "regenerating")}>
            Regenerate theme
          </TextBtn>
        );
        return (
          <section className="ai-theme" key={l.id} aria-label={l.title} data-testid="ai-theme-panel">
            <div className="ai-theme-head">
              {l.renaming ? (
                <input
                  className="ai-row-input ai-theme-input"
                  value={l.titleDraft ?? ""}
                  maxLength={60}
                  autoFocus
                  aria-label="Theme name"
                  onChange={(e) => patchList(l.id, (x) => ({ ...x, titleDraft: e.target.value }))}
                  onBlur={() => patchList(l.id, (x) => ({ ...x, renaming: false, title: (x.titleDraft ?? "").trim() || x.title }))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      e.stopPropagation();
                      (e.target as HTMLInputElement).blur();
                    }
                    if (e.key === "Escape") patchList(l.id, (x) => ({ ...x, renaming: false }));
                  }}
                />
              ) : (
                <h4 className="ai-theme-title">{l.title}</h4>
              )}
              <span className="ai-theme-chip">Theme {n + 1}</span>
              <span className="ai-desktop-only">{regen}</span>
              <IconBtn kind="edit" label={`Rename ${l.title}`} onClick={() => patchList(l.id, (x) => ({ ...x, renaming: true, titleDraft: x.title }))} />
              <IconBtn kind="remove" label={`Remove ${l.title}`} onClick={() => patchList(l.id, () => null)} />
            </div>
            {clues ? (
              <div className="ai-words ai-words-one">{l.items.map((x) => row(l, x))}</div>
            ) : (
              <div className="ai-words">
                <div className="ai-words-col">{l.items.slice(0, half).map((x) => row(l, x))}</div>
                <div className="ai-words-col">{l.items.slice(half).map((x) => row(l, x))}</div>
              </div>
            )}
            <div className="ai-theme-foot">
              <TextBtn icon="plus" onClick={() => patchList(l.id, (x) => ({ ...x, items: [...x.items, { id: nextId(), word: "", clue: "", state: "editing", draft: "", labelDraft: "", fresh: true }] }))}>
                {clues ? "Add a word and clue" : "Add a word"}
              </TextBtn>
              <span className="ai-mobile-only">{regen}</span>
            </div>
          </section>
        );
      })}
    </div>
  );
}
