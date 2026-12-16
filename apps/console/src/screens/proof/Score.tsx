import { api } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { navigate } from "../../router.js";
import { PageHead, Card, Tile, ScoreGauge, SeverityBar, Loading, ErrorNote, Empty, CopyHash } from "../../components/ui.js";
import { relTime, pct } from "../../format.js";

export function Score() {
  const { data, loading, error } = useAsync(() => api.proofOverview(), []);

  return (
    <>
      <PageHead
        eyebrow="Proof"
        title="Offensor Score"
        sub="A single, defensible measure of proven security posture, computed only from signed evidence — never from self-attestation."
      />
      {loading ? <Loading /> : error ? <ErrorNote message={error} /> : (() => {
        const o = data!;
        if (o.totals.evidence === 0) {
          return <Empty title="No score yet" hint="The Offensor Score is derived from signed evidence. Once your first assessment proves findings, the score and its breakdown appear here." action={<button className="ofs-btn ofs-btn--primary" onClick={() => navigate("#/engine/scopes")}>Go to Engine</button>} />;
        }
        const s = o.score;
        return (
          <div className="cx-stack">
            <div className="cx-grid cx-grid--2" style={{ gridTemplateColumns: "minmax(280px,360px) 1fr" }}>
              <Card title="Current score">
                <div className="cx-row" style={{ justifyContent: "center", padding: "var(--ofs-sp-3) 0" }}>
                  <ScoreGauge score={s.score} />
                </div>
                <p className="cx-hint" style={{ textAlign: "center", margin: 0 }}>Model {s.modelVersion}</p>
              </Card>
              <div className="cx-stack">
                <div className="cx-grid cx-grid--kpi">
                  <Tile label="Findings" value={s.findings} />
                  <Tile label="Open · proven" value={s.openProven} />
                  <Tile label="Retest-verified" value={s.verifiedFixed} />
                  <Tile label="Evidence coverage" value={pct(s.evidenceCoverage)} />
                </div>
                <Card title="Severity profile"><SeverityBar counts={s.bySeverity} /></Card>
              </div>
            </div>

            <div className="cx-grid cx-grid--2">
              <Card title="Evidence freshness">
                <div className="cx-grid cx-grid--kpi">
                  <Tile label="Fresh" value={o.freshness.fresh} meta={pct(o.freshness.freshFraction)} />
                  <Tile label="Aging" value={o.freshness.aging} />
                  <Tile label="Stale" value={o.freshness.stale} />
                </div>
                <p className="cx-hint" style={{ marginTop: 12 }}>Freshness reflects how recently evidence was issued. Stale evidence weakens the score until findings are re-assessed.</p>
              </Card>
              <Card title="Signing key">
                {o.signingKey ? (
                  <dl className="cx-kv">
                    <dt>Key ID</dt><dd><CopyHash value={o.signingKey.id} /></dd>
                    <dt>Status</dt><dd>{o.signingKey.status}</dd>
                    <dt>Created</dt><dd>{relTime(o.signingKey.createdAt)}</dd>
                  </dl>
                ) : <p className="cx-hint" style={{ margin: 0 }}>No active signing key for this organisation.</p>}
                <p className="cx-disclaimer" style={{ marginTop: 14 }}>The private signing key is held server-side and never exposed to the browser. The score shown here is computed by the server from signed records.</p>
              </Card>
            </div>
          </div>
        );
      })()}
    </>
  );
}
