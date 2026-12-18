# Offensor Data Governance (M8.6-C)

Enforceable data-lifecycle controls for the Offensor platform: an **authoritative
data inventory** that is reconciled against the live database schema, **per-tenant
retention policies that are actually applied** to real tables, and **verified
tenant erasure** that proves zero residual before it commits. Built on
`@offensor/governance` (depends on `platform-core`, `data`, `audit`).

> Design stance: a retention *setting* is not data governance. A policy that no
> job applies changes nothing. The controls here execute, and each one produces
> evidence — an audit entry, a per-table row count, a durable erasure ledger.

## 1. The data inventory (the data map)

`@offensor/governance/inventory` is the single source of truth for what tenant
data the platform holds. Each category records:

| Attribute | Meaning |
|---|---|
| `table` | the physical table |
| `classification` | `public` / `internal` / `confidential` / `restricted` |
| `pii` | holds personal data (names, emails, identifiers) |
| `appendOnly` | immutable — protected by the `deny_mutation()` trigger |
| `retention` | the timestamp column retention ages rows on, when eligible |
| `product` | the owning product |

**It cannot drift.** A test (`governance.test.ts` → "completeness against the
live schema") queries `information_schema.columns` for every table carrying an
`org_id`, and asserts the registry covers **exactly** those tables (minus the
erasure ledger). A second test asserts the registry's `appendOnly` flags match
the tables that actually carry the `deny_mutation` trigger in the database. If an
engineer adds a tenant table and forgets to classify it, CI fails.

Exposed read-only at `GET /governance/inventory` (needs `governance:read`), which
drives the console **Governance → Data inventory** screen.

## 2. Retention — configured *and* enforced

### Configuration
`GET/PUT /governance/retention` (`governance:read` to view, `governance:manage`
to set) manage per-tenant policies in `retention_policies`. The table is
RLS-protected (`ENABLE` + `FORCE`), so a tenant can only ever read or write its
own policies — enforced by Postgres, not application code. Only
**retention-eligible** categories are accepted: a category that is append-only,
or that has no age column, is rejected with a validation error. Setting a policy
writes an audit entry (`governance.retention.policy.set`).

Retention-eligible categories (non-append-only, with an age column):

| Category | Ages on | Classification |
|---|---|---|
| `domain_events` | `occurred_at` | internal |
| `command_notifications` | `created_at` | internal |
| `sessions` | `expires_at` | restricted |
| `darkwatch_intel` | `detected_at` | restricted |
| `integration_jobs` | `created_at` | internal |

### Enforcement
`POST /governance/retention/enforce` (`governance:manage`; `?dryRun=true` to
preview) applies every enabled policy. Enforcement runs on the **owner** database
role inside a transaction that sets `app.current_org`, so `FORCE` RLS still
confines every delete to the one tenant. Table and column names come **only** from
the trusted inventory, never from request input, so the dynamic SQL is safe.
Append-only categories are structurally excluded. A real run that removes rows
writes an audit entry (`governance.retention.enforced`) and increments the
`governance_retention_runs_total` metric. A dry run deletes nothing and returns
the counts that *would* be removed.

## 3. Verified tenant erasure

For offboarding and right-to-erasure requests, `POST /governance/erasure`
removes a tenant's entire data footprint. It is **owner-only** (`governance:erase`
is held only by the owner role via `*:*`) and requires an explicit
`confirmOrgId` that must equal the caller's own organisation — so an erasure can
only ever target the authenticated tenant, never another.

### The immutability ↔ erasure tension, resolved honestly
The platform's append-only tables (`audit_log`, `*_events`, snapshots, …) are
protected by `deny_mutation()`, which blocks `UPDATE`/`DELETE` for **every** role,
owner included. That is what makes the audit trail tamper-evident under normal
operation. A deliberate erasure must still be able to remove that data.

We reconcile this with a **transaction-scoped escape hatch**: `deny_mutation()`
permits a mutation only when `app.erasure_mode = 'on'` is set for the current
transaction (via `SET LOCAL`, which resets automatically at `COMMIT`/`ROLLBACK`).
Normal application code never sets it, and the application role additionally lacks
`DELETE` grants on these tables — so erasure requires **both** the owner role
**and** the flag. (migration `0019_governance.sql`.)

### How it runs (atomic + verified)
In one owner-role transaction, `eraseTenant`:
1. sets `app.erasure_mode = 'on'` and `app.current_org`;
2. deletes the tenant root — every tenant table hangs off `organizations` by
   `ON DELETE CASCADE`, so the cascade removes all of it, append-only tables
   included;
3. **re-counts every tenant table in the inventory.** If a single row survives
   anywhere, it throws `ErasureIncompleteError`, which rolls the whole
   transaction back — a partial erasure is never committed;
4. on a clean verification, writes a row to `erasure_log`.

`erasure_log` deliberately has **no foreign key** to `organizations`, so it
**survives** the cascade. It is owner-only (the application role has no grant) and
carries no erased tenant data — only the fact of the erasure, the actor, the
reason and the row count. There is always proof an erasure happened without
retaining what was erased. Read your own org's ledger at
`GET /governance/erasure/log`.

## 4. RBAC summary

| Capability | Permission | Roles |
|---|---|---|
| View inventory, policies, erasure plan & ledger | `governance:read` | owner, admin, operator, analyst, viewer |
| Configure & enforce retention | `governance:manage` | owner, admin |
| Erase a tenant | `governance:erase` | **owner only** |

Every route is tenant-scoped; a caller can only read, configure or erase their own
organisation.

## 5. Honest limitations

- **Scope of erasure.** Erasure and retention act on **live primary storage**
  only. They do **not** reach database backups, point-in-time-recovery snapshots,
  write-ahead-log archives, or any data already exported off-platform. Residual
  copies in backups age out on the backup retention window (see the operational
  backup/DR documentation). We do **not** claim "complete deletion everywhere"; we
  claim verified deletion from the live database plus a documented backup
  expiry.
- **No certification claimed.** These are implemented controls that *support* GDPR
  Art. 17 / CCPA deletion workflows and common retention obligations. Offensor
  holds no ISO 27001 or SOC 2 certification, and nothing here asserts one.
- **Operator-triggered.** Enforcement and erasure are invoked deliberately
  (console action or API call). There is no always-on scheduler in this
  milestone; scheduling is a deployment concern and is noted in the backlog.

## 6. Evidence

- Domain + schema tests: `packages/governance/test/governance.test.ts` (18 tests),
  including the live-schema completeness cross-check and a full
  erase-then-verify-zero-residual proof.
- API tests: `services/api/test/governance-api.test.ts` (8 tests) — RBAC
  boundaries, retention preview vs. enforce, the erasure confirmation guard,
  tenant isolation, and the surviving ledger.
- Migration: `packages/data/migrations/0019_governance.sql`.
