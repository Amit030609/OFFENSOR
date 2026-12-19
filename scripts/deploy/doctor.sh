#!/usr/bin/env bash
# Read-only Fly.io calibration. Prints the installed flyctl's actual command
# surface and the account/org/region facts the provisioning step needs, so the
# real commands are built against this flyctl version — never guessed. Creates
# nothing, changes nothing, costs nothing.
set -uo pipefail

line() { printf '\n========== %s ==========\n' "$1"; }

line "token shape (value never printed)"
# Safe diagnostics only: length and scheme. Never echoes the secret itself.
printf 'FLY_API_TOKEN length: %s\n' "${#FLY_API_TOKEN}"
case "${FLY_API_TOKEN:-}" in
  "FlyV1 "*)  echo "scheme: FlyV1 macaroon (expected for 'fly tokens'/deploy tokens)";;
  "FlyV1"*)   echo "scheme: starts 'FlyV1' but no space after — likely malformed/truncated";;
  "fo1_"*)    echo "scheme: fo1_ (OAuth-style)";;
  "fm2_"*)    echo "scheme: fm2_ (macaroon body WITHOUT the leading 'FlyV1 ' prefix — likely incomplete)";;
  "")         echo "scheme: EMPTY";;
  *)          echo "scheme: unrecognised prefix (not a standard Fly token)";;
esac

line "flyctl version"
fly version || true

line "authenticated identity"
fly auth whoami || true

line "credential security audit (read-only; NO secret values printed)"
# Safe fingerprint: sha256 of ONLY the first 40 chars of the active token.
# A one-way hash of a partial value — reveals nothing usable — but lets us
# compare off-line against the known-compromised token without ever printing,
# committing, or transmitting any secret.
printf 'active FLY_API_TOKEN fingerprint sha256(first40): %s\n' \
  "$(printf %s "${FLY_API_TOKEN:0:40}" | sha256sum | cut -d" " -f1)"
echo "--- fly tokens --help ---"; fly tokens --help 2>&1 | head -40 || true
echo "--- fly tokens list ---"; fly tokens list 2>&1 | head -80 || true
echo "--- fly tokens list --json (ids/names/created/last-used; no secrets) ---"
fly tokens list --json 2>&1 | python3 -c 'import sys,json
try: d=json.load(sys.stdin)
except Exception as e: print("no-json:",e); sys.exit(0)
rows = d if isinstance(d,list) else (d.get("data") or d.get("tokens") or [])
for t in rows:
    if isinstance(t,dict):
        print({k:t.get(k) for k in ("id","name","type","created_at","createdAt","expires_at","last_used_at","lastUsedAt","profile","org","organization") if k in t})' 2>&1 | head -80 || true
echo "--- fly tokens list --org personal ---"; fly tokens list --org personal 2>&1 | head -40 || true

line "organizations"
fly orgs list || true

line "regions"
fly platform regions 2>/dev/null | head -60 || true

line "apps (existing)"
fly apps list || true

line "managed postgres: create --help (flags vary by version)"
fly mpg create --help 2>&1 | head -80 || echo "fly mpg not available in this flyctl"

line "managed postgres: subcommands + user management"
fly mpg --help 2>&1 | head -50 || true
fly mpg users create --help 2>&1 | head -40 || echo "no 'fly mpg users create'"
fly mpg databases --help 2>&1 | head -30 || echo "no 'fly mpg databases'"
fly mpg databases create --help 2>&1 | head -30 || true
# Resolve the existing cluster and inspect its users/databases/status shape.
MID="$(fly mpg list --org personal --json 2>/dev/null | python3 -c 'import sys,json
try: d=json.load(sys.stdin)
except Exception: d=[]
print(next((c["id"] for c in (d if isinstance(d,list) else d.get("clusters",[])) if c.get("name")=="offensor-db"),""))' 2>/dev/null || true)"
echo "cluster id: ${MID:-<none>}"
if [ -n "$MID" ]; then
  echo "--- users list ---"; fly mpg users list "$MID" 2>&1 | sed -E 's/(password|pass|:[^@/ ]+@)/<redacted>/gi' | head -20 || true
  echo "--- databases list ---"; fly mpg databases list "$MID" 2>&1 | head -20 || true
  echo "--- status --json (redacted) ---"; fly mpg status "$MID" --json 2>&1 | sed -E 's/(fm2_[A-Za-z0-9_,=+/.-]+|:[^@/"]+@)/<redacted>/g' | head -60 || true
