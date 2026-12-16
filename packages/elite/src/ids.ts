/** Elite-specific identifier types, built on the shared ULID id factory. */
import { idType } from "@offensor/platform-core";

export const EngagementId = idType<"EngagementId">("eng");
export type EngagementId = ReturnType<typeof EngagementId.generate>;

export const MilestoneId = idType<"MilestoneId">("emi");
export type MilestoneId = ReturnType<typeof MilestoneId.generate>;

export const DeliverableId = idType<"DeliverableId">("edl");
export type DeliverableId = ReturnType<typeof DeliverableId.generate>;
