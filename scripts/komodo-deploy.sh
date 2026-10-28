#!/usr/bin/env bash
# Build Lexcraft on this machine, ship linux/arm64 images to OpfaOS, deploy the Komodo stacks on server
# `opfaos`, then make sure DNS and the Caddy site exist.
#   0. Docker network `lexcraft-net` (shared by account and rooms) is created if missing.
#   1. `lexcraft-account` (account service, 127.0.0.1:3022) first, so the Caddy /api/auth and
#      /api/account routes never point at nothing. Skipped when its inputs are unchanged, and skipped
#      with a warning while the host env file /etc/komodo/lexcraft-account.env is missing (see LEXCRAFT_ACCOUNT).
#   2. `lexcraft-rooms` (temporary demo rooms server, 127.0.0.1:3021) so the Caddy /api route never
#      points at nothing. Skipped when its inputs are unchanged (see LEXCRAFT_ROOMS).
#   3. `lexcraft` (static PWA behind nginx, 127.0.0.1:3020).
# Called by `opfa-deploy deploy lexcraft` (via ./deploy.sh). SSH, image load, Komodo and health live in
# `opfa-deploy`; this script only declares Lexcraft's parameters.
# Usage: scripts/komodo-deploy.sh [--plan]    (--plan prints the steps and deploys nothing)
# Web image tag: DEPLOY_TAG, else OPFA_RELEASE_VERSION (set by `opfa-deploy deploy`), else latest.
# Rooms image tag: DEPLOY_ROOMS_TAG, else `r-<12 hex>` of the bundle, word lists, Dockerfile and compose.
# Account image tag: DEPLOY_ACCOUNT_TAG, else `a-<12 hex>` of the bundle, Dockerfile, compose, /data placeholder
# and the SHA-256 of the host env file (computed on the host; the content is never read here).
# LEXCRAFT_ROOMS=auto|force|skip (default auto): auto redeploys rooms only when that tag is not already
# the running container's image, so PWA-only redeploys never end live games; force always redeploys it;
# skip leaves the stack alone (Caddy /api then answers 502 until rooms is deployed).
# LEXCRAFT_ACCOUNT=auto|force|skip (default auto): same rule for the account stack (its redeploy does
# not end games). auto and force need /etc/komodo/lexcraft-account.env on the host: auto skips with a
# warning when it is missing (so PWA deploys never break; sign-in stays hidden), force fails (exit 4).
# Create the file with scripts/account-secrets.sh. skip leaves the stack alone.
# Overrides: DEPLOY_IMAGE (web image name), DEPLOY_ROOMS_IMAGE, DEPLOY_ACCOUNT_IMAGE, DEPLOY_TAG,
# DEPLOY_ROOMS_TAG, DEPLOY_ACCOUNT_TAG, DEPLOY_HOST, DEPLOY_USER, DEPLOY_SSH_KEY. No secret values are
# read, printed or sent: the script only asks whether the host env file exists and for its digest.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVER=opfaos

WEB_STACK=lexcraft
WEB_PORT=3020
WEB_IMAGE_NAME="${DEPLOY_IMAGE:-lexcraft-web}"
WEB_IMAGE="${WEB_IMAGE_NAME}:${DEPLOY_TAG:-${OPFA_RELEASE_VERSION:-latest}}"
WEB_COMPOSE="${ROOT}/deploy/lexcraft.compose.yaml"

NETWORK=lexcraft-net

ACCOUNT_STACK=lexcraft-account
ACCOUNT_PORT=3022
ACCOUNT_IMAGE_NAME="${DEPLOY_ACCOUNT_IMAGE:-lexcraft-account}"
ACCOUNT_COMPOSE="${ROOT}/deploy/account.compose.yaml"
ACCOUNT_DOCKERFILE="${ROOT}/deploy/account.Dockerfile"
ACCOUNT_ENTRY="account/main.ts"
ACCOUNT_BUNDLE="dist/account/main.js"
ACCOUNT_ENV_FILE=/etc/komodo/lexcraft-account.env
ACCOUNT_MODE="${LEXCRAFT_ACCOUNT:-auto}"

