import { api } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Tile, Badge, SeverityBar, Loading, ErrorNote, Empty } from "../../components/ui.js";
import { relTime, titleCase } from "../../format.js";
import { navigate } from "../../router.js";

const SEV_BADGE: Record<string, string> = { critical: "failed", high: "declining", medium: "running", low: "neutral", info: "neutral" };
const VERIF_LABEL: Record<string, string> = {
  unverified: "Unverified", provider_reported: "Provider-reported", corroborated: "Corroborated", confirmed: "Confirmed",
};

/**
 * DarkWatch dashboard — the first answer to "what is exposed, and how serious?".
 * Every number here is derived from stored intelligence; nothing is invented.
 * When the only connected source is the simulated demo provider, the whole view
 * is banner-labelled as demonstration data so it can never be mistaken for real
 * findings.
 */
export function Dashboard() {
  const overview = useAsync(() => api.darkwatchOverview(), []);
  const o = overview.data?.overview;

  return (
    <>
      <PageHead
        eyebrow="DarkWatch"
        title="External exposure & threat intelligence"
        sub="A continuously-monitored view of your organisation's exposure across the dark web, deep web, credential dumps, ransomware leak sites and brand-abuse channels — assembled only from lawful, licensed intelligence providers. DarkWatch never crawls criminal marketplaces and never handles cleartext credentials."
        actions={<button className="ofs-btn ofs-btn--ghost" onClick={() => navigate("#/darkwatch/monitoring")}>Configure monitoring</button>}
      />

      {overview.loading ? <Loading /> : overview.error ? <ErrorNote message={overview.error} /> : o ? (
        <>
          {o.simulatedOnly && o.intel.total > 0 ? (
            <div className="ofs-note" style={{ padding: "10px 14px", borderRadius: 8, background: "#fff7e6", border: "1px solid #f0c674", color: "#7a5900", fontSize: 13, marginBottom: 14 }}>
              <strong>Demonstration data.</strong> No licensed intelligence provider is connected yet, so every record below comes from the built-in <em>simulated demo</em> source and is clearly flagged as such. Connect a licensed provider in <a href="#/darkwatch/monitoring">Monitoring</a> to collect real intelligence.
            </div>
          ) : null}

          <Card>
            <div className="cx-grid cx-grid--4" style={{ marginBottom: 14 }}>
              <Tile label="Active monitors" value={`${o.monitors.active}`} meta={`${o.monitors.total} configured`} />
              <Tile label="Connected sources" value={`${o.providers.connected}`} meta={`${o.providers.awaitingCredentials} awaiting credentials · ${o.providers.total} available`} />
              <Tile label="Exposure findings" value={`${o.intel.total}`} meta={`${o.intel.newLast7d} new in last 7 days`} />
              <Tile label="Open cases" value={`${o.cases.open}`} meta={`${o.cases.total} total`} />
            </div>
            {o.intel.total > 0 ? (
              <>
                <div style={{ fontSize: 12, color: "var(--ofs-muted,#6b6b6b)", marginBottom: 6 }}>Findings by severity (business impact)</div>
                <SeverityBar counts={o.intel.bySeverity} />
              </>
            ) : (
              <p className="cx-muted" style={{ margin: 0 }}>No exposure findings yet. Configure monitors and connect a source, then run a collection to populate this view.</p>
            )}
          </Card>

          <div className="cx-grid cx-grid--2">
            <Card title="Top exposures" pad0>
              {o.topExposures.length === 0 ? (
                <p className="cx-muted" style={{ padding: "var(--ofs-sp-4) var(--ofs-sp-5)", margin: 0 }}>Nothing prioritised yet.</p>
              ) : (
                <table className="cx-table">
                  <thead><tr><th>Finding</th><th>Severity</th><th>Verification</th><th /></tr></thead>
                  <tbody>
                    {o.topExposures.map((e) => (
                      <tr key={e.id} style={{ cursor: "pointer" }} onClick={() => navigate("#/darkwatch/intel")}>
                        <td>
                          {e.title}
                          {e.simulated ? <Badge kind="draft">simulated</Badge> : null}
                          <div className="cx-hint">{titleCase(e.category.replace(/_/g, " "))} · {relTime(e.detectedAt)}</div>
                        </td>
                        <td><Badge kind={SEV_BADGE[e.severity] ?? "neutral"}>{titleCase(e.severity)}</Badge></td>
                        <td className="cx-muted">{VERIF_LABEL[e.verification] ?? e.verification}</td>
                        <td className="cx-muted" aria-hidden>›</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>

            <Card title="Recommended next actions">
              {o.recommendedActions.length === 0 ? (
                <p className="cx-muted" style={{ margin: 0 }}>You are up to date — no outstanding actions from current intelligence.</p>
              ) : (
                <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
                  {o.recommendedActions.map((a, i) => <li key={i}>{a}</li>)}
                </ul>
              )}
              <p className="cx-hint" style={{ marginBottom: 0 }}>Actions are derived from your current findings. DarkWatch records response intent and tracks it to closure — it never acts against third-party or customer systems automatically.</p>
            </Card>
          </div>

          <Card title="Intelligence provenance" pad0>
            <table className="cx-table">
              <thead><tr><th>Category</th><th>Findings</th></tr></thead>
              <tbody>
                {Object.keys(o.intel.byCategory).length === 0 ? (
                  <tr><td colSpan={2} className="cx-muted">No categories yet.</td></tr>
                ) : Object.entries(o.intel.byCategory).map(([cat, n]) => (
                  <tr key={cat}><td>{titleCase(cat.replace(/_/g, " "))}</td><td className="cx-mono">{n}</td></tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      ) : <Empty title="No data" hint="Could not load the DarkWatch overview." />}
    </>
  );
}
