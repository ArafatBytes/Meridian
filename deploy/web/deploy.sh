#!/usr/bin/env bash
# Build the Meridian web app and publish it to the Contabo server.
#
#   WEB_DOMAIN=meridian-web.duckdns.org ./deploy/web/deploy.sh
#
# Builds locally (`expo export -p web`), uploads to a new release folder under
# /opt/meridian/web/releases, then switches the `current` symlink: an atomic
# swap, so nobody loads half a deploy, and rollback is pointing it back:
#   ssh ... 'ln -sfn /opt/meridian/web/releases/<old> /opt/meridian/web/current'
# Touches nothing else on the server (no containers, no Caddy).
set -euo pipefail

: "${WEB_DOMAIN:?set WEB_DOMAIN, e.g. meridian-web.duckdns.org}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/id_ed25519_contabo}"
HOST="${HOST:-root@169.58.64.97}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
RELEASE="$(date -u +%Y%m%d-%H%M%S)-$(git -C "$ROOT" rev-parse --short HEAD)"
OUT="$ROOT/frontend/dist-web"

echo "Building $RELEASE"
rm -rf "$OUT"
( cd "$ROOT/frontend" && EXPO_PUBLIC_API_BASE_URL="${EXPO_PUBLIC_API_BASE_URL:-https://meridian-backend.duckdns.org/api/v1}" \
    npx expo export -p web --clear --output-dir dist-web )

( cd "$ROOT/frontend" && node scripts/web/postexport.mjs dist-web )   # .br/.gz copies for Caddy

test -f "$OUT/index.html" || { echo "build produced no index.html" >&2; exit 1; }
# A local preview build points the API at localhost; never ship one.
if grep -qE "(localhost|127\.0\.0\.1)(:[0-9]+)?/api" "$OUT"/_expo/static/js/web/*.js; then
  echo "build points the API at a local address; refusing to deploy" >&2; exit 1
fi

echo "Uploading to $HOST:/opt/meridian/web/releases/$RELEASE"
ssh -i "$SSH_KEY" "$HOST" "mkdir -p /opt/meridian/web/releases/$RELEASE"
tar -C "$OUT" -czf - . | ssh -i "$SSH_KEY" "$HOST" "tar -C /opt/meridian/web/releases/$RELEASE -xzf -"

echo "Switching current -> $RELEASE"
ssh -i "$SSH_KEY" "$HOST" "ln -sfn /opt/meridian/web/releases/$RELEASE /opt/meridian/web/current \
  && ls -1dt /opt/meridian/web/releases/* | tail -n +6 | xargs -r rm -rf"

echo "Checking https://$WEB_DOMAIN"
curl -fsS -o /dev/null -w "%{http_code}\n" "https://$WEB_DOMAIN/"
