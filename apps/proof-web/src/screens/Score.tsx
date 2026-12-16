import { api } from "../api.js";
import { useAsync } from "../hooks.js";
import { PageHeader } from "../components/Shell.js";
import { ScoreGauge, SeverityBar, Skeleton } from "../components/ui.js";

export function Score() {
  const { data, loading, error } = useAsync(() => api.score(), []);

  return (
    <>
      <PageHeader
        eyebrow="Posture"
        title="Offensor Score"
        sub="A transparent, deterministic reference model that turns your current evidence into one figure — always traceable to the findings behind it."
      />
      {error ? <div className="ofs-card proof-error">{error}</div> : null}
      {loading || !data ? (
        <div className="ofs-card"><Skeleton height={200} /></div>
      ) : (
        <div className="ofs-stack">
          <div className="ofs-card">
            <div className="proof-gauge">
              <ScoreGauge score={data.score.score} />
              <div className="proof-gauge__detail ofs-stack">
                <SeverityBar counts={data.score.bySeverity} />
                <div className="proof-metricgrid">
                  <div className="proof-metric"><span className="proof-metric__k">Model</span><span className="proof-metric__v">{data.score.modelVersion}</span></div>
                  <div className="proof-metric"><span className="proof-metric__k">Findings scored</span><span className="proof-metric__v">{data.score.findings}</span></div>
                  <div className="proof-metric"><span className="proof-metric__k">Open &amp; proven</span><span className="proof-metric__v">{data.score.openProven}</span></div>
                  <div className="proof-metric"><span className="proof-metric__k">Verified fixed</span><span className="proof-metric__v">{data.score.verifiedFixed}</span></div>
                  <div className="proof-metric"><span className="proof-metric__k">Evidence coverage</span><span className="proof-metric__v">{Math.round(data.score.evidenceCoverage * 100)}%</span></div>
                  <div className="proof-metric"><span className="proof-metric__k">Generated</span><span className="proof-metric__v">{new Date(data.score.generatedAt).toLocaleTimeString()}</span></div>
                </div>
              </div>
            </div>
          </div>

          <div className="ofs-card">
            <div className="ofs-card__title">How the score is built</div>
            <p className="ofs-muted" style={{ marginTop: 0, fontSize: 14, maxWidth: "70ch" }}>
              Each finding contributes a penalty from a fixed 1000-point ceiling, weighted by severity
              (critical 400 · high 200 · medium 80 · low 20 · info 0) and adjusted by status: open &amp; proven
              at full weight, open &amp; unproven at half, accepted at half, claimed-fixed-without-retest at a
              quarter, and retest-verified fixes at zero. The model performs no I/O and no crypto — verify
              records first, then score only trusted evidence. It is Offensor's open reference model, not an
              industry standard and not a certification.
            </p>
            <p className="ofs-muted" style={{ fontSize: 13 }}>Contributing records: <span className="ofs-mono">{data.score.contributing.length}</span></p>
          </div>
        </div>
      )}
    </>
  );
}
