#!/usr/bin/env bash
# Install deploy/caddy/lexcraft.caddy as /etc/caddy/sites/lexcraft.caddy on OpfaOS, validate, reload.
# Touches only that one file: not the main Caddyfile and not other sites. A failed validation restores
# the previous file (or removes the new one) and leaves Caddy as it was. Idempotent.
# SSH uses the `opfaos` alias. Overrides: DEPLOY_HOST, DEPLOY_USER, DEPLOY_SSH_KEY.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="${ROOT}/deploy/caddy/lexcraft.caddy"
DEST=/etc/caddy/sites/lexcraft.caddy
TMP=/tmp/lexcraft.caddy

TARGET="${DEPLOY_HOST:-opfaos}"
[[ "$TARGET" == *@* ]] || TARGET="${DEPLOY_USER:+${DEPLOY_USER}@}${TARGET}"
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=20)
SCP=(scp -o BatchMode=yes -o ConnectTimeout=20)
if [[ -n "${DEPLOY_SSH_KEY:-}" ]]; then
  SSH+=(-i "$DEPLOY_SSH_KEY" -o IdentitiesOnly=yes)
  SCP+=(-i "$DEPLOY_SSH_KEY" -o IdentitiesOnly=yes)
fi

"${SCP[@]}" -q "$SRC" "${TARGET}:${TMP}"
"${SSH[@]}" "$TARGET" bash -s <<REMOTE
set -euo pipefail
if sudo -n test -f "$DEST" && sudo -n cmp -s "$TMP" "$DEST"; then
  echo "caddy: $DEST already up to date"
  rm -f "$TMP"
  exit 0
fi
BACKUP=""
if sudo -n test -f "$DEST"; then
  BACKUP="\$(mktemp)"
  sudo -n cp "$DEST" "\$BACKUP"
fi
sudo -n install -m 644 "$TMP" "$DEST"
rm -f "$TMP"
if ! sudo -n caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1; then
  echo "caddy: validate failed, restoring previous state" >&2
  if [ -n "\$BACKUP" ]; then sudo -n install -m 644 "\$BACKUP" "$DEST"; else sudo -n rm -f "$DEST"; fi
  rm -f "\$BACKUP"
  exit 1
fi
rm -f "\$BACKUP"
sudo -n systemctl reload caddy
echo "caddy: installed $DEST and reloaded"
REMOTE
