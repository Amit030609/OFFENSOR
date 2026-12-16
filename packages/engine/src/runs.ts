/**
 * Assessment runs: a single authorised assessment of one target in one domain,
 * executed against a governing scope. This module owns run persistence and
 * lifecycle state; the orchestrator owns execution.
 *
 * A run is created in `draft`, validated against its scope at creation time, and
 * moved through authorized -> running -> completed/failed/stopped by the
 * orchestrator. `stop_requested` is the emergency-stop flag, honoured between
 * steps.
 */

import {
  NotFoundError,
  ValidationError,
  type Principal,
  type TenantContext,
} from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { isDomain, type Domain, type Phase } from "./domains.js";
import { RunId } from "./ids.js";
import { getScope } from "./scopes.js";

export type RunStatus = "draft" | "authorized" | "running" | "completed" | "failed" | "stopped";

export interface RunTarget {
  identifier: string;
  assetId?: string;
  metadata?: Record<string, unknown>;
}

export interface Run {
  id: string;
  scopeId: string;
  name: string;
  domain: Domain;
  target: RunTarget;
  status: RunStatus;
  phase?: Phase;
  stopRequested: boolean;
  summary: RunSummary;
  requestedBy?: string;
  authorizedAt?: string;
  startedAt?: string;
  finishedAt?: string;
  createdAt: string;
}

export interface RunSummary {
  steps?: number;
  findings?: number;
  gated?: number;
  bySeverity?: Record<string, number>;
  note?: string;
}

export interface CreateRunInput {
  scopeId: string;
  name: string;
  domain: string;
  target: RunTarget;
}

export interface RunStep {
  id: string;
  phase: Phase;
  moduleId: string;
  status: "passed" | "failed" | "skipped" | "gated";
  findings: number;
  detail: Record<string, unknown>;
  at: string;
}

export interface RunFinding {
  id: string;
  evidenceId: string;
  findingId: string;
  severity: string;
  at: string;
}

interface RunRow {
  id: string;
  scope_id: string;
  name: string;
  domain: string;
  target: unknown;
  status: RunStatus;
  phase: string | null;
  stop_requested: boolean;
  summary: unknown;
  requested_by: string | null;
  authorized_at: Date | null;
  started_at: Date | null;
  finished_at: Date | null;
  created_at: Date;
}

const RUN_COLS =
  "id, scope_id, name, domain, target, status, phase, stop_requested, summary, " +
  "requested_by, authorized_at, started_at, finished_at, created_at";

function iso(d: Date | null): string | undefined {
  return d ? d.toISOString() : undefined;
}

function toRun(r: RunRow): Run {
  const target = (r.target && typeof r.target === "object" ? r.target : { identifier: "" }) as RunTarget;
  const summary = (r.summary && typeof r.summary === "object" ? r.summary : {}) as RunSummary;
  const run: Run = {
    id: r.id,
    scopeId: r.scope_id,
    name: r.name,
    domain: (isDomain(r.domain) ? r.domain : "web_api") as Domain,
    target,
    status: r.status,
    stopRequested: r.stop_requested,
    summary,
    createdAt: r.created_at.toISOString(),
  };
  if (r.phase) run.phase = r.phase as Phase;
  if (r.requested_by !== null) run.requestedBy = r.requested_by;
  const az = iso(r.authorized_at);
  if (az) run.authorizedAt = az;
  const st = iso(r.started_at);
  if (st) run.startedAt = st;
  const fn = iso(r.finished_at);
  if (fn) run.finishedAt = fn;
  return run;
}

/**
 * Create a run in `draft`, after checking the target/domain are within the
 * governing scope. Creation does not execute anything.
 */
