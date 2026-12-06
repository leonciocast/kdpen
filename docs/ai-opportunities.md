# Trending themes and the guided Create with AI flow

Create with AI for word search, crossword and sudoku is the **Calm creation flow v1** (Booktol Designer, Figma
LHUbPjgNVPe7tL3VkNUERx section 455:7007, components 455:7008, build note 457:8299), in `src/components/ai/Guided.tsx`.
One decision per screen, top-down: eyebrow ("Word search · Create with AI"), quiet summary rows with **Edit**, a slim 4-part progress
bar ("Step 2 of 4 · Theme"), the step title and one helper line, large calm choices, then a quiet text **Back** and a **Continue**
(solid #355CE0) that stays off until something is chosen. A centred 600px white column (20px gutters at 390): no card, no sidebar; the
tool header, the 6-step bar and the credits side panel are hidden while the flow is open. Select, then Continue, everywhere.

1. **Book language**: English | Spanish, made once at the start; everything printed in the book follows it (words, clues, instructions
   and headings). The app UI stays English. There is no words toggle inside this flow. For Sudoku the grids stay numbers and the language
   sets the title, instructions and headings.
2. **Theme**, two views. *Categories*: four cards (Seasons & holidays, Hobbies, Animals & nature, Faith & calm), plus a **Trending now**
   card **only when the daily scan has data** (never a "Trending themes aren't available" message; a quiet placeholder shows only while
   the scan is loading). Picking a category + Continue opens *its four themes* ("‹ All categories" goes back); Trending now opens
   the real rows (top 3, tag **High demand** / **Low competition** / **Rising**, and a 3–5 word reason from the evidence, never a number).
   A quiet "Have your own idea? **Type a theme**" opens one field with the on-demand theme check. A category, a theme and a typed theme are
   one choice; the latest wins. Theme descriptions are the first words of real starter word lists in the book language
   (`src/lib/ai/themeWords.ts`: "Whales, dolphins, sea turtles, octopus" / "Ballenas, delfines, tortugas marinas, pulpo").
3. **Reader**, then **Tone**: two views of step 3, one choice each (Kids 6–9, Kids 9–12, Teens, Adults, Seniors (large print); Warm and
   friendly, Fun and playful, Calm and relaxing, Educational). Nothing is selected until someone chooses. No reader free-text field.
4. **What to write**: checkbox cards. Word search "Word list for each puzzle" (always on, the lists are what the tool needs) and "A theme for
   each puzzle", Book title, Intro; crossword "Words and clues for each puzzle"; Sudoku only Book title, Theme line and Intro. One quiet
   "Puzzle mix · Medium · 10 puzzles · **Change**" line (difficulty and count stay prefilled from the puzzle settings; Change opens the
   two controls, and for Sudoku goes to its puzzle mix step), "From your puzzle settings. 1 credit per book draft · 37 of 40 credits left."
   (credits from live values only; the clause is left out until they load), the review note, and **Create with AI**.

Finished steps fold into summary rows with Edit; Edit reopens that step and keeps later answers. For word search and crossword, a kept
Book title / Intro goes to Export with the kept lists (the check screen says so).

## Where the data comes from

The chips come from Booktol's **opportunity scanner** in keywords-api (leonciocast/pythonProject, `apps/keywords-api`,
see `docs/opportunity-scanner.md` there). It runs daily on Booktol's server and answers
`GET /api/v1/internal/opportunities` behind the keywords-api service auth. **No opportunity data is stored in this repo.**

| Env (puzzles-web server) | Value |
| --- | --- |
| `OPPORTUNITIES_FEED_URL` | `http://127.0.0.1:8020/api/v1/internal/opportunities` (same host) |
| `OPPORTUNITIES_SERVICE_KEY` | the keywords-api service key, sent as `X-Booktol-Service-Key` |
| `OPPORTUNITIES_MAX_AGE_DAYS` | optional, default 2 |

`src/lib/ai/opportunities/feed.ts` reads the endpoint at most every 3 hours (30 minutes after a failure), validates it with zod
(theme text is restricted to letters, digits, spaces and `'&-`), keeps the last good answer, and per type falls back to
evergreen when the feed is unset, unreachable, older than the max age, or has no chips for the type; 1–5 fresh chips are topped up
to 6 with untagged evergreen chips (no duplicates), which then leave the Suggested themes row. The scanner itself hides
a type whose last good scan is older than 36 hours.

`GET /api/ai/opportunities?type=` (paid members only, `Cache-Control: private, max-age=3600`) answers
`{source: "amazon" | "evergreen", updated, chips[{theme, tag, score, reason}], evergreen[], check}`. `reason` is picked in
`feed.ts` (`reasonFor`) from the scanner's public evidence.

## Screenshots

`node scripts/calm-flow-shots.mjs` with the app on the mock sign-in (`scripts/mock-booktol.mjs`) and `BEDROCK_MOCK=1 BEDROCK_DISABLED=0`: every view of the
Calm creation flow v1 (Book language, categories with and without Trending, a category's themes, Trending themes, Reader, Tone, What to write)
at 1440 and 390, named like the Figma frames, plus assertions (600px column, 20px gutters, no card, Continue off until a choice, the Trending
card hidden with no data and never an unavailable message, Spanish theme descriptions, Edit keeps answers, live-only credits).

## Theme check (PM/AI/ThemeCheck)

About 600 ms after the member stops typing their own theme, `GET /api/ai/opportunities/check?type=&theme=` (paid members only)
asks keywords-api `GET /api/v1/internal/opportunities/check` with the service key. The line shows "Checking this theme…", then
**Good choice:** (e.g. "steady demand, moderate competition"), **Crowded:** "many similar books." or **Low demand:** "few people
search for this.", the last two with one "Try <theme>" link that fills the field. Unknown or unavailable answers show nothing.
The check is advice only and never blocks Continue. It is off unless `OPPORTUNITIES_CHECK_ENABLED=1`
(URL: `OPPORTUNITIES_CHECK_URL`, else `OPPORTUNITIES_FEED_URL` + `/check`). Themes are 2–60 characters (letters, digits, space, ' & , . -);
answers are cached 6 h per type and theme; each member can run 30 checks an hour. Code: `src/lib/ai/opportunities/check.ts`,
`src/app/api/ai/opportunities/check/route.ts`, `ThemeCheckLine` and `verdictOf` in `src/components/ai/Guided.tsx`, tests
`tests/ai-theme-check.test.ts` and `tests/ai-guided.test.ts`.
