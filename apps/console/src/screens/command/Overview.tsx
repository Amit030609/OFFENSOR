import { useState } from "react";
import { api, type PanelStatus, type ProductPanel } from "../../api.js";
import { useAuth } from "../../auth.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Tile, Badge, SeverityBar, ScoreGauge, Donut, Loading, ErrorNote, Empty } from "../../components/ui.js";
import { relTime, titleCase } from "../../format.js";
import { navigate } from "../../router.js";

const PANEL_BADGE: Record<PanelStatus, string> = { ok: "ok", attention: "running", critical: "failed", no_data: "neutral" };
const PANEL_WORD: Record<PanelStatus, string> = { ok: "Healthy", attention: "Attention", critical: "Critical", no_data: "No data" };
const SEV_BADGE: Record<string, string> = { critical: "failed", high: "declining", medium: "running", low: "neutral", info: "neutral" };

/**
 * The Command Centre — one organisation-wide security view across every
 * Offensor product. Executives see the headline posture, what needs a decision
 * and the top risks; technical users get every product panel with its real
 * metrics. Both read the SAME tenant-scoped data (the toggle is presentation
 * only); nothing here is invented, and products with no data say so plainly.
 */
export function Overview() {
  const { session } = useAuth();
  const defaultView: "executive" | "technical" = (session?.role === "owner" || session?.role === "admin") ? "executive" : "technical";
  const [view, setView] = useState<"executive" | "technical">(defaultView);

  const overview = useAsync(() => api.commandOverview(), []);
  const risk = useAsync(() => api.commandRisk(5), []);
  const notifs = useAsync(() => api.commandNotifications(true), []);

  const p = overview.data?.posture;
  const topRisks = risk.data?.risk.items ?? [];
  const unread = notifs.data?.notifications.unread ?? 0;

  const SEV_COLOURS: Record<string, string> = {
    critical: "var(--ofs-critical)", high: "var(--ofs-high)", medium: "var(--ofs-medium)",
    low: "var(--ofs-low)", info: "var(--ofs-info)",
  };

  const Toggle = (
    <div className="cx-seg" role="tablist" aria-label="View">
      <button className={`cx-seg__btn${view === "executive" ? " is-active" : ""}`} onClick={() => setView("executive")}>Executive</button>
      <button className={`cx-seg__btn${view === "technical" ? " is-active" : ""}`} onClick={() => setView("technical")}>Technical</button>
    </div>
  );

  return (
    <>
      <PageHead
        eyebrow="Command Centre"
        title="Unified security overview"
        sub="One organisation-wide view across Engine, Arena, Forecast, Proof, Compliance, Trust, Sovereign, Elite, Labs, Partners and DarkWatch. Every figure is drawn live from the product that owns it — nothing here is duplicated or invented, and a product with no data yet is shown as such."
        actions={Toggle}
      />

      {overview.loading ? <Loading /> : overview.error ? <ErrorNote message={overview.error} /> : p ? (
        <>
          {p.exposure.simulatedOnly && p.exposure.openFindings > 0 ? (
            <div className="ofs-note" style={{ padding: "10px 14px", borderRadius: 8, background: "#fff7e6", border: "1px solid #f0c674", color: "#7a5900", fontSize: 13, marginBottom: 14 }}>
              <strong>Demonstration data present.</strong> Some exposure below comes from the built-in <em>simulated demo</em> source and is flagged as such; it is not real intelligence.
            </div>
          ) : null}

          {/* KPI band — every figure derived live from the aggregated posture */}
          {(() => {
            const healthy = p.products.filter((x) => x.status === "ok").length;
            const attention = p.products.filter((x) => x.status === "attention" || x.status === "critical").length;
            const connected = p.products.filter((x) => x.status !== "no_data").length;
            return (
              <div className="cx-grid cx-grid--kpi" style={{ marginBottom: "var(--ofs-sp-4)" }}>
                <Tile label="Open exposure" value={p.exposure.openFindings} meta="findings with real severity" {...(p.exposure.openFindings > 0 ? { } : {})} />
                <Tile label="Products healthy" value={`${healthy}/${connected || p.products.length}`} meta="connected & nominal" />
                <Tile label="Need attention" value={attention} meta={attention > 0 ? "action recommended" : "all clear"} />
                <Tile label="Unread alerts" value={unread} meta={unread > 0 ? "awaiting review" : "inbox clear"} />
              </div>
            );
          })()}

          {/* Headline posture + exposure */}
          <div className="cx-grid cx-grid--2">
            <Card title="Overall posture">
              <div style={{ display: "flex", gap: 20, alignItems: "center", flexWrap: "wrap" }}>
                {p.overall.basis === "insufficient_data" || p.overall.score === null ? (
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 600 }}>Insufficient data</div>
                    <p className="cx-hint" style={{ margin: "4px 0 0" }}>Capture a posture snapshot or ingest signed evidence to establish a baseline score.</p>
                  </div>
                ) : (
                  <>
                    <ScoreGauge score={p.overall.score} {...(p.overall.grade ? { grade: p.overall.grade } : {})} />
                    <div>
                      <div style={{ fontSize: 13, color: "var(--ofs-muted,#6b6b6b)" }}>Basis</div>
                      <div style={{ fontWeight: 600 }}>{p.overall.basis === "arena_snapshot" ? "Arena posture snapshot" : "Proof evidence score"}</div>
                      <div style={{ marginTop: 8 }}><Badge kind={p.overall.direction === "declining" ? "failed" : p.overall.direction === "improving" ? "ok" : "neutral"}>{titleCase(p.overall.direction.replace(/_/g, " "))}</Badge></div>
                    </div>
                  </>
                )}
              </div>
            </Card>

            <Card title="Consolidated open exposure">
              {p.exposure.openFindings > 0 ? (
                <div style={{ display: "flex", gap: 20, alignItems: "center", flexWrap: "wrap" }}>
                  <Donut
                    caption="open"
                    segments={(["critical", "high", "medium", "low", "info"] as const).map((k) => ({ label: titleCase(k), value: p.exposure.bySeverity[k] ?? 0, color: SEV_COLOURS[k]! }))}
                  />
                  <div style={{ flex: "1 1 200px", minWidth: 180 }}>
                    <div className="cx-hint" style={{ marginBottom: 8 }}>Proof evidence + DarkWatch intel</div>
                    <SeverityBar counts={p.exposure.bySeverity} />
                  </div>
                </div>
              ) : (
                <>
                  <Tile label="Open findings (real severity)" value={0} meta="Proof evidence + DarkWatch intel" />
                  <p className="cx-muted" style={{ margin: "12px 0 0" }}>No open exposure with record-level severity.</p>
                </>
              )}
              <div style={{ marginTop: 12, display: "flex", gap: 8 }}>
                <button className="ofs-btn ofs-btn--ghost" onClick={() => navigate("#/command/findings")}>All findings</button>
                <button className="ofs-btn ofs-btn--ghost" onClick={() => navigate("#/command/alerts")}>
                  Alerts{unread > 0 ? ` (${unread})` : ""}
                </button>
              </div>
            </Card>
          </div>

          {/* Executive: attention + top risks. Technical: every product panel. */}
          {view === "executive" ? (
            <div className="cx-grid cx-grid--2">
              <Card title="Needs attention" pad0>
                {renderAttention(p.products)}
              </Card>
              <Card title="Top risks" pad0>
                {risk.loading ? <div style={{ padding: 16 }}><Loading /></div> : topRisks.length === 0 ? (
                  <p className="cx-muted" style={{ padding: "16px 20px", margin: 0 }}>No open risks ranked yet.</p>
                ) : (
                  <table className="cx-table">
                    <thead><tr><th>Finding</th><th>Severity</th><th>Score</th></tr></thead>
                    <tbody>
                      {topRisks.map((r) => (
                        <tr key={r.id} style={{ cursor: "pointer" }} onClick={() => navigate("#/command/risk")}>
                          <td>{r.title}{r.simulated ? <Badge kind="draft">simulated</Badge> : null}<div className="cx-hint">{titleCase(r.product)} · {relTime(r.detectedAt)}</div></td>
                          <td><Badge kind={SEV_BADGE[r.severity] ?? "neutral"}>{titleCase(r.severity)}</Badge></td>
                          <td className="cx-mono">{r.priorityScore}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </Card>
            </div>
          ) : (
            <Card title="Products" pad0>
              <div className="cx-grid cx-grid--3" style={{ padding: "var(--ofs-sp-4) var(--ofs-sp-5)" }}>
                {p.products.map((panel) => (
                  <div key={panel.key} className="cx-panel" style={{ cursor: "pointer", border: "1px solid var(--ofs-border,#e5e5e5)", borderRadius: 10, padding: 14 }} onClick={() => navigate(panel.to)}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                      <strong>{panel.label}</strong>
                      <Badge kind={PANEL_BADGE[panel.status]}>{PANEL_WORD[panel.status]}</Badge>
                    </div>
                    <div style={{ fontSize: 13, color: "var(--ofs-muted,#6b6b6b)", marginBottom: panel.metrics.length ? 8 : 0 }}>{panel.headline}</div>
                    {panel.status === "no_data" ? (
                      <div className="cx-hint">{panel.emptyHint}</div>
                    ) : (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                        {panel.metrics.map((m, i) => (
                          <div key={i} style={{ fontSize: 12 }}>
                            <div style={{ color: "var(--ofs-muted,#6b6b6b)" }}>{m.label}</div>
                            <div className="cx-mono" style={{ fontSize: 14 }}>{m.value}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}

          <p className="cx-hint" style={{ display: "flex", alignItems: "center", gap: 8, marginTop: "var(--ofs-sp-5)" }}>
            <span className="cx-live-dot" aria-hidden /> Live · generated {relTime(p.generatedAt)}. The Command Centre reads every product live; it is a view, not a separate store.
          </p>
        </>
      ) : <Empty title="No data" hint="Could not load the Command Centre overview." />}
    </>
  );
}

function renderAttention(products: ProductPanel[]) {
  const flagged = products.filter((p) => p.status === "attention" || p.status === "critical");
  if (flagged.length === 0) {
    return <p className="cx-muted" style={{ padding: "16px 20px", margin: 0 }}>Nothing needs attention right now across your connected products.</p>;
  }
  return (
    <table className="cx-table">
      <thead><tr><th>Product</th><th>Status</th><th>Detail</th></tr></thead>
      <tbody>
        {flagged.map((p) => (
          <tr key={p.key} style={{ cursor: "pointer" }} onClick={() => navigate(p.to)}>
            <td><strong>{p.label}</strong></td>
            <td><Badge kind={PANEL_BADGE[p.status]}>{PANEL_WORD[p.status]}</Badge></td>
            <td className="cx-muted">{p.headline}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
