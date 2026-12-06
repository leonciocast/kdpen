/**
 * Full matrix through the real app UI: word search, crossword and Sudoku × every way of adding content
 * (dynamic themes by paste, one steady theme, file import, Create with AI) × English and Spanish.
 * Each cell walks the wizard, builds the book with the real worker, downloads the PDF from Export and
 * checks the PDF (scripts/matrix/pdfcheck.ts). Needs the app on the test sign-in with BEDROCK_MOCK=1.
 *   BASE_URL=http://localhost:3010 OUT=/tmp/matrix npx tsx scripts/matrix-check.mts [--only id1,id2] [--workers 3]
 */
import { chromium, type Browser, type Page } from "playwright";
import { signIn } from "./lib/e2e-signin.mjs";
import fs from "node:fs";
import path from "node:path";
import { checkPdf, type Expect, type Report } from "./matrix/pdfcheck";
import { CW_THEMES, WS_STEADY_NAME, WS_STEADY_WORDS, WS_THEMES, cwCsv, cwMd, cwPlain, cwTsv, flatClues, wsCsv, wsMd, wsPlain, wsTsv, type Lang } from "./matrix/data";
import { makeDocx } from "./matrix/docx";
import { gridLetters } from "../src/lib/wordsLang";

const BASE = process.env.BASE_URL ?? "http://localhost:3010";
const OUT = process.env.OUT ?? "review/matrix";
const arg = (k: string, d?: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i < 0 ? d : process.argv[i + 1];
};
fs.mkdirSync(`${OUT}/pdf`, { recursive: true });
fs.mkdirSync(`${OUT}/shots`, { recursive: true });
fs.mkdirSync(`${OUT}/files`, { recursive: true });

type Tool = "ws" | "cw" | "sd";
type Mode = "paste" | "type" | "csv" | "ai" | "quick" | "custom" | "file";
interface Cell {
  id: string;
  tool: Tool;
  mode: Mode;
  lang: Lang;
  /** Build the whole book and check the PDF; otherwise stop once the list is imported. */
  build: boolean;
  /** For imports: how the file reaches the app. */
  file?: { kind: "csv-drop" | "paste-file"; ext: string; enc?: "utf8" | "latin1" | "bom"; sep?: string; reject?: boolean };
  /** Click "Regenerate all" once on the AI check screen. */
  regen?: boolean;
}

const cells: Cell[] = [];
for (const lang of ["en", "es"] as Lang[]) {
  for (const tool of ["ws", "cw"] as Tool[]) {
    cells.push({ id: `${tool}-dynamic-paste-${lang}`, tool, mode: "paste", lang, build: true });
    cells.push({ id: `${tool}-steady-type-${lang}`, tool, mode: "type", lang, build: true });
    cells.push({ id: `${tool}-import-csv-${lang}`, tool, mode: "csv", lang, build: true, file: { kind: "csv-drop", ext: "csv" } });
    cells.push({ id: `${tool}-ai-guided-${lang}`, tool, mode: "ai", lang, build: true });
    cells.push({ id: `${tool}-ai-regen-${lang}`, tool, mode: "ai", lang, build: false, regen: true });
    // Every accepted file type, and the awkward real-world variants.
    cells.push({ id: `${tool}-file-csv-dropzone-txt-${lang}`, tool, mode: "file", lang, build: false, file: { kind: "csv-drop", ext: "txt" } });
    cells.push({ id: `${tool}-file-csv-semicolon-${lang}`, tool, mode: "file", lang, build: false, file: { kind: "csv-drop", ext: "csv", sep: ";" } });
    cells.push({ id: `${tool}-file-csv-bom-${lang}`, tool, mode: "file", lang, build: false, file: { kind: "csv-drop", ext: "csv", enc: "bom" } });
    cells.push({ id: `${tool}-file-csv-latin1-${lang}`, tool, mode: "file", lang, build: false, file: { kind: "csv-drop", ext: "csv", enc: "latin1" } });
    for (const ext of ["txt", "csv", "tsv", "md", "docx"]) cells.push({ id: `${tool}-file-paste-${ext}-${lang}`, tool, mode: "file", lang, build: false, file: { kind: "paste-file", ext } });
    for (const ext of ["xlsx", "pdf"]) cells.push({ id: `${tool}-file-reject-${ext}-${lang}`, tool, mode: "file", lang, build: false, file: { kind: "csv-drop", ext, reject: true } });
  }
  cells.push({ id: `sd-quick-${lang}`, tool: "sd", mode: "quick", lang, build: true });
  cells.push({ id: `sd-custom-${lang}`, tool: "sd", mode: "custom", lang, build: true });
  cells.push({ id: `sd-ai-guided-${lang}`, tool: "sd", mode: "ai", lang, build: true });
}

