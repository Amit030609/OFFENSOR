import { api } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Badge, Loading, ErrorNote, SeverityPill, useToast } from "../../components/ui.js";
import { relTime, titleCase } from "../../format.js";

export function RunDetail({ id }: { id: string }) {
  const { data, loading, error, reload } = useAsync(() => api.getRun(id), [id]);
  const toast = useToast();

  async function execute() {
    toast.push("ok", "Executing run…");
    try { const r = await api.executeRun(id); toast.push("ok", `Run ${r.run.status}`); reload(); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
  }
  async function stop() {
    try { await api.stopRun(id); toast.push("ok", "Emergency stop requested"); reload(); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
  }

  if (loading) return <Loading />;
  if (error) return <ErrorNote message={error} />;
  const { run, steps, findings } = data!;

  return (
    <>
      <PageHead
        eyebrow="Engine · Run"
        title={run.name}
        sub={`${titleCase(run.domain)} · ${run.target.identifier}`}
        actions={
          <div className="cx-row">
            <a className="ofs-btn ofs-btn--ghost ofs-btn--sm" href="#/engine/runs">Back to runs</a>
            {run.status === "running" ? <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => void stop()}>Emergency stop</button> : null}
            {run.status === "draft" ? <button className="ofs-btn ofs-btn--primary ofs-btn--sm" onClick={() => void execute()}>Execute</button> : null}
          </div>
        }
      />
      <div className="cx-stack">
        <div className="cx-grid cx-grid--4 cx-grid--kpi">
          <div className="cx-tile"><div className="cx-tile__label">Status</div><div style={{ marginTop: 8 }}><Badge kind={run.status} /></div></div>
          <div className="cx-tile"><div className="cx-tile__label">Steps</div><div className="cx-tile__value">{run.summary.steps ?? steps.length}</div></div>
          <div className="cx-tile"><div className="cx-tile__label">Findings</div><div className="cx-tile__value">{run.summary.findings ?? findings.length}</div></div>
          <div className="cx-tile"><div className="cx-tile__label">Gated steps</div><div className="cx-tile__value">{run.summary.gated ?? 0}</div><div className="cx-tile__meta">never executed</div></div>
        </div>

        {run.summary.note ? <div className="cx-error">{run.summary.note}</div> : null}

        <Card title="Pipeline steps" pad0>
          {steps.length === 0 ? <div style={{ padding: "var(--ofs-sp-5)" }} className="cx-muted">No steps recorded yet. Execute the run to begin.</div> : (
            <table className="cx-table">
              <thead><tr><th>Phase</th><th>Module</th><th>Status</th><th>Findings</th><th>Detail</th></tr></thead>
              <tbody>
                {steps.map((s) => (
                  <tr key={s.id}>
                    <td className="cx-muted">{titleCase(s.phase)}</td>
                    <td className="cx-mono" style={{ fontSize: 12 }}>{s.moduleId}</td>
                    <td><Badge kind={s.status} /></td>
                    <td className="cx-mono">{s.findings}</td>
                    <td className="cx-muted" style={{ fontSize: 12 }}>{String((s.detail as { note?: string }).note ?? (s.detail as { error?: string }).error ?? "")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card title="Evidence produced" actions={<span className="cx-hint">signed into Proof</span>} pad0>
          {findings.length === 0 ? <div style={{ padding: "var(--ofs-sp-5)" }} className="cx-muted">No findings emitted.</div> : (
            <table className="cx-table">
              <thead><tr><th>Finding</th><th>Severity</th><th>Evidence record</th><th>When</th><th></th></tr></thead>
              <tbody>
                {findings.map((f) => (
                  <tr key={f.id}>
                    <td className="cx-mono" style={{ fontSize: 12 }}>{f.findingId}</td>
                    <td><SeverityPill severity={f.severity as never} /></td>
                    <td className="cx-mono" style={{ fontSize: 12 }}>{f.evidenceId.slice(0, 18)}…</td>
                    <td className="cx-muted">{relTime(f.at)}</td>
                    <td><a className="ofs-btn ofs-btn--sm ofs-btn--ghost" href={`#/proof/evidence/${f.evidenceId}`}>Verify</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </>
  );
}
