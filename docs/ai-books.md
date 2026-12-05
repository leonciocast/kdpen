# Create with AI (server side)

Members-only AI help for the word search, crossword and sudoku tools. The model writes themes,
titles, word lists, clues and intros; code tidies and checks everything, and the existing engines build
every grid, solution and answer key in the browser. Off by default (`BEDROCK_DISABLED=1`); AWS setup is
in [ai-books-aws-setup.md](ai-books-aws-setup.md). The UI follows Booktol Designer's Figma (file
LHUbPjgNVPe7tL3VkNUERx: word search 385-4910, crossword 387-5932, sudoku 388-6897, states 389-7678,
components 383-4899); this change has no UI.

## Models (src/lib/ai/books/router.ts, pricing.ts)

| Job | Default | Env override |
| --- | --- | --- |
| text: plans, word lists, crossword drafts, sudoku front matter | `global.anthropic.claude-haiku-5-5` ($0.10 / $0.50 per 1M) | `AI_TEXT_MODEL_ID` |
| check: crossword clue/answer check | `global.anthropic.claude-sonnet-5-5` ($2 / $10 per 1M) | `AI_CHECK_MODEL_ID` |
| pictures (behind `AI_IMAGES_ENABLED=1`) | Stability Image Core $0.04, SD3.5 Large $0.08, Ultra $0.14, us-west-2 | `AI_IMAGE_MODEL_*`, `AI_IMAGE_REGION` |

Same Bedrock Converse wrapper as the mystery maker (`bedrock.ts`: JSON tool, low thinking effort, retries,
calm errors). `askJson` validates every answer with zod, runs the job's code checks, and re-asks up to twice
with the exact problems. Prices only feed the meter; AWS bills the real amount.

## API (all `POST` except usage; all behind the paid gate in `src/proxy.ts` and `requirePaid`)

| Route | Body | Returns |
| --- | --- | --- |
| `/api/ai/plan` | `{tool: "word-search"\|"crossword", theme, audience, puzzleCount, avoid?}` | title, subtitle, intro, description, `puzzleTitles` |
| `/api/ai/word-search/words` | `{theme, audience, titles[≤20], wordsPerPuzzle, maxLetters, runId}` | `puzzles[{title, words}]`, notes |
| `/api/ai/crossword/words` | `{theme, audience, titles[≤5], wordsPerPuzzle, runId}` | `puzzles[{title, entries[{answer, clue, revised}]}]`, notes, `checkedBy` |
| `/api/ai/sudoku/front-matter` | `{theme, audience, puzzleCount, difficulty}` | title, subtitle, intro, howTo, description |
| `/api/ai/images` | `{kind, subject, audience, seed?}` | `image` (data URL) — 503 until pictures are turned on |
| `GET /api/ai/usage` | — | `creditsLeft, monthlyCredits, resetDate, singleRegeneratesLeft`, `enabled`, `pictures` (no dollar amounts) |

Every success also returns `runId` (for run calls) and `credits` (same four fields as `/usage`).
Errors are always `{error, code}` with calm words: `not-configured` (503), `bad-request` (400),
`limit-credits` / `limit-regenerates` / `limit-month` / `limit-day` / `limit-requests` / `limit-images` /
`limit-busy` (429), `limit-run` (409), `ai-*` (502/503/504). Raw AWS text never reaches the browser.

Typical word search book of 100 puzzles: `plan` (opens the run, 1 credit when it works) → 5 × `word-search/words`
with the `runId` (free) → the browser builds grids as today. Crossword: `plan` → `crossword/words` in batches of 5
with the `runId` → the browser lays out each crossword with `generateCrossword` and keeps the checked clues.
The sudoku intro can go straight into the existing Extra pages step (Introduction page), which sudoku already
has through the shared `BookExport` / `print/book.ts`, same as crossword.

## Accuracy

- Word lists: letters only, 3–15 letters (≤ `maxLetters`), the shared word-search blocklist, brand/character
  names, no repeats; short lists are re-asked.
- Crossword: answers 2–15 letters, the clue must not contain its answer, no repeats; then Sonnet 5.5 checks
  every pair (meaning, part of speech, number, audience) and rewrites bad clues. A rewrite is re-checked by code;
  a pair the checker skipped or couldn't fix is never shipped.
- Sudoku: AI writes only the words; every puzzle and solution is still made by code.

## Credits and the cost cap (src/lib/ai/books/meter.ts)

- **40 credits** per member per period; **one full AI run = 1 credit** (generate, or regenerate all = a new run).
  A run is opened by its first call (no `runId`); later calls of the same run send the `runId` and are free
  (up to 40 calls, open 24 hours).
- **Failed runs never charge:** the credit is written only when the run's first AI call succeeds.
- **Single-item regenerates** (`regenerate: true` with one title / one picture; the mystery maker's
  "Regenerate this case") are free up to **50 per period**, then blocked with a friendly message.
- **Period:** calendar month (UTC). The plan check (`keywords-access`) returns only `{active, status, plan, subject}`,
  no billing date, so the member's billing anniversary isn't available here. If booktol.com adds a period start
  to that answer, the meter can switch to anniversaries.