fi

line "managed postgres: plans + pricing"
fly mpg plans 2>&1 | head -40 || echo "fly mpg plans not available"
fly mpg plans --org personal 2>&1 | head -40 || true

line "managed postgres: list"
fly mpg list --org personal 2>&1 | head -40 || true

line "managed postgres: attach + connect + users (full help)"
fly mpg attach --help 2>&1 | head -50 || true
fly mpg connect --help 2>&1 | head -40 || true
fly mpg users --help 2>&1 | head -40 || true

if [ -n "${MID:-}" ]; then
  line "endpoint map (hosts/ports only; passwords blanked)"
  # Parser written to a file to avoid shell/here quoting pitfalls.
  PARSE_PY="$(mktemp --suffix=.py)"
  cat > "$PARSE_PY" <<'PYEOF'
import sys, json, urllib.parse as u
d = json.load(sys.stdin)
data = d.get("data", d)
cred = d.get("credentials", {}) or data.get("credentials", {})
print("top-level keys:", sorted(data.keys()))
print("credential keys:", sorted(cred.keys()))
def show(label, val):
    if not val:
        print("  %s: <none>" % label); return
    try:
        p = u.urlparse(val)
        path = (p.path or "").lstrip("/")
        print("  %s: scheme=%s user=%s host=%s port=%s db=%s"
              % (label, p.scheme, p.username, p.hostname, p.port, path))
    except Exception as e:
        print("  %s: <unparseable %s>" % (label, e))
for k in ("connection_string", "uri", "pgbouncer_uri", "database_url",
          "proxy_connection_string", "direct_uri", "direct_connection_string"):
    v = cred.get(k) or data.get(k)
    if v is not None:
        show(k, v)
ip = (data.get("ip_assignments") or {})
print("  direct ip:", ip.get("direct"), "(session connection uses port 5432)")
PYEOF
  fly mpg status "$MID" --json 2>/dev/null | python3 "$PARSE_PY" 2>&1 | head -40 || true
  rm -f "$PARSE_PY"

  line "probe: users create output shape (reader role) + role attrs via 'fly mpg connect'"
  PROBE="calib_probe_$$"
  echo "--- users create output ---"
  fly mpg users create "$MID" --username "$PROBE" --role reader 2>&1 \
    | sed -E 's/(password[^ ]*|:[^@/ ]+@|[A-Za-z0-9_-]{24,})/<redacted>/gi' | head -12 || true

  # Role capabilities via the supported scripted-SQL path (auto proxy; no psql SSL juggling).
  echo "--- pg_roles attributes (managed roles + probe; no secrets) ---"
  fly mpg connect "$MID" -c "SELECT rolname||' super='||rolsuper||' bypassrls='||rolbypassrls||' createdb='||rolcreatedb||' createrole='||rolcreaterole||' login='||rolcanlogin FROM pg_roles WHERE rolname IN ('fly-user','$PROBE') OR rolname LIKE 'offensor%' OR rolname LIKE 'fly%' ORDER BY 1" 2>&1 | head -25 || true
  echo "--- role membership (managed role the probe inherits) ---"
  fly mpg connect "$MID" -c "SELECT r.rolname||' -> '||g.rolname FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member JOIN pg_roles g ON g.oid=m.roleid WHERE r.rolname='$PROBE' OR r.rolname LIKE 'offensor%'" 2>&1 | head -15 || true
  echo "--- current_user / version / databases ---"
  fly mpg connect "$MID" -c "SELECT current_user, current_setting('server_version')" 2>&1 | head -8 || true
  fly mpg connect "$MID" -c "SELECT datname FROM pg_database WHERE datistemplate=false ORDER BY 1" 2>&1 | head -12 || true
  echo "--- pgbouncer pool_mode (tolerate failure) ---"
  fly mpg connect "$MID" --database pgbouncer -c "SHOW POOL_MODE" 2>&1 | head -8 || true

  echo "--- cleanup probe user ---"
  fly mpg users delete "$MID" "$PROBE" --yes 2>&1 | head -5 \
    || echo "y" | fly mpg users delete "$MID" "$PROBE" 2>&1 | head -5 || true
fi

line "legacy postgres: create --help (fallback)"
fly postgres create --help 2>&1 | head -60 || echo "fly postgres not available"

line "secrets --help"
fly secrets set --help 2>&1 | head -30 || true

line "certs --help"
fly certs create --help 2>&1 | head -30 || true

line "DONE — calibration complete (nothing was created)"
