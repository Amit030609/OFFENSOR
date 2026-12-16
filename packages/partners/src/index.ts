/**
 * @offensor/partners — partner portfolio + customer-controlled delegation.
 *
 * Access model: a partner sees PORTFOLIO-level, consent-scoped information about
 * EXPLICITLY linked customers, and gains access to customer tenant DATA only
 * through granular, revocable, expiring delegations the customer grants. Tenant
 * isolation and FORCE RLS are preserved — every cross-tenant read runs AS the
 * customer tenant, behind the authorization gate, and is audited. There is no
 * shared partner super-tenant and no RLS bypass.
 */
export * from "./ids.js";
export * from "./links.js";
export * from "./delegations.js";
export * from "./authz.js";
export * from "./portfolio.js";
export * from "./benchmark.js";
export * from "./history.js";
