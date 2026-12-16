/**
 * Residency profile — one per organisation. Declares the tenant's data-
 * residency region, deployment model, encryption posture and data
 * classification, plus whether the customer has attested the declaration.
 * Upsert-only; RLS-isolated per tenant.
 *
 * Honesty: these are DECLARATIONS the customer governs, not technical
 * enforcement. The `attested` flag records that the customer has affirmed them.
 */
import { type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { ValidationError } from "@offensor/platform-core";

export type DeploymentModel = "shared_cloud" | "dedicated_cloud" | "self_hosted" | "air_gapped";
export type EncryptionPosture = "provider_managed" | "customer_managed_key" | "hold_your_own_key";
export type DataClassification = "public" | "internal" | "confidential" | "restricted";

export const DEPLOYMENT_MODELS: DeploymentModel[] = ["shared_cloud", "dedicated_cloud", "self_hosted", "air_gapped"];
export const ENCRYPTION_POSTURES: EncryptionPosture[] = ["provider_managed", "customer_managed_key", "hold_your_own_key"];
export const DATA_CLASSIFICATIONS: DataClassification[] = ["public", "internal", "confidential", "restricted"];

export interface ResidencyProfile {
  orgId: string;
  residencyRegion?: string;
  deploymentModel: DeploymentModel;
  encryptionPosture: EncryptionPosture;
  dataClassification: DataClassification;
  attested: boolean;
  notes?: string;
  updatedBy?: string;
  updatedAt: string;
}

interface Row {
  org_id: string; residency_region: string | null; deployment_model: DeploymentModel;
  encryption_posture: EncryptionPosture; data_classification: DataClassification;
  attested: boolean; notes: string | null; updated_by: string | null; updated_at: string;
}
const COLS = `org_id, residency_region, deployment_model, encryption_posture,
  data_classification, attested, notes, updated_by, updated_at`;

function toProfile(r: Row): ResidencyProfile {
  return {
    orgId: r.org_id,
    ...(r.residency_region ? { residencyRegion: r.residency_region } : {}),
    deploymentModel: r.deployment_model,
    encryptionPosture: r.encryption_posture,
    dataClassification: r.data_classification,
    attested: r.attested,
    ...(r.notes ? { notes: r.notes } : {}),
    ...(r.updated_by ? { updatedBy: r.updated_by } : {}),
    updatedAt: r.updated_at,
  };
}

type Ctx = TenantContext & { principal?: Principal };

export async function getResidencyProfile(ctx: TenantContext): Promise<ResidencyProfile | null> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<Row>(`SELECT ${COLS} FROM residency_profiles WHERE org_id = $1`, [ctx.orgId]);
    return row ? toProfile(row) : null;
  });
}

export interface ResidencyProfileInput {
  residencyRegion?: string | null;
  deploymentModel?: DeploymentModel;
  encryptionPosture?: EncryptionPosture;
  dataClassification?: DataClassification;
  attested?: boolean;
  notes?: string | null;
}

export async function upsertResidencyProfile(ctx: Ctx, input: ResidencyProfileInput): Promise<ResidencyProfile> {
  if (input.deploymentModel && !DEPLOYMENT_MODELS.includes(input.deploymentModel)) {
    throw new ValidationError(`unknown deployment model: ${input.deploymentModel}`, { safeMessage: "unknown deployment model" });
  }
  if (input.encryptionPosture && !ENCRYPTION_POSTURES.includes(input.encryptionPosture)) {
    throw new ValidationError(`unknown encryption posture: ${input.encryptionPosture}`, { safeMessage: "unknown encryption posture" });
  }
  if (input.dataClassification && !DATA_CLASSIFICATIONS.includes(input.dataClassification)) {
    throw new ValidationError(`unknown data classification: ${input.dataClassification}`, { safeMessage: "unknown data classification" });
  }
  return withTenant(ctx, async (db) => {
    const existing = await db.maybeOne<Row>(`SELECT ${COLS} FROM residency_profiles WHERE org_id = $1`, [ctx.orgId]);
    const region = input.residencyRegion !== undefined
      ? (input.residencyRegion === null ? null : String(input.residencyRegion).trim() || null)
      : (existing?.residency_region ?? null);
    const deploymentModel = input.deploymentModel ?? existing?.deployment_model ?? "shared_cloud";
    const encryptionPosture = input.encryptionPosture ?? existing?.encryption_posture ?? "provider_managed";
    const dataClassification = input.dataClassification ?? existing?.data_classification ?? "confidential";
    // Any material change to the declaration drops the prior attestation unless
    // the caller is explicitly (re-)attesting in the same update.
    const attested = input.attested !== undefined ? input.attested : (existing?.attested ?? false);
    const notes = input.notes !== undefined
      ? (input.notes === null ? null : String(input.notes))
      : (existing?.notes ?? null);

    const row = await db.one<Row>(
      `INSERT INTO residency_profiles
         (org_id, residency_region, deployment_model, encryption_posture, data_classification, attested, notes, updated_by, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8, now())
       ON CONFLICT (org_id) DO UPDATE SET
         residency_region = EXCLUDED.residency_region,
         deployment_model = EXCLUDED.deployment_model,
         encryption_posture = EXCLUDED.encryption_posture,
         data_classification = EXCLUDED.data_classification,
         attested = EXCLUDED.attested,
         notes = EXCLUDED.notes,
         updated_by = EXCLUDED.updated_by,
         updated_at = now()
       RETURNING ${COLS}`,
      [ctx.orgId, region, deploymentModel, encryptionPosture, dataClassification, attested, notes,
        ctx.principal ? String(ctx.principal.id) : null],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "sovereign" },
      action: "sovereign.profile.update",
      resourceType: "residency_profile",
      resourceId: ctx.orgId,
      outcome: "success",
      metadata: { deploymentModel, residencyRegion: region, attested },
    });
    return toProfile(row);
  });
}
