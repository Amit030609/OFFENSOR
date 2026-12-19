import { useState } from "react";
import { api, type PanelStatus, type ProductPanel } from "../../api.js";
import { useAuth } from "../../auth.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Badge, SeverityBar, Donut, Loading, ErrorNote, Empty, DeltaChip } from "../../components/ui.js";
import { RadialScore, AreaTrend, Timeline, SEV_COLOR } from "../../components/viz.js";
import { relTime, titleCase } from "../../format.js";
import { navigate } from "../../router.js";

const PANEL_BADGE: Record<PanelStatus, string> = { ok: "ok", attention: "running", critical: "failed", no_data: "neutral" };
const PANEL_WORD: Record<PanelStatus, string> = { ok: "Healthy", attention: "Attention", critical: "Critical", no_data: "No data" };
const SEV_BADGE: Record<string, string> = { critical: "failed", high: "declining", medium: "running", low: "neutral", info: "neutral" };
const NOTIF_COLOR: Record<string, string> = {
  critical: "var(--ofs-critical)", high: "var(--ofs-high)", medium: "var(--ofs-medium)", low: "var(--ofs-low)", info: "var(--ofs-info)",
};

/**
 * The Command Centre — OFFENSOR's signature intelligence surface. One live,
 * organisation-wide view across every product, rendered as an operating
 * environment rather than a conventional dashboard. Every figure is drawn from
 * the product that owns it; nothing is invented; demonstration data is labelled;
 * and products with no data say so plainly.
 */
