import { api, type ProofOverview, type Snapshot, type Trend, type Forecast, type Run } from "../api.js";
import { useAsync } from "../hooks.js";
import { PageHead, Card, Tile, ScoreGauge, SeverityBar, Sparkline, Badge, Loading, ErrorNote, Empty } from "../components/ui.js";
import { relTime, titleCase } from "../format.js";

interface Combined {
  proof: ProofOverview | null;
  snapshots: Snapshot[];
  trend: Trend | null;
  latestSnapshot: Snapshot | null;
  forecast: Forecast | null;
  runs: Run[];
}

async function loadOverview(): Promise<Combined> {
  const [proof, arena, forecast, engine] = await Promise.allSettled([
    api.proofOverview(),
    api.snapshots(),
    api.listForecasts(),
    api.listRuns(),
  ]);
  return {
    proof: proof.status === "fulfilled" ? proof.value : null,
    snapshots: arena.status === "fulfilled" ? arena.value.snapshots : [],
    trend: arena.status === "fulfilled" ? arena.value.trend : null,
    latestSnapshot: arena.status === "fulfilled" ? arena.value.latest : null,
    forecast: forecast.status === "fulfilled" ? forecast.value.latest : null,
    runs: engine.status === "fulfilled" ? engine.value.runs : [],
  };
}

export function Overview() {
  const { data, loading, error } = useAsync(loadOverview, []);

  if (loading) return <><PageHead eyebrow="Command centre" title="Security posture overview" /><Loading /></>;
  if (error) return <><PageHead eyebrow="Command centre" title="Security posture overview" /><ErrorNote message={error} /></>;
  const d = data!;

  const score = d.latestSnapshot?.score ?? d.proof?.score.score ?? 0;
  const grade = d.latestSnapshot?.grade;
  const bySeverity = d.proof?.score.bySeverity ?? { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  const history = [...d.snapshots].reverse().map((s) => s.score);
  const recentRuns = d.runs.slice(0, 5);

  const hasAnything = (d.proof?.totals.evidence ?? 0) > 0 || d.runs.length > 0 || d.snapshots.length > 0;

  return (
    <>
      <PageHead
        eyebrow="Command centre"
        title="Security posture overview"
        sub="A single view across assessment, validation, risk and evidence for your organisation."
      />

      {!hasAnything ? (
        <Empty
          title="Your command centre is ready"
          hint="Nothing has been assessed yet. Authorise a scope and run your first assessment in Engine — findings flow automatically into Proof as signed evidence, then into Arena and Forecast."
          action={<a className="ofs-btn ofs-btn--primary" href="#/engine/scopes">Create an authorisation scope</a>}
        />
      ) : (
        <div className="cx-stack">
          <div className="cx-grid cx-grid--2" style={{ gridTemplateColumns: "minmax(280px, 360px) 1fr" }}>
            <Card title="Offensor Score">
              <div className="cx-row" style={{ justifyContent: "center", padding: "var(--ofs-sp-3) 0 var(--ofs-sp-4)" }}>
                <ScoreGauge score={score} {...(grade ? { grade } : {})} />
              </div>
              <div className="cx-row cx-row--between">
                <span className="cx-muted">Trend</span>
                {d.trend ? <Badge kind={d.trend.direction}>{titleCase(d.trend.direction)}{d.trend.samples >= 2 ? ` (${d.trend.delta >= 0 ? "+" : ""}${d.trend.delta})` : ""}</Badge> : <Badge kind="insufficient_data" />}
              </div>
              {history.length >= 2 ? <div style={{ marginTop: 14 }}><Sparkline values={history} /></div> : null}
            </Card>

            <div className="cx-stack">
              <div className="cx-grid cx-grid--kpi">
                <Tile label="Evidence records" value={d.proof?.totals.evidence ?? 0} meta={d.proof ? `${d.proof.freshness.fresh} fresh · ${d.proof.freshness.stale} stale` : undefined} />
                <Tile label="Open · proven" value={d.proof?.score.openProven ?? 0} meta="exploitable, validated" />
                <Tile label="Assessment runs" value={d.runs.length} meta={`${d.runs.filter((r) => r.status === "completed").length} completed`} />
                <Tile label="Readiness tier" value={d.forecast ? d.forecast.tierLabel : "—"} meta={d.forecast ? `${d.forecast.confidence} confidence` : "no forecast yet"} />
              </div>
              <Card title="Findings by severity">
                <SeverityBar counts={bySeverity} />
              </Card>
            </div>
          </div>

          <Card title="Recent assessment activity" actions={<a className="ofs-btn ofs-btn--ghost ofs-btn--sm" href="#/engine/runs">View all</a>} pad0>
            {recentRuns.length === 0 ? (
              <div style={{ padding: "var(--ofs-sp-5)" }}><span className="cx-muted">No runs yet.</span></div>
            ) : (
              <table className="cx-table">
                <thead><tr><th>Run</th><th>Domain</th><th>Status</th><th>Findings</th><th>When</th></tr></thead>
                <tbody>
                  {recentRuns.map((r) => (
                    <tr key={r.id} className="is-link" onClick={() => { window.location.hash = `#/engine/runs/${r.id}`; }}>
                      <td style={{ fontWeight: 500 }}>{r.name}</td>
                      <td className="cx-muted">{titleCase(r.domain)}</td>
                      <td><Badge kind={r.status} /></td>
                      <td className="cx-mono">{r.summary.findings ?? 0}</td>
                      <td className="cx-muted">{relTime(r.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
