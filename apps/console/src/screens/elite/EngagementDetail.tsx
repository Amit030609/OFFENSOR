import { useState } from "react";
import { api, type EngagementOverview, type EngagementStatus, type DeliverableKind } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Tile, Badge, SeverityBar, Loading, ErrorNote, useToast } from "../../components/ui.js";
import { navigate } from "../../router.js";
import { relTime, titleCase, shortId } from "../../format.js";

const STATUS_BADGE: Record<string, string> = {
  proposed: "draft", scoping: "authorized", active: "running", delivered: "completed", closed: "neutral",
};
const NEXT: Record<EngagementStatus, EngagementStatus | null> = {
  proposed: "scoping", scoping: "active", active: "delivered", delivered: "closed", closed: null,
};
const MS_BADGE: Record<string, string> = { pending: "draft", in_progress: "running", done: "completed" };
const DL_BADGE: Record<string, string> = { draft: "draft", in_review: "running", delivered: "completed" };
const KINDS: DeliverableKind[] = ["report", "briefing", "attestation", "roe"];

export function EngagementDetail({ id }: { id: string }) {
  const { data, loading, error, reload } = useAsync(() => api.engagementOverview(id), [id]);
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  async function run(key: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(key);
    try { await fn(); toast.push("ok", ok); reload(); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(null); }
  }

  return (
    <>
      <PageHead
        eyebrow="Elite · Engagement"
        title={data?.overview.engagement.name ?? "Engagement"}
        sub="A live rollup of the authorised runs, findings, milestones and deliverables for this engagement."
        actions={<button className="ofs-btn ofs-btn--ghost" onClick={() => navigate("#/elite/engagements")}>All engagements</button>}
      />
      {loading ? <Loading /> : error ? <ErrorNote message={error} /> : (
        <EngagementView ov={data!.overview} busy={busy} run={run} />
      )}
    </>
  );
}

