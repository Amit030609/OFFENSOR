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

line "legacy postgres: create --help (fallback)"
fly postgres create --help 2>&1 | head -60 || echo "fly postgres not available"

line "secrets --help"
fly secrets set --help 2>&1 | head -30 || true

line "certs --help"
fly certs create --help 2>&1 | head -30 || true

line "DONE — calibration complete (nothing was created)"