export async function createRun(
  ctx: TenantContext & { principal?: Principal },
  input: CreateRunInput,
): Promise<Run> {
  if (!isDomain(input.domain)) {
    throw new ValidationError(`unknown assessment domain: ${input.domain}`, {
      safeMessage: `unknown assessment domain: ${input.domain}`,
    });
  }
  if (!input.target || !input.target.identifier || input.target.identifier.trim() === "") {
    throw new ValidationError("run target identifier is required", {
      safeMessage: "run target identifier is required",
    });
  }
  const scope = await getScope(ctx, input.scopeId);
  if (!scope) throw new NotFoundError("scope not found");

  // The scope need not be active yet at creation, but the domain/target must be
  // declared in it — a run can never be created outside what the scope covers.
  if (!scope.domains.includes(input.domain)) {
    throw new ValidationError(`domain ${input.domain} is not declared in the scope`, {
      safeMessage: `domain ${input.domain} is not declared in the scope`,
    });
  }
  if (!scope.targets.some((t) => t.identifier === input.target.identifier)) {
    throw new ValidationError(`target ${input.target.identifier} is not declared in the scope`, {
      safeMessage: `target ${input.target.identifier} is not declared in the scope`,
    });
  }

  const id = RunId.generate();
  return withTenant(ctx, async (db) => {
    const row = await db.one<RunRow>(
      `INSERT INTO assessment_runs
         (id, org_id, scope_id, name, domain, target, status, requested_by)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,'draft',$7)
       RETURNING ${RUN_COLS}`,
      [
        id,
        ctx.orgId,
        input.scopeId,
        input.name,
        input.domain,
        JSON.stringify(input.target),
        ctx.principal ? String(ctx.principal.id) : null,
      ],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "engine" },
      action: "engine.run.create",
      resourceType: "assessment_run",
      resourceId: id,
      outcome: "success",
      metadata: { scopeId: input.scopeId, domain: input.domain, target: input.target.identifier },
    });
    return toRun(row);
  });
}

export async function getRun(ctx: TenantContext, runId: string): Promise<Run | null> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<RunRow>(`SELECT ${RUN_COLS} FROM assessment_runs WHERE id = $1`, [runId]);
    return row ? toRun(row) : null;
  });
}

export async function listRuns(ctx: TenantContext): Promise<Run[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<RunRow>(`SELECT ${RUN_COLS} FROM assessment_runs ORDER BY created_at DESC`);
    return rows.map(toRun);
  });
}

/** Request emergency stop. Honoured by the orchestrator between steps. */
export async function requestStop(
  ctx: TenantContext & { principal?: Principal },
  runId: string,
): Promise<Run> {
  return withTenant(ctx, async (db) => {
    const existing = await db.maybeOne<{ id: string; status: RunStatus }>(
      `SELECT id, status FROM assessment_runs WHERE id = $1 FOR UPDATE`,
      [runId],
    );
    if (!existing) throw new NotFoundError("run not found");
    const row = await db.one<RunRow>(
      `UPDATE assessment_runs SET stop_requested = true WHERE id = $1 RETURNING ${RUN_COLS}`,
      [runId],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "engine" },
      action: "engine.run.stop_requested",
      resourceType: "assessment_run",
      resourceId: runId,
      outcome: "success",
    });
    return toRun(row);
  });
}

export async function listSteps(ctx: TenantContext, runId: string): Promise<RunStep[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<{
      id: string;
      phase: string;
      module_id: string;
      status: RunStep["status"];
      findings: number;
      detail: unknown;
      at: Date;
    }>(
      `SELECT id, phase, module_id, status, findings, detail, at
         FROM run_steps WHERE run_id = $1 ORDER BY at ASC`,
      [runId],
    );
    return rows.map((r) => ({
      id: r.id,
      phase: r.phase as Phase,
      moduleId: r.module_id,
      status: r.status,
      findings: r.findings,
      detail: (r.detail && typeof r.detail === "object" ? r.detail : {}) as Record<string, unknown>,
      at: r.at.toISOString(),
    }));
  });
}

export async function listRunFindings(ctx: TenantContext, runId: string): Promise<RunFinding[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<{
      id: string;
      evidence_id: string;
      finding_id: string;
      severity: string;
      at: Date;
    }>(
      `SELECT id, evidence_id, finding_id, severity, at
         FROM run_findings WHERE run_id = $1 ORDER BY at ASC`,
      [runId],
    );
    return rows.map((r) => ({
      id: r.id,
      evidenceId: r.evidence_id,
      findingId: r.finding_id,
      severity: r.severity,
      at: r.at.toISOString(),
    }));
  });
}
