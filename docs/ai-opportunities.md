# Trending on Amazon themes and the guided Create with AI prompt

Create with AI for word search, crossword and sudoku is a guided 3-step prompt (Booktol Designer, Figma
LHUbPjgNVPe7tL3VkNUERx section 417-10447, components 417-10448, build note 422:14258), in `src/components/ai/Guided.tsx`:

1. **Choose a theme**: the top 3 **Trending on Amazon** rows (radio rows, one tag each: **High demand** #8A5200 on #FEF5E5,
   **Low competition** #0B6B58 on #E6FFFA, **Rising** #0B6A99 on #E8F7FF with a trending-up icon, and a 3–5 word reason from the
   evidence, never a number), the header with "Updated <day>" and the 280px info tooltip (*Based on Booktol's daily scan of Amazon
   bestseller lists and search suggestions.*), **More ideas** (collapsed; four groups of four ideas), and **Or type your own** with the
   theme check. A row, an idea and a typed theme are one choice; the latest wins. Continue stays disabled (Disabled fill, #4A5870
   label) until a theme is chosen, including while loading, in the fallback and with More ideas open.
   Loading shows three skeleton rows; with no trending data a quiet line reads "Trending themes aren't available right now. Pick an
   idea below or type your own." and More ideas opens.
2. **Who is it for?**: Reader (Kids 6–9, Kids 9–12, Teens, Adults, Seniors (large print)), an optional "Or describe your reader"
   field (sent as `reader`, max 80 characters, quoted in the model prompt as a description), and Tone (Warm and friendly, Fun and
   playful, Calm and relaxing, Educational).
3. **What should Booktol write?**: word search "Word list for each puzzle" (always on) and "A theme for each puzzle" on, Book title and
   Intro off; crossword the same with "Words and clues"; sudoku Book title, Theme line and Intro on. The puzzle mix (word search
   difficulty from Step 2's setting, kept in sync; number of puzzles; sudoku's read-only mix row), "From your puzzle settings ·
   change anytime", the compact credits meter, the review note and **Create with AI**.

Finished steps fold into a summary with Edit above the card; Edit reopens that step and keeps later answers. The screens are one
720px column (16px sides at 390); the tool header, the 6-step bar and the credits side panel are hidden while the prompt is open.
For word search and crossword, a kept Book title / Intro goes to Export with the kept lists (the check screen says so).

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

`node scripts/guided-shots.mjs` with the app on the mock sign-in (`scripts/mock-booktol.mjs`), `OPPORTUNITIES_FEED_URL` pointing at
a scanner answer and `OPPORTUNITIES_CHECK_ENABLED=1`: every step for the three tools at 1440 and 390, word search's step 1 states
(nothing chosen, more ideas, loading, fallback, tooltip, check good / crowded / low demand with stubbed check answers), plus
assertions (720px column, hidden chrome, Continue rules, latest choice wins, Edit keeps answers, reasons 3–5 words).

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
