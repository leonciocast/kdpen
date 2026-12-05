"use client";
/**
 * Create with AI · guided prompt (Booktol Designer, Figma LHUbPjgNVPe7tL3VkNUERx section 417-10447,
 * components 417-10448, build note 422:14258): one question per step, 1 Choose a theme, 2 Who is it for?,
 * 3 What should Booktol write? Finished steps fold into a summary with Edit. One 720px column; the
 * puzzle maker's 6-step bar, tool header and the credits side panel are hidden on these screens.
 *
 * Word search, crossword and Sudoku add a first step, "Book language": four steps, with a
 * "Book language · Spanish" summary row on the later ones. Everything printed in the book follows
 * that choice; buttons and labels in this tool stay in English.
 */
import React, { useEffect, useRef, useState } from "react";
import { TbAlertTriangle, TbCheck, TbChevronDown, TbChevronUp, TbCircleCheck, TbGauge, TbInfoCircle, TbLoader2, TbTrendingDown } from "react-icons/tb";
import type { OppTool } from "@/lib/ai/opportunities/themes";
import { AUDIENCES, Audience, AiUsage, fetchThemeCheck, shortDay, TONES, Tone, useOpportunities, type ThemeCheckResult, type TrendingChip } from "./api";
import { Check, TRENDING_NOTE, TrendTag } from "./parts";
import { WORDS_LANGS, WORDS_LANG_LABEL, type WordsLang } from "@/lib/wordsLang";

/** Build note §4: four categories, four ideas each (sample set, same for every tool). */
export const IDEAS: { title: string; items: string[] }[] = [
  { title: "Seasons & holidays", items: ["Christmas", "Halloween", "Summer", "Thanksgiving"] },
  { title: "Hobbies", items: ["Gardening", "Cooking", "Travel", "Sports"] },
  { title: "Animals & nature", items: ["Ocean animals", "Farm animals", "Birds", "Dinosaurs"] },
  { title: "Faith & calm", items: ["Bible verses", "Gratitude", "Mindfulness", "Prayer"] },
];
export const TRENDING_ROWS = 3;
const CHECK_DEBOUNCE_MS = 600;

export type ThemeFrom = "trend" | "idea" | "own" | null;
export interface GuidedState {
  /** 1-based position in the steps for this tool: with the words-language step it is 1 language, 2 theme, 3 reader, 4 write. */
  step: 1 | 2 | 3 | 4;
  theme: string;
  /** Where the theme came from: a trending row, an idea and a typed theme are one choice; the latest wins. */
  from: ThemeFrom;
  audience: Audience;
  reader: string;
  tone: Tone;
}
export const initialGuided = (audience: Audience = "kids"): GuidedState => ({ step: 1, theme: "", from: null, audience, reader: "", tone: "warm" });
export const themeChosen = (g: GuidedState) => g.theme.trim().length >= 2 && g.from !== null;
export const audienceLabel = (a: Audience) => AUDIENCES.find((x) => x.value === a)?.label ?? a;
export const toneLabel = (t: Tone) => TONES.find((x) => x.value === t)?.label ?? t;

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
  checked: boolean;
  onChange: (v: boolean) => void;
  /** Always on (the word lists are what the tool needs). */
  locked?: boolean;
}

interface Props {
  tool: OppTool;
  /** "Word search" (eyebrow) and "word search" (title). */
  name: string;
  g: GuidedState;
  set: (patch: Partial<GuidedState>) => void;
  writes: GuidedWrite[];
  /** Step 3 puzzle mix controls; the "From your puzzle settings" line is added under them. */
  mix: React.ReactNode;
  /** Sudoku's mix is one read-only "Puzzle mix" row, so it has no heading of its own. */
  mixHeading?: boolean;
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
  /** Someone has chosen (here or with the Words toggle); until then step 1 has nothing selected and Continue is off. */
  explicit: boolean;
  set: (l: WordsLang) => void;
}

type StepKind = "lang" | "theme" | "reader" | "write";
export const guidedSteps = (withLang: boolean): StepKind[] => (withLang ? ["lang", "theme", "reader", "write"] : ["theme", "reader", "write"]);

