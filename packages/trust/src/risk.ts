/**
 * Risk acceptances — a governance decision to formally accept the risk of a
 * finding. Decisions are never deleted; withdrawal/expiry are audited status
 * transitions, so the Trust Centre keeps a complete, defensible record.
 */
import { type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { NotFoundError, ValidationError } from "@offensor/platform-core";
import { RiskAcceptanceId } from "./ids.js";

export type RiskStatus = "active" | "withdrawn" | "expired";

export interface RiskAcceptance {
  id: string;
  findingId: string;
  evidenceId?: string;
  title: string;
  reason: string;
  status: RiskStatus;
  acceptedBy?: string;
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

interface Row {
  id: string; finding_id: string; evidence_id: string | null; title: string; reason: string;
  status: RiskStatus; accepted_by: string | null; expires_at: string | null;
  created_at: string; updated_at: string;
}
const COLS = `id, finding_id, evidence_id, title, reason, status, accepted_by, expires_at, created_at, updated_at`;
function toAcceptance(r: Row): RiskAcceptance {
  return {
    id: r.id, findingId: r.finding_id,
    ...(r.evidence_id ? { evidenceId: r.evidence_id } : {}),
    title: r.title, reason: r.reason, status: r.status,
    ...(r.accepted_by ? { acceptedBy: r.accepted_by } : {}),
    ...(r.expires_at ? { expiresAt: r.expires_at } : {}),
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

type Ctx = TenantContext & { principal?: Principal };

export interface AcceptRiskInput {
  findingId: string;
  title: string;
  reason: string;
  evidenceId?: string;
  expiresAt?: string;
}

export async function acceptRisk(ctx: Ctx, input: AcceptRiskInput): Promise<RiskAcceptance> {
  if (!input.findingId || !input.title?.trim() || !input.reason?.trim()) {
    throw new ValidationError("findingId, title and reason are required", {
      safeMessage: "a finding, title and reason are required to accept a risk",
    });
  }
  return withTenant(ctx, async (db) => {
    const id = RiskAcceptanceId.generate();
    const row = await db.one<Row>(
      `INSERT INTO risk_acceptances (id, org_id, finding_id, evidence_id, title, reason, status, accepted_by, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,'active',$7,$8)
       RETURNING ${COLS}`,
      [
        id, ctx.orgId, input.findingId, input.evidenceId ?? null,
        input.title.trim(), input.reason.trim(),
        ctx.principal ? String(ctx.principal.id) : null,
        input.expiresAt ?? null,
      ],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "trust" },
      action: "trust.risk.accept",
      resourceType: "risk_acceptance",
      resourceId: id,
      outcome: "success",
      metadata: { findingId: input.findingId },
    });
    return toAcceptance(row);
  });
}

export async function withdrawRiskAcceptance(ctx: Ctx, id: string): Promise<RiskAcceptance> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<Row>(
      `UPDATE risk_acceptances SET status = 'withdrawn', updated_at = now()
       WHERE id = $1 AND status = 'active' RETURNING ${COLS}`,
      [id],
    );
    if (!row) throw new NotFoundError("active risk acceptance not found");
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "trust" },
      action: "trust.risk.withdraw",
      resourceType: "risk_acceptance",
      resourceId: id,
      outcome: "success",
      metadata: { findingId: row.finding_id },
    });
    return toAcceptance(row);
  });
}

export async function listRiskAcceptances(ctx: TenantContext): Promise<RiskAcceptance[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<Row>(
      `SELECT ${COLS} FROM risk_acceptances WHERE org_id = $1 ORDER BY created_at DESC`,
      [ctx.orgId],
    );
    return rows.map(toAcceptance);
  });
}
