# Booktol sign-in and the paid-only gate

Every creator tool on this site (word search, sudoku, crossword, and future tools) is for **paying Booktol users only**.
The check runs **on the server** for every page and API route, and again inside each API route.

## How the other Booktol apps do it (what this copies)
- **Identity:** a Booktol **Cognito ID token**. booktol.com signs people in and hands the ID token to a sub-site's
  `/auth/callback` **in the URL fragment** (never in the query string, logs or Referer), only to allow-listed callback URLs
  and only for known `source` values (`src/lib/booktol-keywords-auth.ts` on booktol.com, used by keywords.booktol.com,
  ads.booktol.com and the extensions). `/auth/keywords-sso` refreshes a saved session silently, so a signed-in user doesn't
  see a form.
- **Paid plan:** `GET https://booktol.com/api/subscription/keywords-access` with `Authorization: Bearer <ID token>`.
  It answers `{active, status, plan, subject}` for that verified user only. The Keywords API (`paid_access.py`) accepts
  only `active === true` with status `active` or `trialing`, requires `subject` to equal the token's `sub`, times out after
  2.5 s, and fails closed. This site does the same.

## Flow on puzzles.booktol.com
1. `src/proxy.ts` runs before every request (except build assets). It reads the `__Host-pz_session` cookie, verifies the
   ID token against the Booktol Cognito pool's public keys (issuer, audience = app client, `token_use=id`, expiry, RS256),
   then asks the access endpoint. Answers are remembered for 60 s (paid) / 20 s (unpaid), keyed by a hash of the token;
   outages are never remembered.
2. **Signed out or expired:** redirect (303) to `https://booktol.com/auth/puzzles-sso?returnUrl=https://puzzles.booktol.com/auth/callback?state=…&source=booktol-puzzles`.
   A random `state` and the page they wanted go in a 10-minute HttpOnly cookie.
3. booktol.com signs them in (or refreshes silently) and sends them to `/auth/callback#token=…`. The callback page removes
   the token from the address at once and posts it to `/api/auth/session`, which checks the request origin and the `state`,
   verifies the token, and stores it in an HttpOnly, Secure, SameSite=Lax `__Host-` cookie that expires with the token.
   Then they're back on the page they asked for.
4. **Signed in, no active plan:** the page they asked for shows a calm upgrade screen (HTTP 403) with a link to
   https://booktol.com/frontend-pages/pricing and an "I already have a plan" re-check.
5. **Check unreachable:** up to 3 tries (0, 250 ms, 750 ms; 2.5 s timeout each). Still nothing: a calm "One moment" screen
   (HTTP 503) that quietly retries once by itself. **The tools are never shown without a "paid" answer**, including when
   configuration is missing.
6. **API routes** answer JSON with calm messages: 401 `signed-out`, 403 `plan-required`, 503 `check-unavailable`.
   `/api/mystery/*` also calls `requirePaid()` itself; rate limits and job ownership are per Booktol account (the IP header
   could be faked). AI mysteries are **off unless `BEDROCK_DISABLED=0`**.
7. Public without a session: `/auth/start`, `/auth/callback`, `/auth/signout`, `/api/auth/session`, `/upgrade`,
   `/unavailable`, `/api/version` (build id only), and the static build assets.

Limitation: the tools run in the browser, so their JavaScript bundles under `/_next/static` are public files. The gate
stops people from using the site; it can't stop someone determined from copying the shipped code.

## Configuration (names only)
`COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID` (required). Optional, with booktol.com defaults: `PUZZLES_ORIGIN`,
`BOOKTOL_SSO_URL`, `BOOKTOL_ACCESS_URL`, `BOOKTOL_PRICING_URL`. Test only: `BOOKTOL_AUTH_ISSUER`. Every URL must be
https (http is allowed only for localhost, for the mock).

## booktol.com change (needed before launch, separate repo)
booktol.com only hands sessions to keywords.booktol.com today. It needs (draft patch kept outside this repo):
- `booktol-keywords-auth.ts`: add source `booktol-puzzles`, bound to `https://puzzles.booktol.com/auth/callback`,
  `state` required. Each source may only hand a token to its own site.
- A new page `/auth/puzzles-sso` (silent refresh, otherwise the normal login form, then the same handoff).
- Decide whether the plan check stays `keywords-access` (one Booktol plan today) or gets a general
  `/api/subscription/access` endpoint.

## Testing
- `npm test` (`tests/auth.test.ts`: tokens, plan answers, retries, caching, sign-in round trip, proxy, API routes).
- Browser: `node scripts/mock-booktol.mjs` (a fake booktol.com on 127.0.0.1:4555 with users paid / free / flaky), start
  the app with the env shown at the top of that file, then `node scripts/gate-e2e.mjs`. The other e2e scripts sign in
  as the "paid" mock user automatically (`scripts/lib/e2e-signin.mjs`).