export function GuidedPrompt({ tool, name, g, set, writes, mix, mixHeading = true, usage, canCreate, onCreate, onBackOut, wordsLang }: Props) {
  useEffect(() => {
    document.body.classList.add("ai-guided-on");
    return () => document.body.classList.remove("ai-guided-on");
  }, []);
  const top = useRef<HTMLDivElement>(null);
  const go = (step: GuidedState["step"]) => {
    set({ step });
    requestAnimationFrame(() => top.current?.scrollIntoView?.({ block: "nearest" }));
  };
  const steps = guidedSteps(!!wordsLang);
  const total = steps.length;
  const cur = steps[Math.min(g.step, total) - 1];
  const at = (k: StepKind) => steps.indexOf(k) + 1;
  const canContinue = cur === "lang" ? !!wordsLang?.explicit : cur === "theme" ? themeChosen(g) : true;
  const readerValue = [g.reader.trim() || audienceLabel(g.audience), toneLabel(g.tone)].join(" · ");
  return (
    <div className={`ai-guided${wordsLang ? " has-lang" : ""}`} ref={top} data-testid="ai-guided" data-step={g.step} data-steps={total}>
      <div className="ai-g-intro">
        <p className="ai-g-eyebrow">{name} · Create with AI</p>
        <h2 className="ai-g-title">Plan your {name.toLowerCase()} book</h2>
        <p className="ai-g-lead">{total === 4 ? "Four" : "Three"} short questions. Nothing goes into your book until you check it.</p>
      </div>
      {wordsLang && g.step > at("lang") && <StepSummary label="Book language" value={WORDS_LANG_LABEL[wordsLang.value]} onEdit={() => go(at("lang") as GuidedState["step"])} testId="ai-summary-words" />}
      {g.step > at("theme") && <StepSummary label="Theme" value={g.theme.trim()} onEdit={() => go(at("theme") as GuidedState["step"])} testId="ai-summary-theme" />}
      {g.step > at("reader") && <StepSummary label="Reader" value={readerValue} onEdit={() => go(at("reader") as GuidedState["step"])} testId="ai-summary-reader" />}
      <section className="ai-g-card" aria-labelledby="ai-g-step-title">
        {cur === "lang" && wordsLang && <StepLanguage lang={wordsLang} step={g.step} total={total} tool={tool} />}
        {cur === "theme" && <StepTheme tool={tool} g={g} set={set} step={g.step} total={total} trendLabel={wordsLang ? "Trending now" : "Trending on Amazon"} />}
        {cur === "reader" && <StepReader g={g} set={set} step={g.step} total={total} />}
        {cur === "write" && <StepWrite writes={writes} mix={mix} mixHeading={mixHeading} usage={usage} step={g.step} total={total} />}
        <div className="ai-g-actions">
          <button type="button" className="ai-g-btn outlined" onClick={() => (g.step === 1 ? onBackOut() : go((g.step - 1) as GuidedState["step"]))} data-testid="ai-g-back">
            Back
          </button>
          <span className="ai-g-spacer" />
          {g.step < total ? (
            <button type="button" className="ai-g-btn contained" disabled={!canContinue} onClick={() => go((g.step + 1) as GuidedState["step"])} data-testid="ai-g-continue">
              Continue
            </button>
          ) : (
            <button type="button" className="ai-g-btn contained" disabled={!canCreate} onClick={onCreate} data-testid="ai-create">
              Create with AI
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

function StepHeader({ step, total, title, sub }: { step: number; total: number; title: string; sub: string }) {
  return (
    <div className="ai-g-head">
      <div className="ai-g-progress">
        <span className="ai-g-segs" aria-hidden="true">
          {Array.from({ length: total }, (_, k) => k + 1).map((i) => (
            <span key={i} className={i <= step ? "on" : ""} />
          ))}
        </span>
        <span className="ai-g-count">
          {step} of {total}
        </span>
      </div>
      <h3 className="ai-g-step-title" id="ai-g-step-title">
        {title}
      </h3>
      <p className="ai-g-sub">{sub}</p>
    </div>
  );
}

function StepSummary({ label, value, onEdit, testId }: { label: string; value: string; onEdit: () => void; testId: string }) {
  return (
    <div className="ai-g-summary" data-testid={testId}>
      <TbCircleCheck size={16} className="ai-g-done" aria-hidden="true" />
      <span className="ai-g-summary-label">{label}</span>
      <span className="ai-g-dot" aria-hidden="true">
        ·
      </span>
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
      {selected && <TbCheck size={14} aria-hidden="true" />}
      {label}
    </button>
  );
}

const LANG_TEXT: Record<"words" | "clues" | "sudoku", Record<WordsLang, string>> = {
  words: {
    en: "The book — titles, instructions, headings and word lists — is written in English.",
    es: "The book — titles, instructions, headings and word lists — is written in Spanish.",
  },
  clues: {
    en: "The book — titles, instructions, headings, clues and answers — is written in English.",
    es: "The book — titles, instructions, headings, clues and answers — is written in Spanish.",
  },
  sudoku: {
    en: "Titles, instructions and headings are written in English. The puzzles stay numbers.",
    es: "Titles, instructions and headings are written in Spanish. The puzzles stay numbers.",
  },
};
const LANG_HELP: Record<"words" | "clues" | "sudoku", string> = {
  words: "Everything printed in the book follows this language. Buttons and labels in this tool stay in English.",
  clues: "Everything printed in the book follows this language, including Across and Down (Horizontales and Verticales). Buttons and labels in this tool stay in English.",
  sudoku: "Sudoku grids stay numbers. The rest of the printed book — title, instructions, headings and solutions — follows this language. Buttons and labels in this tool stay in English.",
};
export const ACCENT_TIP = "In the letter grids, accents are left off and Ñ stays: corazón → CORAZON, niño → NIÑO. Titles, clues and word lists keep the accents.";

/** Step "Book language": everything printed in the book follows the language you pick. */
function StepLanguage({ lang, step, total, tool }: { lang: WordsLangControl; step: number; total: number; tool: OppTool }) {
  const kind = tool === "crossword" ? "clues" : tool === "sudoku" ? "sudoku" : "words";
  return (
    <>
      <StepHeader step={step} total={total} title="Book language" sub="Pick the language for everything printed in the book. Buttons and labels in this tool stay in English." />
      <div className="ai-g-langs" role="radiogroup" aria-label="Book language">
        {WORDS_LANGS.map((l) => {
          const on = lang.explicit && lang.value === l;
          return (
            <button key={l} type="button" role="radio" aria-checked={on} className={`ai-g-lang${on ? " on" : ""}`} onClick={() => lang.set(l)} data-testid={`ai-words-${l}`}>
              {on && <TbCircleCheck size={20} className="ai-g-lang-check" aria-hidden="true" />}
              <span className="ai-g-lang-name">{WORDS_LANG_LABEL[l]}</span>
              <span className="ai-g-lang-text">{LANG_TEXT[kind][l]}</span>
            </button>
          );
        })}
      </div>
      <p className="ai-g-help">{LANG_HELP[kind]}</p>
      {lang.explicit && lang.value === "es" && tool !== "sudoku" && (
        <p className="ai-g-info" data-testid="ai-words-accent-tip">
          <TbInfoCircle size={16} aria-hidden="true" />
          <span>{ACCENT_TIP}</span>
        </p>
      )}
    </>
  );
}

function StepTheme({ tool, g, set, step, total, trendLabel }: { tool: OppTool; g: GuidedState; set: (p: Partial<GuidedState>) => void; step: number; total: number; trendLabel: string }) {
  const opp = useOpportunities(tool);
  const rows: TrendingChip[] = opp?.source === "amazon" ? opp.chips.filter((c) => c.tag).slice(0, TRENDING_ROWS) : [];
  const fallback = !!opp && rows.length === 0;
  const updated = opp?.source === "amazon" ? shortDay(opp.updated) : null;
  // Default: open in the evergreen fallback so a theme is still in reach, closed when Amazon chips are showing.
  // A toggle is remembered only for the current mode, so the panel is not stuck open after chips arrive.
  const moreMode = fallback ? "fallback" : "chips";
  const [more, setMore] = useState<{ mode: "fallback" | "chips"; open: boolean }>({ mode: "chips", open: false });
  const shown = more.mode === moreMode ? more.open : fallback;
  const own = g.from === "own" ? g.theme : "";
  const pick = (theme: string, from: ThemeFrom) => set({ theme, from });
  return (
    <>
      <StepHeader step={step} total={total} title="Choose a theme" sub="Pick a trending idea, browse more ideas, or type your own." />
      <div className="ai-g-block" data-testid="ai-trending" aria-busy={!opp}>
        <div className="ai-trend-head">
          <p className="ai-g-label" id="ai-g-trending">
            {trendLabel}
          </p>
          <span className="ai-trend-updated">
            {updated && <>Updated {updated}</>}
            <span className="ai-trend-info" tabIndex={0} role="button" aria-label="About trending themes" aria-describedby="ai-g-trend-tip">
              <TbInfoCircle size={16} aria-hidden="true" />
              <span className="ai-trend-tip" role="tooltip" id="ai-g-trend-tip">
                {TRENDING_NOTE}
              </span>
            </span>
          </span>
        </div>
        {!opp ? (
          <div className="ai-g-rows" aria-hidden="true" data-testid="ai-trending-skeleton">
            {[0, 1, 2].map((i) => (
              <div key={i} className="ai-g-row skel">
                <span className="ai-g-radio" />
                <span className="ai-g-skel-text">
                  <span className="l1" />
                  <span className="l2" />
                </span>
                <span className="ai-g-skel-tag" />
              </div>
            ))}
          </div>
        ) : fallback ? (
          <p className="ai-g-quiet" data-testid="ai-trending-fallback">
            Trending themes aren&apos;t available right now. Pick an idea below or type your own.
          </p>
        ) : (
          <div className="ai-g-rows" role="radiogroup" aria-labelledby="ai-g-trending">
            {rows.map((c) => {
              const on = g.from === "trend" && g.theme === c.theme;
              return (
                <button key={c.theme} type="button" role="radio" aria-checked={on} className={`ai-g-row${on ? " on" : ""}`} onClick={() => pick(c.theme, "trend")} data-testid="ai-trending-row">
                  <span className={`ai-g-radio${on ? " on" : ""}`} aria-hidden="true" />
                  <span className="ai-g-row-name">{c.theme}</span>
                  {c.reason && <span className="ai-g-row-reason">{c.reason}</span>}
                  <span className="ai-g-row-tag">{c.tag && <TrendTag tag={c.tag} />}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      <div className="ai-g-block" data-testid="ai-more-ideas">
        <div className="ai-g-more-head">
          <p className="ai-g-label">More ideas</p>
          <span className="ai-g-spacer" />
          <button type="button" className="ai-g-link ai-g-disclosure" aria-expanded={shown} onClick={() => setMore({ mode: moreMode, open: !shown })} data-testid="ai-more-toggle">
            {shown ? "Show fewer ideas" : "Show more ideas"}
            {shown ? <TbChevronUp size={16} aria-hidden="true" /> : <TbChevronDown size={16} aria-hidden="true" />}
          </button>
        </div>
        {shown ? (
          <div className="ai-g-ideas">
            {IDEAS.map((grp) => (
              <div key={grp.title} className="ai-g-idea-group" role="group" aria-label={grp.title}>
                <p className="ai-g-idea-title">{grp.title}</p>
                <div className="ai-g-pills">
                  {grp.items.map((t) => (
                    <OptionPill key={t} label={t} selected={g.from === "idea" && g.theme === t} onClick={() => pick(t, "idea")} testId="ai-idea" />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="ai-g-body">{IDEAS.map((x) => x.title).join(" · ")}</p>
        )}
      </div>
      <div className="ai-g-block">
        <label className="ai-g-label" htmlFor="ai-theme">
          Or type your own
        </label>
        <input
          id="ai-theme"
          className="ai-g-input"
          maxLength={60}
          placeholder="e.g. Garden birds for seniors"
          value={own}
          onChange={(e) => set(e.target.value.trim() ? { theme: e.target.value, from: "own" } : { theme: "", from: null })}
          data-testid="ai-theme-input"
        />
        {opp?.check && g.from === "own" && <ThemeCheckLine tool={tool} theme={own} onTry={(t) => pick(t, "own")} />}
      </div>
    </>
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

function StepReader({ g, set, step, total }: { g: GuidedState; set: (p: Partial<GuidedState>) => void; step: number; total: number }) {
  return (
    <>
      <StepHeader step={step} total={total} title="Who is it for?" sub="Booktol matches words and tone to your reader." />
      <div className="ai-g-block tight">
        <p className="ai-g-label" id="ai-g-reader">
          Reader
        </p>
        <div className="ai-g-pills" role="group" aria-labelledby="ai-g-reader">
          {AUDIENCES.map((a) => (
            <OptionPill key={a.value} label={a.label} selected={g.audience === a.value} onClick={() => set({ audience: a.value })} testId={`ai-reader-${a.value}`} />
          ))}
        </div>
        <label className="ai-g-label" htmlFor="ai-reader">
          Or describe your reader (optional)
        </label>
        <input id="ai-reader" className="ai-g-input" maxLength={80} placeholder="e.g. Grandparents who love birds" value={g.reader} onChange={(e) => set({ reader: e.target.value })} data-testid="ai-reader-input" />
      </div>
      <div className="ai-g-block tight">
        <p className="ai-g-label" id="ai-g-tone">
          Tone
        </p>
        <div className="ai-g-pills" role="group" aria-labelledby="ai-g-tone">
          {TONES.map((t) => (
            <OptionPill key={t.value} label={t.label} selected={g.tone === t.value} onClick={() => set({ tone: t.value })} testId={`ai-tone-${t.value}`} />
          ))}
        </div>
      </div>
    </>
  );
}

function StepWrite({ writes, mix, mixHeading, usage, step, total }: { writes: GuidedWrite[]; mix: React.ReactNode; mixHeading: boolean; usage: AiUsage | null; step: number; total: number }) {
  return (
    <>
      <StepHeader step={step} total={total} title="What should Booktol write?" sub="Pick what AI drafts. You check every word before it goes in your book." />
      <fieldset className="ai-g-writes">
        <legend className="visually-hidden">What should Booktol write?</legend>
        {writes.map((w) => (
          <Check key={w.key} id={`ai-want-${w.key}`} label={w.label} checked={w.checked} onChange={w.onChange} disabled={w.locked} />
        ))}
      </fieldset>
      <div className="ai-g-block tight ai-g-mix">
        {mixHeading && <p className="ai-g-label">Puzzle mix</p>}
        {mix}
        <p className="ai-g-help" data-testid="ai-mix-source">
          From your puzzle settings · change anytime
        </p>
      </div>
      <div className="ai-g-block tight">
        <CreditsCompact usage={usage} />
        <p className="ai-g-review">
          <TbInfoCircle size={14} aria-hidden="true" />
          <span>Please review AI-made content before you publish. KDP asks whether your book has AI-generated content when you publish it.</span>
        </p>
      </div>
    </>
  );
}

/** PM/AI/CreditsMeter · Compact (step 3 only). */
function CreditsCompact({ usage }: { usage: AiUsage | null }) {
  const left = usage?.creditsLeft ?? 0;
  const monthly = usage?.monthlyCredits || 40;
  return (
    <div className="ai-g-credits" data-testid="ai-credits-meter">
      <div className="ai-g-credits-row">
        <TbGauge size={16} aria-hidden="true" />
        <span className="ai-g-credits-title">AI credits</span>
        <span className="ai-g-spacer" />
        <span data-testid="ai-credits-left">{usage ? `${left} of ${monthly} credits left` : `– of ${monthly} credits left`}</span>
      </div>
      <div className="ai-g-track" role="progressbar" aria-label="AI credits left" aria-valuemin={0} aria-valuemax={monthly} aria-valuenow={left}>
        <span style={{ width: `${Math.max(0, Math.min(100, (left / monthly) * 100))}%` }} />
      </div>
      <p className="ai-g-help">1 credit per book draft · single regenerates are free</p>
    </div>
  );
}
