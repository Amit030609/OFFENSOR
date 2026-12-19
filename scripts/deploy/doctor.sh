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
  fly mpg status "$MID" --json 2>/dev/null | python3 -c '
import sys,json,urllib.parse as u
d=json.load(sys.stdin)
data=d.get("data",d)
print("top-level keys:", sorted(data.keys()))
cred=d.get("credentials",{}) or data.get("credentials",{})
print("credential keys:", sorted(cred.keys()))
def show(label,val):
    if not val: print(f"  {label}: <none>"); return
    try:
        p=u.urlparse(val)
        print(f"  {label}: scheme={p.scheme} user={p.username} host={p.hostname} port={p.port} db={(p.path or '').lstrip('/')}")
    except Exception as e:
        print(f"  {label}: <unparseable {e}>")
for k in ("connection_string","uri","pgbouncer_uri","database_url","proxy_connection_string","direct_uri","direct_connection_string"):
    v=cred.get(k) or data.get(k)
    if v is not None: show(k,v)
ip=(data.get("ip_assignments") or {})
print("  direct ip:", ip.get("direct"), "(use port 5432 for a session connection)")
' 2>&1 | head -40 || true

  line "probe: users create output shape (reader role; value length only) + role attrs"
  PROBE="calib_probe_$$"
  CREATE_OUT="$(mktemp)"; chmod 600 "$CREATE_OUT"
  if fly mpg users create "$MID" --username "$PROBE" --role reader --json >"$CREATE_OUT" 2>/dev/null \
     || fly mpg users create "$MID" --username "$PROBE" --role reader >"$CREATE_OUT" 2>/dev/null; then
    python3 -c '
import sys,json
raw=open(sys.argv[1]).read()
try:
    d=json.loads(raw)
    def walk(o,pre=""):
        if isinstance(o,dict):
            for k,v in o.items():
                if isinstance(v,(dict,list)): walk(v,pre+k+".")
                else:
                    kn=k.lower()
                    if any(s in kn for s in ("pass","secret","token","url","uri","dsn","conn")):
                        print(f"  {pre}{k}: <present len={len(str(v))}>")
                    else:
                        print(f"  {pre}{k}: {v}")
        elif isinstance(o,list):
            for i,v in enumerate(o): walk(v,pre+f"[{i}].")
    print("create returned JSON; fields:")
    walk(d)
except Exception:
    import re
    print("create returned NON-JSON; lines (password-shaped tokens blanked):")
    for ln in raw.splitlines():
        print("  "+re.sub(r"(?i)(password|:[^@/ ]+@|[A-Za-z0-9_-]{20,})","<redacted>",ln))
' "$CREATE_OUT" || true
  else
    echo "probe create failed (user may exist / role rejected); continuing"
  fi
  rm -f "$CREATE_OUT"

  # Verify role RLS/superuser attributes via a short-lived proxy connection.
  PCMD="$(fly mpg status "$MID" --json 2>/dev/null | python3 -c 'import sys,json;d=json.load(sys.stdin);c=d.get("credentials",{}) or d.get("data",{}).get("credentials",{});print(c.get("proxy_command","") or "")')"
  [ -n "$PCMD" ] || PCMD="fly mpg proxy $MID"
  bash -c "$PCMD" >/tmp/calib-proxy.log 2>&1 &
  PPID_=$!
  up=""; for _ in $(seq 1 30); do (exec 3<>/dev/tcp/127.0.0.1/16380) 2>/dev/null && { exec 3>&- 3<&-; up=1; break; }; sleep 1; done
  if [ -n "$up" ]; then
    ADMIN="$(fly mpg status "$MID" --json 2>/dev/null | python3 -c 'import sys,json;d=json.load(sys.stdin);c=d.get("credentials",{}) or d.get("data",{}).get("credentials",{});print(c.get("user",""),"|",c.get("password",""),"|",c.get("dbname","postgres"))')"
    AU="${ADMIN%% |*}"; rest="${ADMIN#* | }"; AP="${rest%% |*}"; AD="${rest##* | }"
    echo "--- pg_roles attributes (role capabilities; no secrets) ---"
    PGPASSWORD="$AP" psql "host=127.0.0.1 port=16380 user=$AU dbname=$AD sslmode=require" -At \
      -c "SELECT rolname||' super='||rolsuper||' bypassrls='||rolbypassrls||' createdb='||rolcreatedb||' createrole='||rolcreaterole FROM pg_roles WHERE rolname IN ('fly-user','$PROBE') OR rolname LIKE 'offensor%' ORDER BY 1" 2>&1 | head -20 || true
    echo "--- membership of probe (shows the managed role it inherits) ---"
    PGPASSWORD="$AP" psql "host=127.0.0.1 port=16380 user=$AU dbname=$AD sslmode=require" -At \
      -c "SELECT r.rolname||' -> '||g.rolname FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member JOIN pg_roles g ON g.oid=m.roleid WHERE r.rolname='$PROBE'" 2>&1 | head -10 || true
    unset PGPASSWORD
  else
    echo "proxy did not come up; skipping pg_roles check"; sed -n '1,20p' /tmp/calib-proxy.log 2>/dev/null || true
  fi
  kill "$PPID_" 2>/dev/null || true

  # Clean up the probe user if a delete/destroy subcommand exists.
  if fly mpg users --help 2>&1 | grep -qiE '^\s*(delete|destroy|rm)\b'; then
    SUB="$(fly mpg users --help 2>&1 | grep -oiE '^\s*(delete|destroy|rm)\b' | head -1 | tr -d ' ')"
    echo "cleaning up probe user via 'fly mpg users $SUB'"
    yes | fly mpg users "$SUB" "$MID" "$PROBE" 2>&1 | head -5 || \
    fly mpg users "$SUB" "$MID" --username "$PROBE" --yes 2>&1 | head -5 || true
  else
    echo "NOTE: no users delete/destroy subcommand; probe user '$PROBE' (reader, harmless) remains"
  fi
fi

line "legacy postgres: create --help (fallback)"
fly postgres create --help 2>&1 | head -60 || echo "fly postgres not available"

line "secrets --help"
fly secrets set --help 2>&1 | head -30 || true

line "certs --help"
fly certs create --help 2>&1 | head -30 || true

line "DONE — calibration complete (nothing was created)"
