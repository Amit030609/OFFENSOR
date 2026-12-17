import { useState } from "react";
import { api, type IntegrationJob, type IntegrationJobEvent } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Badge, Loading, ErrorNote, Empty, Drawer } from "../../components/ui.js";
import { relTime, titleCase } from "../../format.js";

const STATUS_BADGE: Record<string, string> = {
  succeeded: "ok", running: "running", queued: "neutral", skipped: "neutral", failed: "failed",
};
const LEVEL_BADGE: Record<string, string> = { error: "failed", warn: "running", info: "neutral", debug: "neutral" };

function statLine(job: IntegrationJob): string {
  const s = job.stats ?? {};
  if (job.kind === "ingest") {
    return `found ${s.found ?? 0} · new ${s.new ?? 0} · updated ${s.updated ?? 0} · dup ${s.duplicates ?? 0}`;
  }
  return `requested ${s.requested ?? 0} · delivered ${s.delivered ?? 0}`;
}

/**
 * The orchestration run history. Every ingest or dispatch produces a job with a
 * status, honest run statistics, and an append-only event log — the
 * accountability trail for what each connector actually did. A connector that
 * was not operational produces a "skipped" job (never fabricated data); an
 * adapter that errored produces a "failed" job with its captured logs.
 */
export function Jobs() {
  const jobs = useAsync(() => api.integrationJobs(), []);
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <>
      <PageHead
        eyebrow="Integrations · Activity"
        title="Integration activity"
        sub="Every orchestrated ingest and dispatch run, with its outcome, statistics and full event log. Runs are recorded under your organisation only and are tamper-evident — the event log is append-only."
      />

      <Card pad0 actions={undefined}>
        {jobs.loading ? <div style={{ padding: 16 }}><Loading /></div>
          : jobs.error ? <div style={{ padding: 16 }}><ErrorNote message={jobs.error} /></div>
          : (jobs.data?.jobs.length ?? 0) === 0 ? (
            <Empty title="No runs yet" hint="Run an ingest or dispatch from the marketplace and it will appear here with its full event log." />
          ) : (
            <table className="cx-table">
              <thead><tr><th>Connector</th><th>Kind</th><th>Outcome</th><th>Result</th><th>When</th><th /></tr></thead>
              <tbody>
                {jobs.data!.jobs.map((j) => (
                  <tr key={j.id}>
                    <td>{titleCase(j.connectorKey.replace(/_/g, " "))}{j.simulated ? <Badge kind="draft">demo</Badge> : null}</td>
                    <td className="cx-muted">{titleCase(j.kind)}</td>
                    <td><Badge kind={STATUS_BADGE[j.status] ?? "neutral"}>{titleCase(j.status)}</Badge></td>
                    <td className="cx-muted" style={{ fontSize: 12 }}>
                      {statLine(j)}
                      {j.error ? <div className="cx-hint" style={{ color: "var(--ofs-iron)" }}>{j.error}</div> : null}
                    </td>
                    <td className="cx-muted" style={{ fontSize: 12 }}>{relTime(j.createdAt)}</td>
                    <td><button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => setOpenId(j.id)}>Log</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </Card>

      {openId ? <JobDrawer id={openId} onClose={() => setOpenId(null)} /> : null}
    </>
  );
}

function JobDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const detail = useAsync(() => api.integrationJobDetail(id), [id]);
  return (
    <Drawer title="Run event log" onClose={onClose}>
      <div style={{ padding: "var(--ofs-sp-4) var(--ofs-sp-5)" }}>
        {detail.loading ? <Loading /> : detail.error ? <ErrorNote message={detail.error} /> : detail.data ? (
          <>
            <div className="cx-row" style={{ gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
              <Badge kind={STATUS_BADGE[detail.data.job.status] ?? "neutral"}>{titleCase(detail.data.job.status)}</Badge>
              <span className="cx-muted">{titleCase(detail.data.job.connectorKey.replace(/_/g, " "))} · {titleCase(detail.data.job.kind)}</span>
              <span className="cx-hint" style={{ marginLeft: "auto" }}>{statLine(detail.data.job)}</span>
            </div>
            {detail.data.events.length === 0 ? (
              <p className="cx-muted">No events recorded for this run.</p>
            ) : (
              <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
                {detail.data.events.map((e: IntegrationJobEvent) => (
                  <li key={e.id} className="cx-row" style={{ gap: 8, alignItems: "flex-start", fontSize: 13 }}>
                    <Badge kind={LEVEL_BADGE[e.level] ?? "neutral"}>{e.level}</Badge>
                    <span>
                      {e.message}
                      {Object.keys(e.data ?? {}).length > 0 ? <span className="cx-hint"> {JSON.stringify(e.data)}</span> : null}
                      <div className="cx-hint">{relTime(e.at)}</div>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : null}
      </div>
    </Drawer>
  );
}
