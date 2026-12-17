/**
 * Organisation-wide security posture — the Command Centre's headline view.
 *
 * Every panel is produced by the owning product's OWN read model (so the
 * numbers always match that product's screen) or by a simple read-only rollup
 * query; nothing here re-computes a score or invents a value. A product that
 * has no data yet is reported as `no_data` with an honest hint, never as a
 * green zero.
 */

import { type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { proofScore } from "@offensor/proof";
import { latestSnapshot, postureTrend } from "@offensor/arena";
import { computeComplianceStatus } from "@offensor/compliance";
import { listAuthorizations } from "@offensor/trust";
import { sovereigntyPosture } from "@offensor/sovereign";
import { darkwatchOverview } from "@offensor/darkwatch";
import type { OrgPosture, ProductPanel, Severity } from "./types.js";

function openProvenCount(bySeverity: Record<string, number>): number {
  return Object.values(bySeverity).reduce((a, b) => a + b, 0);
}

interface Counts { [k: string]: number }

export async function orgPosture(ctx: TenantContext): Promise<OrgPosture> {
  // Reuse each product's own read model for computed values.
  const [score, snapshot, trend, compliance, authz, sovereign, dark] = await Promise.all([
    proofScore(ctx),
    latestSnapshot(ctx),
    postureTrend(ctx),
    computeComplianceStatus(ctx),
    listAuthorizations(ctx),
    sovereigntyPosture(ctx),
    darkwatchOverview(ctx),
  ]);

  // Simple read-only rollups for count-only products.
  const rollup = await withTenant(ctx, async (db) => {
    const one = async (sql: string): Promise<Counts> => {
      const rows = await db.query<{ k: string; n: string }>(sql, [ctx.orgId]);
      const out: Counts = {};
      for (const r of rows) out[r.k] = Number(r.n);
      return out;
    };
    const runs = await one(`SELECT status AS k, count(*) AS n FROM assessment_runs WHERE org_id=$1 GROUP BY status`);
    const engagements = await one(`SELECT status AS k, count(*) AS n FROM engagements WHERE org_id=$1 GROUP BY status`);
    const advisories = await one(`SELECT status AS k, count(*) AS n FROM lab_advisories WHERE org_id=$1 GROUP BY status`);
    // partner_links has no org_id: it joins two orgs (customer/partner) and RLS
    // already limits rows to links this org is a party to.
    const linkRows = await db.query<{ k: string; n: string }>(
      `SELECT status AS k, count(*) AS n FROM partner_links WHERE customer_org_id=$1 OR partner_org_id=$1 GROUP BY status`, [ctx.orgId]);
    const links: Counts = {};
    for (const r of linkRows) links[r.k] = Number(r.n);
    const assetsRows = await db.query<{ n: string }>(`SELECT count(*) AS n FROM assets WHERE org_id=$1 AND status='active'`, [ctx.orgId]);
    const forecastRows = await db.query<{ tier: string; horizon_days: number; created_at: string }>(
      `SELECT tier, horizon_days, created_at FROM forecasts WHERE org_id=$1 ORDER BY created_at DESC LIMIT 1`, [ctx.orgId]);
    const findingsRows = await db.query<{ n: string }>(`SELECT count(*) AS n FROM run_findings rf JOIN assessment_runs r ON r.id=rf.run_id WHERE r.org_id=$1`, [ctx.orgId]);
    return {
      runs, engagements, advisories, links,
      assets: Number(assetsRows[0]?.n ?? 0),
      forecast: forecastRows[0] ?? null,
      engineFindings: Number(findingsRows[0]?.n ?? 0),
    };
  });

  const sum = (c: Counts) => Object.values(c).reduce((a, b) => a + b, 0);

  // ---- Per-product panels (honest status from real data) ------------------
  const panels: ProductPanel[] = [];

  // Proof
  panels.push(score.findings === 0
    ? { key: "proof", label: "Proof", to: "#/proof/score", status: "no_data", headline: "No evidence yet", metrics: [], emptyHint: "Ingest or generate signed evidence to compute the Offensor Score." }
    : {
        key: "proof", label: "Proof", to: "#/proof/score",
        status: score.openProven > 0 ? "attention" : "ok",
        headline: `Offensor Score ${score.score}`,
        metrics: [
          { label: "Evidence", value: score.findings },
          { label: "Open proven", value: score.openProven },
          { label: "Verified fixed", value: score.verifiedFixed },
          { label: "Coverage", value: `${Math.round(score.evidenceCoverage * 100)}%` },
        ],
      });

  // Engine
  const totalRuns = sum(rollup.runs);
  panels.push(totalRuns === 0
    ? { key: "engine", label: "Engine", to: "#/engine/runs", status: "no_data", headline: "No assessment runs", metrics: [], emptyHint: "Authorise a scope and run a safe assessment." }
    : {
        key: "engine", label: "Engine", to: "#/engine/runs", status: "ok",
        headline: `${totalRuns} assessment run${totalRuns === 1 ? "" : "s"}`,
        metrics: [
          { label: "Completed", value: rollup.runs["completed"] ?? 0 },
          { label: "Running", value: rollup.runs["running"] ?? 0 },
          { label: "Findings", value: rollup.engineFindings },
        ],
      });

  // Arena
  panels.push(!snapshot
    ? { key: "arena", label: "Arena", to: "#/arena/posture", status: "no_data", headline: "No posture snapshot", metrics: [], emptyHint: "Capture a posture snapshot to start trending." }
    : {
        key: "arena", label: "Arena", to: "#/arena/posture",
        status: trend.direction === "declining" ? "attention" : "ok",
        headline: `Posture ${snapshot.score} · ${snapshot.gradeLabel}`,
        metrics: [
          { label: "Grade", value: snapshot.grade },
          { label: "Trend", value: trend.direction },
          { label: "Samples", value: trend.samples },
        ],
      });

  // Forecast
  panels.push(!rollup.forecast
    ? { key: "forecast", label: "Forecast", to: "#/forecast", status: "no_data", headline: "No forecast yet", metrics: [], emptyHint: "Generate a risk forecast from your posture history." }
    : {
        key: "forecast", label: "Forecast", to: "#/forecast", status: "ok",
        headline: `${rollup.forecast.horizon_days}-day outlook`,
        metrics: [{ label: "Tier", value: rollup.forecast.tier }],
      });

  // Compliance
  panels.push(compliance.totals.adoptedFrameworks === 0
    ? { key: "compliance", label: "Compliance Hub", to: "#/compliance/frameworks", status: "no_data", headline: "No frameworks adopted", metrics: [], emptyHint: "Adopt a framework to map controls to evidence." }
    : {
        key: "compliance", label: "Compliance Hub", to: "#/compliance/frameworks",
        status: compliance.totals.gaps > 0 ? "attention" : "ok",
        headline: `${compliance.totals.adoptedFrameworks} framework${compliance.totals.adoptedFrameworks === 1 ? "" : "s"}`,
        metrics: [
          { label: "Satisfied", value: compliance.totals.satisfied },
          { label: "Attention", value: compliance.totals.attention },
          { label: "Gaps", value: compliance.totals.gaps },
        ],
      });

  // Trust
  panels.push({
    key: "trust", label: "Trust Centre", to: "#/trust/centre",
    status: "ok",
    headline: `${authz.totals.active} active authorisation${authz.totals.active === 1 ? "" : "s"}`,
    metrics: [
      { label: "Active", value: authz.totals.active },
      { label: "Draft", value: authz.totals.draft },
    ],
  });

  // Sovereign
  panels.push(!sovereign.configured
    ? { key: "sovereign", label: "Sovereign", to: "#/sovereign", status: "no_data", headline: "Not configured", metrics: [], emptyHint: "Declare residency, deployment model and processing inventory." }
    : {
        key: "sovereign", label: "Sovereign", to: "#/sovereign",
        status: sovereign.readyChecks < sovereign.totalChecks ? "attention" : "ok",
        headline: `${sovereign.readyChecks}/${sovereign.totalChecks} controls ready`,
        metrics: [
          { label: "Residency", value: sovereign.residencyRegion ?? "—" },
          { label: "Attested", value: sovereign.attested ? "yes" : "no" },
        ],
      });

  // Elite
  const totalEng = sum(rollup.engagements);
  panels.push(totalEng === 0
    ? { key: "elite", label: "Elite", to: "#/elite/engagements", status: "no_data", headline: "No engagements", metrics: [], emptyHint: "Create an expert-led engagement over an authorised scope." }
    : {
        key: "elite", label: "Elite", to: "#/elite/engagements", status: "ok",
        headline: `${totalEng} engagement${totalEng === 1 ? "" : "s"}`,
        metrics: [{ label: "Active", value: rollup.engagements["active"] ?? 0 }, { label: "Delivered", value: rollup.engagements["delivered"] ?? 0 }],
      });

  // Labs
  const totalAdv = sum(rollup.advisories);
  panels.push(totalAdv === 0
    ? { key: "labs", label: "Labs", to: "#/labs/advisories", status: "no_data", headline: "No advisories", metrics: [], emptyHint: "Publish research advisories grounded in your evidence." }
    : {
        key: "labs", label: "Labs", to: "#/labs/advisories", status: "ok",
        headline: `${totalAdv} advisor${totalAdv === 1 ? "y" : "ies"}`,
        metrics: [{ label: "Published", value: rollup.advisories["published"] ?? 0 }],
      });

  // Partners
  const totalLinks = sum(rollup.links);
  panels.push(totalLinks === 0
    ? { key: "partners", label: "Partners", to: "#/partners", status: "no_data", headline: "No partner links", metrics: [], emptyHint: "Link a managed-security partner with customer-controlled scopes." }
    : {
        key: "partners", label: "Partners", to: "#/partners", status: "ok",
        headline: `${totalLinks} partner link${totalLinks === 1 ? "" : "s"}`,
        metrics: [{ label: "Active", value: rollup.links["active"] ?? 0 }, { label: "Pending", value: rollup.links["pending"] ?? 0 }],
      });

  // DarkWatch
  panels.push(dark.intel.total === 0
    ? { key: "darkwatch", label: "DarkWatch", to: "#/darkwatch", status: "no_data", headline: "No exposure findings", metrics: [], emptyHint: "Configure monitors and connect a source." }
    : {
        key: "darkwatch", label: "DarkWatch", to: "#/darkwatch",
        status: dark.cases.open > 0 ? "attention" : "ok",
        headline: dark.simulatedOnly ? "Exposure (demo data)" : "External exposure",
        metrics: [
          { label: "Findings", value: dark.intel.total },
          { label: "Open cases", value: dark.cases.open },
          { label: "Connected", value: dark.providers.connected },
        ],
      });

  // ---- Composite overall posture -----------------------------------------
  let overall: OrgPosture["overall"];
  if (snapshot) {
    overall = { basis: "arena_snapshot", score: snapshot.score, grade: snapshot.grade, gradeLabel: snapshot.gradeLabel, direction: trend.direction };
  } else if (score.findings > 0) {
    overall = { basis: "proof_score", score: score.score, grade: null, gradeLabel: null, direction: "insufficient_data" };
  } else {
    overall = { basis: "insufficient_data", score: null, grade: null, gradeLabel: null, direction: "insufficient_data" };
  }

  // ---- Consolidated open exposure (real severities only) ------------------
  const exposureBySeverity: Record<string, number> = {};
  for (const [sev, n] of Object.entries(score.bySeverity)) exposureBySeverity[sev] = (exposureBySeverity[sev] ?? 0) + (n as number);
  for (const [sev, n] of Object.entries(dark.intel.bySeverity)) exposureBySeverity[sev] = (exposureBySeverity[sev] ?? 0) + (n as number);

  return {
    org: { id: ctx.orgId },
    overall,
    exposure: {
      openFindings: openProvenCount(exposureBySeverity),
      bySeverity: exposureBySeverity,
      simulatedOnly: score.findings === 0 && dark.intel.total > 0 && dark.simulatedOnly,
    },
    products: panels,
    generatedAt: new Date().toISOString(),
  };
}

export type { Severity };
