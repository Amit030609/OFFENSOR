/**
 * Data retention: configuration AND enforcement.
 *
 * A retention *setting* is not data governance. This module makes retention
 * ENFORCEABLE: tenants configure a retention window per data category, and
 * `enforceRetention` actually deletes rows past their window from the real
 * tables, scoped to one tenant, auditing what it removed.
 *
 *  - Configuration (`listRetentionPolicies`, `setRetentionPolicy`) runs on the
 *    RLS-constrained application role via withTenant: a tenant can only read or
 *    write its own policies, enforced by Postgres.
 *  - Enforcement (`enforceRetention`) runs on the owner role inside a
 *    transaction that sets `app.current_org`, so FORCE-RLS still scopes every
 *    delete to the one tenant. It only ever touches retention-eligible,
 *    non-append-only categories from the authoritative inventory; immutable
 *    tables are never aged out.
 */

import {
  type OrgId,
  type Principal,
  type TenantContext,
  ValidationError,
  type Clock,
  systemClock,
} from "@offensor/platform-core";
import { withTenant, withAdmin } from "@offensor/data";
import { appendAudit } from "@offensor/audit";
import { RetentionPolicyId } from "./ids.js";
import { RETENTION_CATEGORIES, retentionCategory } from "./inventory.js";

export interface RetentionPolicy {
  id: string;
  category: string;
  retentionDays: number;
  enabled: boolean;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RetentionCategoryInfo {
  category: string;
  label: string;
  table: string;
  ageColumn: string;
  classification: string;
  description: string;
}

/** The categories a tenant may set a retention window on (from the inventory). */
export function retentionCatalogue(): RetentionCategoryInfo[] {
  return RETENTION_CATEGORIES.map((c) => ({
    category: c.table,
    label: c.label,
    table: c.table,
    ageColumn: c.retention!.ageColumn,
    classification: c.classification,
    description: c.description,
  }));
}

type Ctx = TenantContext & { principal?: Principal };

interface PolicyRow {
  id: string;
  category: string;
  retention_days: number;
  enabled: boolean;
  updated_by: string | null;
  created_at: Date;
  updated_at: Date;
}

function toPolicy(r: PolicyRow): RetentionPolicy {
  return {
    id: r.id,
    category: r.category,
    retentionDays: r.retention_days,
    enabled: r.enabled,
    updatedBy: r.updated_by,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
  };
}

const POLICY_COLS =
  "id, category, retention_days, enabled, updated_by, created_at, updated_at";

export async function listRetentionPolicies(ctx: Ctx): Promise<RetentionPolicy[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<PolicyRow>(
      `SELECT ${POLICY_COLS} FROM retention_policies ORDER BY category`,
    );
    return rows.map(toPolicy);
  });
}

export interface SetRetentionInput {
  category: string;
  retentionDays: number;
  enabled?: boolean;
}

export async function setRetentionPolicy(ctx: Ctx, input: SetRetentionInput): Promise<RetentionPolicy> {
  const cat = retentionCategory(input.category);
  if (!cat) {
    throw new ValidationError(`category '${input.category}' is not retention-eligible`, {
      safeMessage: "That data category cannot have a retention policy.",
    });
  }
  if (!Number.isInteger(input.retentionDays) || input.retentionDays < 1) {
    throw new ValidationError("retentionDays must be an integer >= 1", {
      safeMessage: "Retention must be at least 1 day.",
    });
  }
  const enabled = input.enabled ?? true;
  const actorLabel = ctx.principal?.label ?? "system";

  const policy = await withTenant(ctx, async (db) => {
    const id = RetentionPolicyId.generate();
    const row = await db.one<PolicyRow>(
      `INSERT INTO retention_policies (id, org_id, category, retention_days, enabled, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (org_id, category) DO UPDATE
         SET retention_days = EXCLUDED.retention_days,
             enabled        = EXCLUDED.enabled,
             updated_by     = EXCLUDED.updated_by,
             updated_at     = now()
       RETURNING ${POLICY_COLS}`,
      [id, db.orgId, cat.table, input.retentionDays, enabled, actorLabel],
    );
    return toPolicy(row);
  });

  await appendAudit(ctx, {
    actor: ctx.principal ?? { label: actorLabel },
    action: "governance.retention.policy.set",
    resourceType: "retention_policy",
    resourceId: policy.category,
    outcome: "success",
    metadata: { category: policy.category, retentionDays: policy.retentionDays, enabled: policy.enabled },
  });

  return policy;
}

