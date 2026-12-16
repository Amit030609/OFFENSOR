/**
 * Retest / remediation history.
 *
 * Each retest round is recorded as an immutable row (the table blocks UPDATE and
 * DELETE for every role via a trigger — migration 0004). This is the audit trail
 * of how a finding was re-checked over time. Marking a finding fixed is done by
 * ingesting a new signed version with an updated `retest`/`status`; the retest
 * log here is the human-and-machine-readable record of each check.
 */

import { NotFoundError, type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn, recordEventIn } from "@offensor/audit";
import { RetestId } from "./ids.js";

export interface RetestInput {
  passed: boolean;
  /** Round number; auto-incremented from history when omitted. */
  round?: number;
  notes?: string;
}

export interface RetestEntry {
  id: string;
  findingId: string;
  round: number;
  passed: boolean;
  notes: string | null;
  createdBy: string | null;
  at: string;
}

interface RetestRow {
  id: string;
  finding_id: string;
  round: number;
  passed: boolean;
  notes: string | null;
  created_by: string | null;
  at: Date;
}

const COLS = "id, finding_id, round, passed, notes, created_by, at";

function toEntry(r: RetestRow): RetestEntry {
  return {
    id: r.id,
    findingId: r.finding_id,
    round: r.round,
    passed: r.passed,
    notes: r.notes,
    createdBy: r.created_by,
    at: r.at.toISOString(),
  };
}

/** Append a retest round for a finding. The finding must exist in the tenant. */
export async function addRetest(
  ctx: TenantContext & { principal?: Principal },
  findingId: string,
  input: RetestInput,
): Promise<RetestEntry> {
  return withTenant(ctx, async (db) => {
    const exists = await db.maybeOne<{ finding_id: string }>(
      `SELECT finding_id FROM evidence_records
       WHERE org_id = $1 AND finding_id = $2 LIMIT 1`,
      [ctx.orgId, findingId],
    );
    if (!exists) throw new NotFoundError("finding not found");

    let round = input.round;
    if (round === undefined) {
      const last = await db.maybeOne<{ max: number | null }>(
        `SELECT max(round) AS max FROM retest_history WHERE org_id = $1 AND finding_id = $2`,
        [ctx.orgId, findingId],
      );
      round = (last?.max ?? 0) + 1;
    }

    const id = RetestId.generate();
    const row = await db.one<RetestRow>(
      `INSERT INTO retest_history (id, org_id, finding_id, round, passed, notes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING ${COLS}`,
      [
        id,
        ctx.orgId,
        findingId,
        round,
        input.passed,
        input.notes ?? null,
        ctx.principal ? String(ctx.principal.id) : null,
      ],
    );

    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "system" },
      action: "proof.retest.add",
      resourceType: "finding",
      resourceId: findingId,
      outcome: input.passed ? "success" : "failure",
      metadata: { round, passed: input.passed },
    });
    await recordEventIn(db, {
      type: "proof.retest.added",
      payload: { findingId, round, passed: input.passed },
    });

    return toEntry(row);
  });
}

/** Full retest history for a finding, ordered by round then time. */
export async function listRetests(
  ctx: TenantContext,
  findingId: string,
): Promise<RetestEntry[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<RetestRow>(
      `SELECT ${COLS} FROM retest_history
       WHERE org_id = $1 AND finding_id = $2 ORDER BY round ASC, at ASC`,
      [ctx.orgId, findingId],
    );
    return rows.map(toEntry);
  });
}
