# GOV-13 — Backup Policy

> See [README.md](./README.md) for the status legend and no-certification note.

## Purpose

Ensure platform data can be backed up and restored completely and verifiably.

## Policy & Controls

| Control | Status | Evidence |
|---|---|---|
| Logical backup procedure | Implemented | `pg_dump -Fc`; `scripts/dr-verify.sh` |
| Restore **verified** by automated row-count parity | Implemented | `scripts/dr-verify.sh` restores to a scratch DB and compares every public table; `docs/evidence/DR_RESTORE_EVIDENCE.md` |
| Backups run as a privileged identity **off the request path** (tenant roles cannot export across tenants) | Implemented | FORCE RLS on tenant roles; superuser/`BYPASSRLS` backup identity (`docs/DEPLOYMENT.md` §3, evidence file) |
| Backup encryption at rest/in transit | Policy commitment | Depends on chosen managed Postgres/object store (operator) |
| Backup schedule & retention | Planned | Continuous WAL + daily base backup proposed (`docs/RELIABILITY_DR.md`); not scheduled without production infra |

## Responsibilities

Engineering owns the backup/verify tooling; operators configure schedule,
encryption and off-site storage in production.

## Gaps & not-yet-done

- Automated scheduling, encryption and off-site replication are operator
  configuration pending production infrastructure.
