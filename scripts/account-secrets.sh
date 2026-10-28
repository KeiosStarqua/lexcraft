#!/usr/bin/env bash
# Create or complete the host env files of the account service and the rooms server on OpfaOS.
#   /etc/komodo/lexcraft-account.env  BETTER_AUTH_SECRET, ACCOUNT_TICKET_SECRET, ACCOUNT_INTERNAL_TOKEN
#                                     (generated) + empty GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GEMINI_API_KEY
#   /etc/komodo/lexcraft-rooms.env    ACCOUNT_TICKET_SECRET, ACCOUNT_INTERNAL_TOKEN (the same values as above)
# Both files are root, mode 600, loaded by compose `env_file` (plan docs/plans/2026-10-28-beer-house-phase1.md, 3.5).
#
# Guarantees:
#   - Idempotent: a key that already has a value is never touched, so a second run changes nothing.
#   - Secrets are generated on the host (openssl) and written there. They are not printed, not put on
#     any command line, not sent to Komodo, not stored in git. The output lists key NAMES only.
#   - The shared keys must match in both files; a mismatch is reported and nothing is changed.
#
# Usage: scripts/account-secrets.sh [--check] [--local DIR]
#   (default)    create/complete the files on OpfaOS over SSH (alias `opfaos`; DEPLOY_HOST, DEPLOY_USER,
#                DEPLOY_SSH_KEY as in scripts/install-caddy-site.sh)
#   --check      change nothing; report which keys are set, empty or missing
#   --local DIR  run against DIR on this machine without SSH or sudo (tests, dry runs)
# Keios pastes the Google client values and the Gemini key into /etc/komodo/lexcraft-account.env by hand
# (`sudo -e`), then runs `LEXCRAFT_ACCOUNT=auto ./deploy.sh -y` (the env digest is part of the account tag,
# so the account container is recreated). The rooms container reads its env file at creation: after the
# FIRST run of this script, redeploy rooms once outside venue hours with `LEXCRAFT_ROOMS=force ./deploy.sh -y`.
set -euo pipefail

MODE=apply
LOCAL_DIR=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --check) MODE=check; shift ;;
    --local) LOCAL_DIR="${2:?--local needs a directory}"; shift 2 ;;
    -h | --help) sed -n '2,/^set -euo/p' "$0" | sed '$d' | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown argument '$1'. See --help." >&2; exit 2 ;;
  esac
done

# The part that runs on the host (as root) or locally (--local). Arguments: DIR MODE. Reads no stdin.
read -r -d '' BODY <<'REMOTE' || true
set -euo pipefail
set +x
DIR="$1"
MODE="$2"
ACC="$DIR/lexcraft-account.env"
ROOMS="$DIR/lexcraft-rooms.env"
GENERATED_ACCOUNT=(BETTER_AUTH_SECRET ACCOUNT_TICKET_SECRET ACCOUNT_INTERNAL_TOKEN)
SHARED=(ACCOUNT_TICKET_SECRET ACCOUNT_INTERNAL_TOKEN)
FROM_KEIOS=(GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET GEMINI_API_KEY)
umask 077

# value of KEY in FILE ("" when absent or empty). Not exported, never echoed.
get() { [[ -f "$2" ]] && sed -n "s/^$1=//p" "$2" | tail -n 1 || true; }
has_line() { [[ -f "$2" ]] && grep -q "^$1=" "$2"; }
generate() {
  if command -v openssl >/dev/null 2>&1; then openssl rand -hex 32
  else head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'; fi
}
# Drop the `KEY=` line (an empty placeholder) so that a value can be appended.
drop_line() { local tmp; tmp="$(mktemp "$DIR/.account-secrets.XXXXXX")"; grep -v "^$2=" "$1" >"$tmp" || true; cat "$tmp" >"$1"; rm -f "$tmp"; }
append() { # FILE KEY VALUE
  if [[ -s "$1" && "$(tail -c 1 "$1")" != "" ]]; then printf '\n' >>"$1"; fi
  printf '%s=%s\n' "$2" "$3" >>"$1"
}

