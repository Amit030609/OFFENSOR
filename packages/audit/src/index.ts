/**
 * @offensor/audit — append-only audit log, in-process event bus, and a
 * transactional domain-event outbox. Shared by every product so that actions,
 * authorization decisions and domain events are recorded consistently.
 */

export * from "./audit-log.js";
export * from "./events.js";
