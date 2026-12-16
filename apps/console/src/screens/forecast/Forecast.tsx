import { useState } from "react";
import { api, type Forecast as ForecastT } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Tile, Badge, SeverityBar, Loading, ErrorNote, Empty, useToast } from "../../components/ui.js";
import { relTime, titleCase } from "../../format.js";

export function Forecast() {
  const { data, loading, error, reload } = useAsync(() => api.listForecasts(), []);
  const [horizon, setHorizon] = useState(90);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  async function generate() {
    setBusy(true);
    try { await api.generateForecast(horizon); toast.push("ok", `Forecast generated (${horizon}-day horizon)`); reload(); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(false); }
  }

  return (
    <>
      <PageHead
        eyebrow="Forecast"
        title="Posture forecast"
        sub="Model-based projections of where your Offensor Score could move, under stated assumptions. These are scenarios, not guarantees."
        actions={
          <div className="cx-row">
            <select className="ofs-select" value={horizon} onChange={(e) => setHorizon(Number(e.target.value))} aria-label="Horizon">
              <option value={30}>30 days</option>
              <option value={60}>60 days</option>
              <option value={90}>90 days</option>
              <option value={180}>180 days</option>
            </select>
            <button className="ofs-btn ofs-btn--primary" onClick={() => void generate()} disabled={busy}>{busy ? "Generating…" : "Generate forecast"}</button>
          </div>
        }
      />
      {loading ? <Loading /> : error ? <ErrorNote message={error} /> : (() => {
        const latest = data!.latest;
        if (!latest) return <Empty title="No forecast yet" hint="Generate a forecast to project your posture forward under hold and trend scenarios. Projections become more confident as you capture more posture snapshots over time." action={<button className="ofs-btn ofs-btn--primary" onClick={() => void generate()} disabled={busy}>Generate first forecast</button>} />;
        return <ForecastView f={latest} history={data!.forecasts} />;
      })()}
    </>
  );
}

function ForecastView({ f, history }: { f: ForecastT; history: ForecastT[] }) {
  return (
    <div className="cx-stack">
      <div className="cx-grid cx-grid--kpi">
        <Tile label="Resilience tier" value={f.tierLabel} meta={titleCase(f.tier)} />
        <Tile label="Current score" value={f.basis.latestScore} meta={`${f.basis.samples} snapshot${f.basis.samples === 1 ? "" : "s"}`} />
        <Tile label="Confidence" value={<Badge kind={f.confidence === "high" ? "ok" : f.confidence === "medium" ? "running" : "insufficient_data"}>{titleCase(f.confidence)}</Badge>} />
        <Tile label="Horizon" value={`${f.horizonDays}d`} meta={f.method} />
      </div>

      <Card title="Projections" actions={<span className="cx-hint">{f.projections.length} scenario{f.projections.length === 1 ? "" : "s"}</span>}>
        <div className="cx-grid cx-grid--2">
          {f.projections.map((p) => (
            <div key={p.scenario} className="cx-tile">
              <div className="cx-row cx-row--between">
                <div className="cx-tile__label">{titleCase(p.scenario)}</div>
                <Badge kind={p.confidence === "high" ? "ok" : p.confidence === "medium" ? "running" : "insufficient_data"}>{titleCase(p.confidence)}</Badge>
              </div>
              <div className="cx-tile__value">{p.projectedScore}</div>
              <p className="cx-hint" style={{ marginTop: 4 }}>{p.assumption}</p>
              <p className="cx-disclaimer" style={{ marginTop: 8 }}>{p.disclaimer}</p>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Exposure outlook">
        <p className="cx-muted" style={{ marginTop: 0 }}>{f.exposure.statement}</p>
        <div className="cx-grid cx-grid--kpi" style={{ marginBottom: 14 }}>
          <Tile label="Open · proven" value={f.exposure.openProven} />
          <Tile label="Exposure index" value={f.exposure.exposureIndex} />
        </div>
        <SeverityBar counts={f.exposure.bySeverity} />
        <p className="cx-disclaimer" style={{ marginTop: 14 }}>{f.exposure.disclaimer}</p>
      </Card>

      <Card title="Assumptions & method">
        <ul className="cx-stack" style={{ gap: 6, paddingLeft: 18, margin: 0 }}>
          {f.assumptions.map((a, i) => <li key={i} className="cx-muted" style={{ fontSize: "var(--ofs-fs-sm)" }}>{a}</li>)}
        </ul>
        <p className="cx-disclaimer" style={{ marginTop: 14 }}>{f.disclaimer}</p>
      </Card>

      {history.length > 1 ? (
        <Card title="Earlier forecasts" pad0>
          <table className="cx-table">
            <thead><tr><th>Generated</th><th>Horizon</th><th>Tier</th><th>Confidence</th><th>Basis score</th></tr></thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id}>
                  <td className="cx-muted">{relTime(h.generatedAt)}</td>
                  <td className="cx-mono">{h.horizonDays}d</td>
                  <td>{h.tierLabel}</td>
                  <td><Badge kind={h.confidence === "high" ? "ok" : h.confidence === "medium" ? "running" : "insufficient_data"}>{titleCase(h.confidence)}</Badge></td>
                  <td className="cx-mono">{h.basis.latestScore}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : null}
    </div>
  );
}
