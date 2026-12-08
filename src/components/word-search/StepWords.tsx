"use client";
import React, { useMemo, useState } from "react";
import { BsClipboardCheck, BsDownload, BsKeyboard, BsListUl, BsMagic, BsPlusLg, BsSearch, BsTrash, BsUpload } from "react-icons/bs";
import { DraftTheme, PasteBox, PasteReview, draftsFrom, pasteTotals } from "@/components/ui/SmartPaste";
import { PASTE_EXAMPLE, lettersOf, parsePasted } from "@/lib/paste/parse";
import { Panel } from "@/components/ui/Panel";
import { ChoiceCards, FINISH, FlowCtl, Question, QuestionFlow } from "@/components/ui/Flow";
import { toast } from "react-toastify";
import CsvDrop, { downloadText } from "@/components/ui/CsvDrop";
import { tidyHandlers } from "@/components/ui/tidyText";
import { tidyLines, tidySpaces } from "@/lib/text";
import { gridForm } from "@/lib/wordsearch/engine";
import { WordsLanguageToggle, useWordsLanguage } from "@/components/ui/WordsLanguage";
import { foldAccents } from "@/lib/wordsLang";
import { LIMITS } from "@/lib/limits";
import { CsvEntry, csvRowsToEntries, entriesToCsv, normalizeEntry, parseWords, tokenize } from "@/lib/wordsearch/words";
import { SAMPLE_WORDS, WordEntry } from "./model";
import { AiChoiceCard } from "@/components/ai/parts";
import { useAiUsage } from "@/components/ai/api";
import { Level, useListAi } from "@/components/ai/ListAi";

interface Props {
  entries: WordEntry[];
  setEntries: React.Dispatch<React.SetStateAction<WordEntry[]>>;
  flow: FlowCtl;
  /** Words per puzzle (puzzle settings), so the paste review can count puzzles. */
  wordsPerPuzzle?: number;
  /** Fixed grid size from the settings, or undefined for automatic sizes. */
  fixedGrid?: number;
  /** Create with AI: the difficulty picked there also sets Step 2's difficulty. */
  onAiLevel?: (l: Level) => void;
  /** Step 2's current difficulty: Create with AI step 3 starts from it and stays in sync. */
  aiLevel?: Level;
}

type Mode = "paste" | "type" | "upload" | "ai";

const SHOW = 200;

