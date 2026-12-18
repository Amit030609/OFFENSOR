# Deployment Engineering

How the Offensor platform is deployed, migrated, configured and rolled back.
This document describes the mechanisms that exist in this repository **today**
and is explicit about what is automated, what is manual, and what is not yet
done.

> **Scope honesty.** This describes a deployable system and its operational
> procedure. It does **not** claim the platform is currently running in
> production. Two production cut-over actions remain with the repository owner
> and are tracked in [`DEPLOYMENT_BLOCKERS.md`](./DEPLOYMENT_BLOCKERS.md):
> changing the GitHub default branch to `main`, and provisioning Cloudflare
> credentials + DNS. Nothing here performs those.

---

## 1. Components

| Component | Path | Runtime |
|---|---|---|
| API gateway | `services/api` | Node 22, dependency-free HTTP server |
| Console (operator UI) | `apps/console` | Static SPA (Vite build) |
| Marketing website | `apps/website` | Prerendered static site |
| Proof verification UI | `apps/proof-web` | Static SPA |
| Database | PostgreSQL 16 | Primary datastore, RLS-enforced |

All server-side domain logic lives in `packages/*` and is consumed by the API
gateway. The three front-ends are static artifacts served by any static host or
CDN; they talk to the API gateway over HTTPS.

---

## 2. Configuration (environment variables)

Configuration is read from the environment (see `packages/data/src/config.ts`
and `services/api`). Secrets are **never** committed; `.env` is gitignored.

| Variable | Required | Purpose |
|---|---|---|
| `OFFENSOR_DB_HOST` / `OFFENSOR_DB_PORT` | yes | Database endpoint |
| `OFFENSOR_DB_NAME` | yes | Application database name |
| `OFFENSOR_DB_OWNER_USER` / `OFFENSOR_DB_OWNER_PASSWORD` | yes | Owner role — runs migrations, administrative transactions |
| `OFFENSOR_DB_APP_USER` / `OFFENSOR_DB_APP_PASSWORD` | yes | Application role — serves all tenant requests under FORCE RLS |
| `OFFENSOR_SESSION_SIGNING_KEY` | yes (prod) | **PKCS#8 PEM** private key for signing sessions/evidence. If unset, the server generates an ephemeral key at boot — acceptable for local dev, **never** for production (sessions and signatures do not survive a restart). |
| `OFFENSOR_METRICS_TOKEN` | optional | Bearer token gating `GET /metrics`. If unset, `/metrics` returns 404 (never exposed anonymously). |
| `PORT` | optional | API listen port (default 8080). |

**Key handling.** The signing key is a *private* key used only server-side. It
is never shipped to any browser bundle. The public key is what verifiers use.

---

## 3. Database roles & least privilege

Two non-superuser, non-`BYPASSRLS` roles:

- **`offensor_owner`** — owns the schema, runs migrations, performs
  administrative transactions. Subject to FORCE RLS on every tenant table.
- **`offensor_app`** — the only role on the request path. Subject to FORCE RLS;
  tenant scoping is set per transaction via the `app.current_org` GUC.

Neither role can `pg_dump` across tenants (FORCE RLS excludes rows). Full
logical backups therefore run as a privileged backup identity (a `BYPASSRLS`
role or the superuser) that is **off** the request path — see
[Reliability & DR](./RELIABILITY_DR.md).

---

## 4. Migrations

### 4.1 Mechanism

Migrations are plain `.sql` files in `packages/data/migrations/`, applied in
**filename order** by a minimal, dependency-free runner
(`packages/data/src/migrate.ts`):

- Each file runs in **its own transaction** on the owner role.
- Applied files are recorded in `_schema_migrations` with a **SHA-256
  checksum**. Re-running is a no-op; a file modified after being applied is
  **refused** (checksum mismatch) so history cannot drift silently.
- A fixed **advisory lock** serialises concurrent runners (e.g. several app
  instances booting at once) so they cannot race on `CREATE TABLE`.

### 4.2 Sequencing preflight

`verifyMigrationManifest()` (exported from `@offensor/data`) is a
database-free preflight that proves the migration directory is a **gapless,
strictly increasing** sequence (`0001, 0002, …`) with unique numbers, and
reports the exact SHA-256 set a deploy will apply. It is unit-tested against
the real migration set (`packages/data/test/migration-manifest.test.ts`) and
against malformed fixtures (gap, duplicate, missing sequence number).

The current shipped sequence is **0001 … 0020** (20 migrations), verified
gapless by that test.

### 4.3 Deploy ordering

1. Build all packages (`pnpm -r build`).
2. Run `verifyMigrationManifest()` preflight — abort if not gapless.
3. Apply migrations with the owner role (`runMigrations`) **before** rolling
   the new application version. All migrations to date are **additive**
   (new tables/columns/policies), so the previous application version keeps
   working against the migrated schema during a rolling deploy.
4. Roll the application instances.
5. Confirm `GET /health/ready` returns 200 on each instance before adding it
   back to the load balancer.

---

## 5. Rollback posture (honest)

**Migrations are forward-only.** This repository does **not** ship
down-migrations, and this document does not claim reversible schema changes.
The rollback strategy is therefore, in order of preference:

1. **Roll back the application** to the previous version. Because every
   migration to date is additive, the previous application version runs
   against the newer schema. This is the fast, safe path for the vast
   majority of deploys and requires no database change.
2. **Restore from backup** for a genuinely destructive schema change (none
   exist to date). The backup/restore procedure is implemented and its
   completeness is **evidenced** by a real dump→restore→row-count-parity run
   — see [`docs/evidence/DR_RESTORE_EVIDENCE.md`](./evidence/DR_RESTORE_EVIDENCE.md).

> We prefer additive migrations plus application rollback precisely so that
> option 2 (which incurs data-loss-window risk) is reserved for exceptional
> cases. If a future migration is destructive, it must ship with an explicit,
> tested recovery plan before it is merged.

---

## 6. Health, readiness & metrics

| Endpoint | Auth | Behaviour |
|---|---|---|
| `GET /health` | none | Liveness — 200 with a timestamp. Does not touch the DB. |
| `GET /health/ready` | none | Readiness — exercises the real database the app role uses. 200 when ready, **503** when a required dependency is down, so a load balancer can drain a node that cannot serve. No sensitive detail returned. |
| `GET /metrics` | ops token | Prometheus text (or JSON with `?format=json`). Gated by `OFFENSOR_METRICS_TOKEN`; **404 when no token is set**, so metrics are never exposed anonymously by default. |

Use `/health` for liveness probes and `/health/ready` for readiness/drain
decisions.

---

## 7. Front-end deployment

The three front-ends build to static assets:

```bash
pnpm --filter @offensor/console build     # apps/console/dist
pnpm --filter @offensor/website build     # apps/website/dist (prerendered)
pnpm --filter @offensor/proof-web build   # apps/proof-web/dist
```

Serve each `dist/` from a static host/CDN and point its API base at the
gateway. The console proxies `/api` → gateway in development (`vite preview`).

---

## 8. What is NOT done

- **Not deployed to production.** No infrastructure in this repository is
  currently serving `offensor.com`.
- **No production SLOs committed.** The performance figures in
  [`docs/evidence/PERFORMANCE_BASELINE.md`](./evidence/PERFORMANCE_BASELINE.md)
  are a relative baseline measured in a developer/CI container, not production
  SLOs.
- **No automated down-migrations** (see §5).
- **Two owner-only cut-over actions outstanding** (see
  [`DEPLOYMENT_BLOCKERS.md`](./DEPLOYMENT_BLOCKERS.md)).
