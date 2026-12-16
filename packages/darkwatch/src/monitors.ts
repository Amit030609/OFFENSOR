/**
 * Monitors — the approved entities an organisation watches (its name, domains,
 * brands, email domains, suppliers, and — only with a recorded authorisation —
 * named executives/employees). Monitoring a natural person requires explicit
 * consent acknowledgement before the monitor can be active.
 */
import { type Principal, type TenantContext, ValidationError, NotFoundError } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { MonitorId } from "./ids.js";
import {
  type Monitor, type MonitorKind, type MonitorStatus, type IntelCategory,
  MONITOR_KINDS, PERSONAL_MONITOR_KINDS, INTEL_CATEGORIES,
} from "./types.js";

type Ctx = TenantContext & { principal?: Principal };
const actorId = (ctx: Ctx) => (ctx.principal ? String(ctx.principal.id) : null);

interface Row {
  id: string; kind: MonitorKind; value: string; label: string | null;
  categories: unknown; status: MonitorStatus; consent_ack: boolean;
  created_by: string | null; created_at: string; updated_at: string;
}
const COLS = `id, kind, value, label, categories, status, consent_ack, created_by, created_at, updated_at`;

function cats(v: unknown): IntelCategory[] {
  return Array.isArray(v) ? v.filter((c): c is IntelCategory => INTEL_CATEGORIES.includes(c as IntelCategory)) : [];
}
function toMonitor(r: Row): Monitor {
  return {
    id: r.id, kind: r.kind, value: r.value,
    ...(r.label ? { label: r.label } : {}),
    categories: cats(r.categories), status: r.status, consentAck: r.consent_ack,
    ...(r.created_by ? { createdBy: r.created_by } : {}),
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

export interface CreateMonitorInput {
  kind: MonitorKind;
  value: string;
  label?: string;
  categories?: IntelCategory[];
  consentAck?: boolean;
}

export async function createMonitor(ctx: Ctx, input: CreateMonitorInput): Promise<Monitor> {
  if (!MONITOR_KINDS.includes(input.kind)) {
    throw new ValidationError(`unknown monitor kind: ${input.kind}`, { safeMessage: "unknown monitor type" });
  }
  if (!input.value || input.value.trim() === "") {
    throw new ValidationError("monitor value is required", { safeMessage: "a value to monitor is required" });
  }
  const categories = (input.categories ?? []).filter((c) => INTEL_CATEGORIES.includes(c));
  if (categories.length === 0) {
    throw new ValidationError("at least one intelligence category is required", { safeMessage: "select at least one intelligence category" });
  }
  // Monitoring a natural person requires an explicit, recorded authorisation.
  const personal = PERSONAL_MONITOR_KINDS.includes(input.kind);
  if (personal && input.consentAck !== true) {
    throw new ValidationError(
      "monitoring a named person requires a recorded authorisation",
      { safeMessage: "monitoring a named individual requires you to confirm you are authorised to do so" },
    );
  }
  return withTenant(ctx, async (db) => {
    const id = MonitorId.generate();
    const row = await db.one<Row>(
      `INSERT INTO darkwatch_monitors (id, org_id, kind, value, label, categories, consent_ack, created_by)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8)
       RETURNING ${COLS}`,
      [id, ctx.orgId, input.kind, input.value.trim(), input.label ?? null,
        JSON.stringify(categories), personal, actorId(ctx)],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "darkwatch" },
      action: "darkwatch.monitor.create",
      resourceType: "darkwatch_monitor",
      resourceId: id,
      outcome: "success",
      metadata: { kind: input.kind, categories, personal },
    });
    return toMonitor(row);
  });
}

export async function listMonitors(ctx: TenantContext): Promise<Monitor[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<Row>(`SELECT ${COLS} FROM darkwatch_monitors ORDER BY created_at DESC`);
    return rows.map(toMonitor);
  });
}

export async function setMonitorStatus(ctx: Ctx, id: string, status: MonitorStatus): Promise<Monitor> {
  if (status !== "active" && status !== "paused") {
    throw new ValidationError("invalid status", { safeMessage: "invalid status" });
  }
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<Row>(
      `UPDATE darkwatch_monitors SET status = $2, updated_at = now() WHERE id = $1 RETURNING ${COLS}`,
      [id, status],
    );
    if (!row) throw new NotFoundError("monitor not found");
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "darkwatch" },
      action: "darkwatch.monitor.status",
      resourceType: "darkwatch_monitor", resourceId: id, outcome: "success",
      metadata: { status },
    });
    return toMonitor(row);
  });
}

export async function deleteMonitor(ctx: Ctx, id: string): Promise<void> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<{ id: string }>(`DELETE FROM darkwatch_monitors WHERE id = $1 RETURNING id`, [id]);
    if (!row) throw new NotFoundError("monitor not found");
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "darkwatch" },
      action: "darkwatch.monitor.delete",
      resourceType: "darkwatch_monitor", resourceId: id, outcome: "success",
      metadata: {},
    });
  });
}
