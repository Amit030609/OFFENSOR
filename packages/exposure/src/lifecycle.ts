/**
 * The CTEM lifecycle: Validate → Mobilise → Verify (plus accept-risk). Each
 * transition updates the exposure, writes an append-only event, and is audited.
 * Mobilisation and verification are CONNECTED to the existing remediation engine
 * (@offensor/command): mobilising opens a remediation item; verifying resolves
 * it. There is no second remediation system.
 */
import { type Principal, type TenantContext, ValidationError, NotFoundError } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { createRemediation, updateRemediationStatus } from "@offensor/command";
import { recordEventIn, getExposure, getExposureIn } from "./exposures.js";
import type { Exposure, ValidationStatus } from "./types.js";

type Ctx = TenantContext & { principal?: Principal };
const actor = (ctx: Ctx): Principal => ctx.principal ?? { kind: "service", id: "exposure", label: "exposure-engine" };

/**
 * Record a validation outcome. `validated_true` confirms the exposure is real
 * and exploitable-in-principle (evidence recorded by the caller — this performs
 * no active exploitation); `validated_false` dismisses a false positive;
 * `accepted_risk` records an explicit risk acceptance.
 */
export async function validateExposure(
  ctx: Ctx, exposureId: string, outcome: ValidationStatus, note?: string,
): Promise<Exposure> {
  if (!["validated_true", "validated_false", "accepted_risk"].includes(outcome)) {
    throw new ValidationError("invalid validation outcome", { safeMessage: "invalid validation outcome" });
  }
  return withTenant(ctx, async (db) => {
    const existing = await db.maybeOne<{ id: string; lifecycle_state: string }>(`SELECT id, lifecycle_state FROM exposures WHERE id = $1`, [exposureId]);
    if (!existing) throw new NotFoundError("exposure not found");
    const lifecycle = outcome === "validated_false" ? "accepted" : outcome === "accepted_risk" ? "accepted" : "validated";
    const resolved = outcome === "validated_false";
    await db.query(
      `UPDATE exposures SET validation_status = $2, lifecycle_state = $3,
         resolved_at = CASE WHEN $4 THEN now() ELSE resolved_at END, updated_at = now() WHERE id = $1`,
      [exposureId, outcome, lifecycle, resolved],
    );
    await recordEventIn(db, ctx, ctx.orgId, exposureId, "validated", { outcome, ...(note ? { note } : {}) }, existing.lifecycle_state, lifecycle);
    await appendAuditIn(db, { actor: actor(ctx), action: "exposure.validated", resourceType: "exposure", resourceId: exposureId, outcome: "success", metadata: { outcome } });
    return getExposureIn(db, exposureId);
  });
}

/**
 * Mobilise remediation for a validated exposure: open a remediation item in the
 * existing board and link it. Idempotent — re-mobilising returns the same item.
 */
export async function mobiliseExposure(
  ctx: Ctx, exposureId: string, opts: { ownerUserId?: string; dueAt?: string } = {},
): Promise<{ exposure: Exposure; remediationItemId: string }> {
  const exposure = await getExposure(ctx, exposureId);
  if (exposure.validationStatus !== "validated_true") {
    throw new ValidationError("only a validated-true exposure can be mobilised", { safeMessage: "validate the exposure as a real issue before mobilising remediation" });
  }
  const item = await createRemediation(ctx, {
    sourceProduct: "exposure",
    sourceRef: exposureId,
    title: exposure.title,
    severity: exposure.severity,
    ...(opts.ownerUserId ? { ownerUserId: opts.ownerUserId } : {}),
    ...(opts.dueAt ? { dueAt: opts.dueAt } : {}),
  });
  await withTenant(ctx, async (db) => {
    await db.query(
      `UPDATE exposures SET remediation_item_id = $2, lifecycle_state = 'mobilised', updated_at = now() WHERE id = $1`,
      [exposureId, item.id],
    );
    await recordEventIn(db, ctx, ctx.orgId, exposureId, "mobilised", { remediationItemId: item.id }, exposure.lifecycleState, "mobilised");
    await appendAuditIn(db, { actor: actor(ctx), action: "exposure.mobilised", resourceType: "exposure", resourceId: exposureId, outcome: "success", metadata: { remediationItemId: item.id } });
  });
  return { exposure: await getExposure(ctx, exposureId), remediationItemId: item.id };
}

/**
 * Verify that a mobilised exposure has been remediated: mark it verified +
 * resolved, and close the linked remediation item. If this exposure is seen
 * again later, upsertExposure will detect it as `returned`.
 */
export async function verifyRemediation(ctx: Ctx, exposureId: string, note?: string): Promise<Exposure> {
  const exposure = await getExposure(ctx, exposureId);
  if (exposure.lifecycleState !== "mobilised" && exposure.lifecycleState !== "validated") {
    throw new ValidationError("only a mobilised/validated exposure can be verified", { safeMessage: "mobilise remediation before verifying it" });
  }
  return withTenant(ctx, async (db) => {
    await db.query(
      `UPDATE exposures SET lifecycle_state = 'verified', resolved_at = now(), updated_at = now() WHERE id = $1`,
      [exposureId],
    );
    await recordEventIn(db, ctx, ctx.orgId, exposureId, "verified", { ...(note ? { note } : {}) }, exposure.lifecycleState, "verified");
    await appendAuditIn(db, { actor: actor(ctx), action: "exposure.verified", resourceType: "exposure", resourceId: exposureId, outcome: "success", metadata: {} });
    const result = await getExposureIn(db, exposureId);
    // Close the linked remediation item, if any (separate transaction — fine, this exposure is already persisted on commit).
    if (exposure.remediationItemId) {
      try { await updateRemediationStatus(ctx, exposure.remediationItemId, { status: "resolved", note: "exposure verified remediated" }); }
      catch { /* remediation item may have been resolved already; the exposure state is authoritative here */ }
    }
    return result;
  });
}
