"use client";
/**
 * Sudoku · Create with AI: an optional side path from Step 1, asked with the guided 4-step prompt
 * (book language, theme, reader, write). Booktol writes the book title, a theme line and the intro
 * (welcome note); the puzzles still come from the mix. Continue goes on to Step 1's "How many puzzles of each level?".
 */
import React, { useState } from "react";
import type { FlowCtl, Question } from "@/components/ui/Flow";
import { aiPost, useAiUsage } from "./api";
import { AiLayout, CreditsMeter, ErrorState, Generating, ItemRow, PreviewToolbar, ReviewNote, RowState, SideNote, SummaryRow, UsedUpState } from "./parts";
import { GuidedPrompt, GuidedState, initialGuided, themeChosen } from "./Guided";
import { single, useAiRun } from "./useAiRun";
import { saveBookText } from "./bookText";
import { useWordsLanguage } from "@/components/ui/WordsLanguage";

type Field = "title" | "subtitle" | "intro";
const FIELDS: { key: Field; label: string; check: string }[] = [
  { key: "title", label: "Title", check: "Book title" },
  { key: "subtitle", label: "Theme", check: "Theme line" },
  { key: "intro", label: "Intro", check: "Intro (welcome note)" },
];
const STEPS = ["Reading your theme", "Writing a book title", "Writing your intro"];
const META = "Optional · Create with AI";

interface Answer {
  title: string;
  subtitle: string;
  intro: string;
  runId?: string;
}
interface Item {
  value: string;
  state: RowState;
  draft?: string;
  removed?: boolean;
}

