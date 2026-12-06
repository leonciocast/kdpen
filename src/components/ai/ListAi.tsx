"use client";
/**
 * Create with AI for word search and crossword: the guided 3-step prompt (Figma 417-10447) →
 * generating → check your AI lists (385:4910 / 387:5932) → the tool's own "Check your list" → the normal steps.
 */
import React, { useState } from "react";
import type { FlowCtl, Question } from "@/components/ui/Flow";
import { AiFail, aiPost, aiPostRetry, asFail, batches, useAiUsage } from "./api";
import { AiLayout, CreditsMeter, ErrorState, Generating, NumberStepper, PreviewToolbar, ReviewNote, SideNote, UsedUpState } from "./parts";
import { GuidedPrompt, GuidedState, OptionPill, initialGuided, themeChosen } from "./Guided";
import { saveBookText } from "./bookText";
import ThemeLists, { DraftItem, DraftList, toDraft } from "./ThemeLists";
import { single, useAiRun } from "./useAiRun";
import { plural } from "@/lib/plural";
import { useWordsLanguage } from "@/components/ui/WordsLanguage";
import { displayWord, foldAccents, type WordsLang } from "@/lib/wordsLang";
import { gridForm } from "@/lib/wordsearch/engine";

const LEVELS = [
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard" },
] as const;
export type Level = (typeof LEVELS)[number]["value"];

export type ListTool = "word-search" | "crossword";
const COPY = {
  "word-search": {
    name: "Word search",
    wordsLabel: "Word list for each puzzle",
    wordsHelp: "One list per puzzle, in your book language",
    unitOne: "puzzle",
    levelLabel: "Difficulty",
    countLabel: "Number of puzzles",
    countUnit: "puzzles",
    countHelp: "Booktol suggests one word list per puzzle.",
    genTitle: "Creating your word lists…",
    steps: ["Reading your theme", "Choosing words for each puzzle", "Checking the words fit a grid"],
    checkTitle: "Check your AI word lists",
    checkLead: "Edit, remove or regenerate any theme or word, one at a time. Only what you keep goes into your book.",
    toolbar: "Your AI word lists",
    unit: "word",
    goes: (n: number) => `${plural(n, "word")} will go to your list`,
    next: "Your kept words go to Check your list. Then you continue with Puzzle settings as usual.",
    defaultLevel: "medium" as Level,
  },
  crossword: {
    name: "Crossword",
    wordsLabel: "Words and clues for each puzzle",
    wordsHelp: "A clue for every word, in your book language",
    unitOne: "crossword",
    levelLabel: "Clue difficulty",
    countLabel: "Number of crosswords",
    countUnit: "crosswords",
    countHelp: "Booktol suggests enough words and clues for each crossword.",
    genTitle: "Writing your words and clues…",
    steps: ["Reading your theme", "Choosing words for each crossword", "Writing a clue for each word"],
    checkTitle: "Check your AI words and clues",
    checkLead: "Edit, remove or regenerate any word or clue, one at a time. Only what you keep goes into your book.",
    toolbar: "Your AI words and clues",
    unit: "clue",
    goes: (n: number) => `${n.toLocaleString()} ${n === 1 ? "word and clue" : "words and clues"} will go to your list`,
    next: "Your kept words and clues go to Check your list. Then you continue with Build & review as usual.",
    defaultLevel: "easy" as Level,
  },
};

interface Opts {
  tool: ListTool;
  flow: FlowCtl;
  /** Words per puzzle from the puzzle settings. */
  wordsPerPuzzle: number;
  /** Longest word that fits (fixed grid size, or 15). */
  maxLetters: number;
  /** Kept words (and clues) → the tool's list. Returns how many were added. */
  keep: (themes: { name: string; items: { word: string; clue?: string }[] }[]) => number;
  /** The puzzle maker's difficulty (one source of truth): prefills step 3 and changes with it. */
  level?: Level;
  /** Difficulty picked here; the tool can use it for Step 2. */
  onLevel?: (l: Level) => void;
}

interface WordsAnswer {
  puzzles: { title: string; words?: string[]; entries?: { answer: string; clue: string }[] }[];
  runId?: string;
}

/**
 * A word or phrase that fits the grid, upper-cased; "" when it can't be used.
 * Spanish keeps its accents for the list (CORAZÓN); English folds them (CAFÉ → CAFE). The length is the grid form's.
 */
