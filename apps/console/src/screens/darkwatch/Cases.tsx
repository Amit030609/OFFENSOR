import { useState } from "react";
import { api, type DwCase, type DwCaseStatus, type DwCaseDetail } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Badge, Field, Loading, ErrorNote, Drawer, useToast } from "../../components/ui.js";
import { relTime, titleCase } from "../../format.js";

const CASE_BADGE: Record<string, string> = {
  open: "running", investigating: "running", contained: "ok", resolved: "completed", false_positive: "neutral",
};
const SEV_BADGE: Record<string, string> = { critical: "failed", high: "declining", medium: "running", low: "neutral", info: "neutral" };
const STATUSES: DwCaseStatus[] = ["open", "investigating", "contained", "resolved", "false_positive"];

/** Guided-response actions. These record intent and are tracked to closure;
 *  DarkWatch never executes them against external or customer systems itself. */
const RESPONSE_ACTIONS: { key: string; label: string }[] = [
  { key: "credential_reset_requested", label: "Credential reset requested" },
  { key: "sessions_revoked", label: "Active sessions revoked" },
  { key: "mfa_enforced", label: "MFA enforced" },
  { key: "security_team_notified", label: "Security team notified" },
  { key: "accounts_reviewed", label: "Affected accounts reviewed" },
  { key: "domain_blocked", label: "Malicious domain blocked" },
  { key: "phishing_investigated", label: "Phishing investigated" },
  { key: "brand_team_notified", label: "Brand team notified" },
  { key: "third_party_review_started", label: "Third-party review started" },
  { key: "incident_created", label: "Incident created" },
  { key: "evidence_attached", label: "Evidence attached" },
  { key: "closure_verified", label: "Closure verified" },
];

/**
 * Investigation & response — cases group related findings, track status, and
 * keep an append-only accountability trail of every guided-response action.
 * The event log answers "what did we do, and is it resolved?" and cannot be
 * edited after the fact.
 */