export function useSudokuAi({ flow, mixLabel, puzzleCount, difficulty }: { flow: FlowCtl; mixLabel: string; puzzleCount: number; difficulty: "easy" | "medium" | "hard" | "mixed" }) {
  const { usage } = useAiUsage();
  const run = useAiRun();
  const words_ = useWordsLanguage("sudoku");
  const lang = words_.lang;
  const [g, setG] = useState<GuidedState>(() => initialGuided("adults"));
  const set = (p: Partial<GuidedState>) => setG((x) => ({ ...x, ...p }));
  const { theme, audience, tone } = g;
  const [want, setWant] = useState<Record<Field, boolean>>({ title: true, subtitle: true, intro: true });
  const [items, setItems] = useState<Partial<Record<Field, Item>>>({});
  const [regenLimit, setRegenLimit] = useState(false);
  const canRegen = !regenLimit && (usage?.singleRegeneratesLeft ?? 1) > 0;
  const body = (extra: object) => ({ theme: theme.trim(), audience, tone, ...(g.reader.trim() ? { reader: g.reader.trim() } : {}), puzzleCount: Math.max(1, puzzleCount), difficulty, bookLanguage: lang, ...extra });
  const patch = (k: Field, f: (x: Item) => Item | null) => setItems((prev) => ({ ...prev, [k]: prev[k] ? (f(prev[k]!) ?? undefined) : undefined }));
  const shown = FIELDS.filter((f) => want[f.key] && items[f.key]);

  const generate = (fresh: boolean) => {
    flow.setSub("ai");
    return run.start(
      async ({ signal, step, runId, started }) => {
        step(0);
        const t1 = setTimeout(() => step(1), 1500);
        const t2 = setTimeout(() => step(2), 4500);
        try {
          const r = await aiPost<Answer>("/api/ai/sudoku/front-matter", body({ runId }), signal);
          started(r.runId ?? runId);
          return r;
        } finally {
          clearTimeout(t1);
          clearTimeout(t2);
        }
      },
      (r) => {
        const next: Partial<Record<Field, Item>> = {};
        for (const f of FIELDS) if (want[f.key] && r[f.key]?.trim()) next[f.key] = { value: r[f.key].trim(), state: "default" };
        setItems(next);
        setRegenLimit(false);
        flow.setSub("ai-check");
      },
      { fresh },
    );
  };

  const regen = async (k: Field) => {
    patch(k, (x) => ({ ...x, state: "regenerating" }));
    let v = "";
    const res = await single(
      () => aiPost<Answer>("/api/ai/sudoku/front-matter", body({ regenerate: true })),
      (r) => {
        v = r[k]?.trim() ?? "";
        return !!v;
      },
    );
    if (res === "limit") setRegenLimit(true);
    patch(k, (x) => (res === "ok" ? { value: v, state: "default" } : res === "limit" ? { ...x, state: "default" } : { ...x, state: "failed" }));
  };

  const other = () => {
    run.setPhase("prompt");
    flow.setSub("mix");
  };
  const side = (
    <>
      <CreditsMeter usage={usage} />
      <ReviewNote />
    </>
  );
  const ph = run.phase;

  const prompt: Question =
    ph === "generating"
      ? {
          key: "ai",
          unnumbered: true,
          meta: META,
          title: "Writing your title and intro…",
          wide: true,
          hideBack: true,
          hideNext: true,
          hint: "Your puzzle mix is saved",
          body: (
            <Generating
              steps={STEPS}
              current={run.genStep}
              onCancel={() => {
                const has = Object.keys(items).length > 0;
                run.cancel(has ? "preview" : "prompt");
                if (has) flow.setSub("ai-check");
              }}
            />
          ),
        }
      : ph === "error"
        ? { key: "ai", unnumbered: true, meta: "Create with AI", title: "", wide: true, hideFooter: true, body: <ErrorState charged={run.charged} onRetry={() => generate(!run.charged)} onOther={other} otherLabel="Skip and choose puzzles" /> }
        : ph === "usedup"
          ? { key: "ai", unnumbered: true, meta: "Create with AI", title: "", wide: true, hideFooter: true, body: <UsedUpState usage={usage} onOther={other} otherLabel="Skip and choose puzzles" text="Nice work! You can still make your book and type your own title and intro in Export." /> }
          : {
              key: "ai",
              unnumbered: true,
              meta: META,
              wide: true,
              title: "",
              hideFooter: true,
              hideNext: true,
              enter: false,
              body: (
                <GuidedPrompt
                  tool="sudoku"
                  name="Sudoku"
                  mixHeading={false}
                  g={g}
                  set={set}
                  usage={usage}
                  canCreate={themeChosen(g) && Object.values(want).some(Boolean)}
                  onCreate={() => void generate(true)}
                  onBackOut={other}
                  writes={FIELDS.map((f) => ({ key: f.key, label: f.check, checked: want[f.key], onChange: (v: boolean) => setWant((w) => ({ ...w, [f.key]: v })) }))}
                  wordsLang={{ value: lang, explicit: words_.explicit, set: words_.setLang }}
                  mix={
                    <>
                      <SummaryRow label="Puzzle mix" value={mixLabel} />
                      <p className="ai-g-help">Difficulty and number of puzzles come from Step 1. Booktol makes the puzzles; AI only writes the words around them.</p>
                    </>
                  }
                />
              ),
            };

  const check: Question = {
    key: "ai-check",
    unnumbered: true,
    meta: META,
    wide: true,
    stackFooter: true,
    title: "Check your title, theme and intro",
    lead: "Edit, remove or regenerate each one. Only what you keep is saved to your book.",
    hint: "Then: choose how many puzzles",
    nextLabel: "Continue",
    nextIcon: <></>,
    nextTestId: "ai-continue",
    onNext: () => {
      const keep = (k: Field) => (want[k] && items[k] && items[k]!.state !== "editing" ? items[k]!.value : undefined);
      saveBookText("sudoku", { title: keep("title"), subtitle: keep("subtitle"), intro: keep("intro") });
      return "counts";
    },
    body: (
      <AiLayout gap="preview" side={side}>
        <PreviewToolbar title="Your AI text" regenLimit={!canRegen} canRegenerateAll={(usage?.creditsLeft ?? 1) > 0} onRegenerateAll={() => void generate(true)} />
        <div className="ai-theme">
          <div className="ai-words ai-words-one">
            {shown.length === 0 && <p className="ai-helper ai-helper-dark m-0">Nothing kept. Press Continue to choose your puzzles, or Regenerate all.</p>}
            {shown.map((f) => {
              const it = items[f.key]!;
              return (
                <ItemRow
                  key={f.key}
                  name={f.label.toLowerCase()}
                  label={f.label}
                  value={it.value}
                  state={it.state}
                  multiline={f.key === "intro"}
                  draft={it.draft}
                  onDraft={(v) => patch(f.key, (x) => ({ ...x, draft: v }))}
                  canRegenerate={canRegen}
                  onRegenerate={() => void regen(f.key)}
                  onEdit={() => patch(f.key, (x) => ({ ...x, state: "editing", draft: x.value }))}
                  onRemove={() => patch(f.key, () => null)}
                  onSave={() => patch(f.key, (x) => ({ value: (x.draft ?? "").trim() || x.value, state: "default" }))}
                  onCancel={() => patch(f.key, (x) => ({ ...x, state: "default" }))}
                  testId={`ai-item-${f.key}`}
                />
              );
            })}
          </div>
        </div>
        <SideNote title="Where it goes">The title becomes your book title. The intro becomes your welcome note in Export → Extra pages. You can change both later.</SideNote>
      </AiLayout>
    ),
  };
  return { prompt, check, usage };
}
