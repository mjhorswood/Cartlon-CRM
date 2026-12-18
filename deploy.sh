#!/usr/bin/env bash
# Deploys Carlton CRM on this server: Convex backend + website container.
#
#   ./deploy.sh                       pull, test, deploy, restart the website
#   ./deploy.sh --admin you@example   also invite the first admin (only works
#                                     while nobody has an account yet)
#
# Options:
#   --no-pull      don't git pull first
#   --skip-tests   don't run the test suite first
#   --admin EMAIL  invite the first administrator if there are no users yet
#
# Needs, in this folder:
#   .env.local  CONVEX_SELF_HOSTED_URL, CONVEX_SELF_HOSTED_ADMIN_KEY (see .env.example)
#   .env        VITE_CONVEX_URL, SITE_URL, optional WEB_PORT / CONVEX_SITE_UPSTREAM
#
# Safe to run again: it never replaces the sign-in secret or signing key once
# they exist, and the starting data never overwrites anything.
set -euo pipefail
cd "$(dirname "$0")"

ORIG_ARGS=("$@")
PULL=1
TESTS=1
ADMIN_EMAIL=""
while [ $# -gt 0 ]; do
  case "$1" in
    --no-pull) PULL=0 ;;
    --skip-tests) TESTS=0 ;;
    --admin) ADMIN_EMAIL="${2:-}"; [ -n "$ADMIN_EMAIL" ] || { echo "--admin needs an email address" >&2; exit 1; }; shift ;;
    -h|--help) sed -n '2,19p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown option: $1 (try --help)" >&2; exit 1 ;;
  esac
  shift
done

# ---------- output helpers ----------
if [ -t 1 ]; then B=$'\e[1m'; G=$'\e[32m'; Y=$'\e[33m'; R=$'\e[31m'; N=$'\e[0m'; else B=""; G=""; Y=""; R=""; N=""; fi
step() { echo; echo "${B}==> $*${N}"; }
ok()   { echo "${G}✓${N} $*"; }
warn() { echo "${Y}!${N} $*"; }
die()  { echo "${R}✗ $*${N}" >&2; exit 1; }

# Read NAME=value from an env file without executing it.
env_val() {
  local file="$1" name="$2" line
  [ -f "$file" ] || return 0
  line=$(grep -E "^[[:space:]]*${name}=" "$file" | tail -n 1 || true)
  line="${line#*=}"
  line="${line%$'\r'}"
  line="${line#\"}"; line="${line%\"}"
  line="${line#\'}"; line="${line%\'}"
  printf '%s' "$line"
}

convex() { npx --no-install convex "$@"; }
# Prints the value, or nothing if unset. Never echo the result for secrets.
convex_env_get() { convex env get "$1" 2>/dev/null || true; }

# ---------- 1. checks ----------
step "Checking setup"
command -v node >/dev/null || die "Node.js is not installed"
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
[ "$NODE_MAJOR" -ge 20 ] || die "Node.js 20 or newer is needed (found $(node -v))"
command -v docker >/dev/null || die "Docker is not installed"
docker compose version >/dev/null 2>&1 || die "Docker Compose (docker compose) is not available"
command -v openssl >/dev/null || die "openssl is not installed"
command -v curl >/dev/null || die "curl is not installed"

[ -f .env.local ] || die ".env.local is missing. Copy .env.example to .env.local and fill in the Convex URL and admin key."
[ -n "$(env_val .env.local CONVEX_SELF_HOSTED_URL)" ] || die "CONVEX_SELF_HOSTED_URL is empty in .env.local"
[ -n "$(env_val .env.local CONVEX_SELF_HOSTED_ADMIN_KEY)" ] || die "CONVEX_SELF_HOSTED_ADMIN_KEY is empty in .env.local"
touch .env

VITE_CONVEX_URL=$(env_val .env VITE_CONVEX_URL)
SITE_URL=$(env_val .env SITE_URL)
WEB_PORT=$(env_val .env WEB_PORT); WEB_PORT=${WEB_PORT:-3230}

