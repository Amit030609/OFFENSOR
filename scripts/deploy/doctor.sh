#!/usr/bin/env bash
# Read-only Fly.io calibration. Prints the installed flyctl's actual command
# surface and the account/org/region facts the provisioning step needs, so the
# real commands are built against this flyctl version — never guessed. Creates
# nothing, changes nothing, costs nothing.
set -uo pipefail

line() { printf '\n========== %s ==========\n' "$1"; }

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

line "managed postgres: list"
fly mpg list 2>&1 | head -40 || true

line "legacy postgres: create --help (fallback)"
fly postgres create --help 2>&1 | head -60 || echo "fly postgres not available"

line "secrets --help"
fly secrets set --help 2>&1 | head -30 || true

line "certs --help"
fly certs create --help 2>&1 | head -30 || true

line "DONE — calibration complete (nothing was created)"
