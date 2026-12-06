"use client";
/**
 * Create with AI · guided prompt, Calm creation flow v1 (Booktol Designer, Figma LHUbPjgNVPe7tL3VkNUERx, section
 * 455:7007, components 455:7008, build note 457:8299). One decision per screen, top-down: eyebrow, quiet summary rows
 * (with Edit), a slim 4-part progress bar, the step title and one helper line, large calm choices, then a quiet Back and
 * a Continue that stays off until something is chosen. A centred 600px white column: no card, no sidebar.
 *
 *   1 Book language   English | Spanish, chosen once; everything printed in the book follows it
 *   2 Theme           a category (Trending now only when the daily scan has data), then that category's themes
 *   3 Reader / Tone   two sub-views of step 3, each one choice
 *   4 What to write   tick what Booktol drafts; the puzzle mix is one quiet line with Change
 *
 * Select, then Continue, everywhere. Buttons and labels in this tool stay in English; only what is printed in the
 * book follows the book language.
 */
import React, { useEffect, useRef, useState } from "react";
import { TbAlertTriangle, TbChevronLeft, TbCircleCheck, TbHeart, TbLoader2, TbPalette, TbPaw, TbPencil, TbSnowflake, TbTrendingDown, TbTrendingUp } from "react-icons/tb";
import type { OppTool } from "@/lib/ai/opportunities/themes";
import { AUDIENCES, Audience, AiUsage, fetchThemeCheck, shortDay, TONES, Tone, useOpportunities, type Opportunities, type ThemeCheckResult, type TrendingChip } from "./api";
import { TrendTag } from "./parts";
import { WORDS_LANGS, WORDS_LANG_LABEL, type WordsLang } from "@/lib/wordsLang";
import { themeDescription } from "@/lib/ai/themeWords";

/** Build note: four categories, four themes each (the same for every tool). */
export const IDEAS: { title: string; items: string[] }[] = [
  { title: "Seasons & holidays", items: ["Christmas", "Halloween", "Summer", "Thanksgiving"] },
  { title: "Hobbies", items: ["Gardening", "Cooking", "Travel", "Sports"] },
  { title: "Animals & nature", items: ["Ocean animals", "Farm animals", "Birds", "Dinosaurs"] },
  { title: "Faith & calm", items: ["Bible verses", "Gratitude", "Mindfulness", "Prayer"] },
];
const CATEGORY_ICON: Record<string, React.ComponentType<{ size?: number; "aria-hidden"?: boolean | "true" | "false" }>> = {
  "Seasons & holidays": TbSnowflake,
  Hobbies: TbPalette,
  "Animals & nature": TbPaw,
  "Faith & calm": TbHeart,
};
/** The Trending now card is a category too; this is its key in `GuidedState.cat`. */
export const TRENDING_CAT = "trending";
export const TRENDING_ROWS = 3;
const CHECK_DEBOUNCE_MS = 600;

export type ThemeFrom = "trend" | "idea" | "own" | null;
export interface GuidedState {
  /** 1-based position in the steps for this tool: with the book-language step it is 1 language, 2 theme, 3 reader, 4 write. */
  step: 1 | 2 | 3 | 4;
  /** The view inside a step: theme 0 = categories, 1 = that category's themes; reader step 0 = Reader, 1 = Tone. */
  sub: 0 | 1;
  theme: string;
  /** Where the theme came from: a trending row, a listed theme and a typed theme are one choice; the latest wins. */
  from: ThemeFrom;
  /** The category picked on step 2 (an IDEAS title, or TRENDING_CAT); null until one is picked. */
  cat: string | null;
  audience: Audience;
  /** Nothing is selected on the Reader / Tone views until someone chooses; Continue stays off until then. */
  audienceSet: boolean;
  tone: Tone;
  toneSet: boolean;
}
export const initialGuided = (audience: Audience = "kids"): GuidedState => ({ step: 1, sub: 0, theme: "", from: null, cat: null, audience, audienceSet: false, tone: "warm", toneSet: false });
export const themeChosen = (g: GuidedState) => g.theme.trim().length >= 2 && g.from !== null;
export const audienceLabel = (a: Audience) => AUDIENCES.find((x) => x.value === a)?.label ?? a;
export const toneLabel = (t: Tone) => TONES.find((x) => x.value === t)?.label ?? t;
const AUDIENCE_HELP: Record<Audience, string> = {
  kids: "Short, simple words",
  tweens: "Longer words, a little challenge",
  teens: "School-age vocabulary",
  adults: "Everyday and harder words",
  seniors: "Large print, familiar words",
};