function EngagementView({ ov, busy, run }: { ov: EngagementOverview; busy: string | null; run: (k: string, fn: () => Promise<unknown>, ok: string) => Promise<void> }) {
  const e = ov.engagement;
  const next = NEXT[e.status];
  const [msTitle, setMsTitle] = useState("");
  const [dlTitle, setDlTitle] = useState("");
  const [dlKind, setDlKind] = useState<DeliverableKind>("report");

  return (
    <div className="cx-stack">
      <Card>
        <div className="cx-row cx-row--between" style={{ flexWrap: "wrap", gap: 12 }}>
          <div className="cx-row" style={{ gap: 10, flexWrap: "wrap" }}>
            <Badge kind={STATUS_BADGE[e.status] ?? "neutral"}>{titleCase(e.status)}</Badge>
            <span className="cx-muted">{titleCase(e.type)}</span>
            {e.clientReference ? <span className="cx-hint">· {e.clientReference}</span> : null}
            {e.leadUserId ? <span className="cx-hint">· Lead {shortId(e.leadUserId, 10)}</span> : null}
          </div>
          {next ? (
            <button className="ofs-btn ofs-btn--primary ofs-btn--sm" disabled={busy === "advance"} onClick={() => void run("advance", () => api.advanceEngagement(e.id, next), `Advanced to ${next}`)}>
              {busy === "advance" ? "Advancing…" : `Advance to ${titleCase(next)}`}
            </button>
          ) : <Badge kind="neutral">Closed</Badge>}
        </div>
        {e.summary ? <p className="cx-muted" style={{ marginBottom: 0 }}>{e.summary}</p> : null}
        <div className="cx-hint" style={{ marginTop: 10 }}>
          {e.startedAt ? `Started ${relTime(e.startedAt)}` : "Not started"}{e.deliveredAt ? ` · Delivered ${relTime(e.deliveredAt)}` : ""}
        </div>
      </Card>

      <Card title="Assessment rollup" actions={<span className="cx-hint">From {e.scopeIds.length} linked scope{e.scopeIds.length === 1 ? "" : "s"}</span>}>
        <div className="cx-grid cx-grid--kpi" style={{ marginBottom: 14 }}>
          <Tile label="Runs" value={ov.runs.total} meta={`${ov.runs.completed} completed`} />
          <Tile label="Findings" value={ov.runs.findings} meta="evidence-backed" />
          <Tile label="Gated steps" value={ov.runs.gated} meta="never auto-run" />
          <Tile label="Milestones" value={`${ov.milestones.done}/${ov.milestones.total}`} meta="done" />
        </div>
        {ov.runs.findings > 0 ? <SeverityBar counts={ov.runs.bySeverity} /> : <p className="cx-hint" style={{ margin: 0 }}>No findings rolled up yet. Link approved scopes and execute runs in Engine.</p>}
        {ov.runs.items.length > 0 ? (
          <table className="cx-table" style={{ marginTop: 14 }}>
            <thead><tr><th>Run</th><th>Domain</th><th>Status</th><th>Findings</th></tr></thead>
            <tbody>
              {ov.runs.items.map((r) => (
                <tr key={r.id} style={{ cursor: "pointer" }} onClick={() => navigate(`#/engine/runs/${r.id}`)}>
                  <td>{r.name}</td>
                  <td className="cx-muted">{titleCase(r.domain)}</td>
                  <td><Badge kind={r.status === "completed" ? "completed" : r.status === "running" ? "running" : "draft"}>{titleCase(r.status)}</Badge></td>
                  <td className="cx-mono">{r.findings}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </Card>

      <Card title="Milestones" actions={
        <div className="cx-row" style={{ gap: 6 }}>
          <input className="ofs-input ofs-btn--sm" style={{ minWidth: 180 }} placeholder="New milestone" value={msTitle} onChange={(ev) => setMsTitle(ev.target.value)} />
          <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === "ms" || !msTitle.trim()} onClick={() => { void run("ms", () => api.addMilestone(e.id, { title: msTitle.trim() }), "Milestone added"); setMsTitle(""); }}>Add</button>
        </div>
      } pad0>
        {ov.milestones.items.length === 0 ? (
          <p className="cx-muted" style={{ padding: "var(--ofs-sp-4) var(--ofs-sp-5)", margin: 0 }}>No milestones yet.</p>
        ) : (
          <table className="cx-table">
            <thead><tr><th>#</th><th>Milestone</th><th>Status</th><th /></tr></thead>
            <tbody>
              {ov.milestones.items.map((m) => (
                <tr key={m.id}>
                  <td className="cx-mono">{m.position + 1}</td>
                  <td>{m.title}</td>
                  <td><Badge kind={MS_BADGE[m.status] ?? "neutral"}>{titleCase(m.status)}</Badge></td>
                  <td>
                    <div className="cx-row" style={{ gap: 6 }}>
                      {m.status !== "in_progress" ? <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === `ms:${m.id}`} onClick={() => void run(`ms:${m.id}`, () => api.setMilestoneStatus(m.id, "in_progress"), "Milestone in progress")}>Start</button> : null}
                      {m.status !== "done" ? <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === `ms:${m.id}`} onClick={() => void run(`ms:${m.id}`, () => api.setMilestoneStatus(m.id, "done"), "Milestone done")}>Done</button> : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Card title="Deliverables" actions={
        <div className="cx-row" style={{ gap: 6 }}>
          <select className="ofs-select ofs-btn--sm" value={dlKind} onChange={(ev) => setDlKind(ev.target.value as DeliverableKind)}>
            {KINDS.map((k) => <option key={k} value={k}>{titleCase(k)}</option>)}
          </select>
          <input className="ofs-input ofs-btn--sm" style={{ minWidth: 160 }} placeholder="New deliverable" value={dlTitle} onChange={(ev) => setDlTitle(ev.target.value)} />
          <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === "dl" || !dlTitle.trim()} onClick={() => { void run("dl", () => api.addDeliverable(e.id, { title: dlTitle.trim(), kind: dlKind }), "Deliverable added"); setDlTitle(""); }}>Add</button>
        </div>
      } pad0>
        {ov.deliverables.items.length === 0 ? (
          <p className="cx-muted" style={{ padding: "var(--ofs-sp-4) var(--ofs-sp-5)", margin: 0 }}>No deliverables yet.</p>
        ) : (
          <table className="cx-table">
            <thead><tr><th>Deliverable</th><th>Kind</th><th>Status</th><th>Evidence</th><th /></tr></thead>
            <tbody>
              {ov.deliverables.items.map((d) => (
                <tr key={d.id}>
                  <td>{d.title}</td>
                  <td className="cx-muted">{titleCase(d.kind)}</td>
                  <td><Badge kind={DL_BADGE[d.status] ?? "neutral"}>{titleCase(d.status)}</Badge></td>
                  <td className="cx-mono">{d.evidenceIds.length}</td>
                  <td>
                    <div className="cx-row" style={{ gap: 6 }}>
                      {d.status === "draft" ? <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === `dl:${d.id}`} onClick={() => void run(`dl:${d.id}`, () => api.setDeliverableStatus(d.id, "in_review"), "In review")}>Review</button> : null}
                      {d.status !== "delivered" ? <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === `dl:${d.id}`} onClick={() => void run(`dl:${d.id}`, () => api.setDeliverableStatus(d.id, "delivered"), "Delivered")}>Deliver</button> : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
