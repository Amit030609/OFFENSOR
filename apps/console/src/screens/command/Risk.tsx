import { api } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Badge, Loading, ErrorNote, Empty } from "../../components/ui.js";
import { relTime, titleCase } from "../../format.js";
import { navigate } from "../../router.js";

const SEV_BADGE: Record<string, string> = { critical: "failed", high: "declining", medium: "running", low: "neutral", info: "neutral" };

/**
 * Risk prioritisation — a transparent ranking of open findings. The score is
 * explainable (severity × proven × recency × real-vs-simulated); every row
 * exposes its factors so the order is never a black box. It is a prioritisation
 * aid, not a statement of absolute risk.
 */
export function Risk() {
  const risk = useAsync(() => api.commandRisk(50), []);
  const r = risk.data?.risk;

  return (
    <>
      <PageHead
        eyebrow="Command Centre"
        title="Risk prioritisation"
        sub="Open findings ranked by a transparent, data-backed score so the most consequential work rises to the top. Every ranking shows the factors behind it."
        actions={<button className="ofs-btn ofs-btn--ghost" onClick={() => navigate("#/command/findings")}>All findings</button>}
      />

      {risk.loading ? <Loading /> : risk.error ? <ErrorNote message={risk.error} /> : r ? (
        r.items.length === 0 ? (
          <Empty title="Nothing to prioritise" hint="No open or in-progress findings with record-level severity yet." />
        ) : (
          <>
            <Card>
              <p className="cx-hint" style={{ margin: 0 }}>{r.disclaimer}</p>
            </Card>
            <Card pad0>
              <table className="cx-table">
                <thead><tr><th>#</th><th>Finding</th><th>Severity</th><th>Score</th><th>Factors</th></tr></thead>
                <tbody>
                  {r.items.map((it, i) => (
                    <tr key={it.id} style={{ cursor: "pointer" }} onClick={() => navigate(it.to)}>
                      <td className="cx-mono">{i + 1}</td>
                      <td>{it.title}{it.simulated ? <Badge kind="draft">simulated</Badge> : null}<div className="cx-hint">{titleCase(it.product)} · {it.kind} · {relTime(it.detectedAt)}</div></td>
                      <td><Badge kind={SEV_BADGE[it.severity] ?? "neutral"}>{titleCase(it.severity)}</Badge></td>
                      <td className="cx-mono" style={{ fontWeight: 600 }}>{it.priorityScore}</td>
                      <td className="cx-hint">
                        sev {it.factors.severity} · proven ×{it.factors.proven} · recency ×{it.factors.recency} · source ×{it.factors.product}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </>
        )
      ) : <Empty title="No data" hint="Could not load risk prioritisation." />}
    </>
  );
}
