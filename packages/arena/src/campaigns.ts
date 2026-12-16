/**
 * Validation campaigns: a named, time-bounded programme that groups one or more
 * Engine assessment runs so their combined posture can be tracked and scored.
 *
 * A campaign references runs by id (within the same tenant, enforced by RLS and
 * a membership guard). Closing a campaign is a one-way transition.
 */

import {
  NotFoundError,
  ValidationError,
  type Principal,
  type TenantContext,
} from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { CampaignId, CampaignRunId } from "./ids.js";

export type CampaignStatus = "active" | "closed";

export interface Campaign {
  id: string;
  name: string;
  description?: string;
  status: CampaignStatus;
  objective: { domains?: string[] };
  startedAt: string;
  closedAt?: string;
  createdAt: string;
  createdBy?: string;
}

export interface CampaignRun {
  id: string;
  runId: string;
  addedAt: string;
}

export interface CreateCampaignInput {
  name: string;
  description?: string;
  domains?: string[];
}

interface CampaignRow {
  id: string;
  name: string;
  description: string | null;
  status: CampaignStatus;
  objective: unknown;
  started_at: Date;
  closed_at: Date | null;
  created_at: Date;
  created_by: string | null;
}

const COLS = "id, name, description, status, objective, started_at, closed_at, created_at, created_by";

function toCampaign(r: CampaignRow): Campaign {
  const objective = (r.objective && typeof r.objective === "object" ? r.objective : {}) as { domains?: string[] };
  const c: Campaign = {
    id: r.id,
    name: r.name,
    status: r.status,
    objective,
    startedAt: r.started_at.toISOString(),
    createdAt: r.created_at.toISOString(),
  };
  if (r.description !== null) c.description = r.description;
  if (r.closed_at) c.closedAt = r.closed_at.toISOString();
  if (r.created_by !== null) c.createdBy = r.created_by;
  return c;
}

export async function createCampaign(
  ctx: TenantContext & { principal?: Principal },
  input: CreateCampaignInput,
): Promise<Campaign> {
  if (!input.name || input.name.trim() === "") {
    throw new ValidationError("campaign name is required", { safeMessage: "campaign name is required" });
  }
  const id = CampaignId.generate();
  const objective = input.domains && input.domains.length > 0 ? { domains: input.domains } : {};
  return withTenant(ctx, async (db) => {
    const row = await db.one<CampaignRow>(
      `INSERT INTO arena_campaigns (id, org_id, name, description, status, objective, created_by)
       VALUES ($1,$2,$3,$4,'active',$5::jsonb,$6)
       RETURNING ${COLS}`,
      [id, ctx.orgId, input.name, input.description ?? null, JSON.stringify(objective), ctx.principal ? String(ctx.principal.id) : null],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "arena" },
      action: "arena.campaign.create",
      resourceType: "arena_campaign",
      resourceId: id,
      outcome: "success",
      metadata: { domains: objective.domains ?? [] },
    });
    return toCampaign(row);
  });
}

/** Attach an Engine run to a campaign. The run must exist in this tenant. */
export async function addRun(
  ctx: TenantContext & { principal?: Principal },
  campaignId: string,
  runId: string,
): Promise<CampaignRun> {
  return withTenant(ctx, async (db) => {
    const campaign = await db.maybeOne<{ status: CampaignStatus }>(
      `SELECT status FROM arena_campaigns WHERE id = $1`,
      [campaignId],
    );
    if (!campaign) throw new NotFoundError("campaign not found");
    if (campaign.status === "closed") {
      throw new ValidationError("cannot add runs to a closed campaign", {
        safeMessage: "cannot add runs to a closed campaign",
      });
    }
    // RLS guarantees we only see our own runs; confirm the run exists here.
    const run = await db.maybeOne<{ id: string }>(`SELECT id FROM assessment_runs WHERE id = $1`, [runId]);
    if (!run) throw new NotFoundError("run not found in this organisation");

    const id = CampaignRunId.generate();
    const row = await db.one<{ id: string; run_id: string; added_at: Date }>(
      `INSERT INTO campaign_runs (id, org_id, campaign_id, run_id)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (campaign_id, run_id) DO UPDATE SET added_at = campaign_runs.added_at
       RETURNING id, run_id, added_at`,
      [id, ctx.orgId, campaignId, runId],
    );
    return { id: row.id, runId: row.run_id, addedAt: row.added_at.toISOString() };
  });
}

export async function closeCampaign(
  ctx: TenantContext & { principal?: Principal },
  campaignId: string,
): Promise<Campaign> {
  return withTenant(ctx, async (db) => {
    const existing = await db.maybeOne<{ id: string }>(
      `SELECT id FROM arena_campaigns WHERE id = $1 FOR UPDATE`,
      [campaignId],
    );
    if (!existing) throw new NotFoundError("campaign not found");
    const row = await db.one<CampaignRow>(
      `UPDATE arena_campaigns SET status = 'closed', closed_at = now() WHERE id = $1 RETURNING ${COLS}`,
      [campaignId],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "arena" },
      action: "arena.campaign.close",
      resourceType: "arena_campaign",
      resourceId: campaignId,
      outcome: "success",
    });
    return toCampaign(row);
  });
}

export async function getCampaign(ctx: TenantContext, campaignId: string): Promise<Campaign | null> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<CampaignRow>(`SELECT ${COLS} FROM arena_campaigns WHERE id = $1`, [campaignId]);
    return row ? toCampaign(row) : null;
  });
}

export async function listCampaigns(ctx: TenantContext): Promise<Campaign[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<CampaignRow>(`SELECT ${COLS} FROM arena_campaigns ORDER BY created_at DESC`);
    return rows.map(toCampaign);
  });
}

export async function listCampaignRuns(ctx: TenantContext, campaignId: string): Promise<CampaignRun[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<{ id: string; run_id: string; added_at: Date }>(
      `SELECT id, run_id, added_at FROM campaign_runs WHERE campaign_id = $1 ORDER BY added_at ASC`,
      [campaignId],
    );
    return rows.map((r) => ({ id: r.id, runId: r.run_id, addedAt: r.added_at.toISOString() }));
  });
}