status() { # FILE KEY -> set | empty | missing
  if ! has_line "$2" "$1"; then echo missing; elif [[ -n "$(get "$2" "$1")" ]]; then echo set; else echo empty; fi
}

report() {
  local f k
  for f in "$ACC" "$ROOMS"; do
    if [[ -f "$f" ]]; then echo "file $(basename "$f"): present, mode $(stat -c %a "$f")"; else echo "file $(basename "$f"): missing"; fi
  done
  for k in "${GENERATED_ACCOUNT[@]}" "${FROM_KEIOS[@]}"; do echo "account  $k: $(status "$ACC" "$k")"; done
  for k in "${SHARED[@]}"; do echo "rooms    $k: $(status "$ROOMS" "$k")"; done
}

if [[ "$MODE" == check ]]; then report; exit 0; fi

mkdir -p "$DIR"
for f in "$ACC" "$ROOMS"; do
  if [[ ! -f "$f" ]]; then : >"$f"; echo "created $(basename "$f")"; fi
  chmod 600 "$f"
done

changed=0
for k in "${GENERATED_ACCOUNT[@]}"; do
  a="$(get "$k" "$ACC")"
  r=""
  if [[ " ${SHARED[*]} " == *" $k "* ]]; then r="$(get "$k" "$ROOMS")"; fi
  if [[ -n "$a" && -n "$r" && "$a" != "$r" ]]; then
    echo "MISMATCH: $k differs between lexcraft-account.env and lexcraft-rooms.env; nothing changed for it. Fix by hand." >&2
    exit 1
  fi
  value="${a:-$r}"
  source_note="kept"
  if [[ -z "$value" ]]; then value="$(generate)"; source_note="generated"; fi
  if [[ -z "$a" ]]; then
    if has_line "$k" "$ACC"; then drop_line "$ACC" "$k"; fi
    append "$ACC" "$k" "$value"; echo "account  $k: $source_note"; changed=1
  fi
  if [[ " ${SHARED[*]} " == *" $k "* && -z "$r" ]]; then
    if has_line "$k" "$ROOMS"; then drop_line "$ROOMS" "$k"; fi
    append "$ROOMS" "$k" "$value"; echo "rooms    $k: copied from account value"; changed=1
  fi
  value=""
done

for k in "${FROM_KEIOS[@]}"; do
  if ! has_line "$k" "$ACC"; then append "$ACC" "$k" ""; echo "account  $k: empty placeholder added"; changed=1; fi
done
chmod 600 "$ACC" "$ROOMS"

[[ "$changed" == 0 ]] && echo "nothing to change"
missing=()
for k in "${FROM_KEIOS[@]}"; do [[ -z "$(get "$k" "$ACC")" ]] && missing+=("$k"); done
if [[ ${#missing[@]} -gt 0 ]]; then
  echo "Keios still has to paste into $ACC: ${missing[*]}"
  echo "  (GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET: Google Cloud Console web OAuth client; GEMINI_API_KEY: avatar provider)"
  echo "  Until then sign-in stays hidden (google:false) and the avatar studio shows \"unavailable\"."
else
  echo "All keys have a value."
fi
if [[ "$changed" == 1 ]]; then
  echo "Next: ./deploy.sh -y (account); rooms reads its env file at container creation, so redeploy it once outside venue hours: LEXCRAFT_ROOMS=force ./deploy.sh -y"
fi
REMOTE

if [[ -n "$LOCAL_DIR" ]]; then
  exec bash -c "$BODY" account-secrets "$LOCAL_DIR" "$MODE"
fi

TARGET="${DEPLOY_HOST:-opfaos}"
[[ "$TARGET" == *@* ]] || TARGET="${DEPLOY_USER:+${DEPLOY_USER}@}${TARGET}"
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=20)
if [[ -n "${DEPLOY_SSH_KEY:-}" ]]; then SSH+=(-i "$DEPLOY_SSH_KEY" -o IdentitiesOnly=yes); fi

# The script travels on stdin (no secret in it); `sudo` gets only the directory and the mode as arguments.
printf '%s\n' "$BODY" | "${SSH[@]}" "$TARGET" "sudo -n bash -s -- /etc/komodo $MODE"
