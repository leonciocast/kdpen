"use client";
/**
 * Sudoku · Create with AI (Figma 388:6897): an optional side path from Step 1. Booktol writes the book
 * title, a theme line and the intro (welcome note); the puzzles still come from the mix. Continue goes on
 * to Step 1's "How many puzzles of each level?".
 */
import React, { useState } from "react";
import type { FlowCtl, Question } from "@/components/ui/Flow";
import { AUDIENCES, Audience, aiPost, useAiUsage } from "./api";
import { AiLayout, Check, CreditsMeter, ErrorState, Generating, ItemRow, PreviewToolbar, ReviewNote, RowState, SelectField, SideNote, SummaryRow, ThemeField, UsedUpState } from "./parts";
import { single, useAiRun } from "./useAiRun";
import { saveBookText } from "./bookText";

const TONES = [
  { value: "warm", label: "Warm and friendly" },
  { value: "playful", label: "Playful and fun" },
  { value: "calm", label: "Calm and relaxing" },
  { value: "classic", label: "Classic and clear" },
] as const;
type Tone = (typeof TONES)[number]["value"];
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
  const [theme, setTheme] = useState("");
  const [audience, setAudience] = useState<Audience>("adults");
  const [tone, setTone] = useState<Tone>("warm");
  const [want, setWant] = useState<Record<Field, boolean>>({ title: true, subtitle: true, intro: true });
  const [items, setItems] = useState<Partial<Record<Field, Item>>>({});
  const [regenLimit, setRegenLimit] = useState(false);
  const canRegen = !regenLimit && (usage?.singleRegeneratesLeft ?? 1) > 0;
  const body = (extra: object) => ({ theme: theme.trim(), audience, tone, puzzleCount: Math.max(1, puzzleCount), difficulty, ...extra });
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
              stackFooter: true,
              title: "Add a title, theme and intro",
              lead: "Booktol suggests the words for your book. Your puzzles are not changed. Nothing is saved until you check it.",
              canNext: theme.trim().length >= 2 && Object.values(want).some(Boolean),
              blockedHint: theme.trim().length >= 2 ? "Pick at least one thing to write" : "Tell Booktol what your book is about",
              hint: "You can edit everything next",
              nextLabel: "Create with AI",
              nextIcon: <></>,
              nextTestId: "ai-create",
              onNext: () => {
                void generate(true);
                return false;
              },
              body: (
                <AiLayout side={side}>
                  <ThemeField tool="sudoku" value={theme} onChange={setTheme} placeholder="Calm puzzles for travel" helper="A mood, a gift idea, a season or a hobby." />
                  <div className="ai-row2">
                    <SelectField id="ai-audience" label="Audience or age" value={audience} options={AUDIENCES} onChange={setAudience} />
                    <SelectField id="ai-tone" label="Tone" value={tone} options={TONES} onChange={setTone} />
                  </div>
                  <fieldset className="ai-field ai-field-tight">
                    <legend className="ai-label">What should Booktol write?</legend>
                    {FIELDS.map((f) => (
                      <Check key={f.key} id={`ai-want-${f.key}`} label={f.check} checked={want[f.key]} onChange={(v) => setWant((w) => ({ ...w, [f.key]: v }))} />
                    ))}
                  </fieldset>
                  <div className="ai-mix">
                    <p className="ai-label">From your puzzle mix</p>
                    <SummaryRow label="Puzzle mix" value={mixLabel} />
                    <p className="ai-helper ai-helper-dark">Difficulty and number of puzzles come from Step 1. Booktol makes the puzzles; AI only writes the words around them.</p>
                  </div>
                </AiLayout>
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
