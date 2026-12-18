/**
 * @offensor/governance — enforceable data lifecycle controls.
 *
 * A data inventory that is cross-checked against the live schema, per-tenant
 * retention policies that a job actually applies, and verified tenant erasure
 * that proves zero residual before it commits. Governance that is executed and
 * evidenced, not merely configured.
 */

export * from "./ids.js";
export * from "./inventory.js";
export * from "./retention.js";
export * from "./erasure.js";
