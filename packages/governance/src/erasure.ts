/**
 * Verified tenant erasure (offboarding / right-to-erasure).
 *
 * `eraseTenant` deletes a tenant's entire data footprint and then PROVES it: in
 * a single owner-role transaction it enables the privileged `app.erasure_mode`
 * escape hatch (so the append-only tables cascade too), deletes the tenant root
 * (every tenant table hangs off `organizations` by ON DELETE CASCADE), and then
 * re-counts every tenant table from the authoritative inventory. If a single
 * row survives anywhere, the whole transaction rolls back and the erasure is
 * reported as failed with the residual — a partial erasure is never committed.
 *
 * A durable record is written to `erasure_log`, which deliberately has NO
 * foreign key to `organizations` and so SURVIVES the cascade: there is always
 * proof an erasure happened, by whom and how many rows, without retaining any of
 * the erased tenant's data.
 *
 * HONEST LIMITATION — this erases live primary storage only. It does not reach
 * database backups/PITR snapshots, write-ahead-log archives, or data already
 * exported off-platform. Those are governed by the backup retention window
 * documented in DATA_GOVERNANCE.md; residual copies there age out on that
 * schedule. We never claim "complete deletion everywhere".
 */

import { type OrgId, type Principal, NotFoundError } from "@offensor/platform-core";
import { withAdmin } from "@offensor/data";
import { ErasureId } from "./ids.js";
import { DATA_CATEGORIES, ERASABLE_TABLES } from "./inventory.js";

export interface TableCount {
  table: string;
  rows: number;
}

export interface ErasurePlan {
  orgId: OrgId;
  orgLabel: string | null;
  tables: TableCount[];
  totalRows: number;
}

/**
 * Enumerate what an erasure would remove: a live per-table row count for the
 * tenant across every table in the inventory. Read on the owner role with the
 * tenant GUC set so FORCE-RLS still scopes the counts.
 */
export async function planTenantErasure(orgId: OrgId): Promise<ErasurePlan> {
  return withAdmin(async (db) => {
    await db.query("SELECT set_config('app.current_org', $1, true)", [orgId]);

    const org = await db.maybeOne<{ name: string | null }>(
      `SELECT name FROM organizations WHERE id = $1`,
      [orgId],
    );
    if (!org) {
      throw new NotFoundError("organization not found");
    }

    const tables: TableCount[] = [];
    for (const cat of DATA_CATEGORIES) {
      const cnt = await db.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM ${cat.table} WHERE org_id = $1`,
        [orgId],
      );
      const n = cnt[0]!.n;
      if (n > 0) tables.push({ table: cat.table, rows: n });
    }
    const totalRows = tables.reduce((s, t) => s + t.rows, 0);
    return { orgId, orgLabel: org.name, tables, totalRows };
  });
}

export interface EraseInput {
  requestedBy?: Principal | { id?: string; label: string };
  reason?: string;
}

export interface ErasureResult {
  id: string;
  orgId: OrgId;
  orgLabel: string | null;
  verified: boolean;
  tablesCleared: number;
  rowsDeleted: number;
  /** Any table that still held rows after the cascade (empty when verified). */
  residual: TableCount[];
  erasedAt: string;
}

/**
 * Erase a tenant and verify zero residual. Atomic: either the tenant is fully
 * gone and an `erasure_log` entry is written, or nothing is deleted.
 */
export async function eraseTenant(orgId: OrgId, input: EraseInput = {}): Promise<ErasureResult> {
  const requestedByLabel =
    input.requestedBy && "label" in input.requestedBy ? input.requestedBy.label : "system";
  const requestedById =
    input.requestedBy && "id" in input.requestedBy ? (input.requestedBy.id ?? null) : null;

  return withAdmin(async (db) => {
    // Enable the privileged, transaction-scoped erasure path and scope to tenant.
    await db.query("SELECT set_config('app.erasure_mode', 'on', true)");
    await db.query("SELECT set_config('app.current_org', $1, true)", [orgId]);

    const org = await db.maybeOne<{ name: string | null }>(
      `SELECT name FROM organizations WHERE id = $1`,
      [orgId],
    );
    if (!org) {
      throw new NotFoundError("organization not found");
    }

    // Pre-count for the ledger (rows we are about to remove).
    let rowsBefore = 0;
    for (const cat of DATA_CATEGORIES) {
      const cnt = await db.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM ${cat.table} WHERE org_id = $1`,
        [orgId],
      );
      const n = cnt[0]!.n;
      rowsBefore += n;
    }

    // Delete the tenant root; ON DELETE CASCADE removes every tenant table,
    // append-only ones included (erasure_mode lets deny_mutation pass).
    await db.query(`DELETE FROM organizations WHERE id = $1`, [orgId]);

    // Verify: re-count every tenant table. Any survivor aborts the whole thing.
    const residual: TableCount[] = [];
    for (const table of ERASABLE_TABLES) {
      const cnt = await db.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM ${table} WHERE org_id = $1`,
        [orgId],
      );
      const n = cnt[0]!.n;
      if (n > 0) residual.push({ table, rows: n });
    }

    const verified = residual.length === 0;
    const id = ErasureId.generate();
    const erasedAt = new Date().toISOString();

    if (!verified) {
      // Record the attempt, then roll back by throwing: never commit a partial erasure.
      throw new ErasureIncompleteError(orgId, residual, rowsBefore);
    }

    // Durable ledger entry (survives: no FK to organizations). Written in the
    // same transaction so it is atomic with the erasure itself.
    await db.query(
      `INSERT INTO erasure_log
         (id, org_id, org_label, requested_by, reason, tables_cleared, rows_deleted, verified, residual)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
      [
        id,
        orgId,
        org.name,
        requestedById ?? requestedByLabel,
        input.reason ?? null,
        ERASABLE_TABLES.length,
        rowsBefore,
        true,
        JSON.stringify({}),
      ],
    );

    return {
      id,
      orgId,
      orgLabel: org.name,
      verified: true,
      tablesCleared: ERASABLE_TABLES.length,
      rowsDeleted: rowsBefore,
      residual: [],
      erasedAt,
    };
  });
}

