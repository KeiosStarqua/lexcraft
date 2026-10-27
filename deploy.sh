#!/usr/bin/env bash
# Deploy Lexcraft through the operator CLI (`opfa-deploy`, Komodo stack `lexcraft` on OpfaOS).
# This file only declares Lexcraft's parameters; build, image ship, Komodo and health live in
# `opfa-deploy` and scripts/komodo-deploy.sh. Requires `opfa-deploy` on PATH, installed from opfa-aws-manage:
#   pnpm --dir tools/opfa-deploy install-local
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HEALTH_URL="${LEXCRAFT_HEALTH_URL:-https://lexcraft.openfarmgroup.com/healthz}"

usage() {
  cat <<'USAGE'
Usage: ./deploy.sh [--dry-run] [-y]

Builds the PWA and a linux/arm64 nginx image on this machine, loads it on OpfaOS, deploys Komodo
stack `lexcraft` (127.0.0.1:3020), ensures the Cloudflare DNS record and the Caddy site, then
polls https://lexcraft.openfarmgroup.com/healthz.

  --dry-run   Run `opfa-deploy plan` (prints the command, deploys nothing)
  -y, --yes   Skip the dirty-tree confirmation
USAGE
}

DRY_RUN=0
ARGS=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    -h | --help) usage; exit 0 ;;
    --dry-run) DRY_RUN=1; shift ;;
    -y | --yes) ARGS+=(-y); shift ;;
    *) echo "Unknown argument '$1'." >&2; usage >&2; exit 2 ;;
  esac
done

if ! command -v opfa-deploy >/dev/null 2>&1; then
  echo "opfa-deploy is not on PATH. Install it from opfa-aws-manage: pnpm --dir tools/opfa-deploy install-local" >&2
  exit 3
fi

if [[ "$DRY_RUN" == "1" ]]; then
  exec opfa-deploy plan lexcraft --repo "$ROOT" -- bash scripts/komodo-deploy.sh
fi

# `opfa-deploy deploy` tags the release after a healthy deploy and exports OPFA_RELEASE_VERSION,
# which scripts/komodo-deploy.sh uses as the image tag.
exec opfa-deploy deploy lexcraft --repo "$ROOT" --health-url "$HEALTH_URL" --health-timeout 120 --scheme calver \
  ${ARGS[@]+"${ARGS[@]}"} -- bash scripts/komodo-deploy.sh
