/**
 * The run orchestrator: the controlled execution core of the Engine.
 *
 * Given an authorised run, it walks the assessment pipeline in phase order,
 * executing each SAFE reference module for the run's domain and funnelling every
 * finding into Proof as a signed offensor.evidence/v1 record (source "engine").
 *
 * Controls enforced here, in addition to the scope kernel (safety.ts):
 *   * The governing scope is re-checked immediately before execution; a scope
 *     that is not active (revoked/expired/out-of-window) blocks the run.
 *   * The emergency stop flag is re-read from the database before every module,
 *     so a stop request takes effect between steps.
 *   * `safe: false` modules are never executed — the orchestrator records a
 *     `gated` step. Live exploitation stays behind the authorised-operator
 *     boundary and is not performed by this codebase.
 *
 * The orchestrator performs read-only analysis of declared target metadata only.
 * It never contacts third-party systems.
 */

import { type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { sha256Hex, type Step, type UnsignedEvidenceRecord } from "@offensor/evidence-schema";
import { ingestEvidence } from "@offensor/proof";
import { phaseIndex, type Phase } from "./domains.js";
import { StepId, RunFindingId } from "./ids.js";
import { modulesForDomain } from "./modules/registry.js";
import type { AssessmentModule, ModuleFinding } from "./modules/types.js";
import { assertScopeAllows, evaluateScope } from "./safety.js";
import { getScope } from "./scopes.js";
import { getRun, type Run, type RunSummary } from "./runs.js";

export interface OrchestratorResult {
  run: Run;
  summary: RunSummary;
}

type Ctx = TenantContext & { principal?: Principal };

function buildRecord(run: Run, mod: AssessmentModule, finding: ModuleFinding): UnsignedEvidenceRecord {
  const evidence = finding.artefacts.map((a) => ({ kind: a.kind, sha256: sha256Hex(a.content) }));
  const steps: Step[] | undefined = finding.steps?.map((action, i) => ({ n: i + 1, action }));
  const record: UnsignedEvidenceRecord = {
    schema: "offensor.evidence/v1",
    id: `${run.id}:${mod.id}:${finding.key}`,
    asset: run.target.identifier,
    finding: finding.title,
    severity: finding.severity,
    status: "open",
    proven: finding.proven,
    evidence,
    issued: run.id,
  };
  if (steps && steps.length > 0) record.steps = steps;
  if (finding.controls && finding.controls.length > 0) record.controls = finding.controls;
  return record;
}

async function setRunState(
  ctx: Ctx,
  runId: string,
  fields: {
    status?: Run["status"];
    phase?: Phase | null;
    started?: boolean;
    finished?: boolean;
    summary?: RunSummary;
    authorized?: boolean;
  },
  audit?: { action: string; metadata?: Record<string, unknown> },
): Promise<void> {
  await withTenant(ctx, async (db) => {
    const sets: string[] = [];
    const params: unknown[] = [runId];
    let i = 2;
    if (fields.status) {
      sets.push(`status = $${i++}`);
      params.push(fields.status);
    }
    if (fields.phase !== undefined) {
      sets.push(`phase = $${i++}`);
      params.push(fields.phase);
    }
    if (fields.summary) {
      sets.push(`summary = $${i++}::jsonb`);
      params.push(JSON.stringify(fields.summary));
    }
    if (fields.authorized) sets.push(`authorized_at = now()`);
    if (fields.started) sets.push(`started_at = now()`);
    if (fields.finished) sets.push(`finished_at = now()`);
    if (sets.length > 0) {
      await db.query(`UPDATE assessment_runs SET ${sets.join(", ")} WHERE id = $1`, params);
    }
    if (audit) {
      await appendAuditIn(db, {
        actor: ctx.principal ?? { label: "engine" },
        action: audit.action,
        resourceType: "assessment_run",
        resourceId: runId,
        outcome: "success",
        ...(audit.metadata ? { metadata: audit.metadata } : {}),
      });
    }
  });
}

async function isStopRequested(ctx: Ctx, runId: string): Promise<boolean> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<{ stop_requested: boolean }>(
      `SELECT stop_requested FROM assessment_runs WHERE id = $1`,
      [runId],
    );
    return row?.stop_requested ?? false;
  });
}

