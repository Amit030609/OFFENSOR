#!/usr/bin/env bash
# Ensure the Fly app exists and its non-database secrets are set. Cryptographic
# material (ed25519 session signing key, KMS master key) is generated INSIDE the
# runner and set straight into Fly secrets — it never appears in logs, chat or
# git. Idempotent: existing secrets are left as-is so sessions are not
# invalidated on re-run.
#
# Required env:
#   FLY_APP, FLY_ORG
#   PUBLIC_CONSOLE_URL   e.g. https://app.offensor.com
#   EMAIL_FROM           e.g. OFFENSOR <no-reply@offensor.com>
#   RESEND_API_KEY       from GH secret (optional; email stays in fallback if unset)
set -euo pipefail

: "${FLY_APP:?}"; : "${FLY_ORG:?}"
: "${PUBLIC_CONSOLE_URL:?}"
: "${EMAIL_FROM:=OFFENSOR <no-reply@offensor.com>}"
: "${RESEND_API_KEY:=}"

log() { printf '\n--- %s\n' "$1"; }

log "1. Ensure app '$FLY_APP' exists"
# App-scoped check so an organization-scoped token (which cannot enumerate all
# orgs via 'apps list') still works. Create only if the app is genuinely absent,
# and tolerate a race where it already exists.
if fly status --app "$FLY_APP" >/dev/null 2>&1; then
  echo "app exists"
else
  fly apps create "$FLY_APP" --org "$FLY_ORG" \
    || fly status --app "$FLY_APP" >/dev/null 2>&1 \
    || { echo "ERROR: could not create or find app '$FLY_APP' (name may be taken globally, or the token lacks org create rights)"; exit 1; }
fi

# Names of secrets already set (values are never exposed by Fly).
EXISTING="$(fly secrets list --app "$FLY_APP" 2>/dev/null | awk 'NR>1{print $1}' || true)"
has() { echo "$EXISTING" | grep -qx "$1"; }

log "2. Session signing key (ed25519 PKCS#8 PEM) — generate once, keep stable"
if has OFFENSOR_SESSION_SIGNING_KEY; then
  echo "already set — keeping (rotating would invalidate all sessions)"
else
  KEY="$(openssl genpkey -algorithm ed25519)"
  fly secrets set --app "$FLY_APP" --stage OFFENSOR_SESSION_SIGNING_KEY="$KEY"
  unset KEY
  echo "generated + staged"
fi

log "3. KMS master key (32 bytes base64) — generate once, back up offline"
if has OFFENSOR_KMS_MASTER_KEY; then
  echo "already set — keeping"
else
  fly secrets set --app "$FLY_APP" --stage \
    OFFENSOR_KMS_MASTER_KEY="$(openssl rand -base64 32)" \
    OFFENSOR_KMS_MASTER_KEY_ID="mk-prod-1"
  echo "generated + staged"
fi

log "4. Public URL + email configuration"
fly secrets set --app "$FLY_APP" --stage \
  OFFENSOR_PUBLIC_CONSOLE_URL="$PUBLIC_CONSOLE_URL" \
  OFFENSOR_EMAIL_FROM="$EMAIL_FROM"

if [ -n "$RESEND_API_KEY" ]; then
  fly secrets set --app "$FLY_APP" --stage \
    OFFENSOR_EMAIL_PROVIDER="resend" \
    OFFENSOR_RESEND_API_KEY="$RESEND_API_KEY"
  echo "email provider = resend (staged)"
else
  echo "RESEND_API_KEY not provided — email stays in honest console/fallback mode"
fi

log "App secrets staged (they apply on the next deploy)"
