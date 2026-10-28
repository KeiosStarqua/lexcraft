#!/usr/bin/env bash
# Pull the newest SQLite snapshot of the account service from OpfaOS to this machine.
# The service writes a `VACUUM INTO` snapshot daily to /data/backups inside container `lexcraft-account`
# (named volume `lexcraft-account-data`, 14 kept). This script streams the newest one over SSH, so the
# container needs no extra tooling and nothing is exposed. Off-host automation (S3) is a follow-up (plan Q14).
#
# Usage: scripts/account-backup.sh [--list] [--out DIR]
#   --list     list the snapshots on the host (newest first) and exit
#   --out DIR  destination directory (default: $LEXCRAFT_BACKUP_DIR, else ~/lexcraft-backups/account)
# The file is created with mode 600 and checked with `PRAGMA integrity_check` when `bun` is available.
# It holds personal data (profiles, matches, avatars, Better Auth users): keep it off shared drives and out of git.
# SSH uses the `opfaos` alias. Overrides: DEPLOY_HOST, DEPLOY_USER, DEPLOY_SSH_KEY.
# Restore: stop the stack, copy the file over /data/account.db in the volume (and remove account.db-wal/-shm),
# start the stack; see docs/deploy.md "Account service: backup and restore".
set -euo pipefail

CONTAINER=lexcraft-account
BACKUP_DIR_IN_CONTAINER=/data/backups
OUT="${LEXCRAFT_BACKUP_DIR:-$HOME/lexcraft-backups/account}"
LIST=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --list) LIST=1; shift ;;
    --out) OUT="${2:?--out needs a directory}"; shift 2 ;;
    -h | --help) sed -n '2,/^set -euo/p' "$0" | sed '$d' | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown argument '$1'. See --help." >&2; exit 2 ;;
  esac
done

TARGET="${DEPLOY_HOST:-opfaos}"
[[ "$TARGET" == *@* ]] || TARGET="${DEPLOY_USER:+${DEPLOY_USER}@}${TARGET}"
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=20)
if [[ -n "${DEPLOY_SSH_KEY:-}" ]]; then SSH+=(-i "$DEPLOY_SSH_KEY" -o IdentitiesOnly=yes); fi
host() { "${SSH[@]}" "$TARGET" "$@" </dev/null; }

# Names only, newest first (the file names carry a sortable UTC stamp: account-YYYYMMDDTHHMMSSmmmZ.db).
names="$(host "sudo -n docker exec $CONTAINER ls -1 $BACKUP_DIR_IN_CONTAINER" | grep -E '^account-[0-9]{8}T[0-9]{9}Z\.db$' | LC_ALL=C sort -r || true)"
if [[ -z "$names" ]]; then
  echo "No snapshot found in $CONTAINER:$BACKUP_DIR_IN_CONTAINER (is the stack running? the first snapshot is written at startup)." >&2
  exit 3
fi
if [[ "$LIST" == "1" ]]; then echo "$names"; exit 0; fi

newest="$(printf '%s\n' "$names" | head -n 1)"
umask 077
mkdir -p "$OUT"
dest="$OUT/$newest"
partial="$dest.partial"
trap 'rm -f "$partial"' EXIT
host "sudo -n docker exec $CONTAINER cat $BACKUP_DIR_IN_CONTAINER/$newest" >"$partial"
[[ -s "$partial" ]] || { echo "Downloaded file is empty." >&2; exit 4; }

if command -v bun >/dev/null 2>&1; then
  result="$(bun -e 'import { Database } from "bun:sqlite"; const db = new Database(process.argv[1], { readonly: true }); console.log(db.query("PRAGMA integrity_check").get().integrity_check)' "$partial")"
  [[ "$result" == "ok" ]] || { echo "Integrity check failed: $result" >&2; exit 4; }
  echo "integrity_check: ok"
else
  echo "bun not found: integrity check skipped"
fi
mv "$partial" "$dest"
trap - EXIT
echo "saved $dest ($(wc -c <"$dest") bytes)"
