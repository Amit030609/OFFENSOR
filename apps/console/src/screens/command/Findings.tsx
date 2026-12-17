import { useState } from "react";
import { api, type CommandFindingsFilter } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Badge, SeverityBar, Loading, ErrorNote, Empty } from "../../components/ui.js";
import { relTime, titleCase } from "../../format.js";
import { navigate } from "../../router.js";

const SEV_BADGE: Record<string, string> = { critical: "failed", high: "declining", medium: "running", low: "neutral", info: "neutral" };
const STATUS_BADGE: Record<string, string> = { open: "declining", in_progress: "running", resolved: "ok", accepted: "neutral", informational: "neutral" };
const SEVERITIES = ["", "critical", "high", "medium", "low", "info"];
const STATUSES = ["", "open", "in_progress", "resolved", "accepted", "informational"];

/**
 * Consolidated findings across products. Today this unifies Proof evidence and
 * DarkWatch intelligence — the two sources that carry real, record-level
 * severity — so the list never fabricates a severity. Each row deep-links back
 * to the product that owns the record.
 */
export function Findings() {
  const [severity, setSeverity] = useState("");
  const [status, setStatus] = useState("");
  const [includeSimulated, setIncludeSimulated] = useState(true);

  const filter: CommandFindingsFilter = {
    ...(severity ? { severity: severity as NonNullable<CommandFindingsFilter["severity"]> } : {}),
    ...(status ? { status: status as NonNullable<CommandFindingsFilter["status"]> } : {}),
    includeSimulated,
  };
  const findings = useAsync(() => api.commandFindings(filter), [severity, status, includeSimulated]);
  const f = findings.data?.findings;

  return (
    <>
      <PageHead
        eyebrow="Command Centre"
        title="Consolidated findings"
        sub="Every open and resolved finding across products in one list, each traceable to the record that produced it. Severity is taken from the source — never invented."
        actions={<button className="ofs-btn ofs-btn--ghost" onClick={() => navigate("#/command/risk")}>Prioritise by risk</button>}
      />

      <Card>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center" }}>
          <label style={{ fontSize: 13 }}>Severity{" "}
            <select value={severity} onChange={(e) => setSeverity(e.target.value)} className="ofs-select">
              {SEVERITIES.map((s) => <option key={s} value={s}>{s ? titleCase(s) : "All"}</option>)}
            </select>
          </label>
          <label style={{ fontSize: 13 }}>Status{" "}
            <select value={status} onChange={(e) => setStatus(e.target.value)} className="ofs-select">
              {STATUSES.map((s) => <option key={s} value={s}>{s ? titleCase(s.replace(/_/g, " ")) : "All"}</option>)}
            </select>
          </label>
          <label style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
            <input type="checkbox" checked={includeSimulated} onChange={(e) => setIncludeSimulated(e.target.checked)} />
            Include simulated (demo) data
          </label>
        </div>
      </Card>

      {findings.loading ? <Loading /> : findings.error ? <ErrorNote message={findings.error} /> : f ? (
        f.total === 0 ? (
          <Empty title="No findings match" hint="Adjust the filters, or ingest evidence / connect a DarkWatch source to populate this view." />
        ) : (
          <>
            <Card>
              <div style={{ fontSize: 12, color: "var(--ofs-muted,#6b6b6b)", marginBottom: 6 }}>{f.total} findings by severity</div>
              <SeverityBar counts={f.bySeverity} />
              <div style={{ marginTop: 10, display: "flex", gap: 12, flexWrap: "wrap" }}>
                {Object.entries(f.byProduct).map(([prod, n]) => (
                  <span key={prod} className="cx-hint">{titleCase(prod)}: <strong>{n}</strong></span>
                ))}
                {f.simulatedOnly ? <Badge kind="draft">all simulated</Badge> : null}
              </div>
            </Card>

            <Card pad0>
              <table className="cx-table">
                <thead><tr><th>Finding</th><th>Product</th><th>Severity</th><th>Status</th><th>Proven</th><th>Seen</th></tr></thead>
                <tbody>
                  {f.items.map((it) => (
                    <tr key={it.id} style={{ cursor: "pointer" }} onClick={() => navigate(it.to)}>
                      <td>{it.title}{it.simulated ? <Badge kind="draft">simulated</Badge> : null}<div className="cx-hint">{it.kind}</div></td>
                      <td className="cx-muted">{titleCase(it.product)}</td>
                      <td><Badge kind={SEV_BADGE[it.severity] ?? "neutral"}>{titleCase(it.severity)}</Badge></td>
                      <td><Badge kind={STATUS_BADGE[it.status] ?? "neutral"}>{titleCase(it.status.replace(/_/g, " "))}</Badge></td>
                      <td className="cx-muted">{it.proven ? "Yes" : "—"}</td>
                      <td className="cx-muted">{relTime(it.detectedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </>
        )
      ) : <Empty title="No data" hint="Could not load findings." />}
    </>
  );
}
