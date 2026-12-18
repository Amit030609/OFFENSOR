import { useState } from "react";
import { PageHead, Card, Badge, Loading, ErrorNote } from "../../components/ui.js";
import { relTime } from "../../format.js";
import { useAsync } from "../../hooks.js";
import { platformApi } from "../platformClient.js";

export function PlatformAudit() {
  const [q, setQ] = useState("");
  const events = useAsync(() => platformApi.events(200), []);
  const items = (events.data?.items ?? []).filter((e) =>
    q ? (e.action + e.actorLabel + (e.targetId ?? "")).toLowerCase().includes(q.toLowerCase()) : true,
  );

  return (
    <div>
      <PageHead
        eyebrow="Security"
        title="Platform audit log"
        sub="Immutable record of every platform administrative action — logins, organisation and user changes, MFA and recovery. Append-only in the database."
        actions={<button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => events.reload()}>Refresh</button>}
      />
      <div style={{ marginBottom: 12, maxWidth: 360 }}>
        <input className="ofs-input" placeholder="Filter by action, actor or target…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {events.error ? <ErrorNote message={events.error} /> : null}
      {events.loading && !events.data ? <Loading label="Loading audit log" /> : null}
      {events.data ? (
        <Card pad0>
          <table className="cx-table">
            <thead><tr><th>When</th><th>Action</th><th>Actor</th><th>Target</th><th>Outcome</th></tr></thead>
            <tbody>
              {items.length === 0 ? (
                <tr><td colSpan={5} className="cx-muted">No matching events.</td></tr>
              ) : items.map((e) => (
                <tr key={e.id}>
                  <td title={e.at}>{relTime(e.at)}</td>
                  <td><code>{e.action}</code></td>
                  <td className="cx-muted">{e.actorLabel}</td>
                  <td className="cx-muted">{e.targetType ? `${e.targetType}` : "—"}</td>
                  <td><Badge kind={e.outcome === "deny" || e.outcome === "failure" ? "failed" : "ok"}>{e.outcome}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : null}
    </div>
  );
}