- **$4 hard cost cap** per member per month underneath (trials: $1 and 10 pictures), plus $1.50 and 150 requests
  per day, 40 pictures per day and 2 requests at a time. Whichever limit hits first blocks; when less than $0.05
  of the cap is left, `/usage` shows 0 credits and 0 regenerates.
- Each request first **holds** its worst-case cost (every attempt at its full output budget), is refused if that
  could pass a cap, then **settles** the real cost from Bedrock's token counts (or the image list price).
  Partial spend of a failed request is still recorded in dollars (never as a credit).
- The mystery maker uses the same meter: a book = 1 run, "Regenerate this case" = a single regenerate. This
  replaces the old per-IP limit.

### Store: why an append-only ledger, not SQLite

`/var/www/puzzles-web/shared/ai-usage/usage-YYYY-MM.jsonl` (override with `AI_USAGE_DIR`), one fsync'd line
per hold, settle, credit and regenerate, members stored as a hash of their Booktol id. The host runs Node
20.20.2, which has no built-in `node:sqlite` (Node 22.5+), and `better-sqlite3` is a native addon that would
have to build or download a binary during every server-side `npm ci`. puzzles-web is one `next start`
process on one EC2 host, so in-memory totals rebuilt from an fsync'd append-only file are just as durable
here, need no dependency and are easy to audit. A hold that was never settled (crash) keeps counting in
full, so a crash can only over-count. The `UsageLedger` interface keeps a move to SQLite or DynamoDB small
if the app ever runs more than one process.

## Settings (all optional; names only)

`AI_TEXT_MODEL_ID`, `AI_CHECK_MODEL_ID`, `AI_TEXT_REGION`, `AI_USAGE_DIR`, `AI_MONTHLY_CREDITS` (40),
`AI_SINGLE_REGENERATES` (50), `AI_MEMBER_MONTHLY_USD` (4, can't go higher), `AI_TRIAL_MONTHLY_USD` (1),
`AI_MEMBER_DAILY_USD` (1.5), `AI_MEMBER_DAILY_REQUESTS` (150), `AI_MEMBER_DAILY_IMAGES` (40),
`AI_TRIAL_MONTHLY_IMAGES` (10), `AI_MEMBER_CONCURRENT` (2), `AI_RUN_STEPS` (40), `AI_RUN_HOURS` (24),
`AI_IMAGES_ENABLED` (off), `AI_IMAGE_REGION` (us-west-2), price overrides `AI_TEXT_PRICE_IN/OUT`,
`AI_CHECK_PRICE_IN/OUT`, `AI_IMAGE_PRICE_*`, `BEDROCK_USE_INSTANCE_ROLE` (1 on EC2 with a role; see the AWS setup doc).

## The Create with AI screens (src/components/ai/)

Built from Booktol Designer's Figma frames (file LHUbPjgNVPe7tL3VkNUERx). Styles: `src/app/ai.css`.

- **Entry.** Word search and crossword: a "Create with AI" card in step 1, question 1. Sudoku: an optional card
  under the mix choices; its two AI questions are unnumbered ("Optional · Create with AI") so the next question
  is still "Question 2 of 2". **When AI is off (`BEDROCK_DISABLED=1`, or `/api/ai/usage` fails) the card is
  hidden**: no "coming soon" card, nothing to click that can't work.
- **Prompt.** Theme with chips (Ocean animals, Farm animals, Space, Dinosaurs, Sports, Food, Travel, Holidays),
  audience, difficulty (`level`; word search also sets step 2's difficulty) or sudoku tone (`tone`: warm,
  playful, calm, classic), puzzle count. The credits meter says credits refresh on the 1st of each month.
- **Generating → Check your lists.** Word search: plan, then 20 titles per words call; crossword: 5 per call;
  all with the run's `runId`, so one credit per book. Single word / clue / theme regenerates are free (50 a
  month); Regenerate all starts a new run (1 credit). Continue sends the kept words to the normal "Check your
  list" step (word search, crossword) or saves title, subtitle and intro for Export and goes to "how many
  puzzles" (sudoku, `bookText.ts`).
- **Failures.** Only calm copy, never server text: "That didn't work this time" with "This didn't use a
  credit." (or "Trying again won't use another credit." once the run is charged; retry reuses the `runId`).
  Credits used up: the used-up screen with a quiet "See plans" link to booktol.com pricing. A failed single
  regenerate keeps the old word with "Try again".
- **Screenshots.** `node scripts/ai-ui-shots.mjs` (mocked `/api/ai/*`, test sign-in via
  `scripts/mock-booktol.mjs`) shoots every state at 1440 and 390 wide and fails on console errors or raw server
  text.

## Testing without AWS

`BEDROCK_MOCK=1` answers every tool from templates (local only; the deploy refuses it). Unit tests with a
mocked Bedrock: `tests/ai-books.test.ts`; the screens' logic: `tests/ai-ui.test.ts`.
