/**
 * Sovereignty posture — an HONEST readiness view derived from the tenant's
 * residency profile, data-processing records and subprocessor registry.
 *
 * It distinguishes what is DECLARED/ATTESTED by the customer from what is
 * technically ENFORCED by the platform. In this environment, region pinning and
 * deployment topology are governed and declared here, not enforced by the
 * running infrastructure — the posture states that plainly and never claims
 * otherwise.
 */
import { type TenantContext } from "@offensor/platform-core";
import { getResidencyProfile, type ResidencyProfile } from "./profile.js";
import { listProcessingRecords, type ProcessingRecord } from "./processing.js";
import { listSubprocessors, type Subprocessor } from "./subprocessors.js";

export type CheckState = "ok" | "attention" | "gap";

export interface PostureCheck {
  key: string;
  label: string;
  state: CheckState;
  detail: string;
}

export interface SovereigntyPosture {
  configured: boolean;
  attested: boolean;
  residencyRegion: string | null;
  deploymentModel: string | null;
  checks: PostureCheck[];
  readyChecks: number;
  totalChecks: number;
  /** HONEST enforcement statement — never claims technical enforcement here. */
  enforcement: string;
  counts: { processingRecords: number; piiRecords: number; subprocessors: number; outOfRegionSubprocessors: number };
}

function stateRank(s: CheckState): number {
  return s === "ok" ? 1 : 0;
}

export function buildPosture(
  profile: ResidencyProfile | null,
  records: ProcessingRecord[],
  subs: Subprocessor[],
): SovereigntyPosture {
  const region = profile?.residencyRegion ?? null;
  const activeSubs = subs.filter((s) => s.status === "active");
  const outOfRegion = region
    ? activeSubs.filter((s) => s.region && s.region !== region)
    : [];
  const piiRecords = records.filter((r) => r.containsPii);

  const checks: PostureCheck[] = [];

  checks.push({
    key: "residency_region",
    label: "Data-residency region declared",
    state: region ? "ok" : "gap",
    detail: region ? `Declared region: ${region}.` : "No residency region declared yet.",
  });

  const model = profile?.deploymentModel ?? null;
  checks.push({
    key: "deployment_model",
    label: "Deployment model selected",
    state: model ? (model === "shared_cloud" ? "attention" : "ok") : "gap",
    detail: model
      ? (model === "shared_cloud"
          ? "Shared cloud — strongest isolation comes from dedicated, self-hosted or air-gapped models."
          : `Model: ${model}.`)
      : "No deployment model selected.",
  });

  const enc = profile?.encryptionPosture ?? null;
  checks.push({
    key: "encryption_posture",
    label: "Encryption posture",
    state: enc ? (enc === "provider_managed" ? "attention" : "ok") : "gap",
    detail: enc
      ? (enc === "provider_managed"
          ? "Provider-managed keys — customer-managed or hold-your-own-key gives stronger key control."
          : `Posture: ${enc}.`)
      : "No encryption posture set.",
  });

  checks.push({
    key: "processing_records",
    label: "Data-processing inventory",
    state: records.length > 0 ? "ok" : "gap",
    detail: records.length > 0
      ? `${records.length} data-processing record(s); ${piiRecords.length} flagged as containing PII.`
      : "No data-processing records captured.",
  });

  checks.push({
    key: "subprocessor_residency",
    label: "Subprocessor residency",
    state: !region
      ? "gap"
      : (outOfRegion.length > 0 ? "attention" : "ok"),
    detail: !region
      ? "Declare a residency region to assess subprocessor residency."
      : (outOfRegion.length > 0
          ? `${outOfRegion.length} active subprocessor(s) process outside ${region}: ${outOfRegion.map((s) => s.name).join(", ")}.`
          : `All ${activeSubs.length} active subprocessor(s) are in-region or unspecified.`),
  });

  checks.push({
    key: "attestation",
    label: "Customer attestation",
    state: profile?.attested ? "ok" : "gap",
    detail: profile?.attested
      ? "The declaration has been attested by the customer."
      : "The declaration has not been attested.",
  });

  const readyChecks = checks.reduce((n, c) => n + stateRank(c.state), 0);

  return {
    configured: !!profile,
    attested: !!profile?.attested,
    residencyRegion: region,
    deploymentModel: model,
    checks,
    readyChecks,
    totalChecks: checks.length,
    enforcement:
      "These controls are DECLARED and ATTESTED by the customer and governed here. " +
      "In this environment they are not technically enforced by the running platform; " +
      "enforcement is delivered through the deployment architecture (see the rendered " +
      "deployment configuration) and the contracted deployment model.",
    counts: {
      processingRecords: records.length,
      piiRecords: piiRecords.length,
      subprocessors: activeSubs.length,
      outOfRegionSubprocessors: outOfRegion.length,
    },
  };
}

export async function sovereigntyPosture(ctx: TenantContext): Promise<SovereigntyPosture> {
  const [profile, records, subs] = await Promise.all([
    getResidencyProfile(ctx),
    listProcessingRecords(ctx),
    listSubprocessors(ctx),
  ]);
  return buildPosture(profile, records, subs);
}
