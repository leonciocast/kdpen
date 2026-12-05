"use client";
/**
 * Create with AI building blocks, from Booktol Designer's Figma (LHUbPjgNVPe7tL3VkNUERx):
 * PM/AI/CreditsMeter (384:4910), PM/AI/ItemRow (383:4926), the generating, error and used-up states
 * (389:7678, 389:7687, 389:7711, 392:7876) and the Step 1 "Create with AI" choice card.
 * Icons are Tabler (the Figma icon set), via react-icons/tb.
 */
import React, { useEffect, useRef, useState } from "react";
import { TbCheck, TbChevronDown, TbChevronRight, TbCircleCheck, TbInfoCircle, TbLoader2, TbMinus, TbPlus, TbRefresh, TbSparkles, TbWriting, TbX } from "react-icons/tb";
import { AiUsage, fetchThemeCheck, PRICING_URL, shortDay, THEME_CHIPS, useOpportunities, type ThemeCheckResult, type TrendingChip } from "./api";
import type { OppTool } from "@/lib/ai/opportunities/themes";

export const SparklesIcon = ({ size = 18 }: { size?: number }) => <TbSparkles className="ai-ico ai-sparkles" size={size} aria-hidden="true" />;

/** "Refreshes on the 1st of each month": the plan check has no billing date, so credits follow the calendar month. */
export function CreditsMeter({ usage }: { usage: AiUsage | null }) {
  const left = usage?.creditsLeft ?? 0;
  const monthly = usage?.monthlyCredits || 40;
  const usedUp = !!usage && left <= 0;
  return (
    <div className={`ai-meter${usedUp ? " used-up" : ""}`} data-testid="ai-credits-meter">
      <div className="ai-meter-head">
        <SparklesIcon />
        <span>AI credits this month</span>
      </div>
      <p className="ai-meter-count" data-testid="ai-credits-left">
        {usedUp ? "None left this month" : usage ? `${left} of ${monthly} credits left` : `– of ${monthly} credits left`}
      </p>
      <div className="ai-meter-track" role="progressbar" aria-label="AI credits left" aria-valuemin={0} aria-valuemax={monthly} aria-valuenow={left}>
        {!usedUp && <div className="ai-meter-fill" style={{ width: `${Math.max(0, Math.min(100, (left / monthly) * 100))}%` }} />}
      </div>
      <p className="ai-meter-note">{usedUp ? "You've used this month's AI credits. They refresh on the 1st of each month." : "Refreshes on the 1st of each month."}</p>
      <p className="ai-meter-note">1 credit per book draft · single regenerates are free</p>
    </div>
  );
}

export const ReviewNote = ({ className = "" }: { className?: string }) => (
  <div className={`ai-review-note ${className}`}>
    <TbInfoCircle className="ai-ico" size={16} aria-hidden="true" />
    <p>Please review AI-made content before you publish. KDP asks whether your book has AI-generated content when you publish it.</p>
  </div>
);

export const SideNote = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="ai-side-note">
    <p className="ai-side-note-title">{title}</p>
    <p>{children}</p>
  </div>
);

/** Form on the left, credits on the right (stacked under the form on phones). */
export function AiLayout({ side, children, gap = "form" }: { side: React.ReactNode; children: React.ReactNode; gap?: "form" | "preview" }) {
  return (
    <div className={`ai-layout ai-layout-${gap}`}>
      <div className="ai-main">{children}</div>
      <aside className="ai-side" aria-label="AI credits">
        {side}
      </aside>
    </div>
  );
}

/**
 * "What is your book about?" (Figma 403-7830 / 403-8021, components 400-7805): the label, then
 * Trending on Amazon (header with Updated date and info tooltip, then tag chips), then the evergreen
 * Suggested themes, then the input and its helper. Loading shows skeleton chips (403:9362); missing or
 * stale data keeps the evergreen chips with a quiet line (403:9749). Never an error on screen.
 */
