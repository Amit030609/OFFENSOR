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

CJSON="$(mktemp)"

getjson() { # getjson <file> <key> -> prints value or empty
  python3 -c 'import sys,json
try: d=json.load(open(sys.argv[1]))
except Exception: d={}
print(d.get(sys.argv[2],"") or "")' "$1" "$2" 2>/dev/null || true
}
cluster_id_from_list() {
  fly mpg list --json 2>/dev/null | python3 -c 'import sys,json,os
try: d=json.load(sys.stdin)
except Exception: d=[]
print(next((c["id"] for c in d if c.get("name")==os.environ["MPG_NAME"]), ""))' 2>/dev/null || true
}

log "1. Ensure Managed Postgres cluster '$MPG_NAME' exists"
# 'mpg list' is organization-scoped, so it works with an org-scoped token.
MPG_ID="$(cluster_id_from_list)"
if [ -n "$MPG_ID" ]; then
  echo "cluster already exists (id=$MPG_ID)"
  fly mpg status "$MPG_ID" --json > "$CJSON" 2>/dev/null || true
else
  echo "creating cluster (plan=$MPG_PLAN region=$FLY_REGION org=$FLY_ORG)"
  fly mpg create --name "$MPG_NAME" --org "$FLY_ORG" --region "$FLY_REGION" --plan "$MPG_PLAN" --json > "$CJSON"
  MPG_ID="$(getjson "$CJSON" id)"
  [ -n "$MPG_ID" ] || MPG_ID="$(cluster_id_from_list)"
  echo "created cluster (id=${MPG_ID:-<unresolved>})"
fi
[ -n "${MPG_ID:-}" ] || { echo "ERROR: could not resolve Managed Postgres cluster id"; exit 1; }

log "2. Resolve connection details (passwords never printed)"
# connection_string reaches the cluster over the org PRIVATE network only — the
# app (a Fly Machine in the same org) uses it directly. This runner is NOT on
# that network, so the role bootstrap below goes through a local proxy instead.
CONN="$(getjson "$CJSON" connection_string)"; [ -n "$CONN" ] || CONN="$(getjson "$CJSON" uri)"
if [ -z "$CONN" ]; then
  fly mpg status "$MPG_ID" --json > "$CJSON" 2>/dev/null || true
  CONN="$(getjson "$CJSON" connection_string)"; [ -n "$CONN" ] || CONN="$(getjson "$CJSON" uri)"
fi
[ -n "$CONN" ] || { echo "ERROR: no connection_string for cluster $MPG_ID"; exit 1; }
PROXY_CONN="$(getjson "$CJSON" proxy_connection_string)"
PROXY_CMD="$(getjson "$CJSON" proxy_command)"

# Parse the PRIVATE endpoint (for the app's secrets) without printing the password.
read -r PGHOST PGPORT PGADMINUSER PGADMINDB <<EOF
$(python3 - "$CONN" <<'PY'
import sys,urllib.parse as u
p=u.urlparse(sys.argv[1])
print(p.hostname, p.port or 5432, p.username, (p.path or "/postgres").lstrip("/") or "postgres")
PY
)
EOF
echo "private host=$PGHOST port=$PGPORT admin_user=$PGADMINUSER admin_db=$PGADMINDB (password withheld)"

log "3. Open local proxy to the cluster and bootstrap roles + databases"
# Prefer the proxy command Fly handed us; otherwise use the documented default
# ('fly mpg proxy <id>' forwards localhost:16380 -> cluster).
[ -n "$PROXY_CMD" ] || PROXY_CMD="fly mpg proxy $MPG_ID"
echo "proxy: ${PROXY_CMD%% *} ... (args hidden)"
bash -c "$PROXY_CMD" >/tmp/mpg-proxy.log 2>&1 &
PROXY_PID=$!
trap 'kill "$PROXY_PID" 2>/dev/null || true' EXIT
up=""
for _ in $(seq 1 45); do
  if (exec 3<>/dev/tcp/127.0.0.1/16380) 2>/dev/null; then exec 3>&- 3<&-; up=1; break; fi
  sleep 1
done
[ -n "$up" ] || { echo "ERROR: local DB proxy did not come up on 127.0.0.1:16380"; sed -n '1,40p' /tmp/mpg-proxy.log 2>/dev/null; exit 1; }

# Bootstrap through the proxy. Prefer the proxy connection string Fly gave us
# (points at localhost:16380 with admin creds); else reconstruct it from the
# private connection string's credentials over the local proxy.
if [ -n "$PROXY_CONN" ]; then
  psql "$PROXY_CONN" -v owner_pw="$DB_OWNER_PASSWORD" -v app_pw="$DB_APP_PASSWORD" -f scripts/db/bootstrap.sql
else
  export PGPASSWORD
  PGPASSWORD="$(python3 - "$CONN" <<'PY'
import sys,urllib.parse as u
print(u.urlparse(sys.argv[1]).password or "")
PY
)"
  psql "host=127.0.0.1 port=16380 user=$PGADMINUSER dbname=$PGADMINDB sslmode=require" \
    -v owner_pw="$DB_OWNER_PASSWORD" -v app_pw="$DB_APP_PASSWORD" \
    -f scripts/db/bootstrap.sql
  unset PGPASSWORD
fi
kill "$PROXY_PID" 2>/dev/null || true
trap - EXIT

log "4. Publish OFFENSOR_DB_* secrets to the app (PRIVATE host; values masked by Fly)"
fly secrets set --app "$FLY_APP" --stage \
  OFFENSOR_DB_HOST="$PGHOST" \
  OFFENSOR_DB_PORT="$PGPORT" \
  OFFENSOR_DB_NAME="$DB_NAME" \
  OFFENSOR_DB_OWNER_USER="offensor_owner" \
  OFFENSOR_DB_OWNER_PASSWORD="$DB_OWNER_PASSWORD" \
  OFFENSOR_DB_APP_USER="offensor_app" \
  OFFENSOR_DB_APP_PASSWORD="$DB_APP_PASSWORD"

log "DB provisioning complete (staged secrets apply on next deploy)"
