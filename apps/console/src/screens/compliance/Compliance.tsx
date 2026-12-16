import { useMemo, useState } from "react";
import {
  api,
  type ComplianceStatus,
  type FrameworkStatus,
  type ControlAssignment,
  type ComplianceAssessment,
  type ControlState,
} from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Tile, Badge, Loading, ErrorNote, Empty, useToast } from "../../components/ui.js";
import { relTime, pct } from "../../format.js";

const STATE_BADGE: Record<ControlState, string> = {
  satisfied: "ok",
  attention: "running",
  gap: "neutral",
};
const STATE_LABEL: Record<ControlState, string> = {
  satisfied: "Evidenced",
  attention: "Needs attention",
  gap: "Gap — no evidence",
};

export function Compliance() {
  const status = useAsync(() => api.complianceStatus(true), []);
  const adoptions = useAsync(() => api.listAdoptions(), []);
  const assignments = useAsync(() => api.listAssignments(), []);
  const assessments = useAsync(() => api.listAssessments(), []);
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  function reloadAll() {
    status.reload();
    adoptions.reload();
    assignments.reload();
    assessments.reload();
  }

  async function run(key: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(key);
    try { await fn(); toast.push("ok", ok); reloadAll(); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(null); }
  }

  const loading = status.loading || adoptions.loading || assignments.loading || assessments.loading;
  const error = status.error ?? adoptions.error ?? assignments.error ?? assessments.error;

  return (
    <>
      <PageHead
        eyebrow="Compliance Hub"
        title="Framework coverage & governance"
        sub="Adopt the frameworks you govern against, assign control owners, and track evidence-backed coverage. Coverage reflects signed Offensor evidence — it is a governance aid, not a certification or statement of regulatory compliance."
      />
      {loading ? <Loading /> : error ? <ErrorNote message={error} /> : (
        <ComplianceView
          status={status.data!.status}
          assignments={assignments.data!.assignments}
          assessments={assessments.data!.assessments}
          busy={busy}
          run={run}
        />
      )}
    </>
  );
}

