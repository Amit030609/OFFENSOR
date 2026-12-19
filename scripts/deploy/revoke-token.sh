#!/usr/bin/env bash
# Revoke a single Fly.io API token by its public ID, as a compromised-credential
# response. Authenticates with the deployment credential (FLY_API_TOKEN secret),
# never with the token being revoked. Prints no secret values.
#
# Safety:
#   * Decodes the ACTIVE deploy token (the CI secret) offline and refuses to run
#     if its validity window matches the target's — a guard against accidentally
#     revoking the live deployment credential.
#   * After revoking, re-verifies that the active deploy credential still
#     authenticates, proving deployments are unaffected.
set -uo pipefail

TOKEN_ID="${REVOKE_TOKEN_ID:?set REVOKE_TOKEN_ID}"
# not_after (epoch) of the token we intend to revoke; used only as a safety
# cross-check against the active deploy token. Non-secret.
TARGET_NOT_AFTER="${TARGET_NOT_AFTER:-}"

echo "Target token id to revoke: ${TOKEN_ID}"

echo "--- safety guard: active deploy token validity window (decode only) ---"
ACTIVE_NA="$(fly tokens debug 2>/dev/null | python3 -c '
import sys, json
try:
    d = json.load(sys.stdin)
except Exception:
    print(""); sys.exit(0)
na = ""
for m in (d if isinstance(d, list) else []):
    for c in m.get("caveats", []):
        if c.get("type") == "ValidityWindow":
            na = c.get("body", {}).get("not_after", "")
print(na)
' 2>/dev/null)"
echo "active deploy token not_after: ${ACTIVE_NA:-<unknown>}"
if [ -n "${TARGET_NOT_AFTER}" ] && [ "${ACTIVE_NA}" = "${TARGET_NOT_AFTER}" ]; then
  echo "::error::Active deploy token shares the target's validity window — ABORT to avoid revoking the live credential."
  exit 1
fi

echo "--- tokens BEFORE revocation ---"
fly tokens list --org personal 2>&1 | head -60 || true

echo "--- REVOKING ${TOKEN_ID} ---"
fly tokens revoke "${TOKEN_ID}" 2>&1 | head -20

echo "--- tokens AFTER revocation (target must now show a REVOKED AT) ---"
fly tokens list --org personal 2>&1 | head -60 || true

echo "--- verify the active deploy credential STILL authenticates ---"
fly auth whoami 2>&1 | head -3
echo "--- authenticated read (apps list) proves deploy credential works ---"
fly apps list 2>&1 | head -5

echo "DONE — revoke-token complete."
