#!/usr/bin/env bash
# Orchestrate the Proof end-to-end journey: start API + web preview, seed demo
# data, run the Playwright capture, then tear everything down.
set -euo pipefail
cd "$(dirname "$0")/.."

API_PORT="${API_PORT:-8080}"
WEB_PORT="${WEB_PORT:-4173}"
API_PID=""
WEB_PID=""

cleanup() {
  [ -n "$API_PID" ] && kill "$API_PID" 2>/dev/null || true
  [ -n "$WEB_PID" ] && kill "$WEB_PID" 2>/dev/null || true
}
trap cleanup EXIT

wait_for() {
  local url="$1" name="$2" i
  for i in $(seq 1 60); do
    if curl -fsS "$url" >/dev/null 2>&1; then echo "[e2e] $name is up"; return 0; fi
    sleep 0.5
  done
  echo "[e2e] timed out waiting for $name ($url)"; return 1
}

echo "[e2e] building api + web…"
pnpm --filter @offensor/api build >/dev/null
pnpm --filter @offensor/proof-web build >/dev/null

echo "[e2e] seeding demo data…"
node scripts/demo-seed.mjs >/dev/null

echo "[e2e] starting API on :$API_PORT…"
PORT="$API_PORT" node services/api/dist/main.js >/tmp/offensor-api.log 2>&1 &
API_PID=$!
wait_for "http://127.0.0.1:$API_PORT/health" "API"

echo "[e2e] starting web preview on :$WEB_PORT…"
OFFENSOR_API_URL="http://127.0.0.1:$API_PORT" pnpm --filter @offensor/proof-web exec vite preview --port "$WEB_PORT" --strictPort >/tmp/offensor-web.log 2>&1 &
WEB_PID=$!
wait_for "http://127.0.0.1:$WEB_PORT/" "web preview"

echo "[e2e] running capture…"
E2E_BASE="http://127.0.0.1:$WEB_PORT" node scripts/e2e-capture.cjs

echo "[e2e] all done."
