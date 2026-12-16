import { api } from "../api.js";
import { useAsync } from "../hooks.js";
import { PageHeader } from "../components/Shell.js";
import { ScoreGauge, SeverityBar, StatTile, Skeleton } from "../components/ui.js";
import { Link } from "../router.js";

export function Overview() {
  const { data, loading, error } = useAsync(() => api.overview(), []);

  return (
    <>
      <PageHeader
        eyebrow="Offensor Proof"
        title="Evidence overview"
        sub="A live, signed picture of what has been proven against your estate — scored, aged and traceable to the exact findings behind it."
        actions={<Link to="#/exports" className="ofs-btn ofs-btn--primary ofs-btn--sm">Export evidence</Link>}
      />

      {error ? <div className="ofs-card proof-error">{error}</div> : null}

      {loading || !data ? (
        <div className="ofs-stack">
          <div className="ofs-card"><Skeleton height={160} /></div>
          <div className="proof-tiles">{[0, 1, 2, 3].map((i) => <div key={i} className="proof-tile"><Skeleton height={60} /></div>)}</div>
        </div>
      ) : (
        <div className="ofs-stack">
          <div className="ofs-card">
            <div className="proof-gauge">
              <ScoreGauge score={data.score.score} />
              <div className="proof-gauge__detail ofs-stack" style={{ gap: "var(--ofs-sp-3)" }}>
                <div>
                  <div className="ofs-card__title" style={{ marginBottom: 2 }}>Offensor Score</div>
                  <p className="ofs-muted" style={{ margin: 0, fontSize: 13 }}>
                    Reference posture model <span className="proof-code">{data.score.modelVersion}</span> over {data.score.findings} current finding{data.score.findings === 1 ? "" : "s"}.
                    Higher is stronger. Not a certification.
                  </p>
                </div>
                <SeverityBar counts={data.score.bySeverity} />
              </div>
            </div>
          </div>

          <div className="proof-tiles">
            <StatTile label="Current evidence" value={data.totals.evidence} meta={<Link className="proof-link" to="#/evidence">Open repository →</Link>} />
            <StatTile label="Open & proven" value={data.score.openProven} meta="Validated, exploitable, unremediated" />
            <StatTile label="Verified fixed" value={data.score.verifiedFixed} meta="Remediation confirmed by retest" />
            <StatTile label="Evidence coverage" value={`${Math.round(data.score.evidenceCoverage * 100)}%`} meta="Findings carrying artefacts" />
          </div>

          <div className="ofs-grid ofs-grid--3">
            <div className="ofs-card">
              <div className="ofs-card__title">Freshness</div>
              <div className="proof-metricgrid" style={{ gridTemplateColumns: "1fr" }}>
                <div className="proof-metric"><span className="proof-metric__k">Fresh (≤30d)</span><span className="proof-metric__v">{data.freshness.fresh}</span></div>
                <div className="proof-metric"><span className="proof-metric__k">Aging (≤90d)</span><span className="proof-metric__v">{data.freshness.aging}</span></div>
                <div className="proof-metric"><span className="proof-metric__k">Stale (&gt;90d)</span><span className="proof-metric__v">{data.freshness.stale}</span></div>
              </div>
            </div>
            <div className="ofs-card">
              <div className="ofs-card__title">Finding status</div>
              <div className="proof-metricgrid" style={{ gridTemplateColumns: "1fr" }}>
                <div className="proof-metric"><span className="proof-metric__k">Open</span><span className="proof-metric__v">{data.totals.byStatus.open ?? 0}</span></div>
                <div className="proof-metric"><span className="proof-metric__k">Fixed</span><span className="proof-metric__v">{data.totals.byStatus.fixed ?? 0}</span></div>
                <div className="proof-metric"><span className="proof-metric__k">Accepted</span><span className="proof-metric__v">{data.totals.byStatus.accepted ?? 0}</span></div>
              </div>
            </div>
            <div className="ofs-card">
              <div className="ofs-card__title">Signing key</div>
              {data.signingKey ? (
                <div className="ofs-stack" style={{ gap: 8 }}>
                  <span className={`ofs-pill ${data.signingKey.status === "active" ? "ofs-pill--success" : "ofs-pill--medium"}`}>{data.signingKey.status}</span>
                  <div className="proof-code">{data.signingKey.id}</div>
                  <Link className="proof-link" to="#/keys">Manage keys →</Link>
                </div>
              ) : (
                <p className="ofs-muted" style={{ margin: 0 }}>No signing key yet — one is created on first ingest.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