export function ThemeField({ value, onChange, placeholder, helper, id = "ai-theme", tool }: { value: string; onChange: (v: string) => void; placeholder: string; helper: string; id?: string; tool?: OppTool }) {
  const opp = useOpportunities(tool);
  const trending = opp?.source === "amazon" ? opp.chips : [];
  const updated = opp?.source === "amazon" ? shortDay(opp.updated) : null;
  return (
    <div className="ai-field ai-field-tight">
      <label htmlFor={id} className="ai-label">
        What is your book about?
      </label>
      <div className="ai-chip-groups">
        {tool && (
          <div className="ai-chip-group" data-testid="ai-trending" aria-busy={!opp}>
            <div className="ai-trend-head">
              <p className="ai-suggest-label" id={`${id}-trending`}>
                Trending on Amazon
              </p>
              {opp && trending.length > 0 && (
                <span className="ai-trend-updated">
                  {updated && <>Updated {updated}</>}
                  <span className="ai-trend-info" tabIndex={0} role="button" aria-label="About trending themes" aria-describedby={`${id}-trend-tip`}>
                    <TbInfoCircle size={14} aria-hidden="true" />
                    <span className="ai-trend-tip" role="tooltip" id={`${id}-trend-tip`}>
                      {TRENDING_NOTE}
                    </span>
                  </span>
                </span>
              )}
            </div>
            {!opp ? (
              <div className="ai-chips" aria-hidden="true" data-testid="ai-trending-skeleton">
                {[120, 96, 132, 104, 88, 116].map((w, i) => (
                  <span key={i} className="ai-trend-skel" style={{ width: w }} />
                ))}
              </div>
            ) : trending.length > 0 ? (
              <div className="ai-chips" role="group" aria-labelledby={`${id}-trending`}>
                {trending.map((c) => (
                  <button key={c.theme} type="button" className={`ai-trend-chip${value === c.theme ? " on" : ""}`} onClick={() => onChange(c.theme)} aria-pressed={value === c.theme} data-testid="ai-trending-chip">
                    {c.theme}
                    {c.tag && <TrendTag tag={c.tag} />}
                  </button>
                ))}
              </div>
            ) : (
              <p className="ai-trend-none" data-testid="ai-trending-fallback">
                Trending themes aren&apos;t available right now.
              </p>
            )}
          </div>
        )}
        <div className="ai-chip-group">
          <p className="ai-suggest-label" id={`${id}-chips`}>
            Suggested themes
          </p>
          <div className="ai-chips" role="group" aria-labelledby={`${id}-chips`}>
            {(opp?.evergreen ?? THEME_CHIPS).map((t) => (
              <button key={t} type="button" className={`ai-chip${value === t ? " on" : ""}`} onClick={() => onChange(t)} aria-pressed={value === t} data-testid="ai-theme-chip">
                {t}
              </button>
            ))}
          </div>
        </div>
      </div>
      <input id={id} className="form-control ai-input" maxLength={120} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} autoFocus data-testid="ai-theme-input" />
      <p className="ai-helper">{helper}</p>
      {tool && opp?.check && <ThemeCheck tool={tool} value={value} onChange={onChange} />}
    </div>
  );
}

