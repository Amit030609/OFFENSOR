# GOV-02 — Access Control Policy

> See [README.md](./README.md) for the status legend and no-certification note.

## Purpose

Ensure that access to data and functions is granted only to authenticated
principals with an explicit, least-privilege entitlement, and never across
tenant boundaries.

## Policy & Controls

| Control | Status | Evidence |
|---|---|---|
| Role-based access control (owner/admin/operator/analyst/viewer) with a permission map and wildcard support | Implemented | `packages/iam/src/rbac.ts` (`ROLE_PERMISSIONS`, `can`, `permissionsFor`) |
| Attribute-based access control with **deny-overrides** and **default-deny** | Implemented | `packages/iam/src/abac.ts` (`authorize`, `BASELINE_POLICIES`) |
| Cross-tenant access denied by ABAC regardless of role | Implemented | `deny-cross-tenant` baseline policy (`resource.orgId !== subject.orgId → deny`) |
| Classification-vs-clearance enforcement | Implemented | `deny-above-clearance` baseline policy |
| Database-level tenant scoping independent of application code | Implemented | RLS `app.current_org` GUC set transaction-locally in `withTenant`; `packages/data` |
| Authenticated session integrity (signed sessions) | Implemented | Session signing in `services/api` (`keysFromPrivatePem`); key never shipped to browser (GOV-15) |
| Per-endpoint authorization checks | Implemented | `requireAuth` + `authorize(...)` resource gates throughout `services/api/src/app.ts` |
| Login brute-force throttling (per remote-IP hash + email; resets on success) | Implemented | `services/api/src/http/rate-limit.ts` + `/auth/login` throttle in `app.ts`; `services/api/test/security-hardening.test.ts` |
| Periodic access review process | Policy commitment | Documented here; tooling to export entitlements exists via audit/reporting |

## Responsibilities

Engineering maintains the permission model and tests; operators assign roles to
users at least privilege.

## Gaps & not-yet-done

- The login throttle is in-memory per-process; a multi-instance deployment should back it with a shared store (noted in `http/rate-limit.ts`).
- Automated periodic access-review reporting is manual today.
