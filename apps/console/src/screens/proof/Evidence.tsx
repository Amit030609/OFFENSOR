import { useState } from "react";
import { api, type Severity, type FindingStatus } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { navigate } from "../../router.js";
import { PageHead, Card, Badge, SeverityPill, Loading, ErrorNote, Empty } from "../../components/ui.js";
import { relTime, shortId } from "../../format.js";

const SEVS: Severity[] = ["critical", "high", "medium", "low", "info"];
const STATUSES: FindingStatus[] = ["open", "fixed", "accepted"];

export function Evidence() {
  const [severity, setSeverity] = useState("");
  const [status, setStatus] = useState("");
  const query = `?${new URLSearchParams({ ...(severity ? { severity } : {}), ...(status ? { status } : {}), limit: "100" }).toString()}`;
  const { data, loading, error } = useAsync(() => api.listEvidence(query), [query]);

  return (
    <>
      <PageHead
        eyebrow="Proof"
        title="Evidence ledger"
        sub="Every finding is a cryptographically signed, append-only evidence record. Open one to verify its signature and chain independently."
        actions={
          <div className="cx-row">
            <select className="ofs-select" value={severity} onChange={(e) => setSeverity(e.target.value)} aria-label="Severity filter">
              <option value="">All severities</option>
              {SEVS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select className="ofs-select" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status filter">
              <option value="">All statuses</option>
              {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        }
      />
      {loading ? <Loading /> : error ? <ErrorNote message={error} /> : (data!.evidence.length === 0 ? (
        <Empty
          title={severity || status ? "No evidence matches these filters" : "No evidence yet"}
          hint={severity || status ? "Try clearing a filter." : "Evidence is produced when an Engine assessment proves a finding. Authorise a scope and run an assessment to populate the ledger."}
          action={severity || status ? undefined : <button className="ofs-btn ofs-btn--primary" onClick={() => navigate("#/engine/scopes")}>Go to Engine</button>}
        />
      ) : (
        <Card pad0>
          <table className="cx-table">
            <thead><tr><th>Finding</th><th>Severity</th><th>Status</th><th>Source</th><th>Proven</th><th>Freshness</th><th>Created</th></tr></thead>
            <tbody>
              {data!.evidence.map((e) => (
                <tr key={e.id} className="is-link" onClick={() => navigate(`#/proof/evidence/${e.id}`)}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{e.finding}</div>
                    <div className="cx-hint cx-mono">{shortId(e.id)} · v{e.version}</div>
                  </td>
                  <td><SeverityPill severity={e.severity} /></td>
                  <td><Badge kind={e.status === "open" ? "running" : e.status === "fixed" ? "ok" : "neutral"}>{e.status}</Badge></td>
                  <td className="cx-hint">{e.source}</td>
                  <td>{e.proven ? <Badge kind="ok">proven</Badge> : <span className="cx-hint">—</span>}</td>
                  <td className="cx-hint">{e.freshness}</td>
                  <td className="cx-muted">{relTime(e.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ))}
      {data ? <p className="cx-hint" style={{ marginTop: 12 }}>{data.evidence.length} of {data.total} record{data.total === 1 ? "" : "s"}</p> : null}
    </>
  );
}