/** Thrown (and rolls the erasure back) when verification finds surviving rows. */
export class ErasureIncompleteError extends Error {
  readonly code = "erasure_incomplete";
  constructor(
    readonly orgId: OrgId,
    readonly residual: TableCount[],
    readonly rowsBefore: number,
  ) {
    super(
      `tenant erasure incomplete: ${residual.length} table(s) still held rows (${residual
        .map((r) => `${r.table}:${r.rows}`)
        .join(", ")})`,
    );
    this.name = "ErasureIncompleteError";
  }
}

export interface ErasureLogEntry {
  id: string;
  orgId: string;
  orgLabel: string | null;
  requestedBy: string | null;
  reason: string | null;
  tablesCleared: number;
  rowsDeleted: number;
  verified: boolean;
  createdAt: string;
}

/** The durable erasure ledger (owner-only). Platform-level, not tenant-scoped. */
export async function listErasures(options: { orgId?: OrgId; limit?: number } = {}): Promise<ErasureLogEntry[]> {
  const limit = Math.min(Math.max(options.limit ?? 100, 1), 500);
  return withAdmin(async (db) => {
    const rows = await db.query<{
      id: string; org_id: string; org_label: string | null; requested_by: string | null;
      reason: string | null; tables_cleared: number; rows_deleted: number; verified: boolean; created_at: Date;
    }>(
      options.orgId
        ? `SELECT id, org_id, org_label, requested_by, reason, tables_cleared, rows_deleted, verified, created_at
             FROM erasure_log WHERE org_id = $1 ORDER BY created_at DESC LIMIT ${limit}`
        : `SELECT id, org_id, org_label, requested_by, reason, tables_cleared, rows_deleted, verified, created_at
             FROM erasure_log ORDER BY created_at DESC LIMIT ${limit}`,
      options.orgId ? [options.orgId] : [],
    );
    return rows.map((r) => ({
      id: r.id,
      orgId: r.org_id,
      orgLabel: r.org_label,
      requestedBy: r.requested_by,
      reason: r.reason,
      tablesCleared: r.tables_cleared,
      rowsDeleted: r.rows_deleted,
      verified: r.verified,
      createdAt: r.created_at.toISOString(),
    }));
  });
}
