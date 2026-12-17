/**
 * Brief generation and persistence.
 *
 * `generateBrief` runs the deterministic engine over the tenant's real signals,
 * assembles a typed+cited brief, and persists it (append-only) to `intel_briefs`.
 * The engine ALWAYS runs without a model. If a model provider is configured,
 * `modelMode` is recorded as `model_assisted` to reflect that an operator MAY use
 * it to re-narrate the brief — but the facts, claims, correlations and citations
 * are produced deterministically and are never altered by a model.
 */
import { type Principal, type TenantContext, NotFoundError, ValidationError } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { BriefId } from "./ids.js";
import { gatherSignals } from "./gather.js";
import { analyze } from "./analyze.js";
import { activeModelProvider } from "./providers.js";
import type { Brief, BriefSummary, ModelMode } from "./types.js";

type Ctx = TenantContext & { principal?: Principal };

const DISCLAIMER =
  "Every statement below is typed by how it was reached and cites the real records it rests on. " +
  "Source facts restate a single cited record; correlated indicators appear across multiple records; " +
  "inferences (including ATT&CK mappings) are reasoned deductions, not observations; hypotheses are " +
  "explicitly unconfirmed. No attribution, certainty or source is invented. Verify cited records before acting.";

const KINDS: Brief["kind"][] = ["exposure_brief", "correlation_brief"];

interface BriefRow {
  id: string; kind: Brief["kind"]; model_mode: ModelMode; content: Brief;
  source_count: number; simulated_only: boolean; generated_by: string | null; created_at: string;
}

function summaryOf(r: Pick<BriefRow, "id" | "kind" | "model_mode" | "source_count" | "simulated_only" | "generated_by" | "created_at"> & { content?: Brief }): BriefSummary {
  return {
    id: r.id, kind: r.kind, title: r.content?.title ?? titleFor(r.kind),
    modelMode: r.model_mode, sourceCount: r.source_count, simulatedOnly: r.simulated_only,
    ...(r.generated_by ? { generatedBy: r.generated_by } : {}), createdAt: r.created_at,
  };
}

function titleFor(kind: Brief["kind"]): string {
  return kind === "correlation_brief" ? "Cross-source correlation brief" : "Exposure intelligence brief";
}

export async function generateBrief(ctx: Ctx, kind: Brief["kind"] = "exposure_brief"): Promise<Brief> {
  if (!KINDS.includes(kind)) throw new ValidationError("unknown brief kind", { safeMessage: "unknown brief kind" });

  const signals = await gatherSignals(ctx);
  const analysis = analyze(signals);

  // A model provider, when configured, only re-narrates — it never adds facts.
  const provider = await activeModelProvider(ctx);
  const modelMode: ModelMode = provider ? "model_assisted" : "deterministic";
  const modelProviderNote = provider
    ? `A model provider (${provider.name}) is configured. The facts, claims and citations in this brief are produced deterministically; a model may be used only to rephrase the narrative, never to add or change a finding.`
    : "No model provider is configured. This brief is produced entirely by the deterministic engine. Configure a provider to enable optional narrative rephrasing — it will never change the findings.";

  const claims = kind === "correlation_brief"
    ? analysis.claims.filter((c) => c.type === "correlated_indicator" || c.type === "hypothesis")
    : analysis.claims;

  const generatedAt = new Date().toISOString();
  const brief: Brief = {
    id: BriefId.generate(),
    kind,
    title: titleFor(kind),
    modelMode,
    narrative: analysis.narrative,
    claims,
    correlations: analysis.correlations,
    attckCoverage: analysis.attckCoverage,
    sourceCount: analysis.sourceCount,
    simulatedOnly: analysis.simulatedOnly,
    disclaimer: DISCLAIMER,
    modelProviderNote,
    generatedAt,
  };

  await withTenant(ctx, async (db) => {
    await db.one<{ id: string }>(
      `INSERT INTO intel_briefs (id, org_id, kind, title, model_mode, content, source_count, simulated_only, generated_by, created_at)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10) RETURNING id`,
      [brief.id, ctx.orgId, kind, brief.title, modelMode, JSON.stringify(brief), brief.sourceCount,
        brief.simulatedOnly, ctx.principal ? String(ctx.principal.id) : null, generatedAt],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "intel-ai" },
      action: "intel.brief.generate", resourceType: "intel_brief", resourceId: brief.id,
      outcome: "success",
      metadata: { kind, modelMode, sourceCount: brief.sourceCount, simulatedOnly: brief.simulatedOnly, claimCount: claims.length },
    });
  });

  return brief;
}

export async function listBriefs(ctx: TenantContext, opts: { limit?: number; kind?: Brief["kind"] } = {}): Promise<BriefSummary[]> {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  return withTenant(ctx, async (db) => {
    const rows = await db.query<BriefRow>(
      `SELECT id, kind, model_mode, content, source_count, simulated_only, generated_by, created_at
       FROM intel_briefs
       WHERE ($1::text IS NULL OR kind = $1)
       ORDER BY created_at DESC LIMIT $2`,
      [opts.kind ?? null, limit],
    );
    return rows.map(summaryOf);
  });
}

export async function getBrief(ctx: TenantContext, id: string): Promise<Brief> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<BriefRow>(`SELECT content FROM intel_briefs WHERE id = $1`, [id]);
    if (!row) throw new NotFoundError("brief not found");
    return row.content;
  });
}
