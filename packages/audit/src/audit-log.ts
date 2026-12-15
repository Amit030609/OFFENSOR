/**
 * Append-only audit log. Entries are tenant-scoped (RLS) and immutable: the
 * application role has INSERT/SELECT only, and a database trigger blocks row
 * UPDATE/DELETE for every role. This is the platform's tamper-evident record of
 * who did what, in which tenant, and whether it was allowed.
 */

import {
  AuditId,
  type AuditId as AuditIdT,
  type TenantContext,
  type Principal,
} from "@offensor/platform-core";
import { withTenant, type TenantSession } from "@offensor/data";

export type AuditOutcome = "success" | "failure" | "allow" | "deny";

export interface AuditEntryInput {
  actor: Principal | { id?: string; label: string };
  action: string;
  resourceType?: string;
  resourceId?: string;
  outcome?: AuditOutcome;
  metadata?: Record<string, unknown>;
}

export interface AuditEntry {
  id: AuditIdT;
  actorId: string | null;
  actorLabel: string;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  outcome: AuditOutcome;
  metadata: Record<string, unknown>;
  at: string;
}

interface AuditRow {
  id: string;
  actor_id: string | null;
  actor_label: string;
  action: string;
  resource_type: string | null;
  resource_id: string | null;
  outcome: AuditOutcome;
  metadata: Record<string, unknown>;
  at: Date;
}

function toEntry(r: AuditRow): AuditEntry {
  return {
    id: r.id as AuditIdT,
    actorId: r.actor_id,
    actorLabel: r.actor_label,
    action: r.action,
    resourceType: r.resource_type,
    resourceId: r.resource_id,
    outcome: r.outcome,
    metadata: r.metadata,
    at: r.at.toISOString(),
  };
}

const COLS = "id, actor_id, actor_label, action, resource_type, resource_id, outcome, metadata, at";

/** Append one entry inside an existing tenant transaction (preferred). */
export async function appendAuditIn(db: TenantSession, input: AuditEntryInput): Promise<AuditEntry> {
  const id = AuditId.generate();
  const actorId = "id" in input.actor ? (input.actor.id ?? null) : null;
  const row = await db.one<AuditRow>(
    `INSERT INTO audit_log (id, org_id, actor_id, actor_label, action, resource_type, resource_id, outcome, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
     RETURNING ${COLS}`,
    [
      id,
      db.orgId,
      actorId,
      input.actor.label,
      input.action,
      input.resourceType ?? null,
      input.resourceId ?? null,
      input.outcome ?? "success",
      JSON.stringify(input.metadata ?? {}),
    ],
  );
  return toEntry(row);
}

/** Append one entry in its own tenant transaction. */
export async function appendAudit(ctx: TenantContext, input: AuditEntryInput): Promise<AuditEntry> {
  return withTenant(ctx, (db) => appendAuditIn(db, input));
}

export interface AuditFilter {
  resourceType?: string;
  resourceId?: string;
  action?: string;
  limit?: number;
}

export async function queryAudit(ctx: TenantContext, filter: AuditFilter = {}): Promise<AuditEntry[]> {
  return withTenant(ctx, async (db) => {
    const clauses: string[] = [];
    const params: unknown[] = [];
    for (const [col, val] of [
      ["resource_type", filter.resourceType],
      ["resource_id", filter.resourceId],
      ["action", filter.action],
    ] as const) {
      if (val !== undefined) {
        params.push(val);
        clauses.push(`${col} = $${params.length}`);
      }
    }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const limit = Math.min(Math.max(filter.limit ?? 100, 1), 1000);
    const rows = await db.query<AuditRow>(
      `SELECT ${COLS} FROM audit_log ${where} ORDER BY at DESC LIMIT ${limit}`,
      params,
    );
    return rows.map(toEntry);
  });
}