export type CheckVerdict = { kind: "good" | "crowded" | "low"; text: string; alternative: string | null };
const DEMAND_WORD = { high: "strong demand", medium: "steady demand", low: "low demand" } as const;
const COMP_WORD = { high: "heavy competition", medium: "moderate competition", low: "low competition" } as const;
/** ThemeCheck result (Good / Crowded / Low demand); null when there is nothing useful to say (advice only). */
export function verdictOf(r: ThemeCheckResult | null): CheckVerdict | null {
  if (!r || r.status !== "rated" || !r.rating) return null;
  const alt = r.alternatives.find((a) => a.theme.toLowerCase() !== r.theme.toLowerCase())?.theme ?? null;
  if (r.rating.competition === "high") return { kind: "crowded", text: "many similar books.", alternative: alt };
  if (r.rating.demand === "low") return { kind: "low", text: "few people search for this.", alternative: alt };
  return { kind: "good", text: `${DEMAND_WORD[r.rating.demand]}, ${COMP_WORD[r.rating.competition]}`, alternative: null };
}

export interface GuidedWrite {
  key: string;
  label: string;
  /** One quiet line under the label. */
  description?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  /** Always on (the word lists are what the tool needs). */
  locked?: boolean;
}

interface Props {
  tool: OppTool;
  /** "Word search" (eyebrow). */
  name: string;
  g: GuidedState;
  set: (patch: Partial<GuidedState>) => void;
  writes: GuidedWrite[];
  /** Step 4 puzzle mix controls (difficulty, how many); shown under the quiet "Puzzle mix" line when Change is pressed. */
  mix?: React.ReactNode;
  /** The one-line summary, "Medium · 10 puzzles". */
  mixSummary: string;
  /** Change goes somewhere else (Sudoku's mix is chosen on its own step) instead of opening `mix`. */
  onChangeMix?: () => void;
  /** Live values only: the credits line is left out until they have loaded. */
  usage: AiUsage | null;
  canCreate: boolean;
  onCreate: () => void;
  /** Back on step 1: the puzzle maker's step 1 with the AI option. */
  onBackOut: () => void;
  /** Book language. Present = a 4-step flow that starts with "Book language". */
  wordsLang?: WordsLangControl;
}

export interface WordsLangControl {
  value: WordsLang;
  /** Someone has chosen; until then step 1 has nothing selected and Continue is off. */
  explicit: boolean;
  set: (l: WordsLang) => void;
}

export type StepKind = "lang" | "theme" | "reader" | "write";
export const guidedSteps = (withLang: boolean): StepKind[] => (withLang ? ["lang", "theme", "reader", "write"] : ["theme", "reader", "write"]);

const STEP_LABEL: Record<StepKind, string> = { lang: "Book language", theme: "Theme", reader: "Reader", write: "What to write" };

/** Where a finished theme choice is, so Back and Edit land on the right view of step 2. */
const themeSub = (g: GuidedState): 0 | 1 => (g.from !== "own" && g.cat !== null && g.theme.trim() ? 1 : 0);

