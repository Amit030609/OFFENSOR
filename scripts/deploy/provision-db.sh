#!/usr/bin/env bash
# Provision + bootstrap the production Postgres for OFFENSOR on Fly Managed
# Postgres (MPG), then publish the OFFENSOR_DB_* secrets the app reads.
#
# OFFENSOR requires TWO dedicated NON-superuser roles:
#   offensor_owner -> MPG role 'schema_admin'  (runs migrations, owns the schema)
#   offensor_app   -> MPG role 'writer'        (request path; RLS applies: the
#                                                role is non-superuser AND
#                                                non-BYPASSRLS, so FORCE RLS
#                                                tenant isolation is enforced)
#
# MPG manages role passwords itself ("role passwords can only be managed through
# flyctl or the fly dashboard"), so we do NOT choose them. Fly generates them;
# we harvest each user's password via `fly mpg attach` (which prints the
# connection string) into a 0600 temp file, parse it, and set it as an app
# secret. Nothing secret is ever echoed to stdout/stderr (hence the workflow
# log). The app then connects to the cluster's DIRECT (session-capable) endpoint
# direct.<cluster>.flympg.net:5432 — required because the migration runner holds
# a SESSION-level advisory lock (pg_advisory_lock), which a transaction-mode
# pooler would break.
#
# Idempotent: re-running skips an existing cluster, existing users, an existing
# database, and skips credential harvesting when the OFFENSOR_DB_* secrets are
# already present on the app.
#
# Required env:
#   FLY_APP     e.g. offensor-app
#   FLY_ORG     e.g. amit-weenable-org  (cluster's org)
#   FLY_REGION  e.g. iad
#   MPG_NAME    e.g. offensor-db
#   MPG_PLAN    e.g. basic
# Optional:
#   DB_NAME     application database name (default: offensor)
set -euo pipefail

: "${FLY_APP:?}"; : "${FLY_ORG:?}"; : "${FLY_REGION:?}"; : "${MPG_NAME:?}"
: "${MPG_PLAN:=basic}"
: "${DB_NAME:=offensor}"

OWNER_USER="offensor_owner"
APP_USER="offensor_app"

log() { printf '\n--- %s\n' "$1"; }

# ---- helpers ---------------------------------------------------------------

cluster_id() {
  fly mpg list --org "$FLY_ORG" --json 2>/dev/null | python3 -c '
import sys,json,os
try: d=json.load(sys.stdin)
except Exception: d=[]
rows=d if isinstance(d,list) else d.get("clusters",[])
print(next((c["id"] for c in rows if c.get("name")==os.environ["MPG_NAME"]),""))' 2>/dev/null || true
}

user_exists() { # <cluster> <username>
  fly mpg users list "$1" 2>/dev/null | awk '{print $1}' | grep -qx "$2"
}

db_exists() { # <cluster> <dbname>
  fly mpg databases list "$1" 2>/dev/null | awk '{print $1}' | grep -qx "$2"
}

secret_present() { # <name> -> 0 if the app already has this secret (staged or live)
  fly secrets list --app "$FLY_APP" 2>/dev/null | awk '{print $1}' | grep -qx "$1"
}

# ---- 1. cluster ------------------------------------------------------------

log "1. Ensure Managed Postgres cluster '$MPG_NAME' exists"
MID="$(cluster_id)"
if [ -n "$MID" ]; then
  echo "cluster already exists (id=$MID)"
else
  echo "creating cluster (plan=$MPG_PLAN region=$FLY_REGION org=$FLY_ORG)"
  fly mpg create --name "$MPG_NAME" --org "$FLY_ORG" --region "$FLY_REGION" --plan "$MPG_PLAN" >/dev/null
  for _ in $(seq 1 30); do MID="$(cluster_id)"; [ -n "$MID" ] && break; sleep 5; done
fi
[ -n "${MID:-}" ] || { echo "ERROR: could not resolve Managed Postgres cluster id"; exit 1; }
export MID

DIRECT_HOST="direct.${MID}.flympg.net"
DIRECT_PORT="5432"
echo "direct (session) endpoint: ${DIRECT_HOST}:${DIRECT_PORT} db=${DB_NAME} (passwords withheld)"

# ---- 2. dedicated non-superuser roles -------------------------------------

log "2. Ensure dedicated roles ($OWNER_USER=schema_admin, $APP_USER=writer)"
if user_exists "$MID" "$OWNER_USER"; then echo "role $OWNER_USER already exists";
else echo "creating $OWNER_USER (schema_admin)"; fly mpg users create "$MID" --username "$OWNER_USER" --role schema_admin >/dev/null; fi
if user_exists "$MID" "$APP_USER"; then echo "role $APP_USER already exists";
else echo "creating $APP_USER (writer)"; fly mpg users create "$MID" --username "$APP_USER" --role writer >/dev/null; fi

