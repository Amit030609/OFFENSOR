import { useState } from "react";
import { api, type Severity, type IntegrationFindingStatus } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Badge, SeverityPill, SeverityBar, Loading, ErrorNote, Empty } from "../../components/ui.js";
import { relTime, titleCase } from "../../format.js";

const STATUS_BADGE: Record<string, string> = {
  open: "failed", in_progress: "running", resolved: "ok", suppressed: "neutral",
};

/**
 * Normalised, de-duplicated findings ingested from connected tools. The same
 * underlying finding — re-observed on a later ingest, or reported twice —
 * collapses onto one row whose "seen" count advances, so this is a true picture
 * of distinct exposure, not a pile of duplicates. Demonstration rows from the
 * simulated connector are labelled and never counted as real exposure.
 */
export function Findings() {
  const [severity, setSeverity] = useState<Severity | "">("");
  const [status, setStatus] = useState<IntegrationFindingStatus | "">("");
  const page = useAsync(
    () => api.integrationFindings({ ...(severity ? { severity } : {}), ...(status ? { status } : {}) }),
    [severity, status],
  );

  return (
    <>
      <PageHead
        eyebrow="Integrations · Findings"
        title="Ingested findings"
        sub="Findings pulled in from connected tools, normalised into one shape and de-duplicated by a stable fingerprint. Run an ingest from the marketplace to populate this view."
      />

      <Card pad0>
        <div className="cx-row" style={{ gap: 10, padding: "var(--ofs-sp-4) var(--ofs-sp-5)", flexWrap: "wrap", alignItems: "center" }}>
          <select className="ofs-select" value={severity} onChange={(e) => setSeverity(e.target.value as Severity | "")}>
            <option value="">All severities</option>
            {["critical", "high", "medium", "low", "info"].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
          </select>
          <select className="ofs-select" value={status} onChange={(e) => setStatus(e.target.value as IntegrationFindingStatus | "")}>
            <option value="">All states</option>
            {["open", "in_progress", "resolved", "suppressed"].map((s) => <option key={s} value={s}>{titleCase(s.replace(/_/g, " "))}</option>)}
          </select>
          {page.data ? <span className="cx-hint" style={{ marginLeft: "auto" }}>{page.data.findings.total} finding{page.data.findings.total === 1 ? "" : "s"}{page.data.findings.simulatedOnly ? " · demonstration only" : ""}</span> : null}
        </div>

        {page.loading ? <div style={{ padding: 16 }}><Loading /></div>
          : page.error ? <div style={{ padding: 16 }}><ErrorNote message={page.error} /></div>
          : (page.data?.findings.total ?? 0) === 0 ? (
            <Empty title="No findings yet" hint="Connect the simulated demo connector (or a credentialed real connector) in the marketplace and run an ingest to see normalised findings here." />
          ) : (
            <>
              <div style={{ padding: "0 var(--ofs-sp-5) var(--ofs-sp-4)" }}>
                <SeverityBar counts={page.data!.findings.bySeverity} />
              </div>
              <table className="cx-table">
                <thead><tr><th>Finding</th><th>Connector</th><th>Severity</th><th>State</th><th>Asset</th><th>Seen</th></tr></thead>
                <tbody>
                  {page.data!.findings.items.map((f) => (
                    <tr key={f.id}>
                      <td>
                        {f.title}{f.simulated ? <Badge kind="draft">demo</Badge> : null}
                        {f.category ? <div className="cx-hint">{titleCase(f.category.replace(/_/g, " "))}</div> : null}
                      </td>
                      <td className="cx-muted">{titleCase(f.connectorKey.replace(/_/g, " "))}</td>
                      <td><SeverityPill severity={f.severity} /></td>
                      <td><Badge kind={STATUS_BADGE[f.status] ?? "neutral"}>{titleCase(f.status.replace(/_/g, " "))}</Badge></td>
                      <td className="cx-muted" style={{ fontSize: 12 }}>{f.assetRef ?? "—"}</td>
                      <td className="cx-muted" style={{ fontSize: 12 }}>
                        {f.seenCount}×<div className="cx-hint">last {relTime(f.lastSeenAt)}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
      </Card>
    </>
  );
}
