/**
 * Dashboard — a data-backed overview of an organisation's digital exposure.
 * Every number is derived from stored intelligence; nothing is invented. If the
 * only connected provider is the simulated demo, `simulatedOnly` is true so the
 * UI can label the whole view as demonstration data.
 */
import { type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import type { IntelCategory, Severity } from "./types.js";

export interface DarkwatchOverview {
  monitors: { total: number; active: number };
  providers: { connected: number; awaitingCredentials: number; total: number };
  intel: {
    total: number;
    newLast7d: number;
    simulated: number;
    byCategory: Record<string, number>;
    bySeverity: Record<string, number>;
    byVerification: Record<string, number>;
  };
  cases: { open: number; total: number };
  topExposures: {
    id: string; title: string; category: IntelCategory; severity: Severity;
    confidence: string; verification: string; simulated: boolean; detectedAt: string;
  }[];
  recommendedActions: string[];
  simulatedOnly: boolean;
  generatedAt: string;
}

export async function darkwatchOverview(ctx: TenantContext): Promise<DarkwatchOverview> {
  return withTenant(ctx, async (db) => {
    const mon = await db.one<{ total: string; active: string }>(
      `SELECT count(*)::text AS total, count(*) FILTER (WHERE status='active')::text AS active FROM darkwatch_monitors`,
    );
    const prov = await db.one<{ connected: string; awaiting: string; total: string }>(
      `SELECT count(*) FILTER (WHERE status='connected')::text AS connected,
              count(*) FILTER (WHERE status='awaiting_credentials')::text AS awaiting,
              count(*)::text AS total FROM darkwatch_providers`,
    );
    const intelTotals = await db.one<{ total: string; new7: string; simulated: string }>(
      `SELECT count(*)::text AS total,
              count(*) FILTER (WHERE detected_at > now() - interval '7 days')::text AS new7,
              count(*) FILTER (WHERE simulated)::text AS simulated
       FROM darkwatch_intel`,
    );
    const byCat = await db.query<{ category: string; n: string }>(
      `SELECT category, count(*)::text AS n FROM darkwatch_intel GROUP BY category`,
    );
    const bySev = await db.query<{ severity: string; n: string }>(
      `SELECT severity, count(*)::text AS n FROM darkwatch_intel GROUP BY severity`,
    );
    const byVer = await db.query<{ verification: string; n: string }>(
      `SELECT verification, count(*)::text AS n FROM darkwatch_intel GROUP BY verification`,
    );
    const cases = await db.one<{ open: string; total: string }>(
      `SELECT count(*) FILTER (WHERE status IN ('open','investigating'))::text AS open, count(*)::text AS total FROM darkwatch_cases`,
    );
    const top = await db.query<{
      id: string; title: string; category: IntelCategory; severity: Severity;
      confidence: string; verification: string; simulated: boolean; detected_at: string;
    }>(
      `SELECT id, title, category, severity, confidence, verification, simulated, detected_at
       FROM darkwatch_intel
       ORDER BY (array_position(ARRAY['critical','high','medium','low','info'], severity)) ASC, detected_at DESC
       LIMIT 8`,
    );

    const toMap = (rows: { n: string }[], key: string) =>
      Object.fromEntries(rows.map((r) => [(r as Record<string, string>)[key], Number(r.n)]));

    const bySeverity = toMap(bySev, "severity");
    const totalConnected = Number(prov.connected);

    // Data-backed recommendations only.
    const recommended: string[] = [];
    if (Number(mon.active) === 0) recommended.push("Add the organisation domains and brands you want to monitor.");
    if (totalConnected === 0) recommended.push("Connect an intelligence provider to begin collecting exposure data.");
    if ((bySeverity.critical ?? 0) > 0) recommended.push(`Review ${bySeverity.critical} critical exposure alert(s) and open a response case.`);
    if ((bySeverity.high ?? 0) > 0) recommended.push(`Triage ${bySeverity.high} high-severity exposure alert(s).`);
    if (Number(intelTotals.simulated) > 0 && Number(intelTotals.simulated) === Number(intelTotals.total)) {
      recommended.push("All current intelligence is simulated demonstration data — connect a licensed provider for real intelligence.");
    }

    return {
      monitors: { total: Number(mon.total), active: Number(mon.active) },
      providers: { connected: totalConnected, awaitingCredentials: Number(prov.awaiting), total: Number(prov.total) },
      intel: {
        total: Number(intelTotals.total), newLast7d: Number(intelTotals.new7), simulated: Number(intelTotals.simulated),
        byCategory: toMap(byCat, "category"), bySeverity, byVerification: toMap(byVer, "verification"),
      },
      cases: { open: Number(cases.open), total: Number(cases.total) },
      topExposures: top.map((t) => ({
        id: t.id, title: t.title, category: t.category, severity: t.severity,
        confidence: t.confidence, verification: t.verification, simulated: t.simulated, detectedAt: t.detected_at,
      })),
      recommendedActions: recommended,
      simulatedOnly: Number(intelTotals.total) > 0 && Number(intelTotals.simulated) === Number(intelTotals.total),
      generatedAt: new Date().toISOString(),
    };
  });
}
