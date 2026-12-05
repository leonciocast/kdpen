# Trending on Amazon theme chips (Create with AI)

Under **What is your book about?** on the word search, crossword and sudoku prompts:

1. **Trending on Amazon** header with "Updated <day>" and an info icon (tooltip: *Based on Booktol's daily scan of Amazon bestseller lists and search suggestions.*)
2. 6–8 trending chips (when fewer than 6 are fresh, untagged evergreen chips fill the row; with none, evergreen only), each fresh chip with a tag: **High demand** (#8A5200 on #FEF5E5), **Low competition** (#0B6B58 on #E6FFFA) or **Rising** (#0B6A99 on #E8F7FF, with a 12px trending-up icon)
3. **Suggested themes** (evergreen chips)
4. The text input and its helper line

Clicking a chip fills the theme. While loading, a skeleton row shows for up to 2 s.
With no usable data the prompt shows the evergreen chips plus "Trending themes aren't available right now." Members never see an error.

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
`{source: "amazon" | "evergreen", updated, chips[{theme, tag, score}], evergreen[]}`.

## Screenshots

`node scripts/opportunity-shots.mjs` with the app on the mock sign-in (`scripts/mock-booktol.mjs`) and
`OPPORTUNITIES_FEED_URL` pointing at a scanner answer.
