/**
 * Subprocessor registry — the third-party processors in the tenant's data
 * path, each with a declared processing region and status. Subprocessors whose
 * region differs from the declared residency region are flagged by the posture.
 */
import { type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { ValidationError, NotFoundError } from "@offensor/platform-core";
import { SubprocessorId } from "./ids.js";

export type SubprocessorStatus = "active" | "pending" | "removed";
const STATUSES: SubprocessorStatus[] = ["active", "pending", "removed"];

export interface Subprocessor {
  id: string;
  name: string;
  purpose?: string;
  region?: string;
  status: SubprocessorStatus;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

interface Row {
  id: string; name: string; purpose: string | null; region: string | null;
  status: SubprocessorStatus; created_by: string | null; created_at: string; updated_at: string;
}
const COLS = `id, name, purpose, region, status, created_by, created_at, updated_at`;

function toSub(r: Row): Subprocessor {
  return {
    id: r.id, name: r.name,
    ...(r.purpose ? { purpose: r.purpose } : {}),
    ...(r.region ? { region: r.region } : {}),
    status: r.status,
    ...(r.created_by ? { createdBy: r.created_by } : {}),
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

type Ctx = TenantContext & { principal?: Principal };

export interface SubprocessorInput {
  name: string;
  purpose?: string;
  region?: string;
}

export async function addSubprocessor(ctx: Ctx, input: SubprocessorInput): Promise<Subprocessor> {
  if (!input.name || input.name.trim() === "") {
    throw new ValidationError("subprocessor name is required", { safeMessage: "a subprocessor name is required" });
  }
  return withTenant(ctx, async (db) => {
    const id = SubprocessorId.generate();
    const row = await db.one<Row>(
      `INSERT INTO subprocessors (id, org_id, name, purpose, region, created_by)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING ${COLS}`,
      [id, ctx.orgId, input.name.trim(), input.purpose ?? null, input.region ?? null,
        ctx.principal ? String(ctx.principal.id) : null],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "sovereign" },
      action: "sovereign.subprocessor.add",
      resourceType: "subprocessor",
      resourceId: id,
      outcome: "success",
      metadata: { name: input.name.trim(), region: input.region ?? null },
    });
    return toSub(row);
  });
}

export async function setSubprocessorStatus(ctx: Ctx, id: string, status: SubprocessorStatus): Promise<Subprocessor> {
  if (!STATUSES.includes(status)) {
    throw new ValidationError(`unknown subprocessor status: ${status}`, { safeMessage: "unknown subprocessor status" });
  }
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<Row>(
      `UPDATE subprocessors SET status = $2, updated_at = now() WHERE id = $1 RETURNING ${COLS}`,
      [id, status],
    );
    if (!row) throw new NotFoundError("subprocessor not found");
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "sovereign" },
      action: "sovereign.subprocessor.status",
      resourceType: "subprocessor",
      resourceId: id,
      outcome: "success",
      metadata: { status },
    });
    return toSub(row);
  });
}

export async function listSubprocessors(ctx: TenantContext): Promise<Subprocessor[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<Row>(
      `SELECT ${COLS} FROM subprocessors WHERE org_id = $1 ORDER BY created_at DESC`, [ctx.orgId]);
    return rows.map(toSub);
  });
}
