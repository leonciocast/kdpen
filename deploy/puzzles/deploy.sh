#!/usr/bin/env bash
# DRAFT deploy for puzzles.booktol.com. Not run by any agent. Leoncio runs it himself, from his Mac,
# only after he has approved the exact commit. See deploy/puzzles/README.md for the one-time DNS,
# certificate and env-file steps that must be done first.
#
#   HOST=ubuntu@<booktol-ec2-host> KEY_PATH=~/.ssh/<key>.pem bash deploy/puzzles/deploy.sh --approved <commit-sha>
#
# Releases go to /var/www/puzzles-web/releases/<timestamp>; "current" is a symlink, so a rollback
# is one symlink switch + restart (printed at the end).
set -euo pipefail

if [[ "${1:-}" != "--approved" || -z "${2:-}" ]]; then
  echo "Usage: HOST=... KEY_PATH=... $0 --approved <commit-sha>   (Leoncio only)" >&2
  exit 64
fi
SHA="$2"
: "${HOST:?set HOST=ubuntu@<booktol-ec2-host>}"
: "${KEY_PATH:?set KEY_PATH to your SSH key}"
PORT=3090
APP=/var/www/puzzles-web
TS=$(date +%Y%m%d-%H%M%S)
REL="$APP/releases/$TS"
SSH=(ssh -i "$KEY_PATH" -o ConnectTimeout=15 "$HOST")
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

echo "==> Local checks"
[[ -z "$(git status --porcelain)" ]] || { echo "Working tree not clean"; exit 1; }
[[ "$(git rev-parse HEAD)" == "$SHA"* ]] || { echo "HEAD is not the approved commit $SHA"; exit 1; }
git fetch -q origin main
git merge-base --is-ancestor HEAD origin/main || { echo "The approved commit is not on main. Deploy main only."; exit 1; }
npm ci --no-audit --no-fund
npm run lint
npm test
npm run build

echo "==> Upload source for $SHA"
"${SSH[@]}" "sudo install -d -o ubuntu -g www-data $APP/releases $APP/shared && test -f $APP/shared/.env" \
  || { echo "Missing $APP/shared/.env on the server (see README step 3)"; exit 1; }
"${SSH[@]}" "grep -q '^COGNITO_CLIENT_ID=.' $APP/shared/.env && grep -q '^COGNITO_USER_POOL_ID=.' $APP/shared/.env" \
  || { echo "Server env file lacks COGNITO_USER_POOL_ID / COGNITO_CLIENT_ID"; exit 1; }
"${SSH[@]}" "! grep -Eq '^(NEXT_PUBLIC_MYSTERY_PREVIEW|BEDROCK_MOCK)=' $APP/shared/.env" \
  || { echo "Server env file has a test-only setting (NEXT_PUBLIC_MYSTERY_PREVIEW / BEDROCK_MOCK). Remove it."; exit 1; }
rsync -az --delete -e "ssh -i \"$KEY_PATH\"" \
  --exclude .git --exclude node_modules --exclude .next --exclude review --exclude '.env*' \
  ./ "$HOST:$REL/"

echo "==> Build on the server"
"${SSH[@]}" bash -s -- "$REL" "$APP" <<'REMOTE'
set -euo pipefail
REL="$1"; APP="$2"
node -e 'const [a,b]=process.versions.node.split(".").map(Number); if (a<20||(a===20&&b<9)) { console.error("Node >= 20.9 needed, found "+process.versions.node); process.exit(1) }'
cd "$REL"
npm ci --no-audit --no-fund
BUILD_ID_OVERRIDE="$(basename "$REL")" npm run build
REMOTE

echo "==> Switch release and (re)start the service"
scp -i "$KEY_PATH" deploy/puzzles/puzzles-web.service "$HOST:/tmp/puzzles-web.service"
"${SSH[@]}" bash -s -- "$REL" "$APP" "$PORT" <<'REMOTE'
set -euo pipefail
REL="$1"; APP="$2"; PORT="$3"
PREV="$(readlink -f "$APP/current" 2>/dev/null || true)"
echo "$PREV" > "$APP/shared/previous-release"
if ! systemctl is-active --quiet puzzles-web && ss -ltn "( sport = :$PORT )" | grep -q ":$PORT"; then
  echo "Port $PORT is already used by something else"; exit 1
fi
rollback() {
  trap - ERR
  echo "Post-switch check failed. Rolling back."
  if [[ -n "$PREV" ]]; then ln -sfn "$PREV" "$APP/current"; sudo systemctl restart puzzles-web; else sudo systemctl stop puzzles-web; fi
  exit 1
}
# From here on, ANY failure (including set -e exits) restores the previous release.
set -o errtrace
trap rollback ERR
ln -sfn "$REL" "$APP/current"
sudo install -m 0644 /tmp/puzzles-web.service /etc/systemd/system/puzzles-web.service
sudo systemctl daemon-reload
sudo systemctl enable puzzles-web
sudo systemctl restart puzzles-web
sleep 6
systemctl is-active --quiet puzzles-web
curl -fsS "http://127.0.0.1:$PORT/api/version" >/dev/null
# The gate must be closed for a visitor with no session: a redirect to Booktol sign-in, never 200.
code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/sudoku")
loc=$(curl -s -o /dev/null -w '%{redirect_url}' "http://127.0.0.1:$PORT/sudoku")
[[ "$code" == "303" && "$loc" == https://booktol.com/auth/puzzles-sso* ]] || { echo "Gate check failed (got $code $loc)"; rollback; }
api=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/api/mystery/status")
[[ "$api" == "401" ]] || { echo "API gate check failed ($api)"; rollback; }
# The Booktol favicon must load for signed-out visitors too (browser tab on the sign-in hop).
fav=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/favicon.svg")
[[ "$fav" == "200" ]] || { echo "Favicon check failed ($fav)"; rollback; }
trap - ERR
echo "Gate is closed for signed-out visitors (page 303, API 401); favicon is public (200)."
REMOTE

echo "==> nginx site"
scp -i "$KEY_PATH" deploy/puzzles/nginx-puzzles.booktol.com.conf "$HOST:/tmp/puzzles-booktol.conf"
"${SSH[@]}" bash <<'REMOTE'
set -euo pipefail
sudo test -d /etc/letsencrypt/live/puzzles.booktol.com || { echo "No certificate yet (README step 2)"; exit 1; }
sudo install -m 0644 /tmp/puzzles-booktol.conf /etc/nginx/sites-available/puzzles-booktol
sudo ln -sfn /etc/nginx/sites-available/puzzles-booktol /etc/nginx/sites-enabled/puzzles-booktol
sudo nginx -t
sudo systemctl reload nginx
REMOTE

echo "==> Public check"
code=$(curl -s -o /dev/null -w '%{http_code}' https://puzzles.booktol.com/sudoku)
echo "https://puzzles.booktol.com/sudoku -> $code (expect 303 to booktol.com sign-in)"
echo "Rollback: ssh in, then: ln -sfn \"\$(cat $APP/shared/previous-release)\" $APP/current && sudo systemctl restart puzzles-web"
