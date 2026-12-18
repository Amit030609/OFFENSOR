#!/usr/bin/env bash
# OFFENSOR container entrypoint: migrate, then run the API and Caddy together.
set -euo pipefail

echo "[entrypoint] applying database migrations (owner role)…"
node /app/packages/data/dist/cli/migrate.js

API_PORT="${PORT:-8081}"
echo "[entrypoint] starting API on 127.0.0.1:${API_PORT}…"
node /app/services/api/dist/main.js &
API_PID=$!

echo "[entrypoint] starting Caddy on :8080…"
caddy run --config /etc/caddy/Caddyfile --adapter caddyfile &
CADDY_PID=$!

# Forward termination to both children for a graceful shutdown.
term() {
  echo "[entrypoint] shutting down…"
  kill -TERM "$API_PID" "$CADDY_PID" 2>/dev/null || true
}
trap term TERM INT

# Exit as soon as either process exits, then stop the other.
wait -n "$API_PID" "$CADDY_PID"
EXIT=$?
echo "[entrypoint] a process exited (code ${EXIT}); stopping the other…"
term
wait || true
exit "$EXIT"
