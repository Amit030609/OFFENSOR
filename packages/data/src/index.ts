/**
 * @offensor/data — multi-tenant data core.
 *
 * Postgres connection pools (owner + RLS-constrained app role), a SQL migration
 * runner, the withTenant()/withAdmin() transaction helpers that enforce tenant
 * isolation via the `app.current_org` GUC and Row-Level Security, and the core
 * organisation/workspace repositories.
 */

export * from "./config.js";
export * from "./pool.js";
export * from "./migrate.js";
export * from "./tenant-db.js";
export * from "./repositories/organizations.js";
export * from "./repositories/workspaces.js";
