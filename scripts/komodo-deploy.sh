#!/usr/bin/env bash
# Build Lexcraft on this machine, ship linux/arm64 images to OpfaOS, deploy the Komodo stacks on server
# `opfaos`, then make sure DNS and the Caddy site exist.
#   1. `lexcraft-rooms` (temporary demo rooms server, 127.0.0.1:3021) first, so the Caddy /api route
#      never points at nothing. Skipped when its inputs are unchanged (see LEXCRAFT_ROOMS).
#   2. `lexcraft` (static PWA behind nginx, 127.0.0.1:3020).
# Called by `opfa-deploy deploy lexcraft` (via ./deploy.sh). SSH, image load, Komodo and health live in
# `opfa-deploy`; this script only declares Lexcraft's parameters.
# Usage: scripts/komodo-deploy.sh [--plan]    (--plan prints the steps and deploys nothing)
# Web image tag: DEPLOY_TAG, else OPFA_RELEASE_VERSION (set by `opfa-deploy deploy`), else latest.
# Rooms image tag: DEPLOY_ROOMS_TAG, else `r-<12 hex>` of the bundle, word lists, Dockerfile and compose.
# LEXCRAFT_ROOMS=auto|force|skip (default auto): auto redeploys rooms only when that tag is not already
# the running container's image, so PWA-only redeploys never end live games; force always redeploys it;
# skip leaves the stack alone (Caddy /api then answers 502 until rooms is deployed).
# Overrides: DEPLOY_IMAGE (web image name), DEPLOY_ROOMS_IMAGE, DEPLOY_TAG, DEPLOY_ROOMS_TAG, DEPLOY_HOST,
# DEPLOY_USER, DEPLOY_SSH_KEY. No secrets are involved.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVER=opfaos

WEB_STACK=lexcraft
WEB_PORT=3020
WEB_IMAGE_NAME="${DEPLOY_IMAGE:-lexcraft-web}"
WEB_IMAGE="${WEB_IMAGE_NAME}:${DEPLOY_TAG:-${OPFA_RELEASE_VERSION:-latest}}"
WEB_COMPOSE="${ROOT}/deploy/lexcraft.compose.yaml"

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

if [[ "${1:-}" == "--plan" ]]; then
  cat <<PLAN
Lexcraft deploy plan (no side effects):
  1. bun install --frozen-lockfile; bun run typecheck; bun run build            -> dist/client
  2. rooms (LEXCRAFT_ROOMS=$ROOMS_MODE): bun build $ROOMS_ENTRY --target=bun        -> $ROOMS_BUNDLE
     tag ${DEPLOY_ROOMS_TAG:-r-<12 hex of bundle + word lists + Dockerfile + compose>}; unchanged and running => skipped
  3. opfa-deploy image ship ${ROOMS_IMAGE_NAME}:<rooms tag> --server $SERVER --platform linux/arm64
     opfa-deploy komodo deploy $ROOMS_STACK (127.0.0.1:$ROOMS_PORT, health /api/healthz)     <- first
  4. opfa-deploy image ship $WEB_IMAGE --server $SERVER --platform linux/arm64
     opfa-deploy komodo deploy $WEB_STACK (127.0.0.1:$WEB_PORT, health /healthz)
  5. scripts/ensure-dns.sh; scripts/install-caddy-site.sh  (/api/* -> $ROOMS_PORT, rest -> $WEB_PORT)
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

# True when container `lexcraft-rooms` runs exactly image $1 (a tag that exists on the host).
rooms_running() {
  local image="$1" want have
  want="$(host_ssh "sudo -n docker image inspect --format '{{.Id}}' '$image'" 2>/dev/null </dev/null)" || return 1
  have="$(host_ssh "sudo -n docker inspect --format '{{.Image}} {{.State.Running}}' '$ROOMS_STACK'" 2>/dev/null </dev/null)" || return 1
  [[ -n "$want" && "$have" == "$want true" ]]
}

cd "$ROOT"
echo "==> Build PWA"
bun install --frozen-lockfile
bun run typecheck
bun run build

opfa-deploy komodo check --compose-file "$WEB_COMPOSE"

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
  if [[ "$ROOMS_MODE" == "auto" ]] && rooms_running "$ROOMS_IMAGE"; then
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
