/**
 * Compliance assessments — immutable, point-in-time snapshots of a framework's
 * evidence-backed coverage and gaps, for audit preparation and trend tracking.
 */
import { type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { NotFoundError, ValidationError } from "@offensor/platform-core";
import { controlMapping } from "@offensor/proof";
import { ComplianceAssessmentId } from "./ids.js";
import { frameworkStatusFrom, type FrameworkStatus } from "./status.js";
import { listAdoptions } from "./adoptions.js";
import { listAssignments } from "./assignments.js";

export interface ComplianceAssessment {
  id: string;
  frameworkId: string;
  totalControls: number;
  coveredControls: number;
  gapControls: number;
  attentionControls: number;
  coverageRatio: number;
  controls: FrameworkStatus["controls"];
  summary: { name: string; authority: string; version: string };
  createdBy?: string;
  createdAt: string;
}

interface Row {
  id: string; framework_id: string; total_controls: number; covered_controls: number;
  gap_controls: number; attention_controls: number; coverage_ratio: number;
  controls: FrameworkStatus["controls"]; summary: ComplianceAssessment["summary"];
  created_by: string | null; created_at: string;
}
const COLS = `id, framework_id, total_controls, covered_controls, gap_controls,
  attention_controls, coverage_ratio, controls, summary, created_by, created_at`;
function toAssessment(r: Row): ComplianceAssessment {
  return {
    id: r.id, frameworkId: r.framework_id,
    totalControls: r.total_controls, coveredControls: r.covered_controls,
    gapControls: r.gap_controls, attentionControls: r.attention_controls,
    coverageRatio: r.coverage_ratio, controls: r.controls, summary: r.summary,
    ...(r.created_by ? { createdBy: r.created_by } : {}),
    createdAt: r.created_at,
  };
}

type Ctx = TenantContext & { principal?: Principal };

/** Capture an immutable compliance assessment for one framework. */
export async function captureAssessment(ctx: Ctx, frameworkId: string): Promise<ComplianceAssessment> {
  if (!frameworkId) throw new ValidationError("frameworkId is required", { safeMessage: "a framework must be named" });

  const [mapping, adoptions, assignments] = await Promise.all([
    controlMapping(ctx),
    listAdoptions(ctx),
    listAssignments(ctx, frameworkId),
  ]);
  const cov = mapping.frameworks.find((f) => f.framework.id === frameworkId);
  if (!cov) throw new NotFoundError("framework not found");
  const adoption = adoptions.find((a) => a.frameworkId === frameworkId);
  const status = frameworkStatusFrom(cov, adoption, assignments);

  return withTenant(ctx, async (db) => {
    const id = ComplianceAssessmentId.generate();
    const row = await db.one<Row>(
      `INSERT INTO compliance_assessments
         (id, org_id, framework_id, total_controls, covered_controls, gap_controls,
          attention_controls, coverage_ratio, controls, summary, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11)
       RETURNING ${COLS}`,
      [
        id, ctx.orgId, frameworkId,
        status.totalControls, status.satisfied, status.gaps, status.attention,
        status.coverageRatio,
        JSON.stringify(status.controls),
        JSON.stringify({ name: status.name, authority: status.authority, version: status.version }),
        ctx.principal ? String(ctx.principal.id) : null,
      ],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "compliance" },
      action: "compliance.assessment.capture",
      resourceType: "compliance_assessment",
      resourceId: id,
      outcome: "success",
      metadata: { frameworkId, coverageRatio: status.coverageRatio, gaps: status.gaps },
    });
    return toAssessment(row);
  });
}

export async function listAssessments(ctx: TenantContext, frameworkId?: string): Promise<ComplianceAssessment[]> {
  return withTenant(ctx, async (db) => {
    const rows = frameworkId
      ? await db.query<Row>(
          `SELECT ${COLS} FROM compliance_assessments WHERE org_id = $1 AND framework_id = $2 ORDER BY created_at DESC`,
          [ctx.orgId, frameworkId],
        )
      : await db.query<Row>(
          `SELECT ${COLS} FROM compliance_assessments WHERE org_id = $1 ORDER BY created_at DESC`,
          [ctx.orgId],
        );
    return rows.map(toAssessment);
  });
}

export async function getAssessment(ctx: TenantContext, id: string): Promise<ComplianceAssessment | null> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<Row>(
      `SELECT ${COLS} FROM compliance_assessments WHERE id = $1`,
      [id],
    );
    return row ? toAssessment(row) : null;
  });
}
