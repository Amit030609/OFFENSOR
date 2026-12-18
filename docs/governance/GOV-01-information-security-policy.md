# GOV-01 — Information Security Policy (Master)

> Status legend and the no-certification disclaimer are defined in
> [README.md](./README.md). This is the umbrella policy; subject policies
> GOV-02…GOV-18 elaborate each area and carry their own control evidence.

## Purpose

Establish the overarching commitment to protecting the confidentiality,
integrity and availability of Offensor platform data — above all the strict
isolation of each customer tenant's data from every other.

## Scope

All Offensor code, data, infrastructure and operational process in this
repository, and everyone who contributes to or operates the platform.

## Guiding principles & anchoring controls

| Principle | Status | Evidence |
|---|---|---|
| **Tenant isolation is the paramount security property** — enforced in the database, not only the application | Implemented | PostgreSQL Row-Level Security `ENABLE`+`FORCE` on every tenant table; `packages/data/test/tenant-isolation.test.ts` proves cross-tenant reads/writes are blocked even under raw SQL and forged `org_id` |
| **Least privilege** — request-path role cannot bypass isolation | Implemented | `offensor_app` / `offensor_owner` are non-superuser, non-`BYPASSRLS`; `docs/DEPLOYMENT.md` §3 |
| **Integrity of security-relevant records** — history cannot be silently rewritten | Implemented | Append-only `BEFORE UPDATE/DELETE` triggers on audit, evidence, remediation history, report runs, etc.; `packages/audit/test/audit-db.test.ts` |
| **Defence in depth** — authorization at RBAC, ABAC and RLS layers | Implemented | `@offensor/iam` (`rbac.ts`, `abac.ts`) + RLS; see GOV-02 |
| **Security built into the SDLC**, not bolted on | Implemented | CI gate (typecheck + build + Postgres/RLS tests) on every PR; see GOV-08 |
| **Honest assurance** — claims are evidenced to the extent stated | Policy commitment | This governance set; `docs/M8.6_READINESS_ASSESSMENT.md` |

## Responsibilities

- **Engineering** owns implementation, tests and the evidence cited here.
- **Repository owner / founder** owns production cut-over actions that require
  privileged access (see `docs/DEPLOYMENT_BLOCKERS.md`).

## Gaps & not-yet-done

- Not running in production; no production operational history.
- Cross-cutting hardening (HTTP security response headers, login brute-force
  throttling) is **Implemented** and tested (`services/api/test/security-hardening.test.ts`).
