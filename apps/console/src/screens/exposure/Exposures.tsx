import { useState } from "react";
import { api, type ExposureLifecycleState } from "../../api.js";
import { useAuth } from "../../auth.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Badge, Field, Drawer, Loading, ErrorNote, Empty, useToast } from "../../components/ui.js";
import { titleCase, relTime } from "../../format.js";

const SEV_BADGE: Record<string, string> = { critical: "failed", high: "failed", medium: "running", low: "neutral", info: "neutral" };
const LIFE_BADGE: Record<string, string> = {
  discovered: "neutral", prioritised: "running", validated: "running", mobilised: "running",
  verified: "ok", accepted: "neutral", returned: "failed",
};

/** Prioritised exposures — ordered by the explainable score, driven through the CTEM lifecycle. */
export function Exposures() {
  const { session } = useAuth();
  const canRun = session?.role === "owner" || session?.role === "admin" || session?.role === "operator";
  const [life, setLife] = useState<ExposureLifecycleState | "">("");
  const list = useAsync(() => api.exposures(life ? { lifecycleState: life } : {}), [life]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  async function prioritise() {
    setBusy(true);
    try { const r = await api.prioritiseExposures(); toast.push("ok", `Re-scored ${r.rescored} exposures`); list.reload(); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(false); }
  }

  return (
    <>
      <PageHead
        eyebrow="CTEM · Prioritise → Mobilise → Verify"
        title="Exposures"
        sub="Ranked by an explainable score (severity, internet exposure, exploit intel, asset criticality, confidence & freshness). Each exposure carries why it scored as it did."
        actions={canRun ? <button className="ofs-btn ofs-btn--primary" disabled={busy} onClick={prioritise}>Re-prioritise</button> : undefined}
      />
      <Card>
        <label className="cx-hint">Lifecycle{" "}
          <select className="ofs-select" value={life} onChange={(e) => setLife(e.target.value as ExposureLifecycleState | "")}>
            <option value="">All states</option>
            {(["discovered", "prioritised", "validated", "mobilised", "verified", "accepted", "returned"] as const).map((k) => <option key={k} value={k}>{titleCase(k)}</option>)}
          </select>
        </label>
      </Card>

      {list.loading ? <Loading /> : list.error ? <ErrorNote message={list.error} /> : (list.data?.exposures.length ?? 0) === 0 ? (
        <Empty title="No exposures" hint="Run discovery, then re-prioritise to rank exposures here." />
      ) : (
        <Card pad0>
          <table className="cx-table"><thead><tr><th>Score</th><th>Title</th><th>Severity</th><th>Lifecycle</th><th>Flags</th></tr></thead>
            <tbody>
              {list.data!.exposures.map((e) => (
                <tr key={e.id} style={{ cursor: "pointer" }} onClick={() => setOpenId(e.id)}>
                  <td><strong>{e.priorityScore}</strong></td>
                  <td>{e.title}{e.simulated ? <> <Badge kind="neutral">sim</Badge></> : null}</td>
                  <td><Badge kind={SEV_BADGE[e.severity] ?? "neutral"}>{titleCase(e.severity)}</Badge></td>
                  <td><Badge kind={LIFE_BADGE[e.lifecycleState] ?? "neutral"}>{titleCase(e.lifecycleState)}</Badge></td>
                  <td className="cx-hint">{e.internetExposed ? "internet-facing" : "internal"}{e.kev ? " · KEV" : ""}{e.cve ? ` · ${e.cve}` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {openId ? <ExposureDrawer id={openId} canRun={canRun} onClose={() => setOpenId(null)} onChange={() => list.reload()} toast={toast} /> : null}
    </>
  );
}

function ExposureDrawer({ id, canRun, onClose, onChange, toast }: {
  id: string; canRun: boolean; onClose: () => void; onChange: () => void; toast: ReturnType<typeof useToast>;
}) {
  const detail = useAsync(() => api.exposureDetail(id), [id]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const e = detail.data?.exposure;
  const events = detail.data?.events ?? [];
  const score = detail.data?.score;

  async function run(label: string, fn: () => Promise<unknown>) {
    setBusy(true);
    try { await fn(); toast.push("ok", label); setNote(""); detail.reload(); onChange(); }
    catch (err) { toast.push("error", err instanceof Error ? err.message : "failed"); }
    finally { setBusy(false); }
  }

  return (
    <Drawer title="Exposure" onClose={onClose}>
      {detail.loading ? <Loading /> : detail.error ? <ErrorNote message={detail.error} /> : e ? (
        <>
          <h3 style={{ margin: "0 0 4px" }}>{e.title}</h3>
          <div style={{ marginBottom: 12 }}>
            <Badge kind={SEV_BADGE[e.severity] ?? "neutral"}>{titleCase(e.severity)}</Badge>{" "}
            <Badge kind={LIFE_BADGE[e.lifecycleState] ?? "neutral"}>{titleCase(e.lifecycleState)}</Badge>{" "}
            <Badge kind="neutral">score {e.priorityScore}</Badge>{e.simulated ? <> <Badge kind="neutral">simulated</Badge></> : null}
          </div>
          <div className="cx-hint" style={{ marginBottom: 12 }}>
            {titleCase(e.category.replace(/_/g, " "))} · {e.internetExposed ? "internet-facing" : "internal"}{e.kev ? " · KEV (known exploited)" : ""}{e.cve ? ` · ${e.cve}` : ""} · validation {titleCase(e.validationStatus.replace(/_/g, " "))}
          </div>

          {score ? (
            <>
              <h4 style={{ margin: "8px 0" }}>Why this score</h4>
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {score.explanation.map((f) => (
                  <li key={f.factor} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "4px 0", borderTop: "1px solid var(--ofs-border,#eee)", fontSize: 13 }}>
                    <span>{titleCase(f.factor.replace(/([A-Z])/g, " $1"))} <span className="cx-hint">— {f.reason}</span></span>
                    <strong>+{f.points}</strong>
                  </li>
                ))}
              </ul>
            </>
          ) : null}

          {canRun ? (
            <div style={{ margin: "14px 0" }}>
              <Field label="Note (optional)"><input className="ofs-input" value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="Context for this action" /></Field>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy} onClick={() => run("Note added", () => api.addExposureNote(id, note.trim() || "noted"))}>Add note</button>
                {e.validationStatus === "unvalidated" ? (
                  <>
                    <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy} onClick={() => run("Validated (true positive)", () => api.validateExposure(id, "validated_true", note.trim() || undefined))}>Validate true</button>
                    <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy} onClick={() => run("Dismissed (false positive)", () => api.validateExposure(id, "validated_false", note.trim() || undefined))}>False positive</button>
                    <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy} onClick={() => run("Risk accepted", () => api.validateExposure(id, "accepted_risk", note.trim() || undefined))}>Accept risk</button>
                  </>
                ) : null}
                {e.validationStatus === "validated_true" && !e.remediationItemId ? (
                  <button className="ofs-btn ofs-btn--primary ofs-btn--sm" disabled={busy} onClick={() => run("Remediation mobilised", () => api.mobiliseExposure(id))}>Mobilise remediation</button>
                ) : null}
                {(e.lifecycleState === "mobilised" || e.lifecycleState === "validated") ? (
                  <button className="ofs-btn ofs-btn--primary ofs-btn--sm" disabled={busy} onClick={() => run("Remediation verified", () => api.verifyExposure(id, note.trim() || undefined))}>Verify remediated</button>
                ) : null}
              </div>
              {e.remediationItemId ? <p className="cx-hint" style={{ marginTop: 8 }}>Linked remediation item: {e.remediationItemId} (tracked on the Command Centre board).</p> : null}
            </div>
          ) : null}

          <h4 style={{ margin: "8px 0" }}>History</h4>
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {events.map((ev) => (
              <li key={ev.id} style={{ padding: "8px 0", borderTop: "1px solid var(--ofs-border,#eee)", fontSize: 13 }}>
                <strong>{titleCase(ev.kind.replace(/_/g, " "))}</strong>
                {ev.fromState && ev.toState ? ` · ${titleCase(ev.fromState)} → ${titleCase(ev.toState)}` : ev.toState ? ` · ${titleCase(ev.toState)}` : ""}
                <div className="cx-hint">{ev.actorLabel ?? "system"} · {relTime(ev.at)}{typeof ev.detail.note === "string" ? ` · ${ev.detail.note}` : ""}</div>
              </li>
            ))}
          </ul>
          <p className="cx-hint">This history is append-only — entries cannot be edited or removed.</p>
        </>
      ) : null}
    </Drawer>
  );
}
