/**
 * @offensor/elite
 *
 * Offensor Elite: the expert-led professional-services layer. An engagement is a
 * client-facing unit of work that references the authorised testing (Engine
 * scopes/runs) and the signed evidence (Proof) it produces, with a lifecycle,
 * milestones and deliverables.
 *
 * Honesty: Elite references scopes and evidence — it never forks their
 * management, and an engagement's rolled-up findings are derived from live
 * Engine runs, not invented.
 */
export { EngagementId, MilestoneId, DeliverableId } from "./ids.js";
export {
  createEngagement,
  listEngagements,
  getEngagement,
  updateEngagement,
  advanceEngagement,
  type Engagement,
  type EngagementType,
  type EngagementStatus,
  type CreateEngagementInput,
  type UpdateEngagementInput,
} from "./engagements.js";
export {
  addMilestone,
  setMilestoneStatus,
  listMilestones,
  type Milestone,
  type MilestoneStatus,
  type AddMilestoneInput,
} from "./milestones.js";
export {
  addDeliverable,
  setDeliverableStatus,
  listDeliverables,
  type Deliverable,
  type DeliverableKind,
  type DeliverableStatus,
  type AddDeliverableInput,
} from "./deliverables.js";
export { engagementOverview, type EngagementOverview } from "./overview.js";
