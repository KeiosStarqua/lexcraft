#!/usr/bin/env bash
# Build Lexcraft on this machine, ship a linux/arm64 image to OpfaOS, deploy Komodo stack `lexcraft`
# on server `opfaos`, then make sure DNS and the Caddy site exist.
# Called by `opfa-deploy deploy lexcraft` (via ./deploy.sh). SSH, image load, Komodo and health live in
# `opfa-deploy`; this script only declares Lexcraft's parameters.
# Image tag: DEPLOY_TAG, else OPFA_RELEASE_VERSION (set by `opfa-deploy deploy`), else latest.
# Overrides: DEPLOY_IMAGE, DEPLOY_TAG, DEPLOY_HOST, DEPLOY_USER, DEPLOY_SSH_KEY. No secrets are involved.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVER=opfaos
STACK=lexcraft
PORT=3020
IMAGE="${DEPLOY_IMAGE:-lexcraft-web}:${DEPLOY_TAG:-${OPFA_RELEASE_VERSION:-latest}}"
COMPOSE="${ROOT}/deploy/lexcraft.compose.yaml"

if ! command -v opfa-deploy >/dev/null 2>&1; then
  echo "opfa-deploy is not on PATH. Install it from opfa-aws-manage: pnpm --dir tools/opfa-deploy install-local" >&2
  exit 3
fi

cd "$ROOT"
echo "==> Build PWA"
bun install --frozen-lockfile
bun run typecheck
bun run build

opfa-deploy komodo check --compose-file "$COMPOSE"

echo "==> Ship $IMAGE to $SERVER"
opfa-deploy image ship "$IMAGE" --server "$SERVER" \
  --build-file "${ROOT}/deploy/Dockerfile" --context "$ROOT" --platform linux/arm64

echo "==> Komodo stack $STACK"
opfa-deploy komodo deploy "$STACK" \
  --compose-file "$COMPOSE" --server "$SERVER" --local-image --timeout 300 \
  --health-remote-url "http://127.0.0.1:${PORT}/healthz" --health-timeout 60 --health-interval 2

echo "==> Cloudflare DNS"
bash "${ROOT}/scripts/ensure-dns.sh"

echo "==> Caddy site"
bash "${ROOT}/scripts/install-caddy-site.sh"