/** What the flow needs to know besides the state: which steps this tool has, language chosen, and how many real trending rows there are. */
export interface FlowCtx {
  steps: StepKind[];
  langChosen: boolean;
  trending: number;
}
/** The step the state is on, and whether step 2 is showing a category's themes (not the categories). */
export function viewOf(g: GuidedState, ctx: FlowCtx): { kind: StepKind; themes: boolean } {
  const kind = ctx.steps[Math.min(g.step, ctx.steps.length) - 1];
  const catOk = g.cat !== null && (g.cat !== TRENDING_CAT || ctx.trending > 0);
  return { kind, themes: kind === "theme" && g.sub === 1 && catOk };
}
/** Continue stays off until something is chosen on the current view. */
export function canContinueFrom(g: GuidedState, ctx: FlowCtx): boolean {
  const { kind, themes } = viewOf(g, ctx);
  if (kind === "lang") return ctx.langChosen;
  if (kind === "theme") {
    if (themes) return themeChosen(g);
    const catOk = g.cat !== null && (g.cat !== TRENDING_CAT || ctx.trending > 0);
    return (g.from === "own" && themeChosen(g)) || catOk;
  }
  if (kind === "reader") return g.sub === 0 ? g.audienceSet : g.toneSet;
  return true;
}
/** Continue: a category opens its themes; a typed theme goes straight on; Reader goes to Tone. */
export function nextPatch(g: GuidedState, ctx: FlowCtx): Partial<GuidedState> {
  const { kind, themes } = viewOf(g, ctx);
  if (kind === "theme" && !themes && !(g.from === "own" && themeChosen(g))) return { sub: 1 };
  if (kind === "reader" && g.sub === 0) return { sub: 1 };
  return { step: Math.min(g.step + 1, ctx.steps.length) as GuidedState["step"], sub: 0 };
}
/** Back: one view up. "out" = leave Create with AI (Back on the first step). */
export function backPatch(g: GuidedState, ctx: FlowCtx): Partial<GuidedState> | "out" {
  const { kind, themes } = viewOf(g, ctx);
  const at = (k: StepKind) => ctx.steps.indexOf(k) + 1;
  if (g.step === 1) return "out";
  if (kind === "theme") return themes ? { sub: 0, ...(g.from === "own" ? { cat: null } : {}) } : { step: (g.step - 1) as GuidedState["step"], sub: 0 };
  if (kind === "reader") return g.sub === 1 ? { sub: 0 } : { step: at("theme") as GuidedState["step"], sub: themeSub(g) };
  if (kind === "write") return { step: at("reader") as GuidedState["step"], sub: 1 };
  return { step: (g.step - 1) as GuidedState["step"], sub: 0 };
}

