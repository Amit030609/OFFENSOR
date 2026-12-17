/**
 * @offensor/command — the Unified Command Centre aggregation layer.
 *
 * A read-only composition over every Offensor product: an organisation-wide
 * posture (each panel from the owning product's own read model), a consolidated
 * findings list, transparent risk prioritisation and cross-product search. It
 * writes nothing, invents nothing and duplicates no product's business logic.
 */
export * from "./types.js";
export { orgPosture } from "./posture.js";
export { consolidatedFindings } from "./findings.js";
export { riskPrioritisation } from "./risk.js";
export { crossProductSearch } from "./search.js";
export {
  syncNotifications, listNotifications, markNotificationRead, markAllNotificationsRead,
  type ListNotificationsOptions,
} from "./notifications.js";
export {
  createRemediation, updateRemediationStatus, listRemediation, remediationDetail,
  type CreateRemediationInput, type UpdateRemediationInput, type RemediationFilter,
} from "./remediation.js";
export {
  NotificationId, RemediationId, RemediationEventId,
} from "./ids.js";