# ---- 3. application database ----------------------------------------------

log "3. Ensure application database '$DB_NAME' exists"
if db_exists "$MID" "$DB_NAME"; then echo "database $DB_NAME already exists";
else echo "creating database $DB_NAME"; fly mpg databases create "$MID" --name "$DB_NAME" >/dev/null; fi

# ---- 4. harvest Fly-managed passwords (never logged) + set app secrets -----

log "4. Publish OFFENSOR_DB_* secrets (passwords harvested securely, never printed)"
# A standalone parser extracts the password from a captured connection string,
# so no fragile nested shell quoting is needed. It reads a file, never argv.
PWPARSE_PY="$(mktemp --suffix=.py)"
cat > "$PWPARSE_PY" <<'PYEOF'
import sys, re, urllib.parse as u
txt = open(sys.argv[1]).read()
m = re.search(r'postgres(?:ql)?://[^\s"\']+', txt)
raw = u.urlparse(m.group(0)).password if m else None
# node-pg uses the literal password, so decode any URL-encoding from the URI.
print(u.unquote(raw) if raw else "")
PYEOF
trap 'rm -f "$PWPARSE_PY"' EXIT

# harvest_password <username> -> prints the role's password to stdout ONLY.
# Uses `fly mpg attach` (the only command that surfaces a user's password) into
# a 0600 temp file; parses the password; then detaches to stay idempotent.
harvest_password() {
  local user="$1" var
  var="OFFENSOR_HARVEST_$(echo "$user" | tr '[:lower:]' '[:upper:]')"
  local tmp pw
  tmp="$(mktemp)"; chmod 600 "$tmp"
  # best-effort pre-clean of any stale harvest secret so attach won't collide
  fly mpg detach "$MID" --app "$FLY_APP" --variable-name "$var" >/dev/null 2>&1 || true
  fly secrets unset "$var" --app "$FLY_APP" --stage >/dev/null 2>&1 || true
  # Capture output regardless of exit code: attach prints the connection string
  # even if its secret-apply post-step warns on an app with no machines yet.
  fly mpg attach "$MID" --app "$FLY_APP" --username "$user" --database "$DB_NAME" \
    --variable-name "$var" >"$tmp" 2>&1 || true
  pw="$(python3 "$PWPARSE_PY" "$tmp")"
  rm -f "$tmp"
  [ -n "$pw" ] || return 1
  # remove the attach-created secret; we set discrete OFFENSOR_DB_* ourselves
  fly mpg detach "$MID" --app "$FLY_APP" --variable-name "$var" >/dev/null 2>&1 || true
  fly secrets unset "$var" --app "$FLY_APP" --stage >/dev/null 2>&1 || true
  [ -n "$pw" ] && printf '%s' "$pw"
}

if secret_present OFFENSOR_DB_APP_PASSWORD && secret_present OFFENSOR_DB_OWNER_PASSWORD; then
  echo "OFFENSOR_DB_* credentials already present on $FLY_APP — skipping harvest"
else
  OWNER_PW="$(harvest_password "$OWNER_USER")" || { echo "ERROR: could not harvest $OWNER_USER password via fly mpg attach"; exit 1; }
  APP_PW="$(harvest_password "$APP_USER")"     || { echo "ERROR: could not harvest $APP_USER password via fly mpg attach"; exit 1; }
  if [ -z "$OWNER_PW" ] || [ -z "$APP_PW" ]; then
    echo "ERROR: harvested an empty password (attach output shape changed)"; exit 1
  fi
  echo "harvested owner password (len=${#OWNER_PW}) and app password (len=${#APP_PW}) — values withheld"
  fly secrets set --app "$FLY_APP" --stage \
    OFFENSOR_DB_HOST="$DIRECT_HOST" \
    OFFENSOR_DB_PORT="$DIRECT_PORT" \
    OFFENSOR_DB_NAME="$DB_NAME" \
    OFFENSOR_DB_OWNER_USER="$OWNER_USER" \
    OFFENSOR_DB_OWNER_PASSWORD="$OWNER_PW" \
    OFFENSOR_DB_APP_USER="$APP_USER" \
    OFFENSOR_DB_APP_PASSWORD="$APP_PW" >/dev/null
  unset OWNER_PW APP_PW
  echo "OFFENSOR_DB_* secrets staged on $FLY_APP (apply on next deploy)"
fi

# ---- 5. grant schema privileges in the application database ----------------

