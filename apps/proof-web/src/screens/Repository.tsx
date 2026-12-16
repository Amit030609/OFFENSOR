import { useState } from "react";
import { api, type Severity, type FindingStatus, type EvidenceSource } from "../api.js";
import { useAsync } from "../hooks.js";
import { PageHeader } from "../components/Shell.js";
import { SeverityPill, StatusPill, FreshnessBadge, Skeleton, EmptyState } from "../components/ui.js";
import { navigate } from "../router.js";

const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];
const STATUSES: FindingStatus[] = ["open", "fixed", "accepted"];
const SOURCES: EvidenceSource[] = ["engine", "arena", "elite", "manual"];

export function Repository() {
  const [search, setSearch] = useState("");
  const [severity, setSeverity] = useState("");
  const [status, setStatus] = useState("");
  const [source, setSource] = useState("");

  const query = (() => {
    const p = new URLSearchParams();
    if (search.trim()) p.set("search", search.trim());
    if (severity) p.set("severity", severity);
    if (status) p.set("status", status);
    if (source) p.set("source", source);
    p.set("limit", "100");
    const s = p.toString();
    return s ? `?${s}` : "";
  })();

  const { data, loading, error } = useAsync(() => api.listEvidence(query), [query]);

  return (
    <>
      <PageHeader
        eyebrow="Evidence"
        title="Evidence repository"
        sub="Every signed finding captured by Proof. Search, filter, and open any record to verify its integrity."
      />

      <div className="proof-toolbar">
        <input
          className="ofs-input proof-search"
          placeholder="Search finding text…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search findings"
        />
        <select className="ofs-select" value={severity} onChange={(e) => setSeverity(e.target.value)} aria-label="Severity filter">
          <option value="">All severities</option>
          {SEVERITIES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="ofs-select" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status filter">
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="ofs-select" value={source} onChange={(e) => setSource(e.target.value)} aria-label="Source filter">
          <option value="">All sources</option>
          {SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        {(search || severity || status || source) ? (
          <button type="button" className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => { setSearch(""); setSeverity(""); setStatus(""); setSource(""); }}>Clear</button>
        ) : null}
      </div>

      {error ? <div className="ofs-card proof-error">{error}</div> : null}

      {loading ? (
        <div className="ofs-card"><Skeleton height={240} /></div>
      ) : !data || data.evidence.length === 0 ? (
        <EmptyState title="No evidence matches" hint="Try clearing filters or ingesting findings from Engine, Arena or Elite." />
      ) : (
        <div className="ofs-card" style={{ padding: 0 }}>
          <div className="proof-table-wrap">
            <table className="ofs-table">
              <thead>
                <tr>
                  <th>Finding</th>
                  <th>Severity</th>
                  <th>Status</th>
                  <th>Source</th>
                  <th>Freshness</th>
                  <th style={{ textAlign: "right" }}>Version</th>
                </tr>
              </thead>
              <tbody>
                {data.evidence.map((e) => (
                  <tr key={e.id} className="proof-rowbtn" onClick={() => navigate(`#/evidence/${e.id}`)} tabIndex={0}
                      onKeyDown={(ev) => { if (ev.key === "Enter") navigate(`#/evidence/${e.id}`); }}>
                    <td style={{ maxWidth: 420 }}>
                      <div style={{ fontWeight: 500 }}>{e.finding}</div>
                      <div className="ofs-muted" style={{ fontSize: 12, fontFamily: "var(--ofs-font-mono)" }}>{e.findingId}{e.proven ? " · proven" : ""}</div>
                    </td>
                    <td><SeverityPill severity={e.severity} /></td>
                    <td><StatusPill status={e.status} /></td>
                    <td className="ofs-mono" style={{ fontSize: 12 }}>{e.source}</td>
                    <td><FreshnessBadge freshness={e.freshness} /></td>
                    <td style={{ textAlign: "right" }} className="ofs-mono">v{e.version}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ padding: "var(--ofs-sp-3) var(--ofs-sp-4)", borderTop: "1px solid var(--ofs-border)", fontSize: 13 }} className="ofs-muted">
            Showing {data.evidence.length} of {data.total}
          </div>
        </div>
      )}
    </>
  );
}
