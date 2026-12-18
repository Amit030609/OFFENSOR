# GOV-04 — Data Retention & Disposal Policy

> See [README.md](./README.md) for the status legend and no-certification note.

## Purpose

Ensure tenant data is retained only as long as needed and is disposed of
securely and verifiably.

## Policy & Controls

| Control | Status | Evidence |
|---|---|---|
| Per-tenant, per-category retention policies (days) | Implemented | `retention_policies` table (migration `0019_governance.sql`, RLS `ENABLE`+`FORCE`); `packages/governance/src/retention.ts` (`setRetentionPolicy`) |
| Retention is **enforced** — aged rows are actually deleted, not just flagged | Implemented | `enforceRetention()` deletes eligible rows and records counts; `packages/governance/test/governance.test.ts` |
| Append-only records are excluded from retention deletion (integrity) | Implemented | Append-only categories excluded in `enforceRetention`; GOV-10 |
| Every enforcement action is audited | Implemented | `governance.retention.enforced` audit events |
| Verified secure tenant erasure (right-to-erasure) with residual check | Implemented | `eraseTenant()` cascades then re-counts all erasable tables and rolls back on any residual; `erasure_log` ledger; completeness test asserts zero residual |
| Dry-run before destructive enforcement | Implemented | `enforceRetention({ dryRun: true })` |

## Responsibilities

Operators set retention periods per tenant/category; engineering maintains the
enforcement engine and its tests.

## Gaps & not-yet-done

- Scheduling of periodic `enforceRetention` runs is an operator/deployment
  concern (see `docs/DEPLOYMENT.md`); the engine is invoked on demand today.
