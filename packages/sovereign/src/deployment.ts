/**
 * Deployment configuration artifact — "architecture as config".
 *
 * Renders a deterministic, structured deployment descriptor from the tenant's
 * declared residency profile, data-processing records and subprocessor
 * registry. This is a CONFIGURATION ARTIFACT a platform/SRE team would apply to
 * stand up a sovereign deployment; this product does NOT itself provision or
 * run infrastructure here. The artifact is explicit about that.
 */
import { type TenantContext } from "@offensor/platform-core";
import { getResidencyProfile, type ResidencyProfile } from "./profile.js";
import { listProcessingRecords, type ProcessingRecord } from "./processing.js";
import { listSubprocessors, type Subprocessor } from "./subprocessors.js";
import { buildPosture, type SovereigntyPosture } from "./posture.js";

export interface DeploymentConfig {
  apiVersion: "sovereign.offensor.io/v1";
  kind: "SovereignDeployment";
  generatedAt: string;
  status: "configuration_only"; // honest: this is a plan, not a running deployment
  org: { id: string };
  residency: {
    region: string | null;
    deploymentModel: string;
    encryptionPosture: string;
    dataClassification: string;
    attested: boolean;
  };
  dataPlane: {
    categories: { category: string; region: string | null; containsPii: boolean; retentionDays: number | null }[];
    piiCategories: number;
  };
  subprocessors: { name: string; region: string | null; purpose: string | null; status: string }[];
  posture: { readyChecks: number; totalChecks: number; outOfRegionSubprocessors: number };
  notes: string[];
}

export function renderConfig(
  orgId: string,
  profile: ResidencyProfile | null,
  records: ProcessingRecord[],
  subs: Subprocessor[],
): DeploymentConfig {
  const posture = buildPosture(profile, records, subs);
  const activeSubs = subs.filter((s) => s.status !== "removed");
  const notes: string[] = [
    "This is a configuration artifact, not a running deployment. Apply it through your platform/SRE pipeline.",
    "Residency and isolation are enforced by the selected deployment model and infrastructure, not by this control plane.",
  ];
  if (!profile?.residencyRegion) notes.push("No residency region is declared; set one before applying this configuration.");
  if (posture.counts.outOfRegionSubprocessors > 0) {
    notes.push(`${posture.counts.outOfRegionSubprocessors} active subprocessor(s) process outside the declared region — review before applying.`);
  }

  return {
    apiVersion: "sovereign.offensor.io/v1",
    kind: "SovereignDeployment",
    generatedAt: new Date().toISOString(),
    status: "configuration_only",
    org: { id: orgId },
    residency: {
      region: profile?.residencyRegion ?? null,
      deploymentModel: profile?.deploymentModel ?? "shared_cloud",
      encryptionPosture: profile?.encryptionPosture ?? "provider_managed",
      dataClassification: profile?.dataClassification ?? "confidential",
      attested: !!profile?.attested,
    },
    dataPlane: {
      categories: records.map((r) => ({
        category: r.dataCategory,
        region: r.residencyRegion ?? null,
        containsPii: r.containsPii,
        retentionDays: r.retentionDays ?? null,
      })),
      piiCategories: records.filter((r) => r.containsPii).length,
    },
    subprocessors: activeSubs.map((s) => ({
      name: s.name, region: s.region ?? null, purpose: s.purpose ?? null, status: s.status,
    })),
    posture: {
      readyChecks: posture.readyChecks,
      totalChecks: posture.totalChecks,
      outOfRegionSubprocessors: posture.counts.outOfRegionSubprocessors,
    },
    notes,
  };
}

export async function renderDeploymentConfig(ctx: TenantContext): Promise<DeploymentConfig> {
  const [profile, records, subs] = await Promise.all([
    getResidencyProfile(ctx),
    listProcessingRecords(ctx),
    listSubprocessors(ctx),
  ]);
  return renderConfig(ctx.orgId, profile, records, subs);
}

export type { SovereigntyPosture };
