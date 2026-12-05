# Deploying puzzles.booktol.com (draft, for Leoncio)

Nothing here has been run. Agents don't deploy, touch DNS or AWS, or set `BOOKTOL_ALLOW_*` / `BOOKTOL_RELEASE_APPROVED`.

**Where it runs:** the same Booktol EC2 host as booktol.com, keywords.booktol.com, ads.booktol.com and kdp.booktol.com
(they all resolve to the same address today, behind nginx 1.24 on Ubuntu, with one Let's Encrypt certificate per host).
It follows the ads/keywords pattern: a systemd service running `next start` on a local port (3090 here), and an nginx
server block that proxies to it.

## Node (important)
Next 16 needs **Node >= 20.9**. The host's system Node is **18.19.1** (`/usr/bin/node`) and other Booktol apps depend on it,
so it is **not touched**. puzzles-web uses the nvm Node the host already has, by its exact path:

`/home/ubuntu/.nvm/versions/node/v20.20.2/bin/node`

That is the same binary `booktol-web.service` is started with (its unit runs `<that node> /var/www/html/node_modules/.bin/next start -p 3080`).
`deploy.sh` checks it on the server before building, builds with it first on `PATH`, and `puzzles-web.service` runs
`<that node> /var/www/puzzles-web/current/node_modules/.bin/next start --port 3090 --hostname 127.0.0.1`.
The pin lives in two places (`NODE_BIN` in `deploy.sh` and `ExecStart` in the unit); `tests/deploy-node.test.ts` fails if they drift.
If that path ever disappears, the deploy stops before switching anything (the old release keeps running). Nothing installs Node for you.

Read-only check from the Mac (changes nothing): `HOST=... KEY_PATH=... bash deploy/puzzles/deploy.sh --check-node`.
On the server by hand: `ls /home/ubuntu/.nvm/versions/node`, `/home/ubuntu/.nvm/versions/node/v20.20.2/bin/node --version`, `systemctl cat booktol-web.service | grep ExecStart`.

Notes: `pdfjs-dist` and `vitest` list Node 22+ in their `engines`. On the server, `pdfjs-dist` only ships to the browser, and tests run on the Mac
(Node 22), not on the host, so Node 20.20.2 is enough there (npm prints an EBADENGINE warning during `npm ci`; that is expected, not an error).
The host also has `v22.21.1` under nvm; switching the pin means changing both places above.

## Order of steps

0. **booktol.com first.** puzzles.booktol.com sends people to `https://booktol.com/auth/puzzles-sso` to sign in.
   That page, and the allow-list entry that lets booktol.com hand the session back to
   `https://puzzles.booktol.com/auth/callback`, must be live on booktol.com before this site goes up
   (see `docs/booktol-auth.md`, "booktol.com change"). Until then, signed-out visitors would land on a booktol.com 404.

1. **DNS (Route 53, hosted zone booktol.com).** Add `puzzles.booktol.com`, type A, the same IPv4 address the other
   Booktol subdomains use (copy it from the existing `keywords.booktol.com` record), TTL 300. Check with
   `dig +short puzzles.booktol.com` before step 2.

2. **Certificate (on the EC2 host).** Install the HTTP bootstrap block, then ask Let's Encrypt (webroot, like ads):
   ```bash
   sudo install -m 0644 nginx-puzzles.booktol.com.http.conf /etc/nginx/sites-available/puzzles-booktol
   sudo ln -sfn /etc/nginx/sites-available/puzzles-booktol /etc/nginx/sites-enabled/puzzles-booktol
   sudo mkdir -p /var/www/certbot && sudo nginx -t && sudo systemctl reload nginx
   sudo certbot certonly --webroot -w /var/www/certbot -d puzzles.booktol.com
   ```
   Renewal is handled by the certbot timer already on the host (`systemctl list-timers | grep certbot`).

3. **Server env file** `/var/www/puzzles-web/shared/.env` (owner ubuntu:www-data, mode 0640). Names only:
   - `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`: the same Booktol user pool and web app client booktol.com uses.
   - **No** `BEDROCK_DISABLED`, `AI_*`, `AWS_REGION` or AWS key lines: Create with AI is configured in
     `puzzles-web.service` (on, through the EC2 instance role) and the env file would override it. The deploy refuses them.
   - Never set `NEXT_PUBLIC_MYSTERY_PREVIEW` or `BEDROCK_MOCK` here (test-only; the deploy refuses them).
   - Nothing else is needed: the sign-in, plan-check and pricing URLs default to booktol.com.
   No AWS keys go in this file, ever: Bedrock uses the instance role (docs/ai-books-aws-setup.md).

4. **Deploy** (from the Mac, on the approved commit of `main`; the script refuses anything that is not on `main`):
   `HOST=ubuntu@<booktol-ec2-host> KEY_PATH=<ssh key> bash deploy/puzzles/deploy.sh --approved <sha>`
   It runs lint, tests and the build locally, uploads to a new release folder, checks the pinned Node on the server,
   builds there with it, switches the `current` symlink, restarts `puzzles-web`, and **refuses to finish (rolls back) unless a signed-out visit is redirected
   to Booktol sign-in and the API and every AI route answer 401**, so the tools can't go live open. Then it installs the HTTPS nginx block.

5. **Smoke test as a real user:** signed out → Booktol sign-in → back to the tool; a non-paying test account sees
   the upgrade screen ("See plans" → booktol.com pricing, no price shown); a paying account can make and download a book.
   Check the Booktol header (avatar → Account, Billing, Sign out), the breadcrumb links back to booktol.com/kdp-create,
   and the Booktol logo in the browser tab (favicon.svg, with ICO/PNG fallbacks).

6. **Booktol KDP Create links** (booktol.com/kdp-create Activity books "Open tool"):
   - Word search: `https://puzzles.booktol.com/word-search` (Classic is the only type; it opens at "Add words")
   - Sudoku: `https://puzzles.booktol.com/sudoku`
   - Crossword: `https://puzzles.booktol.com/cross-word`

## Rollback
`ln -sfn "$(cat /var/www/puzzles-web/shared/previous-release)" /var/www/puzzles-web/current && sudo systemctl restart puzzles-web`.
To take the site down entirely: `sudo systemctl stop puzzles-web` (nginx then answers 502) or remove the nginx site link.

## Watch
Ask AWS Server Health to add `https://puzzles.booktol.com/api/version` (public, 200) and the certificate expiry to its checks.
