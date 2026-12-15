/**
 * @offensor/api — the platform API gateway.
 *
 * Every authenticated request flows through: bearer token -> server-side
 * session -> org membership role -> ABAC subject -> authorize() (RBAC ∧ ABAC)
 * -> tenant-scoped repository under RLS -> audit log + domain event. Tenant
 * isolation and permissions are therefore enforced at the backend, not the UI.
 */

export * from "./context.js";
export * from "./http/router.js";
export * from "./http/server.js";
export * from "./app.js";
