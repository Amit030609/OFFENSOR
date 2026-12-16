/**
 * @offensor/proof — the Offensor Proof backend domain.
 *
 * The evidence backbone made operational: ingest findings from any Offensor
 * product as signed `offensor.evidence/v1` records, store them with full version
 * history under per-tenant Row-Level Security, manage and rotate signing keys
 * (private keys envelope-encrypted at rest, never exposed), verify integrity and
 * key trust, map evidence to control frameworks, compute the transparent
 * Offensor Score, track freshness and retests, and export independently-
 * verifiable evidence packages.
 *
 * Security posture:
 *  - Tenant isolation is enforced by Postgres RLS, not application WHERE clauses.
 *  - Private signing keys live only in `signing_key_secrets`, AES-256-GCM-wrapped
 *    under a master key held outside the database, readable only by the control
 *    plane and never serialised to any caller or browser.
 *  - Every mutating operation writes an immutable audit entry and a domain event.
 */

export * from "./ids.js";
export * from "./kms.js";
export * from "./control-plane.js";
export * from "./keys.js";
export * from "./repository.js";
export * from "./ingest.js";
export * from "./verify.js";
export * from "./retest.js";
export * from "./score.js";
export * from "./frameworks.js";
export * from "./freshness.js";
export * from "./export.js";
export * from "./package-verify.js";
