import { api } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Tile, Badge, ScoreGauge, Sparkline, SeverityBar, Loading, ErrorNote, Empty, useToast } from "../../components/ui.js";
import { relTime, titleCase } from "../../format.js";

async function load() {
  const [snaps, bench] = await Promise.allSettled([api.snapshots(), api.benchmark()]);
  return {
    snaps: snaps.status === "fulfilled" ? snaps.value : { snapshots: [], latest: null, trend: { direction: "insufficient_data" as const, delta: 0, samples: 0 } },
    bench: bench.status === "fulfilled" ? bench.value.benchmark : null,
  };
}

export function Posture() {
  const { data, loading, error, reload } = useAsync(load, []);
  const toast = useToast();

  async function capture() {
    try { await api.captureSnapshot(); toast.push("ok", "Posture snapshot captured"); reload(); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
  }

  return (
    <>
      <PageHead
        eyebrow="Arena"
        title="Posture & benchmark"
        sub="Point-in-time posture captured from signed evidence, tracked over time and compared — honestly — against your peers."
        actions={<button className="ofs-btn ofs-btn--primary" onClick={() => void capture()}>Capture snapshot</button>}
      />
      {loading ? <Loading /> : error ? <ErrorNote message={error} /> : (() => {
        const { snaps, bench } = data!;
        if (!snaps.latest) {
          return <Empty title="No posture captured yet" hint="Capture a snapshot to record your Offensor Score and finding profile. Capture regularly to build a trend and unlock benchmarking." action={<button className="ofs-btn ofs-btn--primary" onClick={() => void capture()}>Capture first snapshot</button>} />;
        }
        const latest = snaps.latest;
        const history = [...snaps.snapshots].reverse().map((s) => s.score);
        return (
          <div className="cx-stack">
            <div className="cx-grid cx-grid--2" style={{ gridTemplateColumns: "minmax(280px,360px) 1fr" }}>
              <Card title="Current posture">
                <div className="cx-row" style={{ justifyContent: "center", padding: "var(--ofs-sp-3) 0" }}>
                  <ScoreGauge score={latest.score} grade={latest.grade} />
                </div>
                <p className="cx-muted" style={{ textAlign: "center", margin: 0 }}>{latest.gradeLabel}</p>
                <div className="cx-row cx-row--between" style={{ marginTop: 14 }}>
                  <span className="cx-muted">Trend</span>
                  <Badge kind={snaps.trend.direction}>{titleCase(snaps.trend.direction)}{snaps.trend.samples >= 2 ? ` (${snaps.trend.delta >= 0 ? "+" : ""}${snaps.trend.delta})` : ""}</Badge>
                </div>
                {history.length >= 2 ? <div style={{ marginTop: 12 }}><Sparkline values={history} /></div> : <p className="cx-hint" style={{ marginTop: 10 }}>Capture more snapshots to chart a trend.</p>}
              </Card>
              <div className="cx-stack">
                <div className="cx-grid cx-grid--kpi">
                  <Tile label="Findings" value={latest.findings} />
                  <Tile label="Open · proven" value={latest.openProven} />
                  <Tile label="Retest-verified" value={latest.verifiedFixed} />
                  <Tile label="Evidence coverage" value={`${Math.round(latest.evidenceCoverage * 100)}%`} />
                </div>
                <Card title="Severity profile"><SeverityBar counts={latest.bySeverity} /></Card>
              </div>
            </div>

            <Card title="Peer benchmark" actions={<span className="cx-hint">anonymised · {bench?.source}</span>}>
              {!bench || bench.status === "insufficient_peers" ? (
                <p className="cx-muted" style={{ margin: 0 }}>
                  Not enough peers in the cohort to publish a percentile yet{bench ? ` (cohort of ${bench.cohortSize})` : ""}. Offensor only reports a benchmark once there are enough participating organisations — we never manufacture an industry average.
                </p>
              ) : (
                <div className="cx-grid cx-grid--kpi">
                  <Tile label="Your percentile" value={`${bench.percentile}th`} meta={`vs ${bench.cohortSize} peers`} />
                  <Tile label="Cohort median" value={bench.cohort?.median ?? "—"} />
                  <Tile label="Cohort range" value={`${bench.cohort?.min}–${bench.cohort?.max}`} />
                </div>
              )}
            </Card>

            <Card title="Snapshot history" pad0>
              <table className="cx-table">
                <thead><tr><th>Captured</th><th>Score</th><th>Grade</th><th>Findings</th><th>Open · proven</th></tr></thead>
                <tbody>
                  {snaps.snapshots.map((s) => (
                    <tr key={s.id}>
                      <td className="cx-muted">{relTime(s.capturedAt)}</td>
                      <td className="cx-mono" style={{ fontWeight: 600 }}>{s.score}</td>
                      <td><Badge kind="neutral">{s.grade}</Badge></td>
                      <td className="cx-mono">{s.findings}</td>
                      <td className="cx-mono">{s.openProven}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </div>
        );
      })()}
    </>
  );
}