// ---------------------------------------------------------------- the browser
interface Result {
  id: string;
  ok: boolean;
  problems: string[];
  checks: Report["checks"];
  notes: string[];
  pdf?: string;
  pages?: number;
  secs: number;
}

async function runCell(browser: Browser, cell: Cell): Promise<Result> {
  const t0 = Date.now();
  const problems: string[] = [];
  const notes: string[] = [];
  const toasts: string[] = [];
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 950 }, acceptDownloads: true });
  await signIn(ctx, BASE);
  const page = await ctx.newPage();
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && problems.push(`console: ${m.text().slice(0, 240)}`));
  page.on("pageerror", (e) => problems.push(`pageerror: ${String(e).slice(0, 240)}`));
  page.on("response", (r) => r.status() >= 400 && !/\/_next\/|favicon/.test(r.url()) && problems.push(`HTTP ${r.status()} ${r.url().replace(BASE, "")}`));
  await ctx.exposeFunction("__toast", (kind: string, t: string) => toasts.push(`${kind}: ${t}`));
  await ctx.addInitScript(() => {
    if (!sessionStorage.getItem("mx-init")) {
      localStorage.clear();
      sessionStorage.setItem("mx-init", "1");
    }
    const seen = new WeakSet<Element>();
    new MutationObserver(() => {
      document.querySelectorAll(".Toastify__toast").forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        const kind = /--error/.test(el.className) ? "error" : /--warning/.test(el.className) ? "warning" : /--success/.test(el.className) ? "success" : "info";
        (window as any).__toast?.(kind, el.textContent ?? "");
      });
    }).observe(document, { childList: true, subtree: true });
  });

  const tid = (id: string) => `[data-testid="${id}"]`;
  const pause = (ms = 250) => page.waitForTimeout(ms);
  const q = () => page.getAttribute("[data-question]", "data-question", { timeout: 15000 }).catch(() => null);
  const has = async (sel: string) => !!(await page.$(sel));
  const click = async (id: string, ms = 250) => {
    await page.click(id.startsWith("[") || id.startsWith("#") || id.startsWith(".") ? id : tid(id), { timeout: 20000 });
    await pause(ms);
  };
  const next = async () => {
    const t = Date.now();
    while (!(await page.isEnabled(tid("wizard-next")).catch(() => false))) {
      if (Date.now() - t > 120000) throw new Error(`Next stayed disabled on "${await q()}"`);
      await pause(300);
    }
    await click("wizard-next");
  };
  const until = async (keys: string[], max = 10) => {
    for (let g = 0; g < max; g++) {
      const k = await q();
      if (k && keys.includes(k)) return k;
      await next();
    }
    throw new Error(`never reached ${keys.join("/")} (at ${await q()})`);
  };
  const shot = async (name: string) => {
    await page.addStyleTag({ content: ".Toastify{display:none!important} *{caret-color:transparent!important}" }).catch(() => {});
    await page.screenshot({ path: `${OUT}/shots/${cell.id}-${name}.png`, fullPage: true }).catch(() => {});
  };
  const setLang = async () => {
    if (cell.lang === "es") {
      await page.click(tid("words-lang-es"));
      await pause(150);
    }
  };

  const ws = cell.tool === "ws";
  const cw = cell.tool === "cw";
  const wsThemes = WS_THEMES[cell.lang];
  const cwThemes = CW_THEMES[cell.lang];
  const expect: Expect = { tool: ws ? "word-search" : cw ? "crossword" : "sudoku", lang: cell.lang, author: "Leo Prueba" };
  let fileInfo = "";

  // What the list must contain after the import, whatever the path.
  const wsWordsAll = wsThemes.flatMap((t) => t.words);
  const cwCluesAll = flatClues(cwThemes);

  async function listText() {
    return (await page.textContent(ws ? tid("word-list") : "[data-question='list']").catch(() => "")) ?? "";
  }
  const fold = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").toUpperCase();

  async function expectList(words: string[], label: string) {
    const t = fold(await listText());
    const missing = words.filter((w) => !t.includes(fold(w)));
    // The list can be long: scroll-free read through the whole text content is enough.
    if (missing.length && ws && (await has(tid("word-count")))) {
      // Only the first 200 rows are shown; our files have far fewer.
    }
    if (missing.length) problems.push(`${label}: not in the list: ${missing.slice(0, 8).join(", ")}`);
    const cnt = await page.textContent(ws ? tid("word-count") : "body").catch(() => "");
    if (ws && !new RegExp(`^\\s*${words.length}\\s*/`).test(cnt ?? "")) problems.push(`${label}: word count shows "${(cnt ?? "").trim()}", expected ${words.length}`);
  }

  // ------------------------------------------------------------ AI guided flow (word search, crossword, sudoku)
  async function aiGuided() {
    await click("choose-ai");
    await page.waitForSelector(tid("ai-guided"));
    const steps = await page.getAttribute(tid("ai-guided"), "data-steps");
    if (steps !== "4") problems.push(`guided flow has ${steps} steps (expected 4 with Book language first)`);
    await click(`ai-words-${cell.lang}`);
    await shot("ai-step1");
    await click("ai-g-continue");
    await page.waitForSelector(`${tid("ai-category")}, ${tid("ai-own-open")}`);
    const theme = cell.lang === "es" ? "Jardín de otoño" : "Autumn garden";
    await page.click(tid("ai-own-open"));
    await page.fill(tid("ai-theme-input"), theme);
    await pause(500);
    await shot("ai-step2");
    await click("ai-g-continue");
    await page.waitForSelector(tid("ai-reader-kids"));
    await click("ai-reader-kids");
    await click("ai-g-continue");
    await page.waitForSelector(tid("ai-tone-warm"));
    await click("ai-tone-warm");
    await click("ai-g-continue");
    await page.waitForSelector(tid("ai-create"));
    await shot("ai-step4");
    await click("ai-create");
    await page.waitForSelector(tid("ai-continue"), { timeout: 90000 });
    await pause(400);
    const body = (await page.textContent("body")) ?? "";
    await shot("ai-check");
    const spanishSeen = /[ÁÉÍÓÚÑáéíóúñ¿¡]/.test(body) || /Pasatiempo|Rincón|Jardín|otoño/i.test(body);
    if (cell.lang === "es" && !spanishSeen) problems.push("AI check screen shows no Spanish text");
    if (cell.lang === "en" && /[ÁÉÍÓÚáéíóú¿¡]/.test((await page.textContent(".ai-theme, [data-testid='ai-theme-panel']").catch(() => "")) ?? "")) problems.push("English AI result contains Spanish accents");
    if (cell.regen) {
      const before = await page.textContent("body");
      await click("ai-regenerate-all", 400);
      await page.waitForSelector(tid("ai-continue"), { timeout: 90000 });
      await pause(500);
      const after = (await page.textContent("body")) ?? "";
      if (!after || after.length < 200) problems.push("regenerate all left an empty screen");
      notes.push(`regenerate all: screen ${before === after ? "unchanged (mock returns the same lists)" : "refreshed"}`);
    }
    return body;
  }

  // ------------------------------------------------------------ files
  const csvBody = () => (ws ? wsCsv(wsThemes, cell.file?.sep ?? ",") : cwCsv(cwThemes, cell.file?.sep ?? ","));
  function makeFile(): { name: string; mimeType: string; buffer: Buffer } {
    const f = cell.file!;
    const ext = f.ext;
    const name = `${cell.tool === "ws" ? "palabras" : "pistas"}-${cell.lang}.${ext}`;
    if (f.reject) return { name: `lista.${ext}`, mimeType: "application/octet-stream", buffer: Buffer.from("PK\u0003\u0004 not a text file") };
    if (ext === "docx") return { name, mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: makeDocx((ws ? wsPlain(wsThemes) : cwPlain(cwThemes)).split("\n")) };
    const text = ext === "tsv" ? (ws ? wsTsv(wsThemes) : cwTsv(cwThemes)) : ext === "md" ? (ws ? wsMd(wsThemes) : cwMd(cwThemes)) : ext === "txt" && f.kind === "paste-file" ? (ws ? wsPlain(wsThemes) : cwPlain(cwThemes)) : csvBody();
    if (f.enc === "latin1") return { name, mimeType: "text/csv", buffer: Buffer.from(text, "latin1") };
    if (f.enc === "bom") return { name, mimeType: "text/csv", buffer: Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, "utf8")]) };
    return { name, mimeType: ext === "csv" ? "text/csv" : "text/plain", buffer: Buffer.from(text, "utf8") };
  }

  try {
    // ============================================================ enter content
    const url = ws ? "/word-search" : cw ? "/cross-word" : "/sudoku";
    await page.goto(BASE + url, { waitUntil: "networkidle" });
    await page.waitForSelector(tid("choose-ai"));
    await shot("start");

    if (cell.tool !== "sd") {
      if (cell.mode === "paste") {
        await click("choose-paste");
        await setLang();
        const text = ws ? wsPlain(wsThemes) : cwPlain(cwThemes);
        await page.fill(tid("paste-input"), text);
        await pause(300);
        const found = await page.textContent(tid("paste-found"));
        const nThemes = (ws ? wsThemes : cwThemes).length;
        if (!new RegExp(`found ${nThemes} themes`).test(found ?? "")) problems.push(`paste: "${found}" (expected ${nThemes} themes)`);
        await shot("paste");
        await click("paste-next", 600);
        await shot("review-themes");
        const names = await page.$$eval(tid("paste-review") + " input, [data-question='review'] input", (els) => els.map((e) => (e as HTMLInputElement).value)).catch(() => []);
        for (const t of ws ? wsThemes : cwThemes) if (names.length && !names.includes(t.name)) problems.push(`paste review: theme "${t.name}" not listed (${names.slice(0, 5).join(" | ")})`);
        await click("paste-apply", 600);
        expect.themes = (ws ? wsThemes : cwThemes).map((t) => t.name);
        expect.words = ws ? wsWordsAll : undefined;
        expect.clues = cw ? cwCluesAll : undefined;
      } else if (cell.mode === "type") {
        await click("choose-type");
        await setLang();
        if (ws) {
          const words = WS_STEADY_WORDS[cell.lang];
          await page.fill("#wordInput", words.join("\n"));
          await next();
          await page.fill("#themeInput", WS_STEADY_NAME[cell.lang]);
          await next();
          expect.words = words;
          expect.themes = [WS_STEADY_NAME[cell.lang]];
        } else {
          const clues = flatClues(cwThemes).slice(0, 12);
          await page.fill("#clueInput", clues.map(([w, c]) => `${w} - ${c}`).join("\n"));
          await click("add-clues", 600);
          expect.clues = clues;
        }
      } else if (cell.mode === "csv" || cell.mode === "file") {
        const f = cell.file!;
        if (f.kind === "csv-drop") {
          await click("choose-upload");
          await setLang();
          await page.setInputFiles(tid("csv-input"), makeFile());
          await pause(800);
        } else {
          await click("choose-paste");
          await setLang();
          await page.setInputFiles(tid("paste-file"), makeFile());
          await pause(1200);
          const found = await page.textContent(tid("paste-found"));
          const nThemes = (ws ? wsThemes : cwThemes).length;
          fileInfo = found ?? "";
          if (!new RegExp(`found ${nThemes} themes? and ${ws ? wsWordsAll.length : cwCluesAll.length}`).test(found ?? "")) problems.push(`paste-file .${f.ext}: "${found}" (expected ${nThemes} themes and ${ws ? wsWordsAll.length : cwCluesAll.length} ${ws ? "words" : "clues"})`);
          await click("paste-next", 600);
          await click("paste-apply", 600);
        }
        if (f.reject) {
          await pause(500);
          const err = toasts.filter((t) => t.startsWith("error"));
          if (!err.length) problems.push(`.${f.ext} was not rejected with a message`);
          else notes.push(`.${f.ext} rejected: "${err[0].slice(7)}"`);
          if (await has(tid("word-list"))) problems.push(`.${f.ext} created a list`);
          await ctx.close();
          return finish(problems.filter((p) => !/HTTP 4|console/.test(p)), []);
        }
        expect.themes = (ws ? wsThemes : cwThemes).map((t) => t.name);
        expect.words = ws ? wsWordsAll : undefined;
        expect.clues = cw ? cwCluesAll : undefined;
      } else if (cell.mode === "ai") {
        const body = await aiGuided();
        await click("ai-continue", 600);
        // The kept AI words are exactly what the list holds; read them from the list for the PDF check.
        void body;
      }
      // ---------------------------------------------------- the list
      const at = await until(["list", "difficulty", "size"], 4);
      const onList = at === "list";
      if (onList) await shot("list");
      const lt = onList ? await listText() : "";
      if (cell.mode !== "ai" && onList) {
        if (ws) await expectList(expect.words!, "list");
        else {
          const rows = await page.$$eval("[data-question='list'] .pg-list-row", (els) => els.map((e) => ({ answer: (e.querySelector(".fw-semibold")?.textContent ?? "").trim(), clue: (e.querySelector("input") as HTMLInputElement | null)?.value ?? "" })));
          for (const [w, c] of expect.clues!) {
            const r = rows.find((x) => fold(x.answer) === fold(w));
            if (!r) problems.push(`list: ${w} missing`);
            else if (r.clue.normalize("NFC") !== c.normalize("NFC")) problems.push(`list: clue for ${w} is "${r.clue}", expected "${c}"`);
          }
        }
      }
      if (cell.lang === "es" && ws && /[ÁÉÍÓÚÑ]/.test(lt) && !/grid:/.test(lt) && /[ÁÉÍÓÚ]/.test(lt)) problems.push("list does not show the grid form of accented words");
      if (cell.mode === "ai" && onList) {
        // Take what the AI produced as the expected content.
        if (ws) {
          const rows = await page.$$eval(`${tid("word-list")} .pg-list-row`, (els) => els.map((e) => ({ word: (e.querySelector(".fw-semibold")?.childNodes[0]?.textContent ?? "").trim(), theme: (e.querySelector(".pg-badge")?.textContent ?? "").trim() })));
          expect.words = rows.map((r) => r.word).filter(Boolean);
          expect.themes = [...new Set(rows.map((r) => r.theme).filter(Boolean))];
          if (expect.words.length < 8) problems.push(`AI list has only ${expect.words.length} words`);
          if (cell.lang === "es" && !expect.words.some((w) => /[ÁÉÍÓÚÑ]/.test(w))) problems.push("Spanish AI words have no accent or Ñ at all");
        } else {
          const rows = await page.$$eval("[data-question='list'] .pg-list-row", (els) => els.map((e) => ({ answer: (e.querySelector(".fw-semibold")?.textContent ?? "").trim(), clue: (e.querySelector("input") as HTMLInputElement | null)?.value ?? "", theme: (e.querySelector(".pg-badge")?.textContent ?? "").trim() })));
          expect.clues = rows.filter((r) => r.answer && r.clue).map((r) => [r.answer, r.clue] as [string, string]);
          expect.themes = [...new Set(rows.map((r) => r.theme).filter(Boolean))];
          notes.push(`ai crossword list: ${rows.length} clues, ${expect.themes.length} themes`);
          if (rows.length < 6) problems.push(`AI list has only ${rows.length} clues`);
          if (cell.lang === "es" && !rows.some((r) => /[ÁÉÍÓÚÑ]/.test(r.answer))) problems.push("Spanish AI answers have no accent or Ñ at all");
          if (cell.lang === "es" && rows.some((r) => /Spanish word with \d+ letters|, in Spanish/.test(r.clue))) problems.push("some Spanish AI clues came back in English");
        }
      }
      if (!cell.build) {
        await shot("imported");
        await ctx.close();
        return finish(problems, []);
      }

      // ---------------------------------------------------- settings and build
      if (ws) {
        await until(["difficulty"], 6);
        await click("difficulty-easy");
        await next(); // size
        await next(); // rules
        await click("mode-auto");
        await page.waitForSelector(`${tid("puzzle-pager")}, #active-grid`, { timeout: 180000 });
        await pause(500);
        await until(["template"], 5);
      } else {
        await until(["size"], 4);
        const per = await page.inputValue("#perPuzzle");
        notes.push(`words per crossword: ${per}`);
        await click("build-crosswords", 600);
        await page.waitForSelector("#cw-grid", { timeout: 180000 });
        await pause(500);
        const warn = toasts.find((t) => t.startsWith("warning") && /left out/.test(t));
        if (warn) expect.leftOut = [...warn.replace(/^.*left out: /, "").replace(/\. Try.*$/, "").replace(/ and \d+ more/, "").split(", ")];
        await until(["template"], 5);
      }
    } else {
      // ---------------------------------------------------- sudoku
      await setLang();
      if (cell.mode === "quick") {
        await click("quick-0");
        expect.mix = await countMix();
      } else if (cell.mode === "custom") {
        await click("quick-custom");
        for (const [d, n] of [["easy", 2], ["medium", 2], ["hard", 1], ["expert", 1]] as const) await page.fill(tid(`count-${d}`), String(n));
        expect.mix = [2, 2, 1, 1];
      } else {
        await aiGuided();
        const t = await page.$$eval(".ai-words-one input, .ai-words-one textarea, [data-question='ai-check'] input, [data-question='ai-check'] textarea", (els) => els.map((e) => (e as HTMLInputElement).value));
        notes.push(`ai text fields: ${t.length}`);
        await click("ai-continue", 500);
        await page.fill(tid("count-easy"), "2");
        await page.fill(tid("count-medium"), "1");
        await page.fill(tid("count-hard"), "1");
        await page.fill(tid("count-expert"), "0");
        expect.mix = [2, 1, 1, 0];
      }
      async function countMix() {
        await pause(300);
        const out: number[] = [];
        for (const d of ["easy", "medium", "hard", "expert"]) out.push(Number(await page.inputValue(tid(`count-${d}`)).catch(() => "0")));
        return out;
      }
      if (cell.mode === "quick") expect.mix = await countMix().catch(() => expect.mix);
      expect.puzzles = expect.mix!.reduce((a, b) => a + b, 0);
      await shot("counts");
      await click("generate-sudoku", 500);
      await page.waitForSelector("#sudoku-grid", { timeout: 240000 });
      await pause(500);
      await until(["template"], 5);
    }

    // ============================================================ design + export
    let titleSeen = "";
    for (let guard = 0; guard < 25; guard++) {
      const k = await q();
      if (k === "create") break;
      if (k === "size") {
        await page.selectOption("#trim", "8.5x11");
        if (await page.isChecked("#bleed")) await page.click("#bleed");
        if (await has(tid("per-page"))) await page.selectOption(tid("per-page"), "1");
        if (await has("#answersPerPage")) await page.selectOption("#answersPerPage", "1");
        await next();
      } else if (k === "title") {
        expect.title = await page.inputValue("#fm-title");
        expect.subtitle = await page.inputValue("#fm-subtitle").catch(() => "");
        titleSeen = expect.title;
        await page.fill("#fm-author", "Leo Prueba");
        await page.fill("#fm-imprint", "Booktol Pruebas");
        await shot("title-step");
        await next();
      } else if (k === "extras") {
        for (const x of ["belongsTo", "toc", "howTo", "thankYou"]) if (!(await page.isChecked(tid(`extra-${x}`)))) await page.click(tid(`extra-${x}`));
        expect.extrasOn = true;
        expect.intro = await page.inputValue("#ex-intro").catch(() => "");
        await shot("extras-step");
        await next();
      } else if (k === "preview") {
        await page.waitForSelector('[data-testid="book-preview"][data-ready="1"]', { timeout: 300000 });
        await pause(500);
        await shot("preview");
        await next();
      } else if (k === "tune" || (await has(tid("design-keep")))) {
        await click("design-keep", 500);
      } else if (await page.isEnabled(tid("wizard-next")).catch(() => false)) await next();
      else if (await has(tid("wizard-skip"))) await click("wizard-skip");
      else throw new Error(`stuck on "${k}"`);
    }
    if (!titleSeen) problems.push("Export never showed the title step");
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 600000 }), click("download-pdf")]);
    const file = path.resolve(`${OUT}/pdf/${cell.id}.pdf`);
    await dl.saveAs(file);
    await shot("export");
    await ctx.close();
    const report = await checkPdf(file, expect);
    const fails = report.checks.filter((c) => !c.ok).map((c) => `PDF: ${c.name}${c.note ? ` (${c.note})` : ""}`);
    return finish([...problems, ...fails], report.notes, report, file);
  } catch (e) {
    problems.push(`flow: ${String((e as Error).message ?? e).split("\n")[0]} (at ${await q().catch(() => "?")})`);
    await shot("FAIL");
    await ctx.close().catch(() => {});
    return finish(problems, []);
  }

  function finish(p: string[], more: string[], report?: Report, file?: string): Result {
    const errs = toasts.filter((t) => t.startsWith("error"));
    const toastProblems = cell.file?.reject ? [] : errs.map((t) => `toast ${t}`);
    const all = [...p, ...toastProblems];
    return { id: cell.id, ok: all.length === 0, problems: [...new Set(all)], checks: report?.checks ?? [], notes: [...notes, ...more, ...(fileInfo ? [`paste: ${fileInfo}`] : [])], pdf: file, pages: report?.pages, secs: (Date.now() - t0) / 1000 };
  }
}

// ---------------------------------------------------------------- run
const only = arg("only")?.split(",");
const pick = cells.filter((c) => !only || only.some((o) => c.id === o || c.id.includes(o)));
const WORKERS = Number(arg("workers", "3"));
const browser = await chromium.launch();
const results: Result[] = [];
let cursor = 0;
await Promise.all(
  Array.from({ length: WORKERS }, async () => {
    while (cursor < pick.length) {
      const cell = pick[cursor++];
      const res = await runCell(browser, cell).catch((e) => ({ id: cell.id, ok: false, problems: [`harness: ${e.message}`], checks: [], notes: [], secs: 0 }) as Result);
      results.push(res);
      console.log(`${res.ok ? "PASS" : "FAIL"} ${res.id} (${res.secs.toFixed(0)}s${res.pages ? `, ${res.pages} pages` : ""})${res.problems.length ? "\n    " + res.problems.slice(0, 8).join("\n    ") : ""}${res.notes.length ? "\n    note: " + res.notes.join("\n    note: ") : ""}`);
    }
  }),
);
await browser.close();
results.sort((a, b) => a.id.localeCompare(b.id));
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 1));
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} cells passed`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
