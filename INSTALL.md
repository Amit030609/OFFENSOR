# Offensor — Installation Guide

Complete, from-scratch steps to install, build, migrate, seed and run the
Offensor platform locally. Every command here is the one the repository
actually uses; where a step depends on your own secrets or infrastructure, it
says so.

> For production deployment specifics (rollout ordering, rollback, health
> probes), see [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md). This guide gets a
> working instance up on one machine.

---

## 1. Prerequisites

| Tool | Version | Notes |
|---|---|---|
| Node.js | 22.x | The runtime the platform targets |
| pnpm | 10.x | Workspace package manager (`corepack enable pnpm`) |
| PostgreSQL | 16.x | The datastore; must be reachable on TCP |
| Git | any recent | To clone the repository |

Verify:

```bash
node --version      # v22.x
pnpm --version      # 10.x
psql --version      # 16.x
```

---

## 2. Clone & install dependencies

```bash
git clone https://github.com/Amit030609/OFFENSOR.git
cd OFFENSOR
pnpm install
```

`pnpm install` links the workspace packages (`packages/*`, `services/api`,
`apps/*`) together.

---

## 3. Create the database roles and databases

Offensor uses **two non-superuser roles** (neither is `BYPASSRLS`) and **two
databases** (main + test). An idempotent bootstrap script creates them. Run it
as a PostgreSQL superuser, supplying local passwords as psql variables:

```bash
psql -h 127.0.0.1 -U postgres \
  -v owner_pw='choose-a-local-owner-password' \
  -v app_pw='choose-a-local-app-password' \
  -f scripts/db/bootstrap.sql
```

This creates:

- role `offensor_owner` — owns the schema, runs migrations (not a superuser)
- role `offensor_app` — the runtime role to which Row-Level Security applies
  (not a superuser, not `BYPASSRLS`)
- database `offensor` (development) and `offensor_test` (automated tests)

> These are **local/CI credentials only** — never real secrets, never committed.

---

## 4. Configure the environment

Create a `.env` file in the repository root (it is gitignored). Use the
passwords you chose above:

```bash
cat > .env <<'EOF'
OFFENSOR_DB_HOST=127.0.0.1
OFFENSOR_DB_PORT=5432
OFFENSOR_DB_NAME=offensor
OFFENSOR_DB_TEST_NAME=offensor_test
OFFENSOR_DB_OWNER_USER=offensor_owner
OFFENSOR_DB_OWNER_PASSWORD=choose-a-local-owner-password
OFFENSOR_DB_APP_USER=offensor_app
OFFENSOR_DB_APP_PASSWORD=choose-a-local-app-password
# Optional in dev: if unset, an ephemeral signing key is generated at boot.
# For any persistent/production use, set a PKCS#8 PEM private key here.
# OFFENSOR_SESSION_SIGNING_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"
# Optional: enables GET /metrics when set (404 otherwise).
# OFFENSOR_METRICS_TOKEN=some-local-scrape-token
EOF
```

See [`docs/DEPLOYMENT.md` §2](./docs/DEPLOYMENT.md#2-configuration-environment-variables)
for the full variable reference and the production signing-key requirement.

---

## 5. Build the workspace

```bash
pnpm -r build
```

This compiles every package and service to its `dist/`.

---

## 6. Run the database migrations

Migrations are applied in filename order by a dependency-free runner that tracks
each file with a SHA-256 checksum (re-running is a no-op).

```bash
# development database:
node packages/data/dist/cli/migrate.js

# test database (only needed if you will run the automated tests):
OFFENSOR_USE_TEST_DB=true node packages/data/dist/cli/migrate.js
```

(Optional) verify the migration set is a gapless, ordered sequence before
applying — a deployment preflight:

```bash
node -e "import('./packages/data/dist/index.js').then(m=>{const r=m.verifyMigrationManifest();console.log('gapless:',r.gapless,'count:',r.entries.length);if(!r.gapless)console.log(r.problems)})"
```

---

## 7. Seed demonstration data (optional but recommended)

Creates a clearly-labelled **fictional** demo tenant (Meridian Financial) with a
demo admin, sample assets and signed evidence. Idempotent.

```bash
node scripts/demo-seed.mjs
```

Demo credentials created by the seed:

- Customer admin: `security.lead@meridian-demo.offensor.com` / `proof-demo-password-2026`
- Partner lead: `partner.lead@aegis-mssp-demo.offensor.com` / `partner-demo-password-2026`

---

## 8. Run the services

### API gateway

```bash
PORT=8080 node services/api/dist/main.js
# health check:
curl -fsS http://127.0.0.1:8080/health
```

### Operator console (SPA)

```bash
pnpm --filter @offensor/console build
pnpm --filter @offensor/console exec vite preview --port 4174 --strictPort
# open http://127.0.0.1:4174  (proxies /api -> http://127.0.0.1:8080)
```

### Marketing website (static, prerendered)

```bash
pnpm --filter @offensor/website build
pnpm --filter @offensor/website exec vite preview --port 4175 --strictPort
```

---

## 9. Verify the installation

```bash
# Full workspace test suite (needs the TEST database migrated — step 6):
pnpm -r --workspace-concurrency=1 test

# Type-check and build:
pnpm -r typecheck
pnpm -r build
```

A green run of all three, plus a `200` from `GET /health/ready`, confirms the
install is sound:

```bash
curl -fsS http://127.0.0.1:8080/health/ready
```

---

## 10. Optional: evidence harnesses

```bash
# Measured performance baseline (writes docs/evidence/PERFORMANCE_BASELINE.md):
node scripts/perf-baseline.mjs

# Backup/restore DR drill with row-count parity (writes docs/evidence/DR_RESTORE_EVIDENCE.md):
bash scripts/dr-verify.sh
```

---

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `ECONNREFUSED 127.0.0.1:5432` | PostgreSQL is not running — start your local cluster |
| `permission denied for table …` during a test | The **test** DB was not migrated — run step 6 with `OFFENSOR_USE_TEST_DB=true` |
| `role "offensor_app" does not exist` | Bootstrap (step 3) was not run, or ran against a different cluster |
| Tests cannot see data / 0 rows | Expected under RLS when no tenant context is set — this is the isolation guarantee, not a bug |
| `/metrics` returns 404 | `OFFENSOR_METRICS_TOKEN` is unset (metrics are never exposed anonymously) |
