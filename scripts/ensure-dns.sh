#!/usr/bin/env bash
# Ensure Cloudflare A record lexcraft.openfarmgroup.com -> OpfaOS Elastic IP (proxied), idempotent.
# Uses the `cf` CLI (sign in once with `cf auth create`). Overrides: LEXCRAFT_HOST, LEXCRAFT_IP.
set -euo pipefail

ZONE=openfarmgroup.com
HOST="${LEXCRAFT_HOST:-lexcraft.openfarmgroup.com}"
IP="${LEXCRAFT_IP:-52.221.30.100}" # OpfaOS Elastic IP, see opfa-aws-manage resources/ec2.md
COMMENT="Lexcraft PWA on OpfaOS, Caddy proxies to 127.0.0.1:3020"

for bin in cf jq; do
  command -v "$bin" >/dev/null 2>&1 || { echo "$bin is not on PATH." >&2; exit 3; }
done

BODY="$(jq -nc --arg name "$HOST" --arg ip "$IP" --arg c "$COMMENT" \
  '{type:"A",name:$name,content:$ip,proxied:true,ttl:1,comment:$c}')"

EXISTING="$(cf dns records list --zone "$ZONE" --name "$HOST" </dev/null)"
COUNT="$(jq 'length' <<<"$EXISTING")"

if [[ "$COUNT" == "0" ]]; then
  cf dns records create --zone "$ZONE" --body "$BODY" </dev/null | jq -r '"DNS created \(.name) \(.type) \(.content) proxied=\(.proxied) id=\(.id)"'
elif [[ "$COUNT" == "1" ]]; then
  TYPE="$(jq -r '.[0].type' <<<"$EXISTING")"
  [[ "$TYPE" == "A" ]] || { echo "$HOST already exists as $TYPE; not touching it." >&2; exit 4; }
  ID="$(jq -r '.[0].id' <<<"$EXISTING")"
  if jq -e --arg ip "$IP" '.[0].content == $ip and .[0].proxied == true' <<<"$EXISTING" >/dev/null; then
    echo "DNS ok $HOST A $IP proxied id=$ID"
  else
    cf dns records update "$ID" --zone "$ZONE" --body "$BODY" </dev/null | jq -r '"DNS updated \(.name) \(.type) \(.content) proxied=\(.proxied) id=\(.id)"'
  fi
else
  echo "Several records named $HOST; fix by hand." >&2
  exit 4
fi
