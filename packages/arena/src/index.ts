/**
 * @offensor/arena
 *
 * Offensor Arena: continuous validation and benchmarking over signed evidence.
 * Campaigns group Engine assessment runs into named programmes; snapshots
 * capture immutable point-in-time posture (the Offensor Score and finding
 * profile); trends describe movement over time; and benchmarks place a tenant
 * against the anonymised, aggregate posture of its peers on the platform.
 *
 * Arena invents nothing: every number is a projection of evidence that Proof
 * already holds, and peer comparisons are honest about cohort size and source.
 */

export { gradeForScore, gradeLabel, GRADE_BANDS, type Grade, type GradeBand } from "./grade.js";
export { CampaignId, CampaignRunId, SnapshotId } from "./ids.js";
export {
  createCampaign,
  addRun,
  closeCampaign,
  getCampaign,
  listCampaigns,
  listCampaignRuns,
  type Campaign,
  type CampaignStatus,
  type CampaignRun,
  type CreateCampaignInput,
} from "./campaigns.js";
export {
  captureSnapshot,
  listSnapshots,
  latestSnapshot,
  postureTrend,
  type Snapshot,
  type Trend,
  type TrendDirection,
} from "./snapshots.js";
export { computeBenchmark, MIN_COHORT, type Benchmark } from "./benchmark.js";