export function Overview() {
  const { session } = useAuth();
  const defaultView: "executive" | "technical" = (session?.role === "owner" || session?.role === "admin") ? "executive" : "technical";
  const [view, setView] = useState<"executive" | "technical">(defaultView);

  const overview = useAsync(() => api.commandOverview(), []);
  const risk = useAsync(() => api.commandRisk(6), []);
  const notifs = useAsync(() => api.commandNotifications(false).catch(() => null), []);
  const history = useAsync(() => api.snapshots().catch(() => null), []);

  const p = overview.data?.posture;
  const topRisks = risk.data?.risk.items ?? [];
  const allNotifs = notifs.data?.notifications.items ?? [];
  const unread = notifs.data?.notifications.unread ?? 0;
  const scoreSeries = (history.data?.snapshots ?? []).map((s) => s.score);
  const trend = history.data?.trend;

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
        title="Security Command Centre"
        sub="One live, organisation-wide view across Engine, Arena, Forecast, Proof, Compliance, Trust, Sovereign, Elite, Labs, Partners, Exposure and DarkWatch. Every figure is drawn from the product that owns it — nothing here is duplicated or invented."
        actions={Toggle}
      />

      {overview.loading ? <Loading label="Assembling your intelligence picture" /> : overview.error ? <ErrorNote message={overview.error} /> : p ? (
        <>
          {p.exposure.simulatedOnly && p.exposure.openFindings > 0 ? (
            <div className="cx-error" style={{ marginBottom: 16, borderColor: "rgba(242,179,60,0.4)", background: "rgba(242,179,60,0.08)", color: "var(--ofs-medium)" }}>
              <strong>Demonstration data present.</strong> Some exposure below comes from the built-in <em>simulated demo</em> source and is flagged as such; it is not real intelligence.
            </div>
          ) : null}

          {/* ---- Hero: posture + exposure landscape ---- */}
          <div className="cx-grid cx-grid--2" style={{ gridTemplateColumns: "1.15fr 1fr" }}>
            <div className="cx-hero">
              <div className="cx-sec"><span className="cx-sec__kicker">Overall posture</span><span className="cx-sec__line" /></div>
              <div style={{ display: "flex", gap: 26, alignItems: "center", flexWrap: "wrap" }}>
                <RadialScore
                  value={p.overall.basis === "insufficient_data" ? null : p.overall.score}
                  {...(p.overall.grade ? { grade: p.overall.grade } : {})}
                  {...(p.overall.basis === "arena_snapshot" ? { caption: "Arena snapshot" } : p.overall.basis === "proof_score" ? { caption: "Proof evidence" } : {})}
                />
                <div style={{ flex: "1 1 180px" }}>
                  {p.overall.basis === "insufficient_data" || p.overall.score === null ? (
                    <p className="cx-muted" style={{ margin: 0 }}>Capture a posture snapshot or ingest signed evidence to establish a baseline score.</p>
                  ) : (
                    <>
                      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
                        <Badge kind={p.overall.direction === "declining" ? "failed" : p.overall.direction === "improving" ? "ok" : "neutral"}>
                          {titleCase(p.overall.direction.replace(/_/g, " "))}
                        </Badge>
                        {trend && trend.samples > 1 ? <DeltaChip value={trend.delta} /> : null}
                      </div>
                      {scoreSeries.length >= 2 ? (
                        <>
                          <div className="cx-stat__k">Score trajectory</div>
                          <AreaTrend values={scoreSeries} height={92} color="var(--ofs-iron)" max={1000} />
                        </>
                      ) : (
                        <p className="cx-hint" style={{ margin: 0 }}>History builds as you capture snapshots over time.</p>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>

            <Card title="Exposure landscape">
              {p.exposure.openFindings > 0 ? (
                <div style={{ display: "flex", gap: 22, alignItems: "center", flexWrap: "wrap" }}>
                  <Donut
                    size={150} caption="open"
                    segments={(["critical", "high", "medium", "low", "info"] as const).map((k) => ({ label: titleCase(k), value: p.exposure.bySeverity[k] ?? 0, color: SEV_COLOR[k]! }))}
                  />
                  <div style={{ flex: "1 1 180px" }}>
                    <div className="cx-hint" style={{ marginBottom: 8 }}>Proof evidence + DarkWatch intel, by severity</div>
                    <SeverityBar counts={p.exposure.bySeverity} />
                  </div>
                </div>
              ) : (
                <p className="cx-muted" style={{ margin: 0 }}>No open exposure with record-level severity. Your attack surface is clear of ranked findings right now.</p>
              )}
              <div style={{ marginTop: 16, display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => navigate("#/command/findings")}>All findings</button>
                <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => navigate("#/exposure")}>Attack surface</button>
                <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => navigate("#/command/alerts")}>Alerts{unread > 0 ? ` (${unread})` : ""}</button>
              </div>
            </Card>
          </div>

          {/* ---- KPI band ---- */}
          {(() => {
            const healthy = p.products.filter((x) => x.status === "ok").length;
            const attention = p.products.filter((x) => x.status === "attention" || x.status === "critical").length;
            const connected = p.products.filter((x) => x.status !== "no_data").length || p.products.length;
            return (
              <div className="cx-grid cx-grid--kpi" style={{ marginTop: "var(--ofs-sp-4)" }}>
                <div className="cx-tile cx-stat"><div className="cx-stat__k">Open exposure</div><div className="cx-stat__v" style={p.exposure.openFindings > 0 ? { color: "var(--ofs-critical)" } : undefined}>{p.exposure.openFindings}</div></div>
                <div className="cx-tile cx-stat"><div className="cx-stat__k">Products healthy</div><div className="cx-stat__v">{healthy}<span className="cx-hint" style={{ fontSize: 15 }}> / {connected}</span></div></div>
                <div className="cx-tile cx-stat"><div className="cx-stat__k">Need attention</div><div className="cx-stat__v" style={attention > 0 ? { color: "var(--ofs-high)" } : undefined}>{attention}</div></div>
                <div className="cx-tile cx-stat"><div className="cx-stat__k">Unread alerts</div><div className="cx-stat__v">{unread}</div></div>
              </div>
            );
          })()}

          {/* ---- Executive vs technical ---- */}
          {view === "executive" ? (
            <div className="cx-grid cx-grid--2" style={{ marginTop: "var(--ofs-sp-4)" }}>
              <Card title="Needs attention" pad0>{renderAttention(p.products)}</Card>
              <Card title="Top prioritised risks" pad0>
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
            <div style={{ marginTop: "var(--ofs-sp-4)" }}>
              <div className="cx-sec"><span className="cx-sec__kicker">Product telemetry</span><span className="cx-sec__line" /></div>
              <div className="cx-grid cx-grid--3">
                {p.products.map((panel) => (
                  <div key={panel.key} className="cx-panel cx-card" style={{ cursor: "pointer" }} onClick={() => navigate(panel.to)}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                      <strong>{panel.label}</strong>
                      <Badge kind={PANEL_BADGE[panel.status]}>{PANEL_WORD[panel.status]}</Badge>
                    </div>
                    <div className="cx-hint" style={{ marginBottom: panel.metrics.length ? 10 : 0 }}>{panel.headline}</div>
                    {panel.status === "no_data" ? (
                      <div className="cx-hint">{panel.emptyHint}</div>
                    ) : (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
                        {panel.metrics.map((m, i) => (
                          <div key={i}>
                            <div className="cx-hint" style={{ fontSize: 11 }}>{m.label}</div>
                            <div className="cx-mono" style={{ fontSize: 16 }}>{m.value}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ---- Activity timeline + AI strip ---- */}
          <div className="cx-grid cx-grid--2" style={{ marginTop: "var(--ofs-sp-4)", gridTemplateColumns: "1.4fr 1fr" }}>
            <Card title="Security activity">
              <Timeline
                items={allNotifs.slice(0, 7).map((n) => ({
                  title: <>{n.title}{n.readAt ? null : <Badge kind="running">new</Badge>}</>,
                  meta: `${titleCase(n.sourceProduct)} · ${titleCase(n.kind.replace(/_/g, " "))} · ${relTime(n.createdAt)}`,
                  color: NOTIF_COLOR[n.severity] ?? "var(--ofs-iron)",
                }))}
              />
              {allNotifs.length > 7 ? <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" style={{ marginTop: 14 }} onClick={() => navigate("#/command/alerts")}>All activity</button> : null}
            </Card>

            <div className="cx-hero">
              <div className="cx-sec"><span className="cx-sec__kicker">OFFENSOR Intelligence</span><span className="cx-sec__line" /></div>
              <p className="cx-muted" style={{ marginTop: 0 }}>
                Grounded, cited intelligence drawn from your real findings — never fabricated. Open the assistant from the ✦ in the command bar, or go straight to briefs.
              </p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button className="ofs-btn ofs-btn--primary ofs-btn--sm" onClick={() => navigate("#/intel")}>Threat intelligence</button>
                <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => navigate("#/forecast")}>Risk forecast</button>
              </div>
            </div>
          </div>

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