ask() { # ask VAR "question"
  local answer
  [ -t 0 ] || die "$2 Add it to .env (no terminal to ask)."
  read -r -p "$2 " answer
  printf '%s' "$answer"
}
if [ -z "$VITE_CONVEX_URL" ]; then
  VITE_CONVEX_URL=$(ask VITE_CONVEX_URL "Public https address of the Carlton Convex backend (e.g. https://carlton-convex.example.com):")
  echo "VITE_CONVEX_URL=$VITE_CONVEX_URL" >> .env
fi
if [ -z "$SITE_URL" ]; then
  SITE_URL=$(ask SITE_URL "Public https address of the CRM website (e.g. https://crm.example.com):")
  echo "SITE_URL=$SITE_URL" >> .env
fi
VITE_CONVEX_URL=${VITE_CONVEX_URL%/}
SITE_URL=${SITE_URL%/}

for pair in "VITE_CONVEX_URL=$VITE_CONVEX_URL" "SITE_URL=$SITE_URL"; do
  name=${pair%%=*}; url=${pair#*=}
  [[ "$url" =~ ^https?://[^/]+$ ]] || die "$name in .env must be just a scheme and host, like https://crm.example.com (got: $url)"
  [[ "$url" =~ ://(localhost|127\.|0\.0\.0\.0) ]] && die "$name must be the PUBLIC address people's browsers use, not $url"
  [[ "$url" == https://* ]] || warn "$name is not https. Sign-in cookies won't be marked secure; use https for real data."
done
[ "$VITE_CONVEX_URL" != "$SITE_URL" ] || die "VITE_CONVEX_URL and SITE_URL must be different addresses (Convex backend vs website)"
ok "Website:  $SITE_URL  (container on 127.0.0.1:$WEB_PORT)"
ok "Convex:   $VITE_CONVEX_URL"

# ---------- 2. code ----------
if [ "$PULL" = 1 ] && [ -d .git ]; then
  step "Getting the latest code"
  # convex deploy regenerates convex/_generated, and a manual `npm install` can
  # rewrite package-lock.json. Both are expected, so drop those changes.
  git checkout -- convex/_generated package-lock.json 2>/dev/null || true
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    git status --short --untracked-files=no
    die "There are local changes to the files above. Commit or discard them, or run with --no-pull."
  fi
  before=$(git hash-object "$0")
  git pull --ff-only
  if [ "$(git hash-object "$0")" != "$before" ]; then
    ok "deploy.sh itself was updated; restarting it"
    exec "$0" --no-pull "${ORIG_ARGS[@]}"
  fi
fi

step "Installing dependencies"
npm ci --no-audit --no-fund --loglevel=error

if [ "$TESTS" = 1 ]; then
  step "Running tests"
  npx --no-install vitest run --reporter=dot
fi

# ---------- 3. Convex settings ----------
step "Checking sign-in settings on the Convex backend"
convex env list >/dev/null 2>&1 || die "Can't reach the Convex backend at $(env_val .env.local CONVEX_SELF_HOSTED_URL). Is it running, and is the admin key right?"

if [ -z "$(convex_env_get BETTER_AUTH_SECRET)" ]; then
  # Piped, so the secret never appears on a command line or in the output.
  openssl rand -hex 32 | tr -d '\n' | convex env set BETTER_AUTH_SECRET >/dev/null
  ok "Created BETTER_AUTH_SECRET"
else
  ok "BETTER_AUTH_SECRET already set (kept)"
fi

if [ "$(convex_env_get SITE_URL)" != "$SITE_URL" ]; then
  convex env set SITE_URL "$SITE_URL" >/dev/null
  ok "Set SITE_URL to $SITE_URL"
else
  ok "SITE_URL is $SITE_URL"
fi

# Convex won't deploy while the auth config reads an unset variable, and the
# signing key can only be created once the code is deployed. So the first time,
# JWKS is the placeholder "none" (the code then keeps the key in the database),
# and the real key replaces it after the first deploy.
if [ -z "$(convex_env_get JWKS)" ]; then
  convex env set JWKS none >/dev/null
  ok "Set a temporary JWKS placeholder for the first deploy"
fi

# ---------- 4. deploy the backend ----------
step "Deploying the Convex functions"
convex deploy

if [ "$(convex_env_get JWKS)" = none ]; then
  step "Creating the sign-in signing key"
  convex run auth:rotateKeys | convex env set JWKS >/dev/null
  jwks=$(convex_env_get JWKS)
  [ -n "$jwks" ] && [ "$jwks" != none ] || die "Couldn't set JWKS"
  unset jwks
  ok "Created JWKS; deploying again so it's used"
  convex deploy
else
  ok "Signing key (JWKS) already set (kept)"
fi

step "Loading starting data (never overwrites)"
convex run sites:seed >/dev/null
convex run settings:seed >/dev/null
ok "Carlton's 4 sites and the licensor details are in place"

# ---------- 5. website ----------
step "Building and starting the website container"
docker compose up -d --build

printf "Waiting for it to be healthy"
for _ in $(seq 1 30); do
  status=$(docker inspect -f '{{.State.Health.Status}}' carlton-crm-web 2>/dev/null || echo missing)
  [ "$status" = healthy ] && break
  printf "."; sleep 2
done
echo
[ "$status" = healthy ] || die "The website container isn't healthy (status: $status). Check: docker logs carlton-crm-web"
ok "Website container is healthy"

# ---------- 6. smoke tests ----------
step "Checking it works"
SITE_HOST=${SITE_URL#*://}
code=$(curl -s -o /tmp/carlton-session.$$ -w '%{http_code}' \
  -H "Host: $SITE_HOST" -H "X-Forwarded-Proto: ${SITE_URL%%://*}" \
  "http://127.0.0.1:$WEB_PORT/api/auth/get-session" || true)
body=$(cat /tmp/carlton-session.$$ 2>/dev/null || true); rm -f /tmp/carlton-session.$$
if [ "$code" = 200 ] && [ "$body" = null ]; then
  ok "Sign-in service answers through the website"
else
  warn "Sign-in service check failed (HTTP $code). Check CONVEX_SITE_UPSTREAM (default http://127.0.0.1:3221) and: docker logs carlton-crm-web"
fi

if curl -fsS -m 10 "$VITE_CONVEX_URL/version" >/dev/null 2>&1; then
  ok "Convex backend is reachable at $VITE_CONVEX_URL"
else
  warn "Couldn't reach $VITE_CONVEX_URL/version from this server. Browsers need it: check the reverse proxy and DNS."
fi
if curl -fsS -m 10 -o /dev/null "$SITE_URL/healthz" 2>/dev/null; then
  ok "Website is reachable at $SITE_URL"
else
  warn "Couldn't reach $SITE_URL from this server. Check the reverse proxy and DNS."
fi

# ---------- 7. first admin ----------
if [ "$(convex run members:hasMembers 2>/dev/null | tr -d '[:space:]')" = false ]; then
  step "First administrator"
  if [ -z "$ADMIN_EMAIL" ] && [ -t 0 ]; then
    read -r -p "Nobody has an account yet. Email address for the first admin (blank to skip): " ADMIN_EMAIL
  fi
  if [ -n "$ADMIN_EMAIL" ]; then
    args=$(node -e 'console.log(JSON.stringify({ email: process.argv[1] }))' "$ADMIN_EMAIL")
    url=$(convex run members:bootstrapInvite "$args" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).url))')
    ok "Invite for $ADMIN_EMAIL (valid 7 days, works once):"
    echo
    echo "    $url"
    echo
    echo "Open it, choose a name and a password of 12+ characters, then invite everyone else from Users."
  else
    warn "Nobody can sign in yet. Run ./deploy.sh --no-pull --skip-tests --admin you@example.com to invite the first admin."
  fi
elif [ -n "$ADMIN_EMAIL" ]; then
  warn "Not inviting $ADMIN_EMAIL: there are already users. Invite people from Users in the app."
fi

step "Done"
echo "CRM: $SITE_URL"