export function tidyWsWord(raw: string, maxLetters = 15, lang: WordsLang = "en"): string {
  const w = displayWord(raw, lang);
  if (!w) return "";
  const letters = gridForm(w);
  return letters.length >= 2 && letters.length <= maxLetters ? w : "";
}

export function useListAi({ tool, flow, wordsPerPuzzle, maxLetters, keep, level: makerLevel, onLevel }: Opts): { prompt: Question; check: Question } {
  const t = COPY[tool];
  const cw = tool === "crossword";
  const { usage } = useAiUsage();
  const run = useAiRun();
  const words_ = useWordsLanguage(tool);
  const lang = words_.lang;
  const [g, setG] = useState<GuidedState>(() => initialGuided("kids"));
  const set = (p: Partial<GuidedState>) => setG((x) => ({ ...x, ...p }));
  const theme = g.theme;
  const audience = g.audience;
  const extra = { tone: g.tone };
  const [ownLevel, setOwnLevel] = useState<Level>(t.defaultLevel);
  const level = makerLevel ?? ownLevel;
  const setLevel = (l: Level) => {
    setOwnLevel(l);
    onLevel?.(l);
  };
  const [count, setCount] = useState(10);
  const [want, setWant] = useState({ themes: true, title: false, intro: false });
  const [plan, setPlan] = useState<{ title: string; intro: string } | null>(null);
  const [lists, setLists] = useState<DraftList[]>([]);
  const [regenLimit, setRegenLimit] = useState(false);
  const per = cw ? Math.max(10, Math.min(30, wordsPerPuzzle)) : Math.max(8, Math.min(30, wordsPerPuzzle));
  const letters = Math.max(5, Math.min(15, maxLetters));
  const canRegen = !regenLimit && (usage?.singleRegeneratesLeft ?? 1) > 0;
  const kept = (x: DraftItem) => !!x.word && !x.fresh;
  const words = lists.reduce((n, l) => n + l.items.filter(kept).length, 0);
  const tidy = (w: string) => tidyWsWord(w, letters, lang);
  const path = cw ? "/api/ai/crossword/words" : "/api/ai/word-search/words";
  const per1 = cw ? 10 : 8;

  const body = (more: object) => (cw ? { theme: theme.trim(), audience, ...extra, wordsPerPuzzle: per, level, bookLanguage: lang, wordsLanguage: lang, ...more } : { theme: theme.trim(), audience, ...extra, wordsPerPuzzle: per, maxLetters: letters, level, bookLanguage: lang, wordsLanguage: lang, ...more });
  /** One answer → tidy, de-duplicated items. */
  const itemsOf = (p?: WordsAnswer["puzzles"][number]) => {
    const seen = new Set<string>();
    const out: { word: string; clue?: string }[] = [];
    for (const e of cw ? (p?.entries ?? []) : (p?.words ?? []).map((w) => ({ answer: w, clue: undefined as string | undefined }))) {
      const word = tidy(e.answer);
      const key = foldAccents(word); // CAFÉ and CAFE are one grid word
      if (!word || seen.has(key) || (cw && !e.clue?.trim())) continue;
      seen.add(key);
      out.push(cw ? { word, clue: e.clue!.trim() } : { word });
    }
    return out;
  };

  const generate = (fresh: boolean) => {
    flow.setSub("ai");
    return run.start(
      async ({ signal, step, runId, started }) => {
        step(0);
        let id = runId;
        let titles: string[];
        const plan = await aiPostRetry<{ puzzleTitles: string[]; title?: string; intro?: string }>("/api/ai/plan", { tool, theme: theme.trim(), audience, ...extra, puzzleCount: count, bookLanguage: lang, runId: id }, signal);
        id = plan.runId ?? id;
        started(id);
        titles = plan.puzzleTitles.slice(0, count);
        setPlan({ title: plan.title ?? "", intro: plan.intro ?? "" });
        step(1);
        // Crossword answers come back with their checked clues: show the clue step while it works.
        const clueStep = cw ? setTimeout(() => step(2), 4000) : undefined;
        const out: DraftList[] = [];
        let failed: AiFail | null = null;
        try {
          for (const b of batches(titles, cw ? 5 : 20)) {
            // Asked again quietly; a batch that still fails is left out when other batches worked (a shorter book beats an error).
            let r: WordsAnswer;
            try {
              r = await aiPostRetry<WordsAnswer>(path, body({ titles: b, runId: id }), signal);
            } catch (e) {
              const f = asFail(e);
              if (f.kind !== "error") throw f;
              failed = f;
              continue;
            }
            // "A theme for each puzzle" off: the lists still follow the titles, but are named by the book theme.
            for (const p of r.puzzles) out.push(toDraft(want.themes ? p.title : `${theme.trim()} ${out.length + 1}`.slice(0, 60), itemsOf(p)));
          }
        } finally {
          clearTimeout(clueStep);
        }
        step(2);
        titles = [];
        const ok = out.filter((l) => l.items.length);
        if (!ok.length) throw failed ?? new AiFail("error");
        return ok;
      },
      (r) => {
        setLists(r);
        setRegenLimit(false);
        flow.setSub("ai-check");
      },
      { fresh },
    );
  };

  const patchItem = (lid: number, iid: number, f: (x: DraftItem) => DraftItem) => setLists((prev) => prev.map((l) => (l.id === lid ? { ...l, items: l.items.map((x) => (x.id === iid ? f(x) : x)) } : l)));

  const regenItem = async (l: DraftList, x: DraftItem) => {
    patchItem(l.id, x.id, (it) => ({ ...it, state: "regenerating" }));
    let next: { word: string; clue?: string } | undefined;
    const res = await single(
      () => aiPost<WordsAnswer>(path, body({ titles: [l.title], wordsPerPuzzle: per1, regenerate: true })),
      (r) => {
        const have = new Set(lists.find((y) => y.id === l.id)?.items.map((y) => y.word));
        next = itemsOf(r.puzzles[0]).find((w) => !have.has(w.word));
        return !!next;
      },
    );
    if (res === "limit") setRegenLimit(true);
    patchItem(l.id, x.id, (it) => (res === "ok" && next ? { ...it, word: next.word, clue: next.clue, state: "default" } : res === "limit" ? { ...it, state: "default" } : { ...it, state: "failed" }));
  };

  const regenList = async (l: DraftList) => {
    setLists((prev) => prev.map((y) => (y.id === l.id ? { ...y, items: y.items.map((x) => ({ ...x, state: "regenerating" })) } : y)));
    let fresh: DraftList | null = null;
    const res = await single(
      () => aiPost<WordsAnswer>(path, body({ titles: [l.title], regenerate: true })),
      (r) => {
        const items = itemsOf(r.puzzles[0]);
        if (!items.length) return false;
        fresh = toDraft(l.title, items);
        return true;
      },
    );
    if (res === "limit") setRegenLimit(true);
    setLists((prev) => prev.map((y) => (y.id !== l.id ? y : fresh ? { ...fresh, id: y.id, title: y.title } : { ...y, items: y.items.map((x) => ({ ...x, state: "default" })) })));
  };

  const other = () => {
    run.setPhase("prompt");
    flow.setSub("how");
  };
  const hasText = (want.title || want.intro) && !!plan;
  const side = (
    <>
      <CreditsMeter usage={usage} />
      <ReviewNote />
    </>
  );
  const ph = run.phase;

  const prompt: Question =
    ph === "generating"
      ? { key: "ai", meta: "Step 1 · Create with AI", title: t.genTitle, wide: true, hideBack: true, hideNext: true, hint: "Your theme and settings are saved", body: <Generating steps={t.steps} current={run.genStep} onCancel={() => {
              run.cancel(lists.length ? "preview" : "prompt");
              if (lists.length) flow.setSub("ai-check");
            }} /> }
      : ph === "error"
        ? { key: "ai", meta: "Create with AI", title: "", wide: true, hideFooter: true, body: <ErrorState charged={run.charged} onRetry={() => generate(!run.charged)} onOther={other} otherLabel="Add words another way" /> }
        : ph === "usedup"
          ? { key: "ai", meta: "Create with AI", title: "", wide: true, hideFooter: true, body: <UsedUpState usage={usage} onOther={other} otherLabel="Add words another way" text="Nice work! You can keep making your book by pasting, typing or uploading your own words." /> }
          : {
              key: "ai",
              meta: "Step 1 · Create with AI",
              wide: true,
              title: "",
              hideFooter: true,
              hideNext: true,
              enter: false,
              body: (
                <GuidedPrompt
                  tool={tool}
                  name={t.name}
                  g={g}
                  set={set}
                  usage={usage}
                  canCreate={themeChosen(g)}
                  onCreate={() => void generate(true)}
                  onBackOut={() => flow.setSub("how")}
                  wordsLang={{ value: lang, explicit: words_.explicit, set: words_.setLang }}
                  writes={[
                    { key: "words", label: t.wordsLabel, description: t.wordsHelp, checked: true, locked: true, onChange: () => undefined },
                    { key: "themes", label: "A theme for each puzzle", description: "A short title at the top of each page", checked: want.themes, onChange: (v) => setWant((w) => ({ ...w, themes: v })) },
                    { key: "title", label: "Book title", description: "A title idea you can edit", checked: want.title, onChange: (v) => setWant((w) => ({ ...w, title: v })) },
                    { key: "intro", label: "Intro (welcome note)", description: "A short note for the first page", checked: want.intro, onChange: (v) => setWant((w) => ({ ...w, intro: v })) },
                  ]}
                  mixSummary={`${LEVELS.find((l) => l.value === level)?.label ?? level} · ${plural(count, t.unitOne)}`}
                  mix={
                    <>
                      <div className="ai-g-mix-controls">
                        <div className="ai-g-mix-col">
                          <p className="ai-g-mix-label" id="ai-level-label">
                            {t.levelLabel}
                          </p>
                          <div className="ai-g-pills" role="group" aria-labelledby="ai-level-label">
                            {LEVELS.map((l) => (
                              <OptionPill key={l.value} label={l.label} selected={level === l.value} onClick={() => setLevel(l.value)} testId={`ai-level-${l.value}`} />
                            ))}
                          </div>
                        </div>
                        <div className="ai-g-mix-col">
                          <label className="ai-g-mix-label" htmlFor="ai-count">
                            {t.countLabel}
                          </label>
                          <NumberStepper id="ai-count" label={t.countUnit} value={count} min={1} max={200} onChange={setCount} />
                        </div>
                      </div>
                      <p className="ai-g-help">{t.countHelp}</p>
                    </>
                  }
                />
              ),
            };

  const check: Question = {
    key: "ai-check",
    meta: "Step 1 · Create with AI",
    wide: true,
    stackFooter: true,
    title: t.checkTitle,
    lead: t.checkLead,
    canNext: words > 0,
    blockedHint: "Keep at least one word",
    hint: t.goes(words),
    nextLabel: "Continue",
    nextIcon: <></>,
    nextTestId: "ai-continue",
    onNext: () => {
      if (hasText) saveBookText(tool, { title: want.title ? plan!.title : undefined, intro: want.intro ? plan!.intro : undefined });
      keep(lists.map((l) => ({ name: l.title, items: l.items.filter(kept).map((x) => (cw ? { word: x.word, clue: x.clue ?? "" } : { word: x.word })) })).filter((x) => x.items.length));
      return "list";
    },
    body: (
      <AiLayout
        gap="preview"
        side={
          <>
            <CreditsMeter usage={usage} />
            <ReviewNote className="ai-desktop-only" />
            <SideNote title="What happens next">{t.next}</SideNote>
            {hasText && <SideNote title="Your title and intro">{`Booktol also wrote your ${want.title && want.intro ? "book title and intro" : want.title ? "book title" : "intro"}. ${want.title && want.intro ? "They go" : "It goes"} to Export, where you can edit ${want.title && want.intro ? "them" : "it"}.`}</SideNote>}
          </>
        }
      >
        <PreviewToolbar title={t.toolbar} count={`${plural(lists.length, "theme")} · ${plural(words, t.unit)}`} regenLimit={!canRegen} canRegenerateAll={(usage?.creditsLeft ?? 1) > 0} onRegenerateAll={() => void generate(true)} />
        <ReviewNote className="ai-mobile-only" />
        <ThemeLists lists={lists} setLists={setLists} kind={cw ? "clues" : "words"} canRegenerate={canRegen} onRegenerateItem={regenItem} onRegenerateList={regenList} tidyWord={tidy} />
      </AiLayout>
    ),
  };
  return { prompt, check };
}