export interface CategoryEnforcement {
  category: string;
  table: string;
  ageColumn: string;
  retentionDays: number;
  /** Rows past their window: counted (dryRun) or actually deleted. */
  rows: number;
}

export interface RetentionRun {
  orgId: OrgId;
  dryRun: boolean;
  ranAt: string;
  categories: CategoryEnforcement[];
  totalRows: number;
}

export interface EnforceOptions {
  dryRun?: boolean;
  /** For deterministic tests; defaults to the system clock. */
  clock?: Clock;
  actor?: Principal;
}

/**
 * Apply every enabled, retention-eligible policy for one tenant. Runs on the
 * owner role but sets `app.current_org`, so FORCE-RLS confines each delete to
 * this tenant. Table and column names come only from the trusted inventory —
 * never from user input — so interpolating them is safe. Append-only categories
 * are structurally excluded (RETENTION_CATEGORIES filters them out).
 */
export async function enforceRetention(
  orgId: OrgId,
  options: EnforceOptions = {},
): Promise<RetentionRun> {
  const clock = options.clock ?? systemClock;
  const dryRun = options.dryRun ?? false;
  const nowISO = clock.nowISO();

  const categories = await withAdmin(async (db) => {
    // Scope to this tenant even on the owner role (FORCE RLS honours the GUC).
    await db.query("SELECT set_config('app.current_org', $1, true)", [orgId]);

    const policies = await db.query<{ category: string; retention_days: number }>(
      `SELECT category, retention_days FROM retention_policies
        WHERE org_id = $1 AND enabled = true
        ORDER BY category`,
      [orgId],
    );

    const results: CategoryEnforcement[] = [];
    for (const p of policies) {
      const cat = retentionCategory(p.category);
      if (!cat) continue; // ignore stale/non-eligible rows defensively
      const col = cat.retention!.ageColumn;
      const cutoff = new Date(Date.parse(nowISO) - p.retention_days * 86_400_000).toISOString();

      // `RETURNING 1` yields one row per affected row — a column-agnostic count
      // that works whether we are previewing (SELECT) or deleting.
      const affected = dryRun
        ? await db.query<{ n: number }>(
            `SELECT count(*)::int AS n FROM ${cat.table}
              WHERE org_id = $1 AND ${col} < $2`,
            [orgId, cutoff],
          )
        : await db.query(
            `DELETE FROM ${cat.table}
              WHERE org_id = $1 AND ${col} < $2
             RETURNING 1`,
            [orgId, cutoff],
          );
      const rows = dryRun ? ((affected[0] as { n: number } | undefined)?.n ?? 0) : affected.length;

      results.push({
        category: cat.table, table: cat.table, ageColumn: col,
        retentionDays: p.retention_days, rows,
      });
    }
    return results;
  });

  const totalRows = categories.reduce((s, c) => s + c.rows, 0);
  const run: RetentionRun = { orgId, dryRun, ranAt: nowISO, categories, totalRows };

  // Audit enforcement as a tenant action (app role has INSERT on audit_log).
  if (!dryRun && totalRows > 0) {
    await appendAudit(
      { orgId, ...(options.actor ? { principal: options.actor } : {}) } as Ctx,
      {
        actor: options.actor ?? { label: "retention-enforcer" },
        action: "governance.retention.enforced",
        resourceType: "organization",
        resourceId: orgId,
        outcome: "success",
        metadata: { totalRows, categories: run.categories.map((c) => ({ category: c.category, rows: c.rows })) },
      },
    );
  }

  return run;
}