log "5. Least-privilege schema access + ownership in '$DB_NAME'"
conn()    { fly mpg connect "$MID"                       -c "$1" 2>&1 | grep -viE 'proxying|^\s*$' | head -10 || true; }
conn_db() { fly mpg connect "$MID" --database "$DB_NAME" -c "$1" 2>&1 | grep -viE 'proxying|^\s*$' | head -10 || true; }
# Scalar query helper: prints just the value row (t/f/name), proxy noise stripped.
val_db()  { fly mpg connect "$MID" --database "$DB_NAME" -c "$1" 2>/dev/null \
             | grep -vE 'proxying|row\)|^\s*$|^-+$|^ *\?column' | sed -n '2p' | tr -d '[:space:]'; }

echo "ownership + privilege diagnostics:"
conn    "SELECT 'db_owner='||pg_get_userbyid(datdba) FROM pg_database WHERE datname='$DB_NAME'"
conn_db "SELECT 'public_owner='||pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname='public'"
conn_db "SELECT 'owner_can_create_public='||has_schema_privilege('$OWNER_USER','public','CREATE')||' owner_can_create_db='||has_database_privilege('$OWNER_USER','$DB_NAME','CREATE')"
conn_db "SELECT 'owner_memberships='||string_agg(g.rolname,',') FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member JOIN pg_roles g ON g.oid=m.roleid WHERE r.rolname='$OWNER_USER'"

# In PG15+ the public schema is owned by pg_database_owner, whose implicit member
# is the database owner. Making $OWNER_USER own the database therefore gives it
# full rights on public (CREATE included) without touching the managed roles.
echo "attempting to make $OWNER_USER own database $DB_NAME (PG15 pg_database_owner path):"
conn "ALTER DATABASE \"$DB_NAME\" OWNER TO $OWNER_USER"
# Best-effort direct grants too (harmless if the ALTER above already sufficed).
conn_db "GRANT CONNECT ON DATABASE \"$DB_NAME\" TO $APP_USER"
conn_db "GRANT USAGE ON SCHEMA public TO $APP_USER"

# ---- 6. verify role attributes + owner can create schema objects -----------

log "6. Verify roles are NON-superuser / NON-BYPASSRLS and owner can DDL"
ATTRS="$(fly mpg connect "$MID" -c "
  SELECT rolname||' super='||rolsuper||' bypassrls='||rolbypassrls
  FROM pg_roles WHERE rolname IN ('$OWNER_USER','$APP_USER') ORDER BY 1
" 2>/dev/null | grep -E "$OWNER_USER|$APP_USER" | sed -E 's/^[[:space:]]+//' || true)"
echo "$ATTRS"
if echo "$ATTRS" | grep -qiE 'super=t|bypassrls=t'; then
  echo "SECURITY ERROR: a dedicated role is superuser or BYPASSRLS — tenant isolation would be broken"; exit 1
fi
if ! echo "$ATTRS" | grep -qiE "^$APP_USER super=false bypassrls=false"; then
  echo "SECURITY ERROR: $APP_USER is not super=false bypassrls=false"; exit 1
fi
if ! echo "$ATTRS" | grep -qiE "^$OWNER_USER super=false bypassrls=false"; then
  echo "SECURITY ERROR: $OWNER_USER is not super=false bypassrls=false"; exit 1
fi
echo "OK: $OWNER_USER and $APP_USER are non-superuser, non-BYPASSRLS (RLS applies to the app role)"

# Migrations run as $OWNER_USER and CREATE tables in public; this is the gate.
CANCREATE="$(val_db "SELECT has_schema_privilege('$OWNER_USER','public','CREATE')")"
echo "$OWNER_USER has CREATE on public in $DB_NAME: ${CANCREATE:-unknown}"
if [ "$CANCREATE" != "t" ]; then
  echo "ERROR: $OWNER_USER cannot create objects in $DB_NAME.public — migrations would fail at boot."
  echo "       See the ownership diagnostics in step 5 above to choose the fix."
  exit 1
fi
echo "OK: $OWNER_USER can create schema objects — migrations will run at app boot"

# ---- 7. tidy stray calibration users (best effort) -------------------------

log "7. Remove any leftover calibration users"
for u in $(fly mpg users list "$MID" 2>/dev/null | awk '{print $1}' | grep -E '^calib_probe_' || true); do
  echo "deleting stray $u"
  yes | fly mpg users delete "$MID" "$u" >/dev/null 2>&1 || true
done

log "DB provisioning complete (staged OFFENSOR_DB_* secrets apply on next deploy; migrations auto-run at app boot as $OWNER_USER)"
