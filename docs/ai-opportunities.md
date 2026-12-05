# Trending on Amazon chips (Create with AI prompt)

Under **What is your book about?** each tool shows, in this order (Figma LHUbPjgNVPe7tL3VkNUERx,
frames 403-7830/8021 word search, 403-8217/8399 crossword, 403-8586/8772 sudoku, components 400-7805):

1. **Trending on Amazon** header with *Updated <date>* and an info tooltip
2. up to 8 trending chips, each with a tag: **High demand** (#8A5200 on #FEF5E5) or **Low competition** (#0B6B58 on #E6FFFA)
3. **Suggested themes** (the evergreen 8, minus any already trending)
4. the input and its helper

Clicking a chip fills the theme. Loading shows skeleton chips (403:9362). Missing, malformed or stale
data shows *Trending themes aren't available right now.* with the evergreen chips (403:9749). Members
never see an error. The route is `GET /api/ai/opportunities?type=word-search|crossword|sudoku`,
paid-only, no AI, no credits.

## Data source (today)

The Amazon KDP Researcher's daily snapshot folders on the Booktol box (`/workspace/kdpMMDD/`):
`lists.txt` (Amazon bestseller lists for Word Search 4455 pages 1–2, Crossword 4416, Sudoku 15756641,
plus new releases for word search and crossword) and `ac.txt` (Books search suggestions). Read daily
about 6:50 AM ET. No paid keyword tools, no Helium 10.

`scripts/opportunities/build-feed.mts` turns the newest 7 days into `src/lib/ai/opportunities/feed.json`:

```
npx tsx scripts/opportunities/build-feed.mts /workspace/kdp1129 /workspace/kdp1130 ... /workspace/kdp1205
```

### Scoring (src/lib/ai/opportunities/score.ts)

- Only titles about the tool count (a word search book on the crossword list doesn't).
- Titles map to themes from a fixed list (`themes.ts`), so brands and series names never become chips.
- **Demand**: rank-weighted share of the tool's bestseller list, averaged over the days, relative to the top theme.
- **Openness**: share of the theme's ranking books under 300 reviews (70%) + new releases with the theme (up to 30%).
- A theme needs to be on the list 3+ days (or have 2+ new releases) and either demand ≥ 0.4 or openness ≥ 0.5.
- Tag: High demand if demand ≥ 0.4, else Low competition. Score 1–3 = 0.6·demand + 0.4·openness (+0.05 if searched), kept for later.
- A tool needs 6 chips to show the row; otherwise it falls back.

## Freshness and the daily refresh

The server reads the feed at most once a day: `OPPORTUNITIES_FEED_URL` (JSON over HTTPS, 5 s timeout)
or `OPPORTUNITIES_FEED_FILE`, else the bundled `feed.json`; it keeps the last good feed if a read fails.
A feed older than `OPPORTUNITIES_MAX_AGE_DAYS` (default 7) falls back to evergreen. **The bundled feed
alone goes stale 7 days after a release**, so going live for good needs one of the producer options below.

## Producer options (need Leoncio's yes; nothing here is set up)

1. **Researcher publishes the feed (cheapest).** After the daily brief, run `build-feed.mts` on the box
   and publish `feed.json` to a static, read-only location the puzzles server can GET (for example a
   new public path on booktol.com or an S3 object). Set `OPPORTUNITIES_FEED_URL` on puzzles-web. The feed
   holds only themes, tags, scores and counts, nothing private.
2. **keywords-api endpoint (best long term).** Add `GET /api/v1/internal/opportunities?type=` in
   pythonProject `apps/keywords-api` behind the existing `require_service_auth`, built from
   `volume_snapshots` / `keyword_universe_terms` (monthly searches, trend) and the competition
   observations, refreshed by a daily Celery job and written as the same JSON. puzzles-web would then
   need the service key, which is a server config change Leoncio has to approve. The live
   `/api/v1/search/related-universe` answers 401 without a signed-in user, so puzzles-web can't use it as is.
3. **More data for crossword and sudoku.** Today only page 1 of the crossword and sudoku bestseller
   lists is read, and no sudoku new releases, so those tools have under 6 themes and fall back. Adding
   `?pg=2` for 4416 and 15756641 and `gp/new-releases/books/15756641` to the Researcher's `fetch.sh`
   should fill them.
