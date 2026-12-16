# Offensor — Security Model

_Last updated: 2026-12-16._

Offensor is a cybersecurity product; its own security is a first-class
requirement. This document states what is **implemented and tested today** and
what is **pending**, honestly.

## Identity & access

- **Authentication** — scrypt password hashing (Node built-in, tuned cost);
  opaque session tokens signed with an HMAC key. In dev the key is ephemeral; in
  production set `OFFENSOR_SESSION_SIGNING_KEY` (pending wiring in deploy).
- **Sessions** — server-side records; revocable (logout). Suspension/revocation
  flows exist at the session layer; account-suspension UX is M8.
- **RBAC** — roles `owner/admin/operator/analyst/viewer` → `resource:action`
  with wildcards. Resources today: org, workspace, member, asset, assessment
  (Engine), arena, forecast, evidence, finding, audit.
- **ABAC** — deny-overrides policy engine with a clearance ladder
  (owner/admin→restricted, operator→confidential, analyst→internal,
  viewer→public); deny-above-clearance on classified resources.
- **Single decision point** — `authorize(subject, action, resource)` throws
  `PermissionDeniedError`; RBAC **and** ABAC must both allow. Enforced on every
  API route and covered by tests, including cross-tenant denial.

## Tenant isolation

- Postgres **RLS** is the boundary. Tenant data tables are `ENABLE + FORCE`;
  `app_current_org()` NULL ⇒ default-deny. The app role is non-superuser,
  non-BYPASSRLS. Isolation is tested per product (org A cannot see org B).
- Control-plane tables are `ENABLE` only and touched exclusively via `withAdmin`
  / control-plane helpers, for provisioning and **anonymised** aggregates
  (Arena benchmarking returns no tenant identities).

## Cryptography & evidence integrity

- **Evidence** — `offensor.evidence/v1`: artefacts are hashed (SHA-256), bound by
  a Merkle root, and the record is **Ed25519-signed**. Verification checks
  signature, Merkle consistency and key trust **separately** and reports each.
- **Signing keys** — generated server-side; private keys stored only in
  `signing_key_secrets`, **AES-256-GCM envelope-encrypted** under a master key
  (`OFFENSOR_KMS_MASTER_KEY`) held outside the database. Private keys are never
  serialised to any caller or browser. Rotation retires (keeps for verification)
  and activates a new key; revocation flips trust without destroying history.

## Offensive-capability safety (Engine/Arena)

Non-negotiable. The Engine **safety kernel** enforces, at run creation and before
and between every step:
1. an **active, time-boxed authorisation scope**;
2. the current time within the scope window;
3. the run's **domain** and **target** declared in the scope;
4. AI-agent probing only when the scope allows it;
5. an **emergency stop** re-read from the DB each step.

This codebase ships **safe reference modules only** — read-only analysis of
declared metadata, no third-party contact, no exploitation, persistence or
propagation. Capabilities requiring live exploitation are **registered but
gated** (recorded as a `gated` step, never executed). Every scope decision and
run transition is audited.

## Audit & events

Append-only `audit_log` (deny-mutation trigger) with actor, action, resource,
outcome, metadata; a domain event bus for cross-product reactions. Immutable
histories: audit, retests, Arena snapshots, Forecast records.

## Threat model (summary)

| Threat | Control |
| --- | --- |
| Cross-tenant data access | FORCE RLS + default-deny + tested isolation |
| Privilege escalation | RBAC ∧ ABAC single decision point; clearance ladder |
| Evidence tampering | Merkle + Ed25519; verification reports integrity separately |
| Key disclosure | envelope encryption; keys never leave server/DB |
| Unauthorised offensive action | scope kernel, gating, emergency stop, audit |
| Repudiation | immutable audit of every mutation |

## Pending (tracked, not yet implemented)

Gateway rate limiting; structured logging/metrics/tracing; dependency &
supply-chain scanning in CI; secrets management in deployment; backup/recovery
procedures; production session signing key wiring. See
`OFFENSOR_DEPLOYMENT_GUIDE.md`.

## Non-claims

Offensor does not claim certifications, regulatory approvals, independent
verification of customer environments, or completed third-party integrations
anywhere unless implemented and evidenced.