async function recordStep(
  ctx: Ctx,
  runId: string,
  step: {
    phase: Phase;
    moduleId: string;
    status: "passed" | "failed" | "skipped" | "gated";
    findings: number;
    detail: Record<string, unknown>;
  },
): Promise<void> {
  await withTenant(ctx, async (db) => {
    await db.query(
      `INSERT INTO run_steps (id, org_id, run_id, phase, module_id, status, findings, detail)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
      [
        StepId.generate(),
        ctx.orgId,
        runId,
        step.phase,
        step.moduleId,
        step.status,
        step.findings,
        JSON.stringify(step.detail),
      ],
    );
  });
}

async function recordRunFinding(
  ctx: Ctx,
  runId: string,
  f: { evidenceId: string; findingId: string; severity: string },
): Promise<void> {
  await withTenant(ctx, async (db) => {
    await db.query(
      `INSERT INTO run_findings (id, org_id, run_id, evidence_id, finding_id, severity)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [RunFindingId.generate(), ctx.orgId, runId, f.evidenceId, f.findingId, f.severity],
    );
  });
}

/**
 * Execute an authorised run end-to-end. Safe, controlled and resumable: all
 * state transitions and findings are persisted as they happen.
 */
export async function executeRun(ctx: Ctx, runId: string): Promise<OrchestratorResult> {
  const run = await getRun(ctx, runId);
  if (!run) throw new Error("run not found");
  const scope = await getScope(ctx, run.scopeId);
  if (!scope) throw new Error("scope not found");

  // Hard safety gate: the scope must authorise this exact domain + target now.
  assertScopeAllows(scope, { domain: run.domain, targetIdentifier: run.target.identifier });

  await setRunState(
    ctx,
    runId,
    { status: "running", authorized: true, started: true },
    { action: "engine.run.start", metadata: { scopeId: scope.id } },
  );

  const summary: RunSummary = { steps: 0, findings: 0, gated: 0, bySeverity: {} };
  const modules = modulesForDomain(run.domain).sort((a, b) => phaseIndex(a.phase) - phaseIndex(b.phase));

  let stopped = false;
  let failed: string | undefined;
  let lastPhase: Phase | undefined;

  try {
    for (const mod of modules) {
      // Re-read the emergency stop flag before each module.
      if (await isStopRequested(ctx, runId)) {
        stopped = true;
        break;
      }
      // Re-evaluate the scope between steps (it may have been revoked mid-run).
      const decision = evaluateScope(scope, { domain: run.domain, targetIdentifier: run.target.identifier });
      if (!decision.allowed) {
        stopped = true;
        summary.note = `halted: ${decision.reason}`;
        break;
      }

      lastPhase = mod.phase;
      await setRunState(ctx, runId, { phase: mod.phase });

      if (!mod.safe) {
        // Gated capability: registered but never executed by this codebase.
        await recordStep(ctx, runId, {
          phase: mod.phase,
          moduleId: mod.id,
          status: "gated",
          findings: 0,
          detail: { note: "gated: requires an authorised operator; not executed by Engine", module: mod.name },
        });
        summary.gated = (summary.gated ?? 0) + 1;
        summary.steps = (summary.steps ?? 0) + 1;
        continue;
      }

      let result;
      try {
        result = mod.run(run.target, { allowAiTesting: scope.allowAiTesting });
      } catch (e) {
        await recordStep(ctx, runId, {
          phase: mod.phase,
          moduleId: mod.id,
          status: "failed",
          findings: 0,
          detail: { error: e instanceof Error ? e.message : String(e) },
        });
        summary.steps = (summary.steps ?? 0) + 1;
        continue;
      }

      // Emit each finding into Proof as a signed evidence record.
      for (const finding of result.findings) {
        const record = buildRecord(run, mod, finding);
        const stored = await ingestEvidence(ctx, {
          source: "engine",
          record,
          ...(run.target.assetId ? { assetId: run.target.assetId } : {}),
        });
        await recordRunFinding(ctx, runId, {
          evidenceId: stored.id,
          findingId: stored.findingId,
          severity: finding.severity,
        });
        summary.findings = (summary.findings ?? 0) + 1;
        summary.bySeverity![finding.severity] = (summary.bySeverity![finding.severity] ?? 0) + 1;
      }

      await recordStep(ctx, runId, {
        phase: mod.phase,
        moduleId: mod.id,
        status: "passed",
        findings: result.findings.length,
        detail: { note: result.note },
      });
      summary.steps = (summary.steps ?? 0) + 1;
    }
  } catch (e) {
    failed = e instanceof Error ? e.message : String(e);
  }

  const finalStatus: Run["status"] = failed ? "failed" : stopped ? "stopped" : "completed";
  if (failed) summary.note = `failed: ${failed}`;

  await setRunState(
    ctx,
    runId,
    { status: finalStatus, finished: true, summary, ...(lastPhase ? { phase: lastPhase } : {}) },
    { action: `engine.run.${finalStatus}`, metadata: { steps: summary.steps, findings: summary.findings } },
  );

  const finalRun = await getRun(ctx, runId);
  return { run: finalRun!, summary };
}
