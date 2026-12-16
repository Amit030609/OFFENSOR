/**
 * @offensor/compliance
 *
 * Offensor Compliance Hub: the GRC layer over Proof evidence. Organisations
 * adopt frameworks, assign control owners, and track evidence-backed coverage,
 * gap analysis and immutable compliance assessments.
 *
 * Honesty (ADR): a control "satisfied" by evidence is an interpretation aid, not
 * an assertion of certification or regulatory compliance. The framework
 * catalogue is a representative, non-exhaustive seed.
 */
export { FrameworkAdoptionId, ControlAssignmentId, ComplianceAssessmentId } from "./ids.js";
export { adoptFramework, archiveAdoption, listAdoptions, type FrameworkAdoption } from "./adoptions.js";
export { assignControlOwner, listAssignments, type ControlAssignment, type AssignInput } from "./assignments.js";
export {
  computeComplianceStatus,
  frameworkStatusFrom,
  type ComplianceStatus,
  type FrameworkStatus,
  type ControlStatus,
  type ControlState,
} from "./status.js";
export {
  captureAssessment,
  listAssessments,
  getAssessment,
  type ComplianceAssessment,
} from "./assessments.js";
