# Offensor — Deployment Guide

_Last updated: 2026-12-16. Honest current state: no live deployment yet; this
guide defines what production requires and what is already in place._

## Runtime
- Node 22, pnpm 10. Postgres 16 (RLS-capable; the app role must be
  **non-superuser, non-BYPASSRLS**).
- Build: `pnpm -r build`. Start API: the `@offensor/api` server (`buildApp()`),
  bound to a port by the host.

## Configuration (environment)
| Variable | Purpose | Status |
| --- | --- | --- |
| DB connection (host/port/db/user/password) | app + owner roles | required; local via `.env` (gitignored) |
| `OFFENSOR_KMS_MASTER_KEY` (+ `_ID`) | 32-byte base64 master key for envelope-encrypting signing keys | required; **must be managed by a real KMS/secret store in prod** |
| `OFFENSOR_SESSION_SIGNING_KEY` | HMAC key for session tokens | **required in prod** (dev uses an ephemeral key with a warning) |
| `OFFENSOR_USE_TEST_DB` | route to the test database | tests only |

**Secrets never go in Git, logs, test output or docs.** `.env`, `*.pem`, `*.key`
are gitignored and verified absent from history.

## Database bootstrap (roles + databases)
- One idempotent script provisions the two non-superuser roles and the two
  databases, for both local dev and CI:
  `psql -v owner_pw='…' -v app_pw='…' -f scripts/db/bootstrap.sql` (run as a
  superuser). `offensor_owner` owns the schema and runs migrations;
  `offensor_app` is the runtime role to which Row-Level Security applies
  (NOSUPERUSER, NOBYPASSRLS). Migrations grant table privileges to `offensor_app`.

## Continuous integration
- `.github/workflows/ci.yml` runs on every push to `main` and every pull
  request: `pnpm install --frozen-lockfile`, lint (informational), `typecheck`,
  `build`, and the full `pnpm -r test` gate against an ephemeral Postgres 16
  service (so RLS / tenant-isolation / API tests run in CI). CI DB credentials
  are throwaway and local to the runner; no real secrets are used.

## Database migrations
- Forward-only SQL in `packages/data/migrations`, applied by the runner
  (`node packages/data/dist/cli/migrate.js`), which takes an advisory lock and
  records checksums in `_schema_migrations`. Test DB:
  `OFFENSOR_USE_TEST_DB=true node packages/data/dist/cli/migrate.js`.
- Current migrations: `0001`…`0008` (core tenancy, iam, assets+audit, proof,
  engine, arena, arena benchmark, forecast).

## Environments (target)
Separate dev / staging / production; distinct databases and secrets; no shared
credentials. Sovereign deployments (M7) add private/in-country/air-gapped
topologies, data residency and customer-managed keys — delivered as architecture
+ configuration where infrastructure is unavailable.

## Observability & operations (pending — M8)
Health checks · structured logs · metrics · error monitoring · request tracing ·
gateway rate limiting · backup & recovery procedures · deployment automation ·
rollback strategy · dependency & container scanning · performance
baselines. These are **not yet implemented**; tracked in the master plan.
CI (install/typecheck/build/test with Postgres) **is** implemented — see above.

## What exists today
Deterministic local bring-up (Postgres + migrations + `.env`), a tested API, and
a Proof web console with an E2E journey. Everything above marked pending is
disclosed as not-yet-built rather than implied.
