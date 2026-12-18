# Reliability & Disaster Recovery

Backup strategy, recovery objectives, and an honest separation of what is
**proposed** from what is **evidenced**.

> **Honesty statement.** Offensor is not yet running in production. The recovery
> objectives below are **proposed targets** for a production deployment. The
> only recovery figures *evidenced* so far come from a real backup/restore
> drill run in a developer/CI container on the demonstration dataset
> ([`docs/evidence/DR_RESTORE_EVIDENCE.md`](./evidence/DR_RESTORE_EVIDENCE.md)).
> No production RPO/RTO has been measured, because there is no production
> deployment to measure.

---

## 1. Backup strategy

| Aspect | Design |
|---|---|
| Backup type | PostgreSQL logical dump (`pg_dump -Fc`) for portability; continuous WAL archiving + base backups (PITR) recommended for production |
| Backup identity | A privileged role (`BYPASSRLS` / superuser) **off the request path** — the tenant-facing `offensor_owner`/`offensor_app` roles are under FORCE RLS and intentionally cannot export across tenants |
| Verification | Automated restore-and-compare: `scripts/dr-verify.sh` restores into a throwaway database and asserts **per-table row-count parity** against the source |
| Encryption | Backups must be encrypted at rest and in transit (operator responsibility; depends on the chosen managed Postgres / object store) |

### Evidenced today

A real dump→restore→parity drill has been run. Its measured result is recorded
in [`docs/evidence/DR_RESTORE_EVIDENCE.md`](./evidence/DR_RESTORE_EVIDENCE.md)
and shows **every public table restored to an identical row count**. The timing
figures there are for the demonstration dataset in a container and do **not**
predict production restore time.

---

## 2. Recovery objectives — proposed vs evidenced

| Objective | Proposed target (production) | Evidenced today |
|---|---|---|
| **RPO** (max acceptable data loss) | ≤ 5 min, via continuous WAL archiving (PITR) | **Not evidenced** — logical dumps alone give an RPO equal to the backup interval; PITR is not yet set up |
| **RTO** (max acceptable downtime) | ≤ 60 min for full restore + cut-over | **Partially evidenced** — a full logical restore of the demo dataset completes in well under a second in-container (see evidence file); production RTO at scale is unmeasured |
| **Backup success verification** | Automated restore-and-compare on every backup | **Implemented & evidenced** — `scripts/dr-verify.sh` proves row-count parity |
| **Backup frequency** | Continuous WAL + daily base backup | Not applicable (no production cluster) |

> The gap between *proposed* and *evidenced* is deliberate and stated. Closing
> it requires a production Postgres with WAL archiving, which depends on the
> owner-only infrastructure provisioning tracked in
> [`DEPLOYMENT_BLOCKERS.md`](./DEPLOYMENT_BLOCKERS.md).

---

## 3. Availability design

- **Stateless API.** The gateway holds no per-instance state, so it scales
  horizontally and any instance can be drained and replaced.
- **Readiness-gated draining.** `GET /health/ready` exercises the real database
  and returns 503 when a dependency is down, so a load balancer removes a node
  that cannot actually serve (see [Deployment §6](./DEPLOYMENT.md#6-health-readiness--metrics)).
- **Append-only integrity.** Audit, evidence, remediation history, report runs
  and other ledgers are append-only at the database layer (BEFORE
  UPDATE/DELETE triggers), so a partial failure cannot silently rewrite
  history.
- **Single-primary database.** High availability requires a managed Postgres
  with a standby/replica; this is an operator provisioning decision, not
  something this repository configures.

---

## 4. Failure scenarios & response

| Scenario | Response |
|---|---|
| Single API instance fails | Readiness probe drains it; survivors serve; replace instance |
| Bad application deploy | Roll back the application version (migrations are additive — [Deployment §5](./DEPLOYMENT.md#5-rollback-posture-honest)) |
| Database corruption / destructive change | Restore from backup; verify with `scripts/dr-verify.sh` parity check |
| Database primary loss | Promote standby (production HA design); then reattach app instances once `/health/ready` passes |
| Lost signing key | Sessions/signatures issued under it can no longer be verified; rotate per the key-management policy and re-issue |

---

## 5. How to run the DR drill

```bash
node scripts/demo-seed.mjs     # ensure the source database has data
bash scripts/dr-verify.sh      # back up, restore to a scratch DB, compare row counts, clean up
```

The script writes fresh measured evidence to
`docs/evidence/DR_RESTORE_EVIDENCE.md` and exits non-zero if any table fails
row-count parity.