export default function StepWords({ entries, setEntries, flow, wordsPerPuzzle = 20, fixedGrid, onAiLevel, aiLevel }: Props) {
  const { lang } = useWordsLanguage("word-search");
  const [input, setInput] = useState("");
  const [theme, setTheme] = useState("");
  const [query, setQuery] = useState("");
  const [themeFilter, setThemeFilter] = useState<string>("");
  const [renamingTheme, setRenamingTheme] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [mode, setMode] = useState<Mode>(flow.sub === "upload" ? "upload" : flow.sub === "type" || flow.sub === "theme" ? "type" : flow.sub === "ai" || flow.sub === "ai-check" ? "ai" : "paste");
  const [picked, setPicked] = useState<Mode | null>(null);
  const [pasted, setPasted] = useState("");
  const [drafts, setDrafts] = useState<DraftTheme[]>([]);
  const longAt = fixedGrid ?? 10;
  const longNote = (n: number, count: number) =>
    fixedGrid ? `${count === 1 ? "It's" : "They're"} longer than your ${fixedGrid}×${fixedGrid} grid, so that puzzle's grid grows to ${n}×${n}.` : `${count === 1 ? "It makes" : "They make"} that puzzle's grid at least ${n}×${n}. Shorter words keep grids small.`;
  const totals = pasteTotals(drafts, wordsPerPuzzle);

  /** Pasted themes → the word list. The same word may sit in two themes; repeats within a theme are skipped. */
  const addThemed = (themes: DraftTheme[]) => {
    const seen = new Set(entries.map((e) => `${(e.theme ?? "").toLowerCase()}\u0001${lettersOf(e.word)}`));
    const out: WordEntry[] = [];
    let skipped = 0;
    for (const t of themes) {
      const name = tidySpaces(t.name);
      for (const it of t.items) {
        const key = `${name.toLowerCase()}\u0001${lettersOf(it.word)}`;
        if (seen.has(key)) {
          skipped++;
          continue;
        }
        if (entries.length + out.length >= LIMITS.maxWords) break;
        seen.add(key);
        out.push(name ? { word: it.word, theme: name } : { word: it.word });
      }
    }
    if (entries.length + out.length >= LIMITS.maxWords) toast.error(`You've reached the limit of ${LIMITS.maxWords.toLocaleString()} words.`);
    if (skipped) toast.info(`${skipped.toLocaleString()} ${skipped === 1 ? "word was" : "words were"} already in your list.`);
    if (out.length) {
      setEntries((prev) => [...prev, ...out]);
      toast.success(`Added ${out.length.toLocaleString()} words in ${themes.filter((t) => t.items.length).length} ${themes.length === 1 ? "theme" : "themes"}.`);
    }
    return out.length;
  };

  const addEntries = (list: CsvEntry[], source: "typed" | "csv") => {
    const t0 = performance.now();
    const existing = entries.map((e) => e.word);
    const res = parseWords(
      list.map((e) => e.word),
      existing,
      LIMITS.maxGridSize,
      LIMITS.maxWords,
      lang
    );
    const themeOf = new Map<string, string | undefined>();
    for (const e of list) {
      const key = normalizeEntry(e.word, lang);
      if (!themeOf.has(key)) themeOf.set(key, e.theme ? tidySpaces(e.theme) : undefined);
    }
    res.errors.slice(0, 4).forEach((m) => toast.error(m));
    if (res.errors.length > 4) toast.error(`…and ${res.errors.length - 4} more entries couldn't be added.`);
    res.skipped.slice(0, 3).forEach((m) => toast.warning(m));
    if (res.skipped.length > 3) toast.warning(`…and ${res.skipped.length - 3} more were skipped.`);
    if (res.limitReached) toast.error(`You've reached the limit of ${LIMITS.maxWords.toLocaleString()} words.`);
    if (res.added.length) {
      const added = res.added.map((w) => {
        const th = themeOf.get(w);
        return th ? { word: w, theme: th } : { word: w };
      });
      setEntries((prev) => [...prev, ...added]);
      const ms = Math.round(performance.now() - t0);
      toast.success(`Added ${res.added.length.toLocaleString()} ${res.added.length === 1 ? "entry" : "entries"}${source === "csv" ? ` from your file (${ms} ms)` : ""}.`);
    }
    return res;
  };

  /** Adds what was typed (with the theme, if any). Returns where to go next. */
  const addTyped = (withTheme: boolean): string => {
    const tokens = tokenize(input);
    if (!tokens.length) return "list";
    const th = withTheme ? tidySpaces(theme) : "";
    const res = addEntries(
      tokens.map((w) => (th ? { word: w, theme: th } : { word: w })),
      "typed"
    );
    setInput(tidyLines(res.rejected.join("\n")));
    if (!res.added.length && res.rejected.length) return "type";
    setTheme("");
    return "list";
  };

  const handleCsv = (rows: string[][]) => {
    const { entries: list, error } = csvRowsToEntries(rows);
    if (error) return toast.error(error);
    if (!list.length) return toast.error("No valid words found in the file.");
    const res = addEntries(list, "csv");
    if (res.added.length) flow.setSub("list");
  };

  const themes = useMemo(() => new Set(entries.map((e) => e.theme).filter(Boolean)).size, [entries]);
  const filtered = useMemo(() => {
    const q = foldAccents(query.trim());
    const list = entries.map((e, i) => ({ ...e, i }));
    return q ? list.filter((e) => foldAccents(e.word).includes(q) || (e.theme ?? "").toUpperCase().includes(q)) : list;
  }, [entries, query]);
  const typedCount = useMemo(() => tokenize(input).length, [input]);
  const { usage } = useAiUsage();
  const ai = useListAi({
    tool: "word-search",
    flow,
    wordsPerPuzzle,
    maxLetters: Math.min(15, fixedGrid ?? 15),
    onLevel: onAiLevel,
    level: aiLevel,
    keep: (themes) => addThemed(themes.map((t, i) => ({ id: -1 - i, name: t.name, items: t.items, duplicates: [], rejected: [] }))),
  });

  const how: Question = {
    key: "how",
    title: "How would you like to add your words?",
    lead: "Pick one. You can always add more words later.",
    hideNext: true,
    body: (
      <>
        <ChoiceCards
          label="How do you want to add words?"
          value={picked}
          onPick={(v) => {
            setPicked(v);
            setMode(v);
            flow.setSub(v);
          }}
          cols={3}
          options={[
            { value: "paste", title: "Paste a list. I'll find the themes", text: "Paste words in any format, with theme names above them. Each theme becomes its own titled puzzles.", icon: <BsClipboardCheck />, testId: "choose-paste", badge: "Recommended", cta: "Paste my list" },
            { value: "type", title: "One theme for everything", text: "Type or paste words, one per line, and give them all one theme name (or none).", icon: <BsKeyboard />, testId: "choose-type", cta: "Type my words" },
            { value: "upload", title: "Upload a CSV file", text: "A spreadsheet with words and an optional theme column. Up to 20,000 words.", icon: <BsUpload />, testId: "choose-upload", cta: "Upload a file" },
          ]}
        />
        <div className="ai-choice-wrap">
          <AiChoiceCard
            usage={usage}
            selected={picked === "ai"}
            text="Describe a theme and Booktol suggests themed word lists. You check and edit every word."
            cta="Create with AI"
            onPick={() => {
              setPicked("ai");
              setMode("ai");
              flow.setSub("ai");
            }}
          />
        </div>
        <div className="pg-q-note">
          {entries.length > 0 ? (
            <>
              <span>You already have {entries.length.toLocaleString()} words.</span>
              <button type="button" className="pg-link-btn" onClick={() => flow.setSub("list")} data-testid="see-list">
                <BsListUl /> See my list
              </button>
            </>
          ) : (
            <>
              <span>Just exploring?</span>
              <button
                type="button"
                className="pg-link-btn"
                onClick={() => {
                  addEntries(SAMPLE_WORDS.map((w) => ({ word: w, theme: "Summer Fun" })), "typed");
                  flow.setSub("list");
                }}
              >
                <BsMagic /> Use a sample list
              </button>
            </>
          )}
        </div>
      </>
    ),
  };

  const paste: Question = {
    key: "paste",
    wide: true,
    title: "Paste your word list",
    lead: "Any format works: numbered or bulleted lists, commas, tabs, a spreadsheet or a CSV. Put each theme name above its words and we'll sort everything out.",
    canNext: pasted.trim().length > 0,
    blockedHint: "Paste your list, or press Paste example",
    nextLabel: "Find my themes",
    nextTestId: "paste-next",
    onNext: () => {
      const res = parsePasted(pasted, { maxLetters: LIMITS.maxGridSize, lang });
      const found = res.themes.reduce((n, t) => n + t.items.length, 0);
      if (!found) {
        toast.error("We couldn't find any words in that text. Put one word or phrase per line.");
        return false;
      }
      setDrafts(draftsFrom(res));
      return "review";
    },
    body: <PasteBox value={pasted} onChange={setPasted} example={PASTE_EXAMPLE} maxLetters={LIMITS.maxGridSize} lang={lang} />,
  };

  const review: Question = {
    key: "review",
    wide: true,
    title: "Check your themes",
    lead: "Each theme becomes its own titled puzzles. Click a name or a word to change it.",
    canNext: totals.words > 0 && drafts.every((t) => !t.items.length || t.name.trim()),
    blockedHint: totals.words ? "Give every theme a name" : "There are no words left",
    nextLabel: `Add ${totals.words.toLocaleString()} words`,
    nextTestId: "paste-apply",
    enter: false,
    onNext: () => {
      if (!addThemed(drafts) && !entries.length) return false;
      return FINISH;
    },
    body: <PasteReview themes={drafts} setThemes={setDrafts} wordsPerPuzzle={wordsPerPuzzle} longAt={longAt} longNote={longNote} maxLetters={LIMITS.maxGridSize} lang={lang} />,
  };

  const type: Question = {
    key: "type",
    title: "Type your words",
    lead: "One word or phrase per line. Phrases like ICE CREAM are hidden in the grid without the space.",
    canNext: typedCount > 0 || entries.length > 0,
    blockedHint: "Type at least one word to continue",
    hint: typedCount ? `${typedCount.toLocaleString()} ${typedCount === 1 ? "word" : "words"} typed` : undefined,
    onNext: () => (typedCount ? undefined : "list"),
    body: (
      <>
        <label htmlFor="wordInput" className="visually-hidden">
          Words and phrases
        </label>
        <textarea id="wordInput" className="form-control pg-big-input" rows={9} placeholder={lang === "es" ? "For example:\nHELADO\nCORAZÓN\nPELOTA DE PLAYA" : "For example:\nICE CREAM\nSUNSHINE\nBEACH BALL"} value={input} onChange={(e) => setInput(e.target.value)} {...tidyHandlers(setInput)} autoFocus />
        <div className="form-text">
          {lang === "es" ? "Letters (accents and Ñ are fine), numbers, spaces and hyphens." : "Letters, numbers, Ñ, spaces and hyphens."} Up to {LIMITS.maxGridSize} letters each. Tip: <span className="pg-kbd">Ctrl</span> + <span className="pg-kbd">Enter</span> goes to the next question.
        </div>
      </>
    ),
  };

  const themeQ: Question = {
    key: "theme",
    title: "Give these words a theme",
    optional: true,
    lead: "Words with the same theme get their own titled puzzles, like “Ocean 1” and “Ocean 2”. No theme? Just skip.",
    nextLabel: "Add to my list",
    skipLabel: "Skip, no theme",
    onNext: () => addTyped(true),
    onSkip: () => addTyped(false),
    body: (
      <>
        <label htmlFor="themeInput" className="visually-hidden">
          Theme or puzzle title
        </label>
        <input id="themeInput" className="form-control form-control-lg pg-big-input" maxLength={60} placeholder="e.g. Ocean Animals" value={theme} onChange={(e) => setTheme(e.target.value)} autoFocus style={{ maxWidth: 480 }} />
      </>
    ),
  };

  const upload: Question = {
    key: "upload",
    title: "Choose your file",
    lead: "A .csv or .txt file. Column 1: the word or phrase. Column 2 (optional): a theme or puzzle title.",
    canNext: entries.length > 0,
    blockedHint: "Choose a file to continue",
    onNext: () => "list",
    body: (
      <>
        <CsvDrop onRows={handleCsv} label="Click to choose a file, or drop it here" hint={`Up to ${LIMITS.maxWords.toLocaleString()} words. Imports in about a second.`} />
        <div className="pg-q-note">
          <span>Not sure about the format?</span>
          <button type="button" className="pg-link-btn" onClick={() => downloadText("word-search-template.csv", entriesToCsv([{ word: "ICE CREAM", theme: "Summer" }, { word: "WHALE", theme: "Ocean" }]))}>
            <BsDownload /> Download an example file
          </button>
        </div>
      </>
    ),
  };

  const list: Question = {
    key: "list",
    wide: true,
    title: "Check your list",
    lead: "Remove any word you don't want, or add more. When it looks good, press Next.",
    canNext: entries.length > 0,
    blockedHint: "Your list is empty. Press Add more words.",
    hint: `${entries.length.toLocaleString()} ${entries.length === 1 ? "word" : "words"} in your list`,
    nextLabel: "Puzzle settings",
    onNext: () => FINISH,
    body: (
      <Panel
        tone="result"
        title={
          <>
            Your list{" "}
            <span className="pg-badge neutral" data-testid="word-count">
              {entries.length.toLocaleString()} / {LIMITS.maxWords.toLocaleString()}
            </span>
            {themes > 0 && <span className="pg-badge info">{themes} {themes === 1 ? "theme" : "themes"}</span>}
          </>
        }
        icon={<BsListUl />}
        aside={
          <>
            <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => flow.setSub("how")} data-testid="add-more">
              <BsPlusLg /> Add more words
            </button>
            {entries.length > 0 && (
              <>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => downloadText("word-search-words.csv", entriesToCsv(entries))} title="Download your list as a CSV file">
                  <BsDownload /> CSV
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm text-danger"
                  onClick={() => {
                    if (window.confirm(`Remove all ${entries.length.toLocaleString()} words from the list?`)) setEntries([]);
                  }}
                >
                  <BsTrash /> Clear
                </button>
              </>
            )}
          </>
        }
      >
        {entries.length === 0 ? (
          <div className="pg-empty-pointer" data-testid="empty-list">
            <span className="pg-icon-badge">
              <BsPlusLg />
            </span>
            <h4>Your list is empty</h4>
            <p>
              Press <b>Add more words</b> to paste, type or upload your words.
            </p>
          </div>
        ) : (
          <>
            {(() => {
              const distinctThemes = Array.from(new Set(entries.map((e) => (e.theme ?? "").trim()).filter(Boolean)));
              if (!distinctThemes.length) return null;
              return (
                <div className="mb-2 d-flex flex-wrap align-items-center gap-1" data-testid="stepwords-theme-bar">
                  <button
                    type="button"
                    className={`bt-theme-chip ${themeFilter === "" ? "border-primary text-primary" : ""}`}
                    onClick={() => setThemeFilter("")}
                  >
                    All themes ({entries.length})
                  </button>
                  {distinctThemes.map((th) => {
                    const cnt = entries.filter((e) => (e.theme ?? "").trim() === th).length;
                    const active = themeFilter === th;
                    return (
                      <button
                        key={th}
                        type="button"
                        className={`bt-theme-chip ${active ? "border-primary text-primary" : ""}`}
                        onClick={() => setThemeFilter(active ? "" : th)}
                      >
                        {th} ({cnt})
                      </button>
                    );
                  })}
                  {themeFilter && renamingTheme !== themeFilter && (
                    <>
                      <button
                        type="button"
                        className="btn btn-light btn-sm py-0 px-2 ms-auto"
                        onClick={() => {
                          setRenamingTheme(themeFilter);
                          setRenameText(themeFilter);
                        }}
                      >
                        Rename &ldquo;{themeFilter}&rdquo;
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm text-danger py-0 px-2"
                        onClick={() => {
                          setEntries((prev) => prev.filter((e) => (e.theme ?? "").trim() !== themeFilter));
                          setThemeFilter("");
                        }}
                      >
                        Remove theme
                      </button>
                    </>
                  )}
                  {renamingTheme && (
                    <div className="d-flex align-items-center gap-1 ms-auto">
                      <input
                        className="form-control form-control-sm"
                        style={{ width: 170 }}
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        aria-label="New theme name"
                      />
                      <button
                        type="button"
                        className="btn btn-primary btn-sm py-0 px-2"
                        onClick={() => {
                          const clean = tidySpaces(renameText);
                          if (clean && clean !== renamingTheme) {
                            setEntries((prev) =>
                              prev.map((e) => ((e.theme ?? "").trim() === renamingTheme ? { ...e, theme: clean } : e)),
                            );
                            setThemeFilter(clean);
                          }
                          setRenamingTheme(null);
                        }}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className="btn btn-light btn-sm py-0 px-2"
                        onClick={() => setRenamingTheme(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}
            {entries.length > 12 && (
              <div className="input-group input-group-sm mb-2">
                <span className="input-group-text">
                  <BsSearch />
                </span>
                <input className="form-control" placeholder="Search words or themes" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search your list" />
              </div>
            )}
            <div className="pg-list pg-list-tall" data-testid="word-list">
              {filtered
                .filter((e) => !themeFilter || (e.theme ?? "").trim() === themeFilter)
                .slice(0, SHOW)
                .map((e) => (
                <div className="pg-list-row" key={`${e.i}:${e.word}`}>
                  <span className="pg-num">{e.i + 1}</span>
                  <span className="flex-grow-1 fw-semibold">
                    {e.word}
                    {gridForm(e.word) !== e.word ? <span className="text-muted small fw-normal ms-2">grid: {gridForm(e.word)}</span> : null}
                  </span>
                  {e.theme && (
                    <span className="pg-badge neutral text-truncate" style={{ maxWidth: 160 }}>
                      {e.theme}
                    </span>
                  )}
                  <span className="small text-muted" title="Letters in the grid">
                    {gridForm(e.word).length}
                  </span>
                  <button type="button" className="btn btn-ghost btn-icon" aria-label={`Remove ${e.word}`} onClick={() => setEntries((prev) => prev.filter((_, j) => j !== e.i))}>
                    <BsTrash />
                  </button>
                </div>
              ))}
            </div>
            {filtered.length > SHOW && (
              <div className="form-text">
                Showing {SHOW} of {filtered.length.toLocaleString()}. Use search to find a word.
              </div>
            )}
          </>
        )}
      </Panel>
    ),
  };

  const questions = [how, ...(mode === "paste" ? [paste, review] : mode === "type" ? [type, themeQ] : mode === "ai" ? [ai.prompt, ai.check] : [upload]), list];
  // "Words: English | Spanish" sits on every manual question; the AI screens carry the same choice in their own step 1.
  return <QuestionFlow questions={questions.map((q) => (q.key === "ai" || q.key === "ai-check" ? { ...q, toolbar: null } : q))} flow={flow} toolbar={<WordsLanguageToggle tool="word-search" />} />;
}
