import { useState } from "react";
import { api, type RemediationStatus } from "../../api.js";
import { useAuth } from "../../auth.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Badge, Field, Drawer, Loading, ErrorNote, Empty, useToast } from "../../components/ui.js";
import { relTime, titleCase } from "../../format.js";

const SEV_BADGE: Record<string, string> = { critical: "failed", high: "declining", medium: "running", low: "neutral", info: "neutral" };
const STATUS_BADGE: Record<string, string> = { open: "declining", in_progress: "running", blocked: "failed", resolved: "ok", accepted: "neutral" };
const NEXT: Record<RemediationStatus, RemediationStatus[]> = {
  open: ["in_progress", "blocked", "accepted"],
  in_progress: ["blocked", "resolved", "accepted"],
  blocked: ["in_progress", "accepted"],
  resolved: [],
  accepted: [],
};
const COLUMNS: RemediationStatus[] = ["open", "in_progress", "blocked", "resolved", "accepted"];

/**
 * Remediation board — tracks the work that closes findings. Status changes are
 * written to an append-only history (the accountability trail), so the record
 * of who moved what, and when, cannot be altered after the fact.
 */
export function Remediation() {
  const { session } = useAuth();
  const canWrite = session?.role !== "viewer" && session?.role !== "analyst";
  const board = useAsync(() => api.commandRemediation(), []);
  const toast = useToast();
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const b = board.data?.board;

  return (
    <>
      <PageHead
        eyebrow="Command Centre"
        title="Remediation tracking"
        sub="Track each finding to closure with an append-only history. Items link back to the Proof evidence or DarkWatch intelligence that justifies the work."
        actions={canWrite ? <button className="ofs-btn ofs-btn--primary" onClick={() => setCreating(true)}>New item</button> : undefined}
      />

      {board.loading ? <Loading /> : board.error ? <ErrorNote message={board.error} /> : b ? (
        b.total === 0 ? (
          <Empty title="Nothing in remediation yet" hint={canWrite ? "Open an item from a finding, or create one here." : "No remediation items have been opened."} />
        ) : (
          <>
            <Card>
              <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
                <span className="cx-hint">{b.total} items</span>
                {b.overdue > 0 ? <Badge kind="failed">{b.overdue} overdue</Badge> : null}
                {COLUMNS.map((s) => <span key={s} className="cx-hint">{titleCase(s.replace(/_/g, " "))}: <strong>{b.byStatus[s] ?? 0}</strong></span>)}
              </div>
            </Card>

            <div className="cx-grid cx-grid--3">
              {COLUMNS.map((col) => {
                const items = b.items.filter((it) => it.status === col);
                return (
                  <Card key={col} title={`${titleCase(col.replace(/_/g, " "))} (${items.length})`} pad0>
                    {items.length === 0 ? <p className="cx-muted" style={{ padding: "12px 16px", margin: 0 }}>None</p> : (
                      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                        {items.map((it) => {
                          const overdue = it.dueAt && new Date(it.dueAt).getTime() < Date.now() && it.status !== "resolved" && it.status !== "accepted";
                          return (
                            <li key={it.id} style={{ padding: "10px 16px", borderTop: "1px solid var(--ofs-border,#eee)", cursor: "pointer" }} onClick={() => setOpenId(it.id)}>
                              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                                <strong style={{ fontSize: 13 }}>{it.title}</strong>
                                <Badge kind={SEV_BADGE[it.severity] ?? "neutral"}>{titleCase(it.severity)}</Badge>
                              </div>
                              <div className="cx-hint">{titleCase(it.sourceProduct)} · {overdue ? <span style={{ color: "#b4231f" }}>due {relTime(it.dueAt)}</span> : it.dueAt ? `due ${relTime(it.dueAt)}` : "no due date"}</div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </Card>
                );
              })}
            </div>
          </>
        )
      ) : <Empty title="No data" hint="Could not load the remediation board." />}

      {openId ? <ItemDrawer id={openId} canWrite={canWrite} onClose={() => setOpenId(null)} onChange={() => board.reload()} toast={toast} /> : null}
      {creating ? <CreateDrawer onClose={() => setCreating(false)} onCreated={() => { setCreating(false); board.reload(); }} toast={toast} /> : null}
    </>
  );
}

function ItemDrawer({ id, canWrite, onClose, onChange, toast }: {
  id: string; canWrite: boolean; onClose: () => void; onChange: () => void; toast: ReturnType<typeof useToast>;
}) {
  const detail = useAsync(() => api.remediationDetail(id), [id]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const it = detail.data?.item;
  const events = detail.data?.events ?? [];

  async function move(status: RemediationStatus) {
    setBusy(true);
    try {
      await api.setRemediationStatus(id, { status, ...(note.trim() ? { note: note.trim() } : {}) });
      toast.push("ok", `Moved to ${titleCase(status.replace(/_/g, " "))}`);
      setNote("");
      detail.reload(); onChange();
    } catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(false); }
  }

  return (
    <Drawer title="Remediation item" onClose={onClose}>
      {detail.loading ? <Loading /> : detail.error ? <ErrorNote message={detail.error} /> : it ? (
        <>
          <h3 style={{ margin: "0 0 4px" }}>{it.title}</h3>
          <div style={{ marginBottom: 12 }}>
            <Badge kind={SEV_BADGE[it.severity] ?? "neutral"}>{titleCase(it.severity)}</Badge>{" "}
            <Badge kind={STATUS_BADGE[it.status] ?? "neutral"}>{titleCase(it.status.replace(/_/g, " "))}</Badge>
          </div>
          <div className="cx-hint" style={{ marginBottom: 14 }}>Source: {titleCase(it.sourceProduct)} · {it.sourceRef}{it.dueAt ? ` · due ${relTime(it.dueAt)}` : ""}</div>

          {canWrite && NEXT[it.status].length > 0 ? (
            <div style={{ marginBottom: 16 }}>
              <Field label="Note (optional)"><input className="ofs-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why this transition?" /></Field>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                {NEXT[it.status].map((s) => (
                  <button key={s} className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy} onClick={() => move(s)}>Move to {titleCase(s.replace(/_/g, " "))}</button>
                ))}
              </div>
            </div>
          ) : null}

          <h4 style={{ margin: "8px 0" }}>History</h4>
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {events.map((e) => (
              <li key={e.id} style={{ padding: "8px 0", borderTop: "1px solid var(--ofs-border,#eee)", fontSize: 13 }}>
                <strong>{titleCase(e.kind.replace(/_/g, " "))}</strong>
                {e.fromStatus && e.toStatus ? ` · ${titleCase(e.fromStatus)} → ${titleCase(e.toStatus)}` : e.toStatus ? ` · ${titleCase(e.toStatus)}` : ""}
                <div className="cx-hint">{e.actorLabel ?? "system"} · {relTime(e.at)}{e.note ? ` · ${e.note}` : ""}</div>
              </li>
            ))}
          </ul>
          <p className="cx-hint">This history is append-only — entries cannot be edited or removed.</p>
        </>
      ) : null}
    </Drawer>
  );
}

function CreateDrawer({ onClose, onCreated, toast }: { onClose: () => void; onCreated: () => void; toast: ReturnType<typeof useToast> }) {
  const [sourceProduct, setSourceProduct] = useState<"proof" | "darkwatch">("proof");
  const [sourceRef, setSourceRef] = useState("");
  const [title, setTitle] = useState("");
  const [severity, setSeverity] = useState("medium");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!sourceRef.trim() || !title.trim()) { toast.push("error", "Source reference and title are required"); return; }
    setBusy(true);
    try {
      await api.createRemediation({ sourceProduct, sourceRef: sourceRef.trim(), title: title.trim(), severity: severity as never });
      toast.push("ok", "Remediation item created");
      onCreated();
    } catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(false); }
  }

  return (
    <Drawer title="New remediation item" onClose={onClose}>
      <Field label="Source product"><select className="ofs-select" value={sourceProduct} onChange={(e) => setSourceProduct(e.target.value as "proof" | "darkwatch")}><option value="proof">Proof (evidence)</option><option value="darkwatch">DarkWatch (intel)</option></select></Field>
      <Field label="Source reference" hint="The id of the evidence / intel record this remediates."><input className="ofs-input" value={sourceRef} onChange={(e) => setSourceRef(e.target.value)} placeholder="evr_… or dwi_…" /></Field>
      <Field label="Title"><input className="ofs-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What needs doing" /></Field>
      <Field label="Severity"><select className="ofs-select" value={severity} onChange={(e) => setSeverity(e.target.value)}>{["critical", "high", "medium", "low", "info"].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</select></Field>
      <div style={{ marginTop: 12 }}><button className="ofs-btn ofs-btn--primary" disabled={busy} onClick={submit}>Create</button></div>
    </Drawer>
  );
}