export function Cases() {
  const cases = useAsync(() => api.darkwatchCases(), []);
  const [openId, setOpenId] = useState<string | null>(null);
  const toast = useToast();

  return (
    <>
      <PageHead
        eyebrow="DarkWatch · Investigation"
        title="Cases & guided response"
        sub="Investigate exposures, coordinate the response, and keep a tamper-evident record of what was done. Every action is appended to the case's event log; nothing can be rewritten."
      />

      <Card title="Cases" actions={<span className="cx-hint">{cases.data?.cases.length ?? 0} total</span>} pad0>
        {cases.loading ? <div style={{ padding: 16 }}><Loading /></div> : cases.error ? <div style={{ padding: 16 }}><ErrorNote message={cases.error} /></div> : (cases.data?.cases.length ?? 0) === 0 ? (
          <p className="cx-muted" style={{ padding: "var(--ofs-sp-4) var(--ofs-sp-5)", margin: 0 }}>No cases yet. Open one from a finding in <a href="#/darkwatch/intel">Intelligence</a>.</p>
        ) : (
          <table className="cx-table">
            <thead><tr><th>Case</th><th>Severity</th><th>Status</th><th>Findings</th><th>Updated</th><th /></tr></thead>
            <tbody>
              {cases.data!.cases.map((c: DwCase) => (
                <tr key={c.id} style={{ cursor: "pointer" }} onClick={() => setOpenId(c.id)}>
                  <td>{c.title}{c.summary ? <div className="cx-hint">{c.summary}</div> : null}</td>
                  <td><Badge kind={SEV_BADGE[c.severity] ?? "neutral"}>{titleCase(c.severity)}</Badge></td>
                  <td><Badge kind={CASE_BADGE[c.status] ?? "neutral"}>{titleCase(c.status.replace(/_/g, " "))}</Badge></td>
                  <td className="cx-mono">{c.intelIds.length}</td>
                  <td className="cx-muted">{relTime(c.updatedAt)}</td>
                  <td className="cx-muted" aria-hidden>›</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {openId ? (
        <CaseDrawer id={openId} onClose={() => setOpenId(null)} onChange={() => { cases.reload(); }} toast={toast} />
      ) : null}
    </>
  );
}

function CaseDrawer({ id, onClose, onChange, toast }: { id: string; onClose: () => void; onChange: () => void; toast: ReturnType<typeof useToast> }) {
  const detail = useAsync(() => api.caseDetail(id), [id]);
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState(RESPONSE_ACTIONS[0]!.key);
  const [note, setNote] = useState("");

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    try { await fn(); toast.push("ok", ok); detail.reload(); onChange(); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(false); }
  }

  const d: DwCaseDetail | undefined = detail.data?.case;

  return (
    <Drawer title="Investigation case" onClose={onClose}>
      {detail.loading ? <Loading /> : detail.error ? <ErrorNote message={detail.error} /> : d ? (
        <>
          <h3 style={{ margin: "0 0 6px" }}>{d.case.title}</h3>
          <div className="cx-row" style={{ gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
            <Badge kind={SEV_BADGE[d.case.severity] ?? "neutral"}>{titleCase(d.case.severity)}</Badge>
            <Badge kind={CASE_BADGE[d.case.status] ?? "neutral"}>{titleCase(d.case.status.replace(/_/g, " "))}</Badge>
            <span className="cx-hint">{d.case.intelIds.length} finding(s) · opened {relTime(d.case.createdAt)}</span>
          </div>
          {d.case.summary ? <p style={{ lineHeight: 1.6 }}>{d.case.summary}</p> : null}

          <Field label="Case status">
            <div className="cx-row" style={{ gap: 6, flexWrap: "wrap" }}>
              {STATUSES.map((s) => (
                <button key={s} className={`ofs-btn ofs-btn--sm ${d.case.status === s ? "ofs-btn--primary" : "ofs-btn--ghost"}`} disabled={busy || d.case.status === s} onClick={() => void run(() => api.setCaseStatus(id, s), `Status set to ${titleCase(s.replace(/_/g, " "))}`)}>{titleCase(s.replace(/_/g, " "))}</button>
              ))}
            </div>
          </Field>

          <Card title="Record a response action">
            <Field label="Action">
              <select className="ofs-select" value={action} onChange={(e) => setAction(e.target.value)}>
                {RESPONSE_ACTIONS.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}
              </select>
            </Field>
            <Field label="Note (optional)">
              <input className="ofs-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What was done, by whom" />
            </Field>
            <button className="ofs-btn ofs-btn--primary ofs-btn--sm" disabled={busy} onClick={() => void run(() => api.recordResponse(id, { action, ...(note.trim() ? { note: note.trim() } : {}) }), "Response action recorded").then(() => setNote(""))}>Record action</button>
            <p className="cx-hint" style={{ marginBottom: 0 }}>Recorded as intent in the accountability trail. DarkWatch does not perform these actions against external systems.</p>
          </Card>

          <div style={{ fontSize: 12, color: "var(--ofs-muted,#6b6b6b)", margin: "14px 0 6px" }}>Accountability trail (append-only)</div>
          <ol style={{ margin: 0, paddingLeft: 0, listStyle: "none" }}>
            {d.events.map((ev) => (
              <li key={ev.id} style={{ borderLeft: "2px solid var(--ofs-border,#e3e3e0)", paddingLeft: 12, marginLeft: 4, paddingBottom: 12, position: "relative" }}>
                <div style={{ fontSize: 13 }}><strong>{titleCase((ev.action ?? ev.kind).replace(/_/g, " "))}</strong></div>
                <div className="cx-hint">{ev.actorLabel ?? "system"} · {relTime(ev.at)}</div>
                {ev.detail && typeof ev.detail.note === "string" ? <div style={{ fontSize: 13, marginTop: 2 }}>{ev.detail.note}</div> : null}
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </Drawer>
  );
}
