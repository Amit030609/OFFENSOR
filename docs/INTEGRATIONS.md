# Offensor Integration Framework (M8.3)

One governed way to connect Offensor to the rest of an organisation's security
stack — SIEMs, ticketing, cloud-security, scanners, identity and messaging tools.
Every connector shares one adapter contract, one permission model, one audit
trail and one isolated execution boundary. Package: `@offensor/integrations`.

## What ships

| Capability | Where | Status |
|---|---|---|
| Connector **registry** (catalogue) | `connectors/registry.ts` | 16 real connectors + 1 simulated demo |
| Connector **adapter SDK** | `connectors/sdk.ts` | one contract: `descriptor / health / ingest / dispatch` |
| Integration **gateway** (isolated boundary) | `gateway.ts` | operational-gate, hard timeout, error containment, captured logs |
| Job **orchestrator** | `orchestrator.ts` | ingest + dispatch jobs, append-only event log, atomic persistence |
| Results **normalisation** + findings **de-duplication** | `normalise.ts` | stable fingerprint, re-ingest collapses onto one row |
| Per-tenant **connection** lifecycle | `connections.ts` | connect / provision / disconnect / health |
| **Marketplace** read model | `overview.ts` | grouped catalogue + totals + findings summary |
| API routes `/integrations/*` | `services/api/src/app.ts` | RBAC-gated (`integrations:*`) |
| Console UI | `apps/console/.../integrations/` | Marketplace, Ingested findings, Activity |

## The honest operational boundary

A connector is **not operational** until it is genuinely connected for the tenant
**and** (for a real connector) credentials have been provisioned out-of-band:

- Connecting a real connector records it as **`awaiting_credentials`** — it never
  becomes operational on connect alone.
- An operator records provisioned credentials with an **opaque `credential_ref`**
  (a secret-manager handle). **No secret material is ever stored in Offensor**,
  and secrets never enter the audit log.
- The **gateway refuses to run a non-operational connector**: the orchestrator
  records a `skipped` job with a clear reason rather than inventing data.
- The **simulated demo connector** is the only source operational without
  credentials. Everything it produces is flagged `simulated`, carried through the
  store and labelled in the UI, and is never counted as real exposure.

Real connectors ship with the standard adapter, which declares their capabilities
and reports health honestly but contains **no live transport** — Offensor does not
ship fabricated calls to a tool it has not been credentialed against. If a
credentialed real connector is run before a real transport exists, it **fails
honestly** rather than returning invented findings.

## Isolation & safety invariants (enforced in code, covered by tests)

- Adapters receive a sandboxed `ConnectorRuntime` — a connection **status** and a
  captured logger — never a secret, never a database handle, never the tenant id.
- The gateway applies a **hard timeout** and turns a thrown error or a hang into a
  structured failure with captured logs, so a misbehaving adapter cannot crash a
  job or escape its boundary.
- Every table is tenant-scoped with `ENABLE` + `FORCE` RLS (migration
  `0017_integrations.sql`). Findings and jobs never cross organisations.
- The job **event log is append-only** (`deny_mutation`) — the execution trail is
  an accountability record.

## Data model (migration 0017)

- `integration_connections` — per-tenant connector state (`status`,
  `credential_ref` handle only, `last_job_at`).
- `integration_jobs` — one ingest/dispatch run (`status`, `simulated`, `stats`,
  `error`).
- `integration_job_events` — append-only structured execution log.
- `integration_findings` — normalised findings, de-duplicated by
  `UNIQUE (org_id, fingerprint)`; re-observation bumps `seen_count` /
  `last_seen_at`.

## Connector catalogue

- **SIEM & log analytics** — Splunk ES, Microsoft Sentinel, Elastic Security
- **Ticketing & workflow** — Jira, ServiceNow, Linear
- **Cloud security posture** — AWS Security Hub, Google SCC, Microsoft Defender for Cloud
- **Vulnerability scanners** — Tenable, Qualys VMDR
- **Identity & access** — Okta, Microsoft Entra ID
- **Messaging & alerting** — Slack, Microsoft Teams, PagerDuty
- **Demonstration** — Simulated demo connector

These are **candidates for integration**, not live connections or endorsements.
Each real connector is `not_connected` until an operator connects and provisions
it for the organisation.

## Permissions

`integrations:read` (all roles) · `integrations:run` (ingest/dispatch — operator+)
· `integrations:*` including connect/provision/disconnect (admin/owner). Connecting
and provisioning are treated as high-impact governance actions (`manage`).

## Tests

`packages/integrations/test/integrations.test.ts` (26 tests) covers the catalogue,
the operational boundary, gateway isolation (refusal / throw-containment /
timeout), ingest + normalisation + de-duplication, skip-vs-fail semantics,
dispatch, tenant isolation, the marketplace overview and fingerprint stability.
