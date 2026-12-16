/**
 * Arena-specific identifier types, built on the shared ULID id factory.
 */
import { idType } from "@offensor/platform-core";

/** A validation campaign (a named programme grouping assessment runs). */
export const CampaignId = idType<"CampaignId">("cmp");
export type CampaignId = ReturnType<typeof CampaignId.generate>;

/** A campaign ↔ run membership link. */
export const CampaignRunId = idType<"CampaignRunId">("cpr");
export type CampaignRunId = ReturnType<typeof CampaignRunId.generate>;

/** A point-in-time posture snapshot. */
export const SnapshotId = idType<"SnapshotId">("snp");
export type SnapshotId = ReturnType<typeof SnapshotId.generate>;
