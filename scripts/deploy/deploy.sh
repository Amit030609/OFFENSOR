#!/usr/bin/env bash
# Build + release the OFFENSOR image to the Fly app, scale to the Production
# tier (2 machines), and verify the public health endpoint. Migrations run
# automatically at container boot (deploy/entrypoint.sh). Safe to re-run.
#
# Required env:
#   FLY_APP
#   APP_SCALE      number of machines (default 2 for Production)
#   PUBLIC_URL     e.g. https://app.offensor.com (for the post-deploy health check)
set -euo pipefail

: "${FLY_APP:?}"
: "${APP_SCALE:=2}"
: "${PUBLIC_URL:=}"

log() { printf '\n--- %s\n' "$1"; }

log "1. Deploy image (remote builder; runs staged secrets + boot migrations)"
fly deploy --app "$FLY_APP" --config deploy/fly.toml --remote-only --ha=false

log "2. Scale to Production tier ($APP_SCALE machines)"
fly scale count "$APP_SCALE" --app "$FLY_APP" --yes || true

log "3. Status"
fly status --app "$FLY_APP" || true

log "4. Health check"
# Prefer the public URL once DNS/cert exist; fall back to the fly.dev hostname.
TARGET="${PUBLIC_URL:-https://$FLY_APP.fly.dev}"
echo "checking $TARGET/api/health/ready"
for i in $(seq 1 20); do
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$TARGET/api/health/ready" || echo 000)"
  echo "attempt $i: $code"
  [ "$code" = "200" ] && { echo "READY"; exit 0; }
  sleep 10
done
echo "WARNING: readiness did not reach 200 within the window — inspect 'fly logs'"
exit 1
