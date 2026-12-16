/** Compliance-specific identifier types, built on the shared ULID id factory. */
import { idType } from "@offensor/platform-core";

export const FrameworkAdoptionId = idType<"FrameworkAdoptionId">("fwa");
export type FrameworkAdoptionId = ReturnType<typeof FrameworkAdoptionId.generate>;

export const ControlAssignmentId = idType<"ControlAssignmentId">("cta");
export type ControlAssignmentId = ReturnType<typeof ControlAssignmentId.generate>;

export const ComplianceAssessmentId = idType<"ComplianceAssessmentId">("cca");
export type ComplianceAssessmentId = ReturnType<typeof ComplianceAssessmentId.generate>;