ROOMS_STACK=lexcraft-rooms
ROOMS_PORT=3021
ROOMS_IMAGE_NAME="${DEPLOY_ROOMS_IMAGE:-lexcraft-rooms}"
ROOMS_COMPOSE="${ROOT}/deploy/rooms.compose.yaml"
ROOMS_DOCKERFILE="${ROOT}/deploy/rooms.Dockerfile"
ROOMS_ENTRY="server/main.ts"
ROOMS_BUNDLE="dist/rooms/main.js"
ROOMS_MODE="${LEXCRAFT_ROOMS:-auto}"

case "$ROOMS_MODE" in
  auto | force | skip) ;;
  *) echo "LEXCRAFT_ROOMS must be auto, force or skip (got '$ROOMS_MODE')." >&2; exit 2 ;;
esac

case "$ACCOUNT_MODE" in
  auto | force | skip) ;;
  *) echo "LEXCRAFT_ACCOUNT must be auto, force or skip (got '$ACCOUNT_MODE')." >&2; exit 2 ;;
esac

if [[ "${1:-}" == "--plan" ]]; then
  cat <<PLAN
Lexcraft deploy plan (no side effects; three Komodo stacks on $SERVER):
  1. bun install --frozen-lockfile; bun run typecheck; bun run build            -> dist/client
  2. ssh $SERVER: docker network create $NETWORK (only if missing; shared by account and rooms)
  3. account (LEXCRAFT_ACCOUNT=$ACCOUNT_MODE): needs host file $ACCOUNT_ENV_FILE (root, 600; scripts/account-secrets.sh)
     missing => skipped with a warning (auto) or exit 4 (force); present =>
     bun build $ACCOUNT_ENTRY --target=bun                                      -> $ACCOUNT_BUNDLE
     tag ${DEPLOY_ACCOUNT_TAG:-a-<12 hex of bundle + Dockerfile + compose + /data placeholder + digest of the host env file>}; unchanged and running => skipped
     opfa-deploy image ship ${ACCOUNT_IMAGE_NAME}:<account tag> --server $SERVER --platform linux/arm64
     opfa-deploy komodo deploy $ACCOUNT_STACK (127.0.0.1:$ACCOUNT_PORT, health /api/account/healthz)  <- first
  4. rooms (LEXCRAFT_ROOMS=$ROOMS_MODE): bun build $ROOMS_ENTRY --target=bun        -> $ROOMS_BUNDLE
     tag ${DEPLOY_ROOMS_TAG:-r-<12 hex of bundle + word lists + Dockerfile + compose>}; unchanged and running => skipped
     opfa-deploy image ship ${ROOMS_IMAGE_NAME}:<rooms tag> --server $SERVER --platform linux/arm64
     opfa-deploy komodo deploy $ROOMS_STACK (127.0.0.1:$ROOMS_PORT, health /api/healthz)
  5. opfa-deploy image ship $WEB_IMAGE --server $SERVER --platform linux/arm64
     opfa-deploy komodo deploy $WEB_STACK (127.0.0.1:$WEB_PORT, health /healthz)
  6. scripts/ensure-dns.sh; scripts/install-caddy-site.sh
     (/api/account/internal/* -> 404, /api/auth/* and /api/account/* -> $ACCOUNT_PORT, /api/* -> $ROOMS_PORT, rest -> $WEB_PORT)
PLAN
  exit 0
fi

if ! command -v opfa-deploy >/dev/null 2>&1; then
  echo "opfa-deploy is not on PATH. Install it from opfa-aws-manage: pnpm --dir tools/opfa-deploy install-local" >&2
  exit 3
fi

# SSH to the host, same overrides as scripts/install-caddy-site.sh. Used only to ask what is running.
host_ssh() {
  local target="${DEPLOY_HOST:-$SERVER}"
  [[ "$target" == *@* ]] || target="${DEPLOY_USER:+${DEPLOY_USER}@}${target}"
  local ssh=(ssh -o BatchMode=yes -o ConnectTimeout=20)
  if [[ -n "${DEPLOY_SSH_KEY:-}" ]]; then ssh+=(-i "$DEPLOY_SSH_KEY" -o IdentitiesOnly=yes); fi
  "${ssh[@]}" "$target" "$@"
}

# Hash of everything that ends up in the rooms image (or decides how it runs).
rooms_tag() {
  if [[ -n "${DEPLOY_ROOMS_TAG:-}" ]]; then echo "$DEPLOY_ROOMS_TAG"; return; fi
  local sum
  sum="$( { cat "$ROOMS_BUNDLE" "$ROOMS_DOCKERFILE" "$ROOMS_COMPOSE" \
      deploy/rooms.Dockerfile.dockerignore
    find public/dictionaries -type f | LC_ALL=C sort | xargs cat; } | sha256sum | cut -c1-12)"
  echo "r-${sum}"
}

# True when container $1 runs exactly image $2 (a tag that exists on the host).
image_running() {
  local container="$1" image="$2" want have
  want="$(host_ssh "sudo -n docker image inspect --format '{{.Id}}' '$image'" 2>/dev/null </dev/null)" || return 1
  have="$(host_ssh "sudo -n docker inspect --format '{{.Image}} {{.State.Running}}' '$container'" 2>/dev/null </dev/null)" || return 1
  [[ -n "$want" && "$have" == "$want true" ]]
}

# SHA-256 (12 hex) of the host env file, computed on the host: only the digest travels, never the
# content. Part of the account tag so that pasting Google credentials into the file and running
# `./deploy.sh -y` recreates the container (compose reads env_file at container creation).
account_env_digest() {
  host_ssh "sudo -n sha256sum < '$ACCOUNT_ENV_FILE'" </dev/null | cut -c1-12
}

# Hash of everything that ends up in the account image or decides how it runs, host env file included.
account_tag() {
  if [[ -n "${DEPLOY_ACCOUNT_TAG:-}" ]]; then echo "$DEPLOY_ACCOUNT_TAG"; return; fi
  local sum
  sum="$( { cat "$ACCOUNT_BUNDLE" "$ACCOUNT_DOCKERFILE" "$ACCOUNT_COMPOSE" \
      deploy/account.Dockerfile.dockerignore deploy/account-data/.keep; account_env_digest; } | sha256sum | cut -c1-12)"
  echo "a-${sum}"
}

# 0 = the host env file exists, 1 = it does not. Anything else (ssh/sudo failure) aborts the deploy.
# Only existence is tested; the file is never read.
account_env_present() {
  local rc=0
  host_ssh "sudo -n test -f '$ACCOUNT_ENV_FILE'" </dev/null || rc=$?
  case "$rc" in
    0) return 0 ;;
    1) return 1 ;;
    *) echo "Could not check $ACCOUNT_ENV_FILE on $SERVER (ssh/sudo exit $rc)." >&2; exit 4 ;;
  esac
}

cd "$ROOT"
echo "==> Build PWA"
bun install --frozen-lockfile
bun run typecheck
bun run build

opfa-deploy komodo check --compose-file "$WEB_COMPOSE"

# Shared network of account and rooms (rooms reaches http://lexcraft-account:3022). Created before any
# stack that names it as external; idempotent. Always, so rooms deploys even while account is skipped.
echo "==> Docker network $NETWORK"
host_ssh "sudo -n docker network inspect '$NETWORK' >/dev/null 2>&1 || sudo -n docker network create '$NETWORK' >/dev/null && echo 'network $NETWORK ready'" </dev/null

DEPLOY_ACCOUNT=0
if [[ "$ACCOUNT_MODE" == "skip" ]]; then
  echo "==> Account: skipped (LEXCRAFT_ACCOUNT=skip); /api/auth and /api/account answer 502 until $ACCOUNT_STACK is deployed"
elif ! account_env_present; then
  if [[ "$ACCOUNT_MODE" == "force" ]]; then
    echo "LEXCRAFT_ACCOUNT=force but $ACCOUNT_ENV_FILE is missing on $SERVER. Run scripts/account-secrets.sh first." >&2
    exit 4
  fi
  echo "WARNING: Account: skipped, $ACCOUNT_ENV_FILE is missing on $SERVER." >&2
  echo "         Sign-in stays hidden; /api/auth and /api/account answer 502. Create it with scripts/account-secrets.sh." >&2
else
  if [[ ! -f "$ACCOUNT_ENTRY" ]]; then
    echo "$ACCOUNT_ENTRY is missing (account service, plan unit A1). Add it or run with LEXCRAFT_ACCOUNT=skip." >&2
    exit 4
  fi
  echo "==> Bundle account service"
  rm -rf dist/account
  bun build "$ACCOUNT_ENTRY" --target=bun --outfile "$ACCOUNT_BUNDLE"
  opfa-deploy komodo check --compose-file "$ACCOUNT_COMPOSE"
  ACCOUNT_IMAGE="${ACCOUNT_IMAGE_NAME}:$(account_tag)"
  if [[ "$ACCOUNT_MODE" == "auto" ]] && image_running "$ACCOUNT_STACK" "$ACCOUNT_IMAGE"; then
    echo "==> Account: $ACCOUNT_IMAGE is already running; not redeploying"
  else
    DEPLOY_ACCOUNT=1
  fi
fi

if [[ "$DEPLOY_ACCOUNT" == "1" ]]; then
  echo "==> Ship $ACCOUNT_IMAGE to $SERVER"
  opfa-deploy image ship "$ACCOUNT_IMAGE" --server "$SERVER" \
    --build-file "$ACCOUNT_DOCKERFILE" --context "$ROOT" --platform linux/arm64

  echo "==> Komodo stack $ACCOUNT_STACK"
  opfa-deploy komodo deploy "$ACCOUNT_STACK" \
    --compose-file "$ACCOUNT_COMPOSE" --server "$SERVER" --local-image --timeout 300 \
    --health-remote-url "http://127.0.0.1:${ACCOUNT_PORT}/api/account/healthz" --health-timeout 60 --health-interval 2
fi

DEPLOY_ROOMS=0
if [[ "$ROOMS_MODE" == "skip" ]]; then
  echo "==> Rooms: skipped (LEXCRAFT_ROOMS=skip); /api answers 502 until $ROOMS_STACK is deployed"
else
  if [[ ! -f "$ROOMS_ENTRY" ]]; then
    echo "$ROOMS_ENTRY is missing (rooms server, plan unit R2). Add it or run with LEXCRAFT_ROOMS=skip." >&2
    exit 4
  fi
  echo "==> Bundle rooms server"
  rm -rf dist/rooms
  bun build "$ROOMS_ENTRY" --target=bun --outfile "$ROOMS_BUNDLE"
  opfa-deploy komodo check --compose-file "$ROOMS_COMPOSE"
  ROOMS_IMAGE="${ROOMS_IMAGE_NAME}:$(rooms_tag)"
  if [[ "$ROOMS_MODE" == "auto" ]] && image_running "$ROOMS_STACK" "$ROOMS_IMAGE"; then
    echo "==> Rooms: $ROOMS_IMAGE is already running; not redeploying (live games stay up)"
  else
    DEPLOY_ROOMS=1
  fi
fi

if [[ "$DEPLOY_ROOMS" == "1" ]]; then
  echo "==> Ship $ROOMS_IMAGE to $SERVER"
  opfa-deploy image ship "$ROOMS_IMAGE" --server "$SERVER" \
    --build-file "$ROOMS_DOCKERFILE" --context "$ROOT" --platform linux/arm64

  echo "==> Komodo stack $ROOMS_STACK"
  opfa-deploy komodo deploy "$ROOMS_STACK" \
    --compose-file "$ROOMS_COMPOSE" --server "$SERVER" --local-image --timeout 300 \
    --health-remote-url "http://127.0.0.1:${ROOMS_PORT}/api/healthz" --health-timeout 60 --health-interval 2
fi

echo "==> Ship $WEB_IMAGE to $SERVER"
opfa-deploy image ship "$WEB_IMAGE" --server "$SERVER" \
  --build-file "${ROOT}/deploy/Dockerfile" --context "$ROOT" --platform linux/arm64

echo "==> Komodo stack $WEB_STACK"
opfa-deploy komodo deploy "$WEB_STACK" \
  --compose-file "$WEB_COMPOSE" --server "$SERVER" --local-image --timeout 300 \
  --health-remote-url "http://127.0.0.1:${WEB_PORT}/healthz" --health-timeout 60 --health-interval 2

echo "==> Cloudflare DNS"
bash "${ROOT}/scripts/ensure-dns.sh"

echo "==> Caddy site"
bash "${ROOT}/scripts/install-caddy-site.sh"
