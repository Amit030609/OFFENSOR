/**
 * The job orchestrator.
 *
 * One entry point to run a connector: it resolves the adapter, reads the
 * tenant's connection state, runs the adapter through the gateway's isolated
 * boundary, and persists the whole run atomically — the job row, its append-only
 * event log, and (for ingest) the normalised, de-duplicated findings. A
 * connector that is not operational produces a `skipped` job with a clear
 * reason, never fabricated data; an adapter that throws produces a `failed`
 * job with the captured logs, never a crash.
 */
import { type Principal, type TenantContext, ValidationError } from "@offensor/platform-core";
import { withTenant, type TenantSession } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { IntegrationJobId, JobEventId } from "./ids.js";
import {
  type IntegrationJob, type JobDetail, type JobEvent, type JobKind, type JobStatus,
  type IntegrationFinding, type Severity, type FindingStatus,
} from "./types.js";
import { getConnector, getDescriptor } from "./connectors/registry.js";
import type { DispatchItem, IngestInput } from "./connectors/sdk.js";
import {
  isOperational, runIngest, runDispatch, type GatewayLogLine,
} from "./gateway.js";
import { normaliseAndStore } from "./normalise.js";

type Ctx = TenantContext & { principal?: Principal };

interface ConnStateRow { status: string; credential_ref: string | null }

interface JobRow {
  id: string; connector_key: string; kind: JobKind; status: JobStatus; simulated: boolean;
  stats: Record<string, number>; error: string | null;
  started_at: string | null; finished_at: string | null; created_by: string | null; created_at: string;
}
const JOB_COLS =
  "id, connector_key, kind, status, simulated, stats, error, started_at, finished_at, created_by, created_at";

function toJob(r: JobRow): IntegrationJob {
  return {
    id: r.id, connectorKey: r.connector_key, kind: r.kind, status: r.status,
    simulated: r.simulated, stats: r.stats ?? {},
    ...(r.error ? { error: r.error } : {}),
    ...(r.started_at ? { startedAt: r.started_at } : {}),
    ...(r.finished_at ? { finishedAt: r.finished_at } : {}),
    ...(r.created_by ? { createdBy: r.created_by } : {}),
    createdAt: r.created_at,
  };
}

