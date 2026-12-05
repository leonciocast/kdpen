#!/usr/bin/env bash
# DRAFT deploy for puzzles.booktol.com. Not run by any agent. Leoncio runs it himself, from his Mac,
# only after he has approved the exact commit. See deploy/puzzles/README.md for the one-time DNS,
# certificate and env-file steps that must be done first.
#
#   HOST=ubuntu@<booktol-ec2-host> KEY_PATH=~/.ssh/<key>.pem bash deploy/puzzles/deploy.sh --approved <commit-sha>
#   HOST=... KEY_PATH=... bash deploy/puzzles/deploy.sh --check-node     (read-only: only checks the server's Node)
#
# Node: Next 16 needs Node >= 20.9, but the host's system Node is 18.19.1 (other Booktol apps depend on it, so it is
# left alone). puzzles-web builds and runs with the exact nvm binary below, the same one booktol-web.service uses.
# The same path is in puzzles-web.service; tests/deploy-node.test.ts keeps the two in step.
#
# Releases go to /var/www/puzzles-web/releases/<timestamp>; "current" is a symlink, so a rollback
# is one symlink switch + restart (printed at the end).
set -euo pipefail

NODE_BIN=/home/ubuntu/.nvm/versions/node/v20.20.2/bin/node
NODE_DIR="${NODE_BIN%/node}"

# Read-only check of the pinned Node on the server (also run as the first remote step of a real deploy).
# Prints what is there; changes nothing. Args: pinned node path.
check_node_script='
set -u
NODE_BIN="$1"
echo "system node : $(command -v node || echo none) $(node --version 2>/dev/null || true)"
if [[ ! -x "$NODE_BIN" ]]; then
  echo "ERROR: pinned Node not found: $NODE_BIN" >&2
  echo "Installed nvm versions: $(ls "$(dirname "$(dirname "$(dirname "$NODE_BIN")")")" 2>/dev/null | tr "\n" " ")" >&2
  echo "Nothing was changed. Ask Leoncio before installing or re-pinning Node (see deploy/puzzles/README.md, Node)." >&2
  exit 1
fi
v="$("$NODE_BIN" --version)"
echo "pinned node : $NODE_BIN $v"
"$NODE_BIN" -e '"'"'const [a,b]=process.versions.node.split(".").map(Number); if (a<20||(a===20&&b<9)) { console.error("ERROR: Node >= 20.9 needed for Next 16, found "+process.versions.node); process.exit(1) }'"'"'
[[ -x "$(dirname "$NODE_BIN")/npm" ]] || { echo "ERROR: npm not found next to $NODE_BIN" >&2; exit 1; }
echo "pinned npm  : $(PATH="$(dirname "$NODE_BIN"):$PATH" npm --version)"
echo "Node check OK."
'

if [[ "${1:-}" == "--check-node" ]]; then
  : "${HOST:?set HOST=ubuntu@<booktol-ec2-host>}"
  : "${KEY_PATH:?set KEY_PATH to your SSH key}"
  ssh -i "$KEY_PATH" -o ConnectTimeout=15 "$HOST" bash -s -- "$NODE_BIN" <<<"$check_node_script"
  exit $?
fi

if [[ "${1:-}" != "--approved" || -z "${2:-}" ]]; then
  echo "Usage: HOST=... KEY_PATH=... $0 --approved <commit-sha>   (Leoncio only)" >&2
  echo "       HOST=... KEY_PATH=... $0 --check-node             (read-only Node check)" >&2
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
grep -q "^ExecStart=$NODE_BIN " deploy/puzzles/puzzles-web.service \
  || { echo "puzzles-web.service does not start with the pinned Node ($NODE_BIN). Fix the unit or NODE_BIN."; exit 1; }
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
# AI settings live in puzzles-web.service; the env file would override them (EnvironmentFile wins), and the
# app must use the instance role, never keys. Names only are checked; no values are printed.
"${SSH[@]}" "! grep -Eq '^(BEDROCK_DISABLED|BEDROCK_USE_INSTANCE_ROLE|AI_IMAGES_ENABLED|AI_TEXT_REGION|AI_IMAGE_REGION|AWS_REGION|AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY|AWS_PROFILE)=' $APP/shared/.env" \
  || { echo "Server env file sets an AI/AWS name that belongs in puzzles-web.service (or keys). Remove that line (see README)."; exit 1; }
rsync -az --delete -e "ssh -i \"$KEY_PATH\"" \
  --exclude .git --exclude node_modules --exclude .next --exclude review --exclude '.env*' \
  ./ "$HOST:$REL/"

echo "==> Check the server's Node (pinned: $NODE_BIN)"
"${SSH[@]}" bash -s -- "$NODE_BIN" <<<"$check_node_script" || { echo "Node check failed on the server. Nothing was switched on."; exit 1; }

echo "==> Build on the server (with the pinned Node, not the system one)"
"${SSH[@]}" bash -s -- "$REL" "$APP" "$NODE_DIR" <<'REMOTE'
set -euo pipefail
REL="$1"; APP="$2"; NODE_DIR="$3"
export PATH="$NODE_DIR:$PATH"
echo "building with node $(command -v node) $(node --version)"
[[ "$(command -v node)" == "$NODE_DIR/node" ]] || { echo "PATH does not pick the pinned Node"; exit 1; }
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
UNIT=/etc/systemd/system/puzzles-web.service
UNIT_BAK="$APP/shared/puzzles-web.service.previous"
if [[ -f "$UNIT" ]]; then sudo cp -p "$UNIT" "$UNIT_BAK"; else rm -f "$UNIT_BAK"; fi
rollback() {
  trap - ERR
  echo "Post-switch check failed. Rolling back (release and unit file)."
  if [[ -f "$UNIT_BAK" ]]; then sudo install -m 0644 "$UNIT_BAK" "$UNIT"; sudo systemctl daemon-reload; fi
  if [[ -n "$PREV" ]]; then ln -sfn "$PREV" "$APP/current"; sudo systemctl restart puzzles-web; else sudo systemctl stop puzzles-web; fi
  exit 1
}
# From here on, ANY failure (including set -e exits) restores the previous release.
set -o errtrace
trap rollback ERR
sudo install -d -o ubuntu -g www-data -m 0750 "$APP/shared/ai-usage"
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
# Create with AI is members-only too: usage and every AI route refuse a visitor with no session.
for p in /api/ai/usage; do c=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT$p"); [[ "$c" == "401" ]] || { echo "AI gate check failed ($p $c)"; rollback; }; done
for p in /api/ai/plan /api/ai/word-search/words /api/ai/crossword/words /api/ai/sudoku/front-matter /api/ai/images; do
  c=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'content-type: application/json' -d '{}' "http://127.0.0.1:$PORT$p"); [[ "$c" == "401" ]] || { echo "AI gate check failed (POST $p $c)"; rollback; }
done
# The Booktol favicon must load for signed-out visitors too (browser tab on the sign-in hop).
fav=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/favicon.svg")
[[ "$fav" == "200" ]] || { echo "Favicon check failed ($fav)"; rollback; }
trap - ERR
echo "Gate is closed for signed-out visitors (page 303, API and AI routes 401); favicon is public (200)."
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
