import { PageHead, Card, Tile, Badge, Loading, ErrorNote } from "../../components/ui.js";
import { relTime } from "../../format.js";
import { useAsync } from "../../hooks.js";
import { platformApi } from "../platformClient.js";
import { navigate } from "../../router.js";

export function PlatformDashboard() {
  const overview = useAsync(() => platformApi.overview(), []);
  const modules = useAsync(() => platformApi.modules(), []);
  const events = useAsync(() => platformApi.events(8), []);

  return (
    <div>
      <PageHead
        eyebrow="Platform"
        title="Platform overview"
        sub="Live operational view across all customer organisations. Metrics are real counts from the platform database — never a customer's security data."
        actions={<button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => { overview.reload(); modules.reload(); events.reload(); }}>Refresh</button>}
      />

      {overview.error ? <ErrorNote message={overview.error} /> : null}
      {overview.loading && !overview.data ? <Loading label="Loading platform metrics" /> : null}

      {overview.data ? (
        <div className="cx-grid cx-grid--3" style={{ marginBottom: 18 }}>
          <Tile label="Customer organisations" value={overview.data.organizations.total}
            meta={`${overview.data.organizations.active} active · ${overview.data.organizations.suspended} suspended · ${overview.data.organizations.closed} closed`} />
          <Tile label="Registered users" value={overview.data.users.total}
            meta={`${overview.data.users.active} active · ${overview.data.users.disabled} disabled`} />
          <Tile label="Memberships" value={overview.data.memberships} meta="User ↔ organisation assignments" />
          <Tile label="Platform admins" value={overview.data.platformAdmins.active} meta={`${overview.data.platformAdmins.total} total`} />
          <Tile label="Admin actions (24h)" value={overview.data.recentAdminActions} meta="Audited platform events" />
          <Tile label="Service health" value={<Badge kind={overview.data.database.reachable ? "ok" : "failed"}>{overview.data.database.reachable ? "Operational" : "Unavailable"}</Badge>}
            meta={`Database · as of ${relTime(overview.data.generatedAt)}`} />
        </div>
      ) : null}

      <div className="cx-grid cx-grid--2">
        <Card
          title="Recent administrative activity"
          actions={<button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => navigate("#/platform/audit")}>View audit log</button>}
          pad0
        >
          {events.loading && !events.data ? <Loading /> : null}
          {events.error ? <ErrorNote message={events.error} /> : null}
          {events.data ? (
            <table className="cx-table">
              <thead><tr><th>When</th><th>Action</th><th>Actor</th><th>Outcome</th></tr></thead>
              <tbody>
                {events.data.items.length === 0 ? (
                  <tr><td colSpan={4} className="cx-muted">No activity yet.</td></tr>
                ) : events.data.items.map((e) => (
                  <tr key={e.id}>
                    <td title={e.at}>{relTime(e.at)}</td>
                    <td><code>{e.action}</code></td>
                    <td className="cx-muted">{e.actorLabel}</td>
                    <td><Badge kind={e.outcome === "deny" || e.outcome === "failure" ? "failed" : "ok"}>{e.outcome}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </Card>

        <Card
          title="Product modules"
          actions={<button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => navigate("#/platform/modules")}>All modules</button>}
        >
          {modules.loading && !modules.data ? <Loading /> : null}
          {modules.data ? (
            <div>
              <p className="cx-hint" style={{ marginTop: 0 }}>{modules.data.items.length} implemented, available modules.</p>
              <div className="cx-row" style={{ flexWrap: "wrap", gap: 8 }}>
                {modules.data.items.slice(0, 8).map((m) => (
                  <span key={m.key} className="cx-badge cx-badge--neutral">{m.label}</span>
                ))}
                {modules.data.items.length > 8 ? <span className="cx-muted">+{modules.data.items.length - 8} more</span> : null}
              </div>
            </div>
          ) : null}
        </Card>
      </div>
    </div>
  );
}
