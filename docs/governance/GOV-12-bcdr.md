# GOV-12 — Business Continuity & Disaster Recovery Policy

> See [README.md](./README.md) for the status legend and no-certification note.

## Purpose

Keep the service available through failures and restore it within defined
objectives after a disaster.

## Policy & Controls

| Control | Status | Evidence |
|---|---|---|
| Documented reliability & DR strategy | Implemented | `docs/RELIABILITY_DR.md` |
| Stateless, horizontally scalable API | Implemented | Gateway holds no per-instance state (`docs/RELIABILITY_DR.md` §3) |
| Readiness-gated draining of unhealthy nodes | Implemented | `GET /health/ready` (GOV-10) |
| Backup/restore procedure, **verified by drill** | Implemented | `scripts/dr-verify.sh`; `docs/evidence/DR_RESTORE_EVIDENCE.md` (per-table row-count parity) |
| RPO/RTO targets, clearly **proposed vs evidenced** | Partially implemented | `docs/RELIABILITY_DR.md` §2 — restore duration evidenced on demo dataset; production RPO/RTO not yet measured |
| High-availability database (standby/replica) | Planned | Requires managed Postgres HA — operator provisioning |
| Point-in-time recovery (WAL archiving) | Planned | Not yet set up; depends on production infrastructure |

## Responsibilities

Engineering maintains the DR tooling and evidence; the owner provisions
production HA/PITR infrastructure.

## Gaps & not-yet-done

- Production RPO/RTO are unmeasured because there is no production deployment.
- HA and PITR are Planned and depend on owner-only infrastructure
  (`docs/DEPLOYMENT_BLOCKERS.md`).
