import { api, type ExposureInsight } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Tile, Badge, Loading, ErrorNote, Empty } from "../../components/ui.js";
import { titleCase, relTime } from "../../format.js";

const SEV_ORDER = ["critical", "high", "medium", "low", "info"] as const;
const BASIS_BADGE: Record<string, string> = { observed: "ok", inferred: "running", unverified: "neutral" };
const TYPE_LABEL: Record<string, string> = {
  observed_fact: "Observed fact", prioritised_risk: "Prioritised risk", exposure_pattern: "Pattern",
  inference: "Inference", recommendation: "Recommendation",
};

/**
 * CTEM + EASM command view. Aggregates the tenant's real external attack
 * surface and exposures, and presents the grounded, AI-labelled intelligence
 * narrative. Demonstration (simulated) data is always flagged.
 */
export function ExposureOverview() {
  const ov = useAsync(() => api.exposureOverview(), []);
  const intel = useAsync(() => api.exposureIntelligence(), []);
  const o = ov.data?.overview;

  return (
    <>
      <PageHead
        eyebrow="Continuous Threat Exposure Management"
        title="Exposure overview"
        sub="Your discovered external attack surface and prioritised exposures, with an evidence-grounded intelligence summary. Discovery only ever runs within a verified, authorised scope."
      />

      {ov.loading ? <Loading /> : ov.error ? <ErrorNote message={ov.error} /> : o ? (
        !o.hasData ? (
          <Empty title="No exposure data yet" hint="Verify a scope and run discovery (Scopes & sources) to build your attack-surface inventory." />
        ) : (
          <>
            {o.containsSimulated ? (
              <Card><Badge kind="neutral">Demonstration data</Badge> <span className="cx-hint">Some records below are simulated and clearly flagged. They are never mixed with verified real findings.</span></Card>
            ) : null}

            <div className="cx-grid cx-grid--3">
              <Tile label="Surface assets" value={o.surface.total} meta={`${o.surface.simulated} simulated`} />
              <Tile label="Open exposures" value={o.exposures.open} meta={`${o.exposures.total} total`} />
              <Tile label="KEV-flagged" value={o.exposures.kev} meta="known exploited" />
              <Tile label="Returned" value={o.exposures.returned} meta="reappeared after fix" />
              <Tile label="Verified scopes" value={`${o.scopes.verified}/${o.scopes.total}`} meta="authorised targets" />
              <Tile label="Connected sources" value={o.sources.connected} meta="discovery sources" />
            </div>

            <div className="cx-grid cx-grid--2">
              <Card title="Exposures by severity">
                <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                  {SEV_ORDER.map((s) => (
                    <li key={s} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderTop: "1px solid var(--ofs-border,#eee)" }}>
                      <span><Badge kind={s === "critical" || s === "high" ? "failed" : s === "medium" ? "running" : "neutral"}>{titleCase(s)}</Badge></span>
                      <strong>{o.exposures.bySeverity[s] ?? 0}</strong>
                    </li>
                  ))}
                </ul>
              </Card>
              <Card title="CTEM lifecycle">
                <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                  {(["discovered", "prioritised", "validated", "mobilised", "verified", "accepted", "returned"] as const).map((k) => (
                    <li key={k} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderTop: "1px solid var(--ofs-border,#eee)" }}>
                      <span className="cx-hint">{titleCase(k)}</span>
                      <strong>{o.exposures.byLifecycle[k] ?? 0}</strong>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          </>
        )
      ) : null}

      <IntelPanel loading={intel.loading} error={intel.error} data={intel.data?.intelligence} />
    </>
  );
}

function IntelPanel({ loading, error, data }: {
  loading: boolean; error: string | null;
  data: Awaited<ReturnType<typeof api.exposureIntelligence>>["intelligence"] | undefined;
}) {
  return (
    <Card title={<span>Exposure intelligence <Badge kind="running">AI-assisted</Badge></span>}>
      {loading ? <Loading /> : error ? <ErrorNote message={error} /> : data ? (
        <>
          <p className="cx-hint" style={{ marginTop: 0 }}>{data.aiLabel}</p>
          <p style={{ fontSize: 14 }}>{data.narrative}</p>
          {data.insights.length === 0 ? null : (
            <ul style={{ listStyle: "none", margin: "8px 0 0", padding: 0 }}>
              {data.insights.map((i) => <InsightRow key={i.id} insight={i} />)}
            </ul>
          )}
          <p className="cx-hint" style={{ marginTop: 14 }}><strong>How to read this.</strong> {data.disclaimer}</p>
          <p className="cx-hint"><strong>Safeguards.</strong> {data.safeguards}</p>
          <p className="cx-hint">Mode: {titleCase(data.modelMode.replace(/_/g, " "))} · generated {relTime(data.generatedAt)}{data.containsSimulated ? " · includes simulated data" : ""}</p>
        </>
      ) : null}
    </Card>
  );
}

function InsightRow({ insight }: { insight: ExposureInsight }) {
  return (
    <li style={{ padding: "10px 0", borderTop: "1px solid var(--ofs-border,#eee)" }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <Badge kind={BASIS_BADGE[insight.basis] ?? "neutral"}>{titleCase(insight.basis)}</Badge>
        <span className="cx-hint">{TYPE_LABEL[insight.type] ?? insight.type}</span>
        <span className="cx-hint">· confidence {insight.confidence}</span>
      </div>
      <div style={{ fontSize: 13, margin: "4px 0" }}>{insight.statement}</div>
      <div className="cx-hint">
        Cites: {insight.citations.map((c) => `${c.label}${c.simulated ? " (sim)" : ""}`).join("; ")}
      </div>
    </li>
  );
}