function ComplianceView({
  status, assignments, assessments, busy, run,
}: {
  status: ComplianceStatus;
  assignments: ControlAssignment[];
  assessments: ComplianceAssessment[];
  busy: string | null;
  run: (key: string, fn: () => Promise<unknown>, ok: string) => Promise<void>;
}) {
  const adopted = status.frameworks.filter((f) => f.adopted);
  const available = status.frameworks.filter((f) => !f.adopted);
  const t = status.totals;

  return (
    <div className="cx-stack">
      <div className="cx-grid cx-grid--kpi">
        <Tile label="Adopted frameworks" value={t.adoptedFrameworks} meta={`${status.frameworks.length} catalogued`} />
        <Tile label="Controls tracked" value={t.totalControls} meta="across adopted frameworks" />
        <Tile label="Evidenced" value={t.satisfied} meta={<Badge kind="ok">Satisfied by evidence</Badge>} />
        <Tile label="Open gaps" value={t.gaps + t.attention} meta={`${t.gaps} gap · ${t.attention} attention`} />
      </div>

      {adopted.length === 0 ? (
        <Empty
          title="No frameworks adopted yet"
          hint="Adopt a framework below to begin tracking evidence-backed control coverage. Adoption is a governance decision; it does not change any evidence."
        />
      ) : (
        adopted.map((f) => (
          <FrameworkCard
            key={f.frameworkId}
            f={f}
            assignments={assignments.filter((a) => a.frameworkId === f.frameworkId)}
            busy={busy}
            run={run}
          />
        ))
      )}

      {available.length > 0 ? (
        <Card title="Framework catalogue" actions={<span className="cx-hint">Representative, non-exhaustive seed</span>}>
          <table className="cx-table">
            <thead><tr><th>Framework</th><th>Authority</th><th>Version</th><th>Controls</th><th /></tr></thead>
            <tbody>
              {available.map((f) => (
                <tr key={f.frameworkId}>
                  <td>{f.name}</td>
                  <td className="cx-muted">{f.authority}</td>
                  <td className="cx-mono">{f.version}</td>
                  <td className="cx-mono">{f.totalControls}</td>
                  <td>
                    <button
                      className="ofs-btn ofs-btn--ghost ofs-btn--sm"
                      disabled={busy === `adopt:${f.frameworkId}`}
                      onClick={() => void run(`adopt:${f.frameworkId}`, () => api.adoptFramework(f.frameworkId), `Adopted ${f.name}`)}
                    >
                      {busy === `adopt:${f.frameworkId}` ? "Adopting…" : "Adopt"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : null}

      <AssessmentsCard assessments={assessments} />
    </div>
  );
}

function FrameworkCard({
  f, assignments, busy, run,
}: {
  f: FrameworkStatus;
  assignments: ControlAssignment[];
  busy: string | null;
  run: (key: string, fn: () => Promise<unknown>, ok: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const ownerByRef = useMemo(() => new Map(assignments.map((a) => [a.controlRef, a.ownerUserId ?? ""])), [assignments]);

  return (
    <Card
      title={<span>{f.name} <span className="cx-hint" style={{ fontWeight: 400 }}>· {f.authority} {f.version}</span></span>}
      actions={
        <div className="cx-row" style={{ gap: 8 }}>
          <Badge kind="ok">{pct(f.coverageRatio)} evidenced</Badge>
          <button
            className="ofs-btn ofs-btn--ghost ofs-btn--sm"
            disabled={busy === `capture:${f.frameworkId}`}
            onClick={() => void run(`capture:${f.frameworkId}`, () => api.captureAssessment(f.frameworkId), `Assessment captured for ${f.name}`)}
          >
            {busy === `capture:${f.frameworkId}` ? "Capturing…" : "Capture assessment"}
          </button>
          <button
            className="ofs-btn ofs-btn--ghost ofs-btn--sm"
            disabled={busy === `archive:${f.frameworkId}`}
            onClick={() => void run(`archive:${f.frameworkId}`, () => api.archiveAdoption(f.frameworkId), `Archived ${f.name}`)}
          >
            Archive
          </button>
        </div>
      }
      pad0
    >
      <div className="cx-row" style={{ gap: 18, padding: "var(--ofs-sp-3) var(--ofs-sp-5)", flexWrap: "wrap" }}>
        <span className="cx-hint"><Badge kind="ok">●</Badge> {f.satisfied} evidenced</span>
        <span className="cx-hint"><Badge kind="running">●</Badge> {f.attention} need attention</span>
        <span className="cx-hint"><Badge kind="neutral">●</Badge> {f.gaps} gaps</span>
      </div>
      <table className="cx-table">
        <thead><tr><th>Control</th><th>Title</th><th>State</th><th>Findings</th><th>Owner</th><th /></tr></thead>
        <tbody>
          {f.controls.map((c) => {
            const editKey = `${f.frameworkId}:${c.ref}`;
            const isEditing = editing === editKey;
            return (
              <tr key={c.ref}>
                <td className="cx-mono">{c.ref}</td>
                <td>{c.title}</td>
                <td><Badge kind={STATE_BADGE[c.state]}>{STATE_LABEL[c.state]}</Badge></td>
                <td className="cx-mono">{c.findingCount}{c.hasOpenProven ? " ⚠" : ""}</td>
                <td className="cx-muted">
                  {isEditing ? (
                    <OwnerForm
                      initial={ownerByRef.get(c.ref) ?? ""}
                      disabled={busy === `assign:${editKey}`}
                      onSave={(ownerUserId) =>
                        void run(`assign:${editKey}`, () => api.assignControlOwner({ frameworkId: f.frameworkId, controlRef: c.ref, ...(ownerUserId ? { ownerUserId } : {}) }), `Owner set for ${c.ref}`).then(() => setEditing(null))
                      }
                      onCancel={() => setEditing(null)}
                    />
                  ) : (
                    ownerByRef.get(c.ref) ? <span className="cx-mono">{ownerByRef.get(c.ref)}</span> : "—"
                  )}
                </td>
                <td>
                  {!isEditing ? (
                    <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => setEditing(editKey)}>Assign</button>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

function OwnerForm({ initial, disabled, onSave, onCancel }: { initial: string; disabled: boolean; onSave: (v: string) => void; onCancel: () => void }) {
  const [v, setV] = useState(initial);
  return (
    <div className="cx-row" style={{ gap: 6 }}>
      <input className="ofs-input" style={{ minWidth: 200 }} placeholder="owner user id" value={v} onChange={(e) => setV(e.target.value)} />
      <button className="ofs-btn ofs-btn--primary ofs-btn--sm" disabled={disabled} onClick={() => onSave(v.trim())}>Save</button>
      <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={onCancel}>Cancel</button>
    </div>
  );
}

function AssessmentsCard({ assessments }: { assessments: ComplianceAssessment[] }) {
  if (assessments.length === 0) {
    return (
      <Card title="Assessment history">
        <p className="cx-muted" style={{ margin: 0 }}>No assessments captured yet. Capturing an assessment records an immutable, point-in-time snapshot of a framework&apos;s evidence-backed coverage — useful for audit preparation and trend tracking.</p>
      </Card>
    );
  }
  return (
    <Card title="Assessment history" pad0 actions={<span className="cx-hint">Immutable snapshots</span>}>
      <table className="cx-table">
        <thead><tr><th>Captured</th><th>Framework</th><th>Coverage</th><th>Evidenced</th><th>Attention</th><th>Gaps</th></tr></thead>
        <tbody>
          {assessments.map((a) => (
            <tr key={a.id}>
              <td className="cx-muted">{relTime(a.createdAt)}</td>
              <td>{a.summary.name}</td>
              <td className="cx-mono">{pct(a.coverageRatio)}</td>
              <td className="cx-mono">{a.coveredControls}/{a.totalControls}</td>
              <td className="cx-mono">{a.attentionControls}</td>
              <td className="cx-mono">{a.gapControls}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