export function GuidedPrompt({ tool, name, g, set: setRaw, writes, mix, mixSummary, onChangeMix, usage, canCreate, onCreate, onBackOut, wordsLang }: Props) {
  useEffect(() => {
    document.body.classList.add("ai-guided-on");
    return () => document.body.classList.remove("ai-guided-on");
  }, []);
  const opp = useOpportunities(tool);
  const trending = trendingRows(opp);
  const head = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  // Move to the new view's title when the step or view changes (not on the first paint).
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const el = head.current;
    el?.scrollIntoView?.({ block: "nearest" });
    el?.parentElement?.querySelector<HTMLElement>("[data-g-title]")?.focus({ preventScroll: true });
  }, [g.step, g.sub]);
  const steps = guidedSteps(!!wordsLang);
  const total = steps.length;
  // A typed theme keeps its category only while a category's themes are on screen; any other view drops it, so the two never sit side by side.
  const set = (p: Partial<GuidedState>) => {
    const n = { ...g, ...p };
    const onThemes = steps[n.step - 1] === "theme" && n.sub === 1;
    setRaw(n.from === "own" && n.cat !== null && !onThemes ? { ...p, cat: null } : p);
  };
  const ctx: FlowCtx = { steps, langChosen: !!wordsLang?.explicit, trending: trending.length };
  const { kind: cur, themes: themesView } = viewOf(g, ctx);
  const at = (k: StepKind) => steps.indexOf(k) + 1;
  const to = (step: number, sub: 0 | 1 = 0) => set({ step: step as GuidedState["step"], sub });
  const canContinue = canContinueFrom(g, ctx);
  const next = () => set(nextPatch(g, ctx));
  const back = () => {
    const p = backPatch(g, ctx);
    if (p === "out") onBackOut();
    else set(p);
  };
  const readerValue = [audienceLabel(g.audience), ...(cur === "write" ? [toneLabel(g.tone)] : [])].join(" · ");
  const showReader = cur === "write" || (cur === "reader" && g.sub === 1);
  const last = g.step >= total;
  return (
    <div className={`ai-guided${wordsLang ? " has-lang" : ""}`} data-testid="ai-guided" data-step={g.step} data-steps={total} data-sub={g.sub}>
      <div className="ai-g-column">
        <div className="ai-g-context" ref={head}>
          <p className="ai-g-eyebrow">{name} · Create with AI</p>
          {(wordsLang && g.step > at("lang")) || g.step > at("theme") ? (
            <div className="ai-g-summaries">
              {wordsLang && g.step > at("lang") && <StepSummary label="Book language" value={WORDS_LANG_LABEL[wordsLang.value]} onEdit={() => to(at("lang"))} testId="ai-summary-words" />}
              {g.step > at("theme") && <StepSummary label="Theme" value={g.theme.trim()} onEdit={() => to(at("theme"), 0)} testId="ai-summary-theme" />}
              {showReader && <StepSummary label="Reader" value={readerValue} onEdit={() => to(at("reader"), 0)} testId="ai-summary-reader" />}
            </div>
          ) : null}
        </div>
        {cur === "lang" && wordsLang && <StepLanguage lang={wordsLang} step={g.step} total={total} tool={tool} />}
        {cur === "theme" && <StepTheme tool={tool} g={g} set={set} step={g.step} total={total} opp={opp} trending={trending} themesView={themesView} lang={wordsLang?.value ?? "en"} onAll={back} />}
        {cur === "reader" && <StepReader g={g} set={set} step={g.step} total={total} />}
        {cur === "write" && <StepWrite writes={writes} mix={mix} mixSummary={mixSummary} onChangeMix={onChangeMix} usage={usage} step={g.step} total={total} />}
        <div className="ai-g-actions">
          <button type="button" className="ai-g-back" onClick={back} data-testid="ai-g-back">
            <TbChevronLeft size={18} aria-hidden="true" />
            Back
          </button>
          {!last ? (
            <button type="button" className="ai-g-btn" disabled={!canContinue} onClick={next} data-testid="ai-g-continue">
              Continue
            </button>
          ) : (
            <button type="button" className="ai-g-btn" disabled={!canCreate} onClick={onCreate} data-testid="ai-create">
              Create with AI
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** The real "Trending now" themes: only when the daily scan has data (never a message about it being unavailable). */
function trendingRows(opp: Opportunities | null): TrendingChip[] {
  return opp?.source === "amazon" ? opp.chips.filter((c) => c.tag).slice(0, TRENDING_ROWS) : [];
}

function StepHeader({ step, total, name, title, sub, back }: { step: number; total: number; name: string; title: string; sub: string; back?: { label: string; onClick: () => void } }) {
  return (
    <div className="ai-g-head">
      <div className="ai-g-progress" role="group" aria-label={`Step ${step} of ${total}`}>
        <span className="ai-g-segs" aria-hidden="true">
          {Array.from({ length: total }, (_, k) => k + 1).map((i) => (
            <span key={i} className={i <= step ? "on" : ""} />
          ))}
        </span>
        <span className="ai-g-count" data-testid="ai-g-count">
          Step {step} of {total} · {name}
        </span>
      </div>
      {back && (
        <button type="button" className="ai-g-all" onClick={back.onClick} data-testid="ai-g-all">
          <span aria-hidden="true">‹</span> {back.label}
        </button>
      )}
      <div className="ai-g-titles">
        <h2 className="ai-g-step-title" id="ai-g-step-title" tabIndex={-1} data-g-title="">
          {title}
        </h2>
        <p className="ai-g-sub">{sub}</p>
      </div>
    </div>
  );
}

function StepSummary({ label, value, onEdit, testId }: { label: string; value: string; onEdit: () => void; testId: string }) {
  return (
    <div className="ai-g-summary" data-testid={testId}>
      <TbCircleCheck size={16} className="ai-g-done" aria-hidden="true" />
      <span className="ai-g-summary-label">{label}</span>
      <span className="ai-g-summary-value">{value}</span>
      <button type="button" className="ai-g-link" onClick={onEdit} aria-label={`Edit ${label.toLowerCase()}`}>
        Edit
      </button>
    </div>
  );
}

export function OptionPill({ label, selected, onClick, testId }: { label: string; selected: boolean; onClick: () => void; testId?: string }) {
  return (
    <button type="button" className={`ai-g-pill${selected ? " on" : ""}`} aria-pressed={selected} onClick={onClick} data-testid={testId}>
      {label}
    </button>
  );
}

/** Arrow keys move through a radio group the way native radios do (selection follows focus). */
function radioKeys(e: React.KeyboardEvent<HTMLElement>) {
  if (!["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft"].includes(e.key)) return;
  const radios = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]'));
  const i = radios.indexOf(document.activeElement as HTMLElement);
  if (i < 0) return;
  e.preventDefault();
  const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : radios.length - 1;
  const el = radios[(i + step) % radios.length];
  el.focus();
  el.click();
}

/** Calm/OptionCard: a radio card, Row (title and description, optional icon and tag) or Tile (icon on top). */
function OptionCard({ title, description, selected, onSelect, icon, tag, layout = "row", testId, tab }: { title: string; description?: string; selected: boolean; onSelect: () => void; icon?: React.ReactNode; tag?: React.ReactNode; layout?: "row" | "tile"; testId?: string; tab: boolean }) {
  return (
    <button type="button" role="radio" aria-checked={selected} tabIndex={tab ? 0 : -1} className={`ai-g-opt is-${layout}${icon ? "" : " noicon"}${selected ? " on" : ""}`} onClick={onSelect} data-testid={testId}>
      {icon && <span className="ai-g-opt-icon">{icon}</span>}
      <span className="ai-g-opt-text">
        <span className="ai-g-opt-title">{title}</span>
        {description && <span className="ai-g-opt-desc">{description}</span>}
      </span>
      <span className="ai-g-opt-end">
        {tag}
        <span className={`ai-g-radio${selected ? " on" : ""}`} aria-hidden="true">
          {selected && (
            <svg width="12" height="12" viewBox="0 0 12 12">
              <path d="M2.5 6.2l2.4 2.4 4.6-5" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </span>
      </span>
    </button>
  );
}

const LANG_TEXT: Record<"words" | "clues" | "sudoku", Record<WordsLang, string>> = {
  words: { en: "Everything in the book is printed in English.", es: "Everything in the book is printed in Spanish, clues included." },
  clues: { en: "Everything in the book is printed in English.", es: "Everything in the book is printed in Spanish, clues included." },
  sudoku: { en: "Title, instructions and headings are printed in English.", es: "Title, instructions and headings are printed in Spanish." },
};
const LANG_HELP: Record<"words" | "clues" | "sudoku", string> = {
  words: "The whole book is printed in this language: words, clues, instructions and headings. The Booktol app stays in English.",
  clues: "The whole book is printed in this language: words, clues, instructions and headings. The Booktol app stays in English.",
  sudoku: "Sudoku grids stay numbers. The title, instructions and headings are printed in this language. The Booktol app stays in English.",
};
export const ACCENT_TIP = "Word search grids leave accents off and keep Ñ (corazón → CORAZON, niño → NIÑO). Word lists and clues keep the accents.";
export const accentTip = (tool: OppTool) => (tool === "crossword" ? ACCENT_TIP.replace("Word search grids", "Crossword grids") : ACCENT_TIP);

/** Step 1, "Book language": one choice, made once at the start. */
function StepLanguage({ lang, step, total, tool }: { lang: WordsLangControl; step: number; total: number; tool: OppTool }) {
  const kind = tool === "crossword" ? "clues" : tool === "sudoku" ? "sudoku" : "words";
  return (
    <>
      <StepHeader step={step} total={total} name={STEP_LABEL.lang} title="Which language is your book in?" sub={LANG_HELP[kind]} />
      <div className="ai-g-langs" role="radiogroup" aria-labelledby="ai-g-step-title" onKeyDown={radioKeys}>
        {WORDS_LANGS.map((l, i) => {
          const on = lang.explicit && lang.value === l;
          return <OptionCard key={l} layout="tile" title={WORDS_LANG_LABEL[l]} description={LANG_TEXT[kind][l]} selected={on} onSelect={() => lang.set(l)} testId={`ai-words-${l}`} tab={on || (!lang.explicit && i === 0)} />;
        })}
      </div>
      {lang.explicit && lang.value === "es" && tool !== "sudoku" && (
        <p className="ai-g-note" data-testid="ai-words-accent-tip">
          {accentTip(tool)}
        </p>
      )}
    </>
  );
}

const OWN_HELP: Record<OppTool, string> = {
  "word-search": "Booktol builds the word lists from your theme.",
  crossword: "Booktol builds the words and clues from your theme.",
  sudoku: "Booktol writes your title and intro from your theme.",
};

function StepTheme({ tool, g, set, step, total, opp, trending, themesView, lang, onAll }: { tool: OppTool; g: GuidedState; set: (p: Partial<GuidedState>) => void; step: number; total: number; opp: Opportunities | null; trending: TrendingChip[]; themesView: boolean; lang: WordsLang; onAll: () => void }) {
  const updated = opp?.source === "amazon" ? shortDay(opp.updated) : null;
  const [ownAsked, setOwnAsked] = useState(false);
  const own = <TypeYourOwnBox tool={tool} g={g} set={set} keepCat={themesView} asked={ownAsked} setAsked={setOwnAsked} opp={opp} />;
  if (themesView) {
    const isTrending = g.cat === TRENDING_CAT;
    const group = IDEAS.find((x) => x.title === g.cat);
    const pick = (theme: string, from: ThemeFrom) => {
      setOwnAsked(false);
      set({ theme, from });
    };
    const items = isTrending ? trending.map((c) => ({ theme: c.theme, desc: c.reason ?? "", tag: c.tag, from: "trend" as const, id: "ai-trending-row" })) : (group?.items ?? []).map((t) => ({ theme: t, desc: themeDescription(t, lang), tag: undefined, from: "idea" as const, id: "ai-idea" }));
    const any = items.some((x) => g.from === x.from && g.theme === x.theme);
    return (
      <>
        <StepHeader
          step={step}
          total={total}
          name={STEP_LABEL.theme}
          title={isTrending ? "Trending now" : (group?.title ?? "Choose a theme")}
          sub={isTrending ? "Themes rising in Booktol's daily scan of Amazon bestseller lists and search suggestions." : "Pick one theme for your book."}
          back={{ label: "All categories", onClick: onAll }}
        />
        <div className="ai-g-choices" role="radiogroup" aria-labelledby="ai-g-step-title" onKeyDown={radioKeys}>
          {items.map((x, i) => {
            const on = g.from === x.from && g.theme === x.theme;
            return <OptionCard key={x.theme} title={x.theme} description={x.desc} selected={on} onSelect={() => pick(x.theme, x.from)} tag={x.tag && <TrendTag tag={x.tag} />} testId={x.id} tab={on || (!any && i === 0)} />;
          })}
        </div>
        {isTrending && updated && <p className="ai-g-help">Updated {updated}.</p>}
        {own}
      </>
    );
  }
  const cards = [
    ...(trending.length ? [{ key: TRENDING_CAT, title: "Trending now", desc: `Rising in Booktol's daily scan${updated ? ` · ${updated}` : ""}`, icon: TbTrendingUp, testId: "ai-trending-card" }] : []),
    ...IDEAS.map((x) => ({ key: x.title, title: x.title, desc: x.items.join(", "), icon: CATEGORY_ICON[x.title] ?? TbPaw, testId: "ai-category" })),
  ];
  const pickCat = (key: string) => {
    const inCat = key === TRENDING_CAT ? g.from === "trend" : g.from === "idea" && !!IDEAS.find((x) => x.title === key)?.items.includes(g.theme);
    setOwnAsked(false);
    set(inCat ? { cat: key } : { cat: key, theme: "", from: null });
  };
  const anyCat = cards.some((c) => c.key === g.cat);
  return (
    <>
      <StepHeader step={step} total={total} name={STEP_LABEL.theme} title="Choose a theme" sub="Start with a category. You'll see a few themes next." />
      <div className="ai-g-choices ai-g-cats" role="radiogroup" aria-labelledby="ai-g-step-title" onKeyDown={radioKeys}>
        {!opp && (
          <div className="ai-g-opt is-row skel" aria-hidden="true" data-testid="ai-trending-skeleton">
            <span className="ai-g-opt-icon" />
            <span className="ai-g-skel-text">
              <span className="l1" />
              <span className="l2" />
            </span>
          </div>
        )}
        {cards.map((c, i) => {
          const Icon = c.icon;
          const trend = c.key === TRENDING_CAT;
          return <OptionCard key={c.key} layout={trend ? "row" : "tile"} title={c.title} description={c.desc} selected={g.cat === c.key} onSelect={() => pickCat(c.key)} icon={<Icon size={24} aria-hidden="true" />} testId={c.testId} tab={g.cat === c.key || (!anyCat && i === 0)} />;
        })}
      </div>
      {own}
    </>
  );
}

/** Calm/TypeYourOwn plus its quiet theme advice. Choosing a category closes the field and clears what was typed. */
function TypeYourOwnBox({ tool, g, set, keepCat, asked, setAsked, opp }: { tool: OppTool; g: GuidedState; set: (p: Partial<GuidedState>) => void; keepCat: boolean; asked: boolean; setAsked: (v: boolean) => void; opp: Opportunities | null }) {
  const open = g.from === "own" || asked;
  const field = useRef<HTMLInputElement>(null);
  const justOpened = useRef(false);
  useEffect(() => {
    if (justOpened.current) {
      justOpened.current = false;
      field.current?.focus();
    }
  });
  const own = g.from === "own" ? g.theme : "";
  // Typing on a category's themes keeps that view (and the field) in place; on the categories view it clears the category.
  const typed = (theme: string): Partial<GuidedState> => ({ theme, from: "own", ...(keepCat ? {} : { cat: null }) });
  if (!open)
    return (
      <p className="ai-g-own-link">
        <TbPencil size={18} aria-hidden="true" />
        <span>Have your own idea?</span>
        <button
          type="button"
          className="ai-g-link"
          onClick={() => {
            justOpened.current = true;
            setAsked(true);
          }}
          data-testid="ai-own-open"
        >
          Type a theme
        </button>
      </p>
    );
  return (
    <div className="ai-g-own">
      <label className="ai-g-own-label" htmlFor="ai-theme">
        Your own theme
      </label>
      <input
        id="ai-theme"
        ref={field}
        className="ai-g-input"
        maxLength={60}
        value={own}
        onChange={(e) => set(e.target.value.trim() ? typed(e.target.value) : { theme: "", from: null })}
        data-testid="ai-theme-input"
        aria-describedby="ai-theme-help"
      />
      <p className="ai-g-help" id="ai-theme-help">
        {OWN_HELP[tool]}
      </p>
      {opp?.check && g.from === "own" && <ThemeCheckLine tool={tool} theme={own} onTry={(t) => set(typed(t))} />}
    </div>
  );
}

function StepReader({ g, set, step, total }: { g: GuidedState; set: (p: Partial<GuidedState>) => void; step: number; total: number }) {
  if (g.sub === 0)
    return (
      <>
        <StepHeader step={step} total={total} name={STEP_LABEL.reader} title="Who is it for?" sub="Booktol matches the words to your reader." />
        <div className="ai-g-choices" role="radiogroup" aria-labelledby="ai-g-step-title" onKeyDown={radioKeys}>
          {AUDIENCES.map((a, i) => {
            const on = g.audienceSet && g.audience === a.value;
            return <OptionCard key={a.value} title={a.label} description={AUDIENCE_HELP[a.value]} selected={on} onSelect={() => set({ audience: a.value, audienceSet: true })} testId={`ai-reader-${a.value}`} tab={on || (!g.audienceSet && i === 0)} />;
          })}
        </div>
      </>
    );
  return (
    <>
      <StepHeader step={step} total={total} name="Tone" title="What tone should it have?" sub="Sets the feel of the words and page titles." />
      <div className="ai-g-choices" role="radiogroup" aria-labelledby="ai-g-step-title" onKeyDown={radioKeys}>
        {TONES.map((t, i) => {
          const on = g.toneSet && g.tone === t.value;
          return <OptionCard key={t.value} title={t.label} selected={on} onSelect={() => set({ tone: t.value, toneSet: true })} testId={`ai-tone-${t.value}`} tab={on || (!g.toneSet && i === 0)} />;
        })}
      </div>
    </>
  );
}

/** Calm/CheckOption: a checkbox card (label, one quiet line). */
function CheckOption({ w }: { w: GuidedWrite }) {
  const id = `ai-want-${w.key}`;
  return (
    <label className={`ai-g-opt is-row check${w.checked ? " on" : ""}${w.locked ? " locked" : ""}`} htmlFor={id}>
      <input id={id} type="checkbox" className="ai-g-check-input" checked={w.checked} disabled={w.locked} onChange={(e) => w.onChange(e.target.checked)} />
      <span className={`ai-g-box${w.checked ? " on" : ""}`} aria-hidden="true">
        {w.checked && (
          <svg width="12" height="12" viewBox="0 0 12 12">
            <path d="M2.5 6.2l2.4 2.4 4.6-5" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </span>
      <span className="ai-g-opt-text">
        <span className="ai-g-opt-title">{w.label}</span>
        {w.description && <span className="ai-g-opt-desc">{w.description}</span>}
      </span>
    </label>
  );
}

function StepWrite({ writes, mix, mixSummary, onChangeMix, usage, step, total }: { writes: GuidedWrite[]; mix?: React.ReactNode; mixSummary: string; onChangeMix?: () => void; usage: AiUsage | null; step: number; total: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <StepHeader step={step} total={total} name={STEP_LABEL.write} title="What should Booktol write?" sub="You check every word before it goes into your book." />
      <fieldset className="ai-g-choices ai-g-writes">
        <legend className="visually-hidden">What should Booktol write?</legend>
        {writes.map((w) => (
          <CheckOption key={w.key} w={w} />
        ))}
      </fieldset>
      <div className="ai-g-quiet-details">
        <div className="ai-g-mixline" data-testid="ai-mix-line">
          <span className="ai-g-mix-name">Puzzle mix</span>
          <span className="ai-g-mix-value">{mixSummary}</span>
          <button type="button" className="ai-g-link" aria-expanded={onChangeMix ? undefined : open} onClick={() => (onChangeMix ? onChangeMix() : setOpen((v) => !v))} data-testid="ai-mix-change">
            Change
          </button>
        </div>
        {open && !onChangeMix && mix && <div className="ai-g-mix-open">{mix}</div>}
        <CreditsLine usage={usage} />
        <p className="ai-g-help ai-g-review">Please review AI-made content before you publish. KDP asks whether your book has AI-generated content when you publish it.</p>
      </div>
    </>
  );
}

/** "From your puzzle settings. 1 credit per book draft · 40 of 40 credits left." Credits come from live values only. */
function CreditsLine({ usage }: { usage: AiUsage | null }) {
  return (
    <p className="ai-g-help" data-testid="ai-mix-source">
      From your puzzle settings.{" "}
      <span data-testid="ai-credits-meter">
        1 credit per book draft
        {usage && typeof usage.creditsLeft === "number" && usage.monthlyCredits > 0 && (
          <>
            {" · "}
            <span data-testid="ai-credits-left">{`${usage.creditsLeft} of ${usage.monthlyCredits} credits left`}</span>
          </>
        )}
        .
      </span>
    </p>
  );
}

/** PM/AI/ThemeCheck: Checking, then Good / Crowded / Low demand. Advice only; never blocks Continue. */
function ThemeCheckLine({ tool, theme, onTry }: { tool: OppTool; theme: string; onTry: (t: string) => void }) {
  const t = theme.trim();
  const [res, setRes] = useState<ThemeCheckResult | null>(null);
  useEffect(() => {
    if (t.length < 3) return;
    let live = true;
    const id = setTimeout(() => {
      void fetchThemeCheck(tool, t).then((r) => live && setRes(r));
    }, CHECK_DEBOUNCE_MS);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [tool, t]);
  if (t.length < 3) return null;
  const current = res && res.theme === t ? res : null;
  if (!current)
    return (
      <p className="ai-g-check checking" aria-live="polite" data-testid="ai-theme-check">
        <TbLoader2 size={16} className="ai-spin" aria-hidden="true" />
        <span>Checking this theme…</span>
      </p>
    );
  const v = verdictOf(current);
  if (!v) return null;
  const Icon = v.kind === "good" ? TbCircleCheck : v.kind === "crowded" ? TbAlertTriangle : TbTrendingDown;
  return (
    <p className={`ai-g-check ${v.kind}`} aria-live="polite" data-testid="ai-theme-check" data-verdict={v.kind}>
      <Icon size={16} aria-hidden="true" />
      <strong>{v.kind === "good" ? "Good choice:" : v.kind === "crowded" ? "Crowded:" : "Low demand:"}</strong>
      <span>{v.text}</span>
      {v.alternative && (
        <button type="button" className="ai-g-link" onClick={() => onTry(v.alternative!)} data-testid="ai-theme-check-alt">
          Try {v.alternative}
        </button>
      )}
    </p>
  );
}

