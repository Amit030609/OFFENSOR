# Offensor Proof — product guide & deployment

Offensor Proof is the evidence backbone made operational: it ingests findings
from any Offensor product as signed `offensor.evidence/v1` records, stores them
with full version history under per-tenant Row-Level Security, verifies their
integrity and key trust, maps them to control frameworks, scores posture, and
exports independently-verifiable evidence packages — with a premium
customer-facing console.

## Architecture

```
Engine / Arena / Elite / manual
        │  (unsigned offensor.evidence/v1 finding)
        ▼
  @offensor/proof  ── ingest ──▶ validate ▶ Merkle ▶ Ed25519 sign ▶ persist (versioned)
        │                                   │
        │                              @offensor/evidence-schema (open spec)
        ▼
   PostgreSQL (RLS)         signing_key_secrets  ◀── AES-256-GCM envelope (KMS master key, off-DB)
   evidence_records          (app role REVOKED; control plane only)
   signing_keys / retests / export_packages / frameworks
        ▲
        │  @offensor/api  /proof/*  (auth → RBAC → ABAC → audit)
        ▼
   @offensor/proof-web  (React SPA, design system) ── public keys & signed records only
        │
        ▼
   offensor-verify CLI  ── verifies an exported package offline, no DB/secrets
```

### Security model
- **Tenant isolation** is enforced by Postgres RLS (`ENABLE + FORCE`) on every
  tenant table, keyed on the `app.current_org` GUC — not by application `WHERE`
  clauses. The app role is non-superuser / non-`BYPASSRLS`.
- **Private signing keys** are generated server-side, AES-256-GCM
  envelope-encrypted under a master key held only in the process environment
  (`OFFENSOR_KMS_MASTER_KEY`), and stored in `signing_key_secrets` — a table the
  RLS app role is fully **REVOKED** from. Only the control plane (owner role,
  inside the server) can read and decrypt them, and they are **never** serialised
  to any API response or the browser.
- **Key rotation** is non-destructive: the old key is retired (kept for
  verification), a new key signs new evidence. **Revocation** marks a key
  revoked; its signatures still verify cryptographically but Proof reports the
  record as *untrusted*.
- **Tamper evidence**: verification recomputes the Merkle root over the evidence
  array and checks the Ed25519 signature over the canonical record bytes. Any
  change to a stored record (or an exported package) fails verification.
- **Audit**: every mutation writes an append-only audit entry (DB-trigger
  immutable) plus a transactional domain event.

## Running locally

Prerequisites: Node 22+, pnpm 10+, PostgreSQL 16.

### 1. Database
Create the databases and roles (owner + non-superuser app role), then point a
`.env` at them (see `.env.example`). Required variables:

```
OFFENSOR_DB_HOST, OFFENSOR_DB_PORT, OFFENSOR_DB_NAME, OFFENSOR_DB_TEST_NAME,
OFFENSOR_DB_OWNER_USER, OFFENSOR_DB_OWNER_PASSWORD,
OFFENSOR_DB_APP_USER, OFFENSOR_DB_APP_PASSWORD,
OFFENSOR_KMS_MASTER_KEY        # 32 bytes, base64 — `openssl rand -base64 32`
OFFENSOR_KMS_MASTER_KEY_ID     # e.g. mk-local-1
```

> **Never commit `.env`** (it is gitignored). In production the KMS master key
> belongs in a dedicated KMS/HSM — the envelope format + `master_key_id` make
> that swap non-breaking.

### 2. Install, build, migrate
```bash
pnpm install
pnpm -r build
( cd packages/data && node dist/cli/migrate.js )     # main DB
```

### 3. Seed labelled demo data (optional)
```bash
node scripts/demo-seed.mjs
# login: security.lead@meridian-demo.offensor.com / proof-demo-password-2026
```

### 4. Run the API + console
```bash
PORT=8080 node services/api/dist/main.js              # API gateway
( cd apps/proof-web && pnpm dev )                     # console on http://127.0.0.1:4173
```
The console proxies `/api/*` to the API (`OFFENSOR_API_URL`, default `:8080`).

### 5. Verify an exported package offline
Download a package from the Export centre, then:
```bash
node packages/proof/dist/cli/verify.js offensor-proof-<id>.json
# exit 0 = every record valid & trusted; --json for a machine-readable report
```

## Tests
```bash
pnpm test                 # 177 unit/integration tests (serial; shared test DB)
bash scripts/e2e-run.sh   # full Playwright customer journey + screenshots
```

The E2E journey covers the acceptance flow end to end: **login → select
organisation → open Proof → receive assessment evidence → validate → verify
cryptographic integrity → map to controls → review Offensor Score → export
package**, asserting a trusted verification and zero page errors.

## Known limitations (honest status)
- The **framework catalogue is a representative seed**, not an exhaustive
  controls library — a full, versioned library is Compliance Hub (M2–M6).
- The **KMS master key** is an environment variable suitable for
  reference/demo; production should use a managed KMS/HSM (format is ready).
- **SSO/OIDC**, external connectors (Jira/Slack/SIEM) and billing need real
  credentials and are tracked as blocked in `BACKLOG.md`.
- The **Offensor Score** is Offensor's open, documented reference model — not an
  industry standard or certification; evidence coverage travels with the score.
- Demo data is **clearly labelled demonstration data** for the Meridian tenant.