async function insertEvents(db: TenantSession, jobId: string, logs: GatewayLogLine[]): Promise<void> {
  for (const l of logs) {
    await db.query(
      `INSERT INTO integration_job_events (id, org_id, job_id, level, message, data)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
      [JobEventId.generate(), db.orgId, jobId, l.level, l.message, JSON.stringify(l.data)],
    );
  }
}

async function readConnection(ctx: TenantContext, connectorKey: string): Promise<ConnStateRow | null> {
  return withTenant(ctx, async (db) =>
    db.maybeOne<ConnStateRow>(
      `SELECT status, credential_ref FROM integration_connections WHERE connector_key = $1`, [connectorKey],
    ),
  );
}

/** Persist a finished run: job row + events + (ingest) findings, atomically. */
async function persistRun(
  ctx: Ctx,
  params: {
    connectorKey: string; kind: JobKind; status: JobStatus; simulated: boolean;
    stats: Record<string, number>; error: string | null; startedAt: string;
    logs: GatewayLogLine[];
    findings?: { items: Parameters<typeof normaliseAndStore>[3]; };
  },
): Promise<IntegrationJob> {
  return withTenant(ctx, async (db) => {
    const id = IntegrationJobId.generate();
    const jobRow = await db.one<JobRow>(
      `INSERT INTO integration_jobs
         (id, org_id, connector_key, kind, status, simulated, stats, error, started_at, finished_at, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9, now(), $10)
       RETURNING ${JOB_COLS}`,
      [id, ctx.orgId, params.connectorKey, params.kind, params.status, params.simulated,
        JSON.stringify(params.stats), params.error, params.startedAt,
        ctx.principal ? String(ctx.principal.id) : null],
    );

    let stats = params.stats;
    if (params.status === "succeeded" && params.kind === "ingest" && params.findings) {
      const ns = await normaliseAndStore(db, params.connectorKey, id, params.findings.items, params.simulated);
      stats = { ...stats, ...ns };
      await db.query(`UPDATE integration_jobs SET stats = $2::jsonb WHERE id = $1`, [id, JSON.stringify(stats)]);
    }

    await insertEvents(db, id, params.logs);
    await db.query(
      `UPDATE integration_connections SET last_job_at = now(), updated_at = now() WHERE connector_key = $1`,
      [params.connectorKey],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "integrations" },
      action: `integrations.job.${params.kind}`,
      resourceType: "integration_job", resourceId: id, outcome: params.status === "failed" ? "failure" : "success",
      metadata: { connector: params.connectorKey, status: params.status, ...stats },
    });
    return toJob({ ...jobRow, stats });
  });
}

/** Run an ingest job for a connector: pull findings, normalise and de-duplicate. */
export async function runIngestJob(ctx: Ctx, connectorKey: string, input: IngestInput = {}): Promise<IntegrationJob> {
  const adapter = getConnector(connectorKey);
  const descriptor = getDescriptor(connectorKey);
  if (!adapter || !descriptor) throw new ValidationError("unknown connector", { safeMessage: "unknown connector" });
  if (!descriptor.directions.includes("ingest")) {
    throw new ValidationError(`connector '${connectorKey}' does not support ingest`, { safeMessage: "ingest not supported" });
  }
  const startedAt = new Date().toISOString();
  const conn = await readConnection(ctx, connectorKey);
  const status = (conn?.status ?? "not_connected") as ConnStateRow["status"];
  const credentialsProvisioned = Boolean(conn?.credential_ref);

  if (!isOperational(connectorKey, status as never, credentialsProvisioned)) {
    return persistRun(ctx, {
      connectorKey, kind: "ingest", status: "skipped", simulated: false,
      stats: { found: 0, new: 0, updated: 0, duplicates: 0 }, error: null, startedAt,
      logs: [{ level: "warn", message: "connector not operational — ingest skipped", data: { status }, at: startedAt }],
    });
  }

  const outcome = await runIngest(adapter, { connectorKey, status: status as never, credentialsProvisioned }, input);
  if (outcome.ok && outcome.result) {
    return persistRun(ctx, {
      connectorKey, kind: "ingest", status: "succeeded", simulated: outcome.result.simulated,
      stats: { found: outcome.result.findings.length }, error: null, startedAt,
      logs: outcome.logs, findings: { items: outcome.result.findings },
    });
  }
  return persistRun(ctx, {
    connectorKey, kind: "ingest", status: "failed", simulated: false,
    stats: { found: 0 }, error: outcome.error ?? "ingest failed", startedAt, logs: outcome.logs,
  });
}

/** Run a dispatch job for a connector: push a batch of items to the tool. */
export async function runDispatchJob(ctx: Ctx, connectorKey: string, items: DispatchItem[]): Promise<IntegrationJob> {
  const adapter = getConnector(connectorKey);
  const descriptor = getDescriptor(connectorKey);
  if (!adapter || !descriptor) throw new ValidationError("unknown connector", { safeMessage: "unknown connector" });
  if (!descriptor.directions.includes("dispatch")) {
    throw new ValidationError(`connector '${connectorKey}' does not support dispatch`, { safeMessage: "dispatch not supported" });
  }
  if (!Array.isArray(items) || items.length === 0) {
    throw new ValidationError("items is required", { safeMessage: "items is required" });
  }
  const startedAt = new Date().toISOString();
  const conn = await readConnection(ctx, connectorKey);
  const status = (conn?.status ?? "not_connected") as ConnStateRow["status"];
  const credentialsProvisioned = Boolean(conn?.credential_ref);

  if (!isOperational(connectorKey, status as never, credentialsProvisioned)) {
    return persistRun(ctx, {
      connectorKey, kind: "dispatch", status: "skipped", simulated: false,
      stats: { requested: items.length, delivered: 0 }, error: null, startedAt,
      logs: [{ level: "warn", message: "connector not operational — dispatch skipped", data: { status }, at: startedAt }],
    });
  }

  const outcome = await runDispatch(adapter, { connectorKey, status: status as never, credentialsProvisioned }, { items });
  if (outcome.ok && outcome.result) {
    return persistRun(ctx, {
      connectorKey, kind: "dispatch", status: "succeeded", simulated: outcome.result.simulated,
      stats: { requested: items.length, delivered: outcome.result.delivered }, error: null, startedAt, logs: outcome.logs,
    });
  }
  return persistRun(ctx, {
    connectorKey, kind: "dispatch", status: "failed", simulated: false,
    stats: { requested: items.length, delivered: 0 }, error: outcome.error ?? "dispatch failed", startedAt, logs: outcome.logs,
  });
}

// ---- Reads ----------------------------------------------------------------

export interface ListJobsFilter { connectorKey?: string; limit?: number }

export async function listJobs(ctx: TenantContext, filter: ListJobsFilter = {}): Promise<IntegrationJob[]> {
  const limit = Math.min(Math.max(filter.limit ?? 50, 1), 200);
  return withTenant(ctx, async (db) => {
    const params: unknown[] = [];
    let where = "";
    if (filter.connectorKey) { params.push(filter.connectorKey); where = `WHERE connector_key = $1`; }
    const rows = await db.query<JobRow>(
      `SELECT ${JOB_COLS} FROM integration_jobs ${where} ORDER BY created_at DESC LIMIT ${limit}`, params,
    );
    return rows.map(toJob);
  });
}

export async function jobDetail(ctx: TenantContext, id: string): Promise<JobDetail> {
  return withTenant(ctx, async (db) => {
    const job = await db.maybeOne<JobRow>(`SELECT ${JOB_COLS} FROM integration_jobs WHERE id = $1`, [id]);
    if (!job) throw new ValidationError("job not found", { safeMessage: "job not found" });
    const events = await db.query<{
      id: string; job_id: string; level: JobEvent["level"]; message: string; data: Record<string, unknown>; at: string;
    }>(
      `SELECT id, job_id, level, message, data, at FROM integration_job_events WHERE job_id = $1 ORDER BY at ASC, id ASC`, [id],
    );
    return {
      job: toJob(job),
      events: events.map((e) => ({ id: e.id, jobId: e.job_id, level: e.level, message: e.message, data: e.data ?? {}, at: e.at })),
    };
  });
}

export interface FindingsFilter { connectorKey?: string; severity?: Severity; status?: FindingStatus; limit?: number }

interface FindingRow {
  id: string; connector_key: string; external_id: string | null; fingerprint: string;
  title: string; severity: Severity; category: string; status: FindingStatus;
  asset_ref: string | null; source_job_id: string | null; simulated: boolean;
  raw: Record<string, unknown>; first_seen_at: string; last_seen_at: string; seen_count: number;
}
const FINDING_COLS =
  "id, connector_key, external_id, fingerprint, title, severity, category, status, asset_ref, source_job_id, simulated, raw, first_seen_at, last_seen_at, seen_count";

function toFinding(r: FindingRow): IntegrationFinding {
  return {
    id: r.id, connectorKey: r.connector_key,
    ...(r.external_id ? { externalId: r.external_id } : {}),
    fingerprint: r.fingerprint, title: r.title, severity: r.severity, category: r.category, status: r.status,
    ...(r.asset_ref ? { assetRef: r.asset_ref } : {}),
    ...(r.source_job_id ? { sourceJobId: r.source_job_id } : {}),
    simulated: r.simulated, raw: r.raw ?? {},
    firstSeenAt: r.first_seen_at, lastSeenAt: r.last_seen_at, seenCount: r.seen_count,
  };
}

export interface FindingsPage {
  items: IntegrationFinding[];
  total: number;
  bySeverity: Record<string, number>;
  simulatedOnly: boolean;
}

export async function listFindings(ctx: TenantContext, filter: FindingsFilter = {}): Promise<FindingsPage> {
  const limit = Math.min(Math.max(filter.limit ?? 200, 1), 500);
  return withTenant(ctx, async (db) => {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (filter.connectorKey) { params.push(filter.connectorKey); clauses.push(`connector_key = $${params.length}`); }
    if (filter.severity) { params.push(filter.severity); clauses.push(`severity = $${params.length}`); }
    if (filter.status) { params.push(filter.status); clauses.push(`status = $${params.length}`); }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = await db.query<FindingRow>(
      `SELECT ${FINDING_COLS} FROM integration_findings ${where}
        ORDER BY CASE severity WHEN 'critical' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 WHEN 'low' THEN 1 ELSE 0 END DESC,
                 last_seen_at DESC
        LIMIT ${limit}`,
      params,
    );
    const bySeverity: Record<string, number> = {};
    let realCount = 0;
    for (const r of rows) {
      bySeverity[r.severity] = (bySeverity[r.severity] ?? 0) + 1;
      if (!r.simulated) realCount += 1;
    }
    return {
      items: rows.map(toFinding),
      total: rows.length,
      bySeverity,
      simulatedOnly: rows.length > 0 && realCount === 0,
    };
  });
}