/** PM/AI/TrendChip tag pill (High demand / Low competition / Rising with its trending-up icon). */
function TrendTag({ tag }: { tag: NonNullable<TrendingChip["tag"]> }) {
  return (
    <span className={`ai-trend-tag ${tag === "High demand" ? "demand" : tag === "Rising" ? "rising" : "open"}`}>
      {tag === "Rising" && (
        <svg className="ai-trend-icon" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M1 9l3.5-3.5 2 2L11 3M7.5 3H11v3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
      {tag}
    </span>
  );
}

const LEVEL = { high: "High", medium: "Medium", low: "Low" } as const;

/**
 * DRAFT, needs a Booktol Designer frame before shipping (off unless OPPORTUNITIES_CHECK_ENABLED=1).
 * On-demand check of the theme the member typed, under the helper line, in the existing tag and
 * chip styles: demand, competition and rising, then up to 3 better themes that fill the field.
 */
function ThemeCheck({ tool, value, onChange }: { tool: OppTool; value: string; onChange: (v: string) => void }) {
  const [res, setRes] = useState<ThemeCheckResult | null>(null);
  const [busy, setBusy] = useState(false);
  const theme = value.trim();
  if (theme.length < 3) return null;
  const shown = res && res.theme === theme ? res : null; // editing the theme hides the old answer
  const run = async () => {
    setBusy(true);
    setRes(await fetchThemeCheck(tool, theme));
    setBusy(false);
  };
  const r = shown?.rating;
  const other = shown?.matchedTheme && shown.matchedTheme.toLowerCase() !== theme.toLowerCase() ? shown.matchedTheme : null;
  return (
    <div className="ai-themecheck" data-testid="ai-theme-check" aria-live="polite">
      {!shown && (
        <button type="button" className="ai-themecheck-link" onClick={run} disabled={busy} data-testid="ai-theme-check-run">
          {busy ? "Checking Amazon…" : <>Check &ldquo;{theme.length > 40 ? `${theme.slice(0, 40)}…` : theme}&rdquo; on Amazon</>}
        </button>
      )}
      {shown?.status === "rated" && r && (
        <div className="ai-themecheck-row" data-testid="ai-theme-check-rating">
          <span className="ai-themecheck-title">On Amazon{other ? ` (${other})` : ""}</span>
          <span className={`ai-trend-tag ${r.demand === "high" ? "demand" : "neutral"}`}>{LEVEL[r.demand]} demand</span>
          <span className={`ai-trend-tag ${r.competition === "low" ? "open" : "neutral"}`}>{LEVEL[r.competition]} competition</span>
          {r.rising && <TrendTag tag="Rising" />}
        </div>
      )}
      {shown?.status === "unknown" && <p className="ai-themecheck-note">Not enough Amazon data for this theme yet.</p>}
      {shown?.status === "unavailable" && <p className="ai-themecheck-note">The Amazon check isn&apos;t available right now.</p>}
      {shown && shown.alternatives.length > 0 && (
        <div className="ai-themecheck-row">
          <span className="ai-themecheck-title">Try instead</span>
          {shown.alternatives.map((a) => (
            <button key={a.theme} type="button" className="ai-trend-chip" onClick={() => onChange(a.theme)} data-testid="ai-theme-check-alt">
              {a.theme}
              {a.tag && <TrendTag tag={a.tag} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Tooltip copy. Says what the data is: Booktol's daily scan of Amazon bestseller lists and book searches. */
export const TRENDING_NOTE = "Based on Booktol's daily scan of Amazon bestseller lists and search suggestions.";

export function SelectField<T extends string>({ id, label, value, options, onChange, helper }: { id: string; label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void; helper?: string }) {
  return (
    <div className="ai-field ai-field-tight ai-flex1">
      <label htmlFor={id} className="ai-label">
        {label}
      </label>
      <div className="ai-select">
        <select id={id} className="form-select ai-input" value={value} onChange={(e) => onChange(e.target.value as T)}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <TbChevronDown className="ai-ico" size={20} aria-hidden="true" />
      </div>
      {helper && <p className="ai-helper">{helper}</p>}
    </div>
  );
}

export function NumberStepper({ id, value, min, max, onChange, label }: { id: string; value: number; min: number; max: number; onChange: (v: number) => void; label: string }) {
  const set = (v: number) => onChange(Math.max(min, Math.min(max, Math.round(Number.isFinite(v) ? v : min))));
  return (
    <div className="ai-stepper">
      <button type="button" onClick={() => set(value - 1)} disabled={value <= min} aria-label={`Fewer ${label}`}>
        <TbMinus className="ai-ico" size={16} aria-hidden="true" />
      </button>
      <input id={id} type="number" inputMode="numeric" min={min} max={max} value={value} onChange={(e) => set(Number(e.target.value))} data-testid={id} />
      <button type="button" onClick={() => set(value + 1)} disabled={value >= max} aria-label={`More ${label}`}>
        <TbPlus className="ai-ico" size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

export const Check = ({ label, checked, onChange, id }: { label: string; checked: boolean; onChange: (v: boolean) => void; id: string }) => (
  <label className="ai-check" htmlFor={id}>
    <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    <span className="ai-check-box" aria-hidden="true">
      {checked && <TbCheck size={14} />}
    </span>
    <span>{label}</span>
  </label>
);

export type RowState = "default" | "editing" | "regenerating" | "failed";

/** PM/AI/ItemRow: label (optional) + value, with regenerate / edit / remove, or save / cancel while editing. */
export function ItemRow(props: {
  label?: React.ReactNode;
  value: string;
  state: RowState;
  layout?: "inline" | "stacked";
  draft?: string;
  onDraft?: (v: string) => void;
  onRegenerate?: () => void;
  onEdit: () => void;
  onRemove: () => void;
  onSave: () => void;
  onCancel: () => void;
  canRegenerate: boolean;
  multiline?: boolean;
  /** Editing the label too (a new crossword word). */
  labelDraft?: string;
  onLabelDraft?: (v: string) => void;
  name: string;
  testId?: string;
}) {
  const { label, value, state, layout = "inline", draft = "", onDraft, multiline, name } = props;
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  useEffect(() => {
    if (state === "editing") ref.current?.focus();
  }, [state]);
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") props.onCancel();
    if (e.key === "Enter" && !e.shiftKey && !(multiline && !(e.ctrlKey || e.metaKey))) {
      e.preventDefault();
      e.stopPropagation();
      props.onSave();
    }
  };
  if (state === "failed")
    return (
      <div className="ai-row ai-row-failed" data-testid={props.testId}>
        {label !== undefined && <span className="ai-row-label">{label}</span>}
        <span className="ai-row-text">{value}</span>
        <span className="ai-spacer" />
        <span className="ai-row-fail">Couldn&apos;t write a new one.</span>
        <button type="button" className="ai-text-btn" onClick={props.onRegenerate}>
          <TbRefresh className="ai-ico" size={20} aria-hidden="true" /> Try again
        </button>
      </div>
    );
  const editingLabel = state === "editing" && props.onLabelDraft;
  return (
    <div className={`ai-row ai-row-${layout} ${state === "editing" ? "editing" : ""}`} data-testid={props.testId}>
      <div className="ai-row-content">
        {label !== undefined &&
          (editingLabel ? (
            <input className="ai-row-input ai-row-label-input" value={props.labelDraft ?? ""} onChange={(e) => props.onLabelDraft?.(e.target.value)} onKeyDown={keys} placeholder="WORD" aria-label="Word" maxLength={24} />
          ) : (
            <span className="ai-row-label">{label}</span>
          ))}
        <div className={`ai-row-value ${state}`}>
          {state === "regenerating" ? (
            <>
              <TbLoader2 className="ai-ico ai-spin" size={16} aria-hidden="true" />
              <span className="ai-row-muted" role="status">
                Writing a new one…
              </span>
            </>
          ) : state === "editing" ? (
            multiline ? (
              <textarea ref={ref} className="ai-row-input" rows={3} value={draft} onChange={(e) => onDraft?.(e.target.value)} onKeyDown={keys} aria-label={`Edit ${name}`} />
            ) : (
              <input ref={ref} className="ai-row-input" value={draft} onChange={(e) => onDraft?.(e.target.value)} onKeyDown={keys} aria-label={`Edit ${name}`} />
            )
          ) : (
            <span className="ai-row-text">{value}</span>
          )}
        </div>
      </div>
      {state === "default" && (
        <div className="ai-row-actions">
          {props.onRegenerate && (
            <button type="button" className="ai-icon-btn" onClick={props.onRegenerate} disabled={!props.canRegenerate} aria-label={`Regenerate ${name}`} title={props.canRegenerate ? "Regenerate" : "This month's free regenerates are used"}>
              <TbRefresh className="ai-ico" size={17} />
            </button>
          )}
          <button type="button" className="ai-icon-btn" onClick={props.onEdit} aria-label={`Edit ${name}`} title="Edit">
            <TbWriting className="ai-ico" size={17} />
          </button>
          <button type="button" className="ai-icon-btn" onClick={props.onRemove} aria-label={`Remove ${name}`} title="Remove">
            <TbX className="ai-ico" size={17} />
          </button>
        </div>
      )}
      {state === "editing" && (
        <div className="ai-row-actions">
          <button type="button" className="ai-icon-btn primary" onClick={props.onSave} aria-label={`Save ${name}`} title="Save">
            <TbCheck className="ai-ico" size={17} />
          </button>
          <button type="button" className="ai-icon-btn" onClick={props.onCancel} aria-label="Cancel" title="Cancel">
            <TbX className="ai-ico" size={17} />
          </button>
        </div>
      )}
    </div>
  );
}

export function TextBtn({ icon, children, onClick, disabled, testId }: { icon?: "refresh" | "plus"; children: React.ReactNode; onClick: () => void; disabled?: boolean; testId?: string }) {
  return (
    <button type="button" className="ai-text-btn" onClick={onClick} disabled={disabled} data-testid={testId}>
      {icon === "refresh" ? <TbRefresh className="ai-ico" size={20} aria-hidden="true" /> : icon === "plus" ? <TbPlus className="ai-ico" size={20} aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

export function IconBtn({ kind, label, onClick }: { kind: "edit" | "remove"; label: string; onClick: () => void }) {
  return (
    <button type="button" className="ai-icon-btn" onClick={onClick} aria-label={label} title={kind === "edit" ? "Rename" : "Remove"}>
      {kind === "edit" ? <TbWriting className="ai-ico" size={17} /> : <TbX className="ai-ico" size={17} />}
    </button>
  );
}

/** "Your AI word lists · 2 themes · 12 words ……… Regenerate all", plus the free-regenerates-used note. */
export function PreviewToolbar({ title, count, onRegenerateAll, regenLimit, canRegenerateAll }: { title: string; count?: string; onRegenerateAll: () => void; regenLimit: boolean; canRegenerateAll: boolean }) {
  return (
    <>
      <div className="ai-toolbar">
        <h3 className="ai-toolbar-title">{title}</h3>
        {count && <span className="ai-toolbar-count">{count}</span>}
        <span className="ai-spacer" />
        <TextBtn icon="refresh" onClick={onRegenerateAll} disabled={!canRegenerateAll} testId="ai-regenerate-all">
          Regenerate all
        </TextBtn>
      </div>
      {regenLimit && (
        <div className="ai-limit-note" role="status" data-testid="ai-regen-limit">
          <TbInfoCircle className="ai-ico" size={16} aria-hidden="true" />
          <p>You&apos;ve used this month&apos;s free regenerates. Regenerate all still works with a credit.</p>
        </div>
      )}
    </>
  );
}

export interface GenStep {
  label: string;
}
/** Step list + indeterminate bar (no percentages) + Cancel. */
export function Generating({ steps, current, onCancel }: { steps: string[]; current: number; onCancel: () => void }) {
  return (
    <div className="ai-generating" data-testid="ai-generating">
      <ol className="ai-gen-steps">
        {steps.map((s, i) => (
          <li key={s} className={i < current ? "done" : i === current ? "working" : "upcoming"}>
            {i < current ? <TbCircleCheck className="ai-ico" size={20} aria-hidden="true" /> : i === current ? <TbLoader2 className="ai-ico ai-spin" size={20} aria-hidden="true" /> : <span className="ai-gen-dot" aria-hidden="true" />}
            <span>{s}</span>
          </li>
        ))}
      </ol>
      <div className="ai-indeterminate" role="progressbar" aria-label="Working">
        <span />
      </div>
      <div className="ai-gen-row">
        <p>This can take a moment. You can keep using the page or cancel.</p>
        <button type="button" className="btn btn-sm btn-outline-primary" onClick={onCancel} data-testid="ai-cancel">
          Cancel
        </button>
      </div>
    </div>
  );
}

/** The gentle error state. `charged`: the run's credit was already used, so say Try again is free. */
export function ErrorState({ onRetry, onOther, otherLabel, charged }: { onRetry: () => void; onOther: () => void; otherLabel: string; charged?: boolean }) {
  return (
    <div className="ai-message" data-testid="ai-error">
      <span className="ai-message-icon">
        <TbRefresh className="ai-ico" size={24} aria-hidden="true" />
      </span>
      <h2 className="ai-message-title">That didn&apos;t work this time</h2>
      <p className="ai-message-text">Booktol couldn&apos;t finish creating your content just now. Your theme and settings are saved, so you can try again.</p>
      <p className="ai-message-note">{charged ? "Trying again won't use another credit." : "This didn't use a credit."}</p>
      <div className="ai-message-actions">
        <button type="button" className="btn btn-primary" onClick={onRetry} data-testid="ai-try-again">
          <TbRefresh className="ai-ico" size={24} aria-hidden="true" /> Try again
        </button>
        <button type="button" className="btn ai-text-btn ai-text-btn-md" onClick={onOther}>
          {otherLabel}
        </button>
      </div>
    </div>
  );
}

export function UsedUpState({ usage, onOther, otherLabel, text }: { usage: AiUsage | null; onOther: () => void; otherLabel: string; text: string }) {
  return (
    <div className="ai-used-up" data-testid="ai-used-up">
      <div className="ai-message ai-message-top">
        <span className="ai-message-icon">
          <SparklesIcon size={24} />
        </span>
        <h2 className="ai-message-title">You&apos;ve used this month&apos;s AI credits</h2>
        <p className="ai-message-text">{text}</p>
      </div>
      <CreditsMeter usage={usage ? { ...usage, creditsLeft: 0 } : usage} />
      <div className="ai-message-actions">
        <button type="button" className="btn btn-primary" onClick={onOther}>
          {otherLabel}
        </button>
        <a className="btn ai-text-btn ai-text-btn-md" href={PRICING_URL} data-testid="ai-see-plans">
          See plans
        </a>
      </div>
    </div>
  );
}

/** Step 1 "Create with AI" card. Hidden entirely while Create with AI is off on the server. */
export function AiChoiceCard({ usage, text, cta, onPick, selected, divider }: { usage: AiUsage | null; text: string; cta: string; onPick: () => void; selected?: boolean; divider?: boolean }) {
  if (!usage?.enabled) return null;
  const usedUp = usage.creditsLeft <= 0;
  return (
    <>
      {divider && (
        <div className="ai-divider" role="separator">
          <span>Optional</span>
        </div>
      )}
      {usedUp ? (
        <div className="pg-choice-card ai-choice ai-choice-used" data-testid="choose-ai" aria-disabled="true">
          <span className="ai-choice-top">
            <span className="pg-icon-badge">
              <SparklesIcon size={22} />
            </span>
            <span className="ai-spacer" />
            <span className="ai-choice-status">None left this month</span>
          </span>
          <span className="pg-choice-title">Create with AI</span>
          <span className="pg-choice-text">You&apos;ve used this month&apos;s AI credits. They refresh on the 1st of each month.</span>
        </div>
      ) : (
        <button type="button" role="radio" aria-checked={!!selected} className={`pg-choice-card ai-choice ${selected ? "selected" : ""}`} onClick={onPick} data-testid="choose-ai">
          <span className="ai-choice-top">
            <span className="pg-icon-badge">
              <SparklesIcon size={22} />
            </span>
            <span className="ai-spacer" />
            <span className="ai-new-badge">New</span>
            {selected && <TbCircleCheck className="ai-ico ai-selected-mark" size={22} aria-label="Selected" />}
          </span>
          <span className="pg-choice-title">Create with AI</span>
          <span className="pg-choice-text">{text}</span>
          <span className="pg-cta">
            {cta} <TbChevronRight className="ai-ico" size={16} aria-hidden="true" />
          </span>
        </button>
      )}
    </>
  );
}

export const SummaryRow = ({ label, value }: { label: string; value: string }) => (
  <div className="ai-summary-row">
    <span>{label}</span>
    <span className="ai-spacer" />
    <strong>{value}</strong>
  </div>
);
