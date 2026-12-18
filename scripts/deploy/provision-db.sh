#!/usr/bin/env bash
# Provision + bootstrap the production Postgres for OFFENSOR on Fly Managed
# Postgres, then publish the OFFENSOR_DB_* secrets the app reads.
#
# OFFENSOR requires TWO non-superuser roles (offensor_owner for migrations,
# offensor_app for the request path with FORCE RLS). This script creates them
# from the cluster's admin connection using scripts/db/bootstrap.sql.
#
# It NEVER prints secret values. It prints structure/status only. It is
# idempotent: re-running skips a cluster that already exists and re-applies the
# role bootstrap (bootstrap.sql is written to be idempotent).
#
# Required env:
#   FLY_APP            e.g. offensor-app
#   FLY_ORG            e.g. personal  (or your org slug)
#   FLY_REGION         e.g. iad
#   MPG_NAME           e.g. offensor-db
#   MPG_PLAN           e.g. basic      (calibrate against `fly mpg create --help`)
#   DB_OWNER_PASSWORD  strong password for offensor_owner  (from GH secret)
#   DB_APP_PASSWORD    strong password for offensor_app     (from GH secret)
set -euo pipefail

: "${FLY_APP:?}"; : "${FLY_ORG:?}"; : "${FLY_REGION:?}"; : "${MPG_NAME:?}"
: "${MPG_PLAN:=basic}"
: "${DB_OWNER_PASSWORD:?}"; : "${DB_APP_PASSWORD:?}"
: "${DB_NAME:=offensor}"

log() { printf '\n--- %s\n' "$1"; }

log "1. Ensure Managed Postgres cluster '$MPG_NAME' exists"
if fly mpg list --json 2>/dev/null | grep -q "\"name\": *\"$MPG_NAME\""; then
  echo "cluster already exists — skipping create"
else
  echo "creating cluster (plan=$MPG_PLAN region=$FLY_REGION org=$FLY_ORG)"
  fly mpg create \
    --name "$MPG_NAME" \
    --org "$FLY_ORG" \
    --region "$FLY_REGION" \
    --plan "$MPG_PLAN"
fi

log "2. Resolve cluster id"
MPG_ID="$(fly mpg list --json 2>/dev/null \
  | python3 -c 'import sys,json;[print(c["id"]) for c in json.load(sys.stdin) if c.get("name")==__import__("os").environ["MPG_NAME"]]' \
  || true)"
echo "cluster id: ${MPG_ID:-<unresolved>}"
[ -n "${MPG_ID:-}" ] || { echo "ERROR: could not resolve cluster id from 'fly mpg list --json'"; exit 1; }

log "3. Obtain an admin connection string (value is masked; structure only)"
# fly mpg status / attach exposes connection details. We request a connection
# string and parse it without echoing the password.
ADMIN_URI="$(fly mpg status "$MPG_ID" --json 2>/dev/null \
  | python3 -c 'import sys,json; d=json.load(sys.stdin); print(d.get("connection_string") or d.get("uri") or "")' \
  || true)"
if [ -z "$ADMIN_URI" ]; then
  echo "status did not expose a connection string; trying 'fly mpg attach'"
  fly mpg attach "$MPG_ID" --app "$FLY_APP" || true
  # When attached, Fly sets DATABASE_URL as an app secret; we still need a direct
  # admin URI for role bootstrap. Surface what status returns for calibration:
  fly mpg status "$MPG_ID" 2>&1 | sed -E 's/(password|:[^@/]+@)/<redacted>/gi' | head -40
fi
[ -n "$ADMIN_URI" ] || { echo "NEED-CALIBRATION: no admin URI yet; inspect masked status above and adjust script"; exit 2; }

# Parse host/port/user/db from the URI without printing the password.
read -r PGHOST PGPORT PGUSER PGADB <<EOF
$(python3 - "$ADMIN_URI" <<'PY'
import sys,urllib.parse as u
p=u.urlparse(sys.argv[1])
print(p.hostname, p.port or 5432, p.username, (p.path or "/postgres").lstrip("/"))
PY
)
EOF
echo "admin host=$PGHOST port=$PGPORT user=$PGUSER db=$PGADB  (password withheld)"

log "4. Bootstrap OFFENSOR roles + database via scripts/db/bootstrap.sql"
export PGPASSWORD
PGPASSWORD="$(python3 - "$ADMIN_URI" <<'PY'
import sys,urllib.parse as u
print(u.urlparse(sys.argv[1]).password or "")
PY
)"
psql "host=$PGHOST port=$PGPORT user=$PGUSER dbname=$PGADB sslmode=require" \
  -v owner_pw="$DB_OWNER_PASSWORD" -v app_pw="$DB_APP_PASSWORD" \
  -f scripts/db/bootstrap.sql
unset PGPASSWORD

log "5. Publish OFFENSOR_DB_* secrets to the app (values masked by Fly)"
fly secrets set --app "$FLY_APP" --stage \
  OFFENSOR_DB_HOST="$PGHOST" \
  OFFENSOR_DB_PORT="$PGPORT" \
  OFFENSOR_DB_NAME="$DB_NAME" \
  OFFENSOR_DB_OWNER_USER="offensor_owner" \
  OFFENSOR_DB_OWNER_PASSWORD="$DB_OWNER_PASSWORD" \
  OFFENSOR_DB_APP_USER="offensor_app" \
  OFFENSOR_DB_APP_PASSWORD="$DB_APP_PASSWORD"

log "DB provisioning complete (staged secrets apply on next deploy)"
