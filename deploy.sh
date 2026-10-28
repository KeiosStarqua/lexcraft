#!/usr/bin/env bash
# Deploy Lexcraft through the operator CLI (`opfa-deploy`, Komodo stacks `lexcraft-account`, `lexcraft-rooms` and `lexcraft` on OpfaOS).
# This file only declares Lexcraft's parameters; build, image ship, Komodo and health live in
# `opfa-deploy` and scripts/komodo-deploy.sh. Requires `opfa-deploy` on PATH, installed from opfa-aws-manage:
#   pnpm --dir tools/opfa-deploy install-local
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SITE_URL="${LEXCRAFT_SITE_URL:-https://lexcraft.openfarmgroup.com}"
HEALTH_URL="${LEXCRAFT_HEALTH_URL:-$SITE_URL/healthz}"

usage() {
  cat <<'USAGE'
Usage: ./deploy.sh [--dry-run] [-y]

Builds the PWA and the account and rooms server bundles plus linux/arm64 images on this machine, loads
them on OpfaOS and deploys three Komodo stacks in this order: `lexcraft-account` (127.0.0.1:3022; only
when its inputs changed and only when the host env file /etc/komodo/lexcraft-account.env exists, else
skipped with a warning; see LEXCRAFT_ACCOUNT), `lexcraft-rooms` (127.0.0.1:3021; only when its inputs
changed; see LEXCRAFT_ROOMS) and `lexcraft` (127.0.0.1:3020). It creates the shared Docker network
`lexcraft-net` first, ensures the Cloudflare DNS record and the Caddy site (/api/auth + /api/account
-> account, /api/account/internal -> 404, /api/* -> rooms, rest -> PWA), then polls
https://lexcraft.openfarmgroup.com/healthz.

  --dry-run   Print the plan for all three stacks and run `opfa-deploy plan` (deploys nothing; needs no host files)
  -y, --yes   Skip the dirty-tree confirmation

Standing rule: after a meaningful change that ships in the PWA is committed on main, redeploy
with the canonical one-liner (see docs/deploy.md):

  ./deploy.sh -y

Without -y, `opfa-deploy` asks for confirmation when the working tree is dirty. Exit codes:
2 = bad argument, 3 = `opfa-deploy` missing; any other code comes from `opfa-deploy`
(non-zero means the deploy or the health poll failed; see docs/deploy.md).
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
  bash "$ROOT/scripts/komodo-deploy.sh" --plan
  exec opfa-deploy plan lexcraft --repo "$ROOT" -- bash scripts/komodo-deploy.sh
fi

# `opfa-deploy deploy` tags the release after a healthy deploy and exports OPFA_RELEASE_VERSION,
# which scripts/komodo-deploy.sh uses as the image tag.
status=0
opfa-deploy deploy lexcraft --repo "$ROOT" --health-url "$HEALTH_URL" --health-timeout 120 --scheme calver \
  ${ARGS[@]+"${ARGS[@]}"} -- bash scripts/komodo-deploy.sh || status=$?

if [[ "$status" -eq 0 ]]; then
  echo "Deployed. Check: $HEALTH_URL (expects 'ok'), $SITE_URL/, $SITE_URL/play"
else
  echo "Deploy failed (exit $status). See docs/deploy.md (Notes) before retrying." >&2
fi
exit "$status"
