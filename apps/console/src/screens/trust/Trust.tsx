import { useState } from "react";
import {
  api,
  type TrustProfile,
  type AuthorizationsSummary,
  type RiskAcceptance,
  type AssuranceDocument,
} from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Tile, Badge, Field, Loading, ErrorNote, Empty, useToast } from "../../components/ui.js";
import { relTime, titleCase } from "../../format.js";

const AUTH_BADGE: Record<string, string> = { active: "active", draft: "draft", revoked: "revoked", expired: "expired" };

export function Trust() {
  const toast = useToast();
  const profile = useAsync(() => api.trustProfile(), []);
  const auths = useAsync(() => api.trustAuthorizations(), []);
  const risks = useAsync(() => api.listRiskAcceptances(), []);
  const docs = useAsync(() => api.listAssuranceDocs(), []);
  const [busy, setBusy] = useState<string | null>(null);

  async function run(key: string, fn: () => Promise<unknown>, ok: string, reload: () => void) {
    setBusy(key);
    try { await fn(); toast.push("ok", ok); reload(); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(null); }
  }

  const loading = profile.loading || auths.loading || risks.loading || docs.loading;
  const error = profile.error ?? auths.error ?? risks.error ?? docs.error;

  return (
    <>
      <PageHead
        eyebrow="Trust Centre"
        title="Assurance & governance"
        sub="Present your evidence-backed security posture, govern testing authorisations, record formal risk-acceptance decisions, and generate honest assurance summaries. Nothing here asserts certification — only what signed Offensor evidence substantiates."
      />
      {loading ? <Loading /> : error ? <ErrorNote message={error} /> : (
        <div className="cx-stack">
          <ProfileCard profile={profile.data!.profile} busy={busy} onSave={(body) => run("profile", () => api.updateTrustProfile(body), "Trust profile saved", profile.reload)} />
          <AuthorizationsCard summary={auths.data!} />
          <RiskCard risks={risks.data!.acceptances} busy={busy} run={(k, fn, ok) => run(k, fn, ok, risks.reload)} />
          <AssuranceCard docs={docs.data!.documents} busy={busy} run={(k, fn, ok) => run(k, fn, ok, docs.reload)} />
        </div>
      )}
    </>
  );
}

function ProfileCard({ profile, busy, onSave }: { profile: TrustProfile | null; busy: string | null; onSave: (b: { legalName?: string; statement?: string; contactEmail?: string; published?: boolean }) => void }) {
  const [legalName, setLegalName] = useState(profile?.legalName ?? "");
  const [statement, setStatement] = useState(profile?.statement ?? "");
  const [contactEmail, setContactEmail] = useState(profile?.contactEmail ?? "");
  const [published, setPublished] = useState(profile?.published ?? false);

  return (
    <Card
      title="Trust profile"
      actions={profile ? <Badge kind={profile.published ? "active" : "neutral"}>{profile.published ? "Published" : "Draft"}</Badge> : <Badge kind="neutral">Not set</Badge>}
    >
      <div className="cx-grid cx-grid--2">
        <Field label="Legal name"><input className="ofs-input" value={legalName} onChange={(e) => setLegalName(e.target.value)} placeholder="Acme Corporation Ltd" /></Field>
        <Field label="Contact email" hint="Shown on your published trust page."><input className="ofs-input" type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="security@acme.example" /></Field>
      </div>
      <Field label="Public statement"><textarea className="ofs-textarea" rows={3} value={statement} onChange={(e) => setStatement(e.target.value)} placeholder="How your organisation approaches security assurance." /></Field>
      <label className="cx-row" style={{ gap: 8, marginTop: 8 }}>
        <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />
        <span>Publish this profile (make the trust page visible)</span>
      </label>
      <div className="cx-row" style={{ marginTop: 14 }}>
        <button
          className="ofs-btn ofs-btn--primary"
          disabled={busy === "profile"}
          onClick={() => onSave({ legalName: legalName.trim(), statement: statement.trim(), contactEmail: contactEmail.trim(), published })}
        >
          {busy === "profile" ? "Saving…" : "Save profile"}
        </button>
        {profile ? <span className="cx-hint">Last updated {relTime(profile.updatedAt)}</span> : null}
      </div>
    </Card>
  );
}

function AuthorizationsCard({ summary }: { summary: AuthorizationsSummary }) {
  return (
    <Card
      title="Testing authorisations"
      actions={<span className="cx-hint">Source of truth: Engine scopes</span>}
      pad0
    >
      <div className="cx-grid cx-grid--kpi" style={{ padding: "var(--ofs-sp-4) var(--ofs-sp-5)" }}>
        <Tile label="Active" value={summary.totals.active} />
        <Tile label="Draft" value={summary.totals.draft} />
        <Tile label="Revoked" value={summary.totals.revoked} />
        <Tile label="Expired" value={summary.totals.expired} />
      </div>
      {summary.authorizations.length === 0 ? (
        <p className="cx-muted" style={{ padding: "0 var(--ofs-sp-5) var(--ofs-sp-5)" }}>No testing authorisations yet. Authorisations are created and approved in Engine; the Trust Centre reflects them for governance.</p>
      ) : (
        <table className="cx-table">
          <thead><tr><th>Authorisation</th><th>Status</th><th>Domains</th><th>Targets</th><th>AI testing</th><th>Approved</th><th>Window ends</th></tr></thead>
          <tbody>
            {summary.authorizations.map((a) => (
              <tr key={a.id}>
                <td>{a.name}</td>
                <td><Badge kind={AUTH_BADGE[a.status] ?? "neutral"} /></td>
                <td className="cx-muted">{a.domains.map(titleCase).join(", ") || "—"}</td>
                <td className="cx-mono">{a.targets}</td>
                <td>{a.allowAiTesting ? <Badge kind="running">Allowed</Badge> : <Badge kind="neutral">Off</Badge>}</td>
                <td className="cx-muted">{a.approvedAt ? relTime(a.approvedAt) : "—"}</td>
                <td className="cx-muted">{a.windowEnd ? relTime(a.windowEnd) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

function RiskCard({ risks, busy, run }: { risks: RiskAcceptance[]; busy: string | null; run: (k: string, fn: () => Promise<unknown>, ok: string) => void }) {
  const [open, setOpen] = useState(false);
  const [findingId, setFindingId] = useState("");
  const [title, setTitle] = useState("");
  const [reason, setReason] = useState("");

  function submit() {
    run("accept", () => api.acceptRisk({ findingId: findingId.trim(), title: title.trim(), reason: reason.trim() }), "Risk acceptance recorded");
    setFindingId(""); setTitle(""); setReason(""); setOpen(false);
  }

  return (
    <Card
      title="Risk acceptances"
      actions={<button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => setOpen((o) => !o)}>{open ? "Cancel" : "Accept a risk"}</button>}
    >
      {open ? (
        <div className="cx-stack" style={{ marginBottom: 16, paddingBottom: 16, borderBottom: "1px solid var(--ofs-line)" }}>
          <div className="cx-grid cx-grid--2">
            <Field label="Finding id" hint="The finding whose residual risk is accepted."><input className="ofs-input" value={findingId} onChange={(e) => setFindingId(e.target.value)} placeholder="F-1024" /></Field>
            <Field label="Title"><input className="ofs-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Accept residual risk on legacy endpoint" /></Field>
          </div>
          <Field label="Reason & compensating controls"><textarea className="ofs-textarea" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why this risk is accepted, and what mitigations are in place." /></Field>
          <div className="cx-row">
            <button className="ofs-btn ofs-btn--primary" disabled={busy === "accept" || !findingId.trim() || !title.trim() || !reason.trim()} onClick={submit}>
              {busy === "accept" ? "Recording…" : "Record acceptance"}
            </button>
            <span className="cx-hint">Decisions are never deleted — withdrawal is an audited status change.</span>
          </div>
        </div>
      ) : null}

      {risks.length === 0 ? (
        <p className="cx-muted" style={{ margin: 0 }}>No risk acceptances recorded. Accepting a risk creates a defensible, immutable governance record tied to a finding.</p>
      ) : (
        <table className="cx-table">
          <thead><tr><th>Decision</th><th>Finding</th><th>Status</th><th>Accepted by</th><th>Recorded</th><th /></tr></thead>
          <tbody>
            {risks.map((r) => (
              <tr key={r.id}>
                <td>{r.title}<div className="cx-hint">{r.reason}</div></td>
                <td className="cx-mono">{r.findingId}</td>
                <td><Badge kind={r.status === "active" ? "active" : r.status === "expired" ? "expired" : "neutral"}>{titleCase(r.status)}</Badge></td>
                <td className="cx-muted cx-mono">{r.acceptedBy ?? "—"}</td>
                <td className="cx-muted">{relTime(r.createdAt)}</td>
                <td>
                  {r.status === "active" ? (
                    <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === `withdraw:${r.id}`} onClick={() => run(`withdraw:${r.id}`, () => api.withdrawRisk(r.id), "Risk acceptance withdrawn")}>
                      Withdraw
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

function AssuranceCard({ docs, busy, run }: { docs: AssuranceDocument[]; busy: string | null; run: (k: string, fn: () => Promise<unknown>, ok: string) => void }) {
  const [title, setTitle] = useState("");
  return (
    <Card
      title="Assurance documents"
      actions={
        <div className="cx-row" style={{ gap: 6 }}>
          <input className="ofs-input ofs-btn--sm" style={{ minWidth: 200 }} placeholder="Title (optional)" value={title} onChange={(e) => setTitle(e.target.value)} />
          <button className="ofs-btn ofs-btn--primary ofs-btn--sm" disabled={busy === "assurance"} onClick={() => { run("assurance", () => api.generateAssuranceDoc(title.trim() || undefined), "Assurance document generated"); setTitle(""); }}>
            {busy === "assurance" ? "Generating…" : "Generate"}
          </button>
        </div>
      }
    >
      {docs.length === 0 ? (
        <Empty title="No assurance documents yet" hint="Generate an immutable assurance summary that snapshots your current Offensor Score, evidence totals, framework coverage and active testing authorisations. Honest by construction — it never asserts certification." />
      ) : (
        <div className="cx-stack">
          {docs.map((d) => (
            <div key={d.id} className="cx-tile">
              <div className="cx-row cx-row--between">
                <div className="cx-tile__label">{d.title}</div>
                <span className="cx-hint">{relTime(d.createdAt)}</span>
              </div>
              <div className="cx-grid cx-grid--kpi" style={{ marginTop: 10 }}>
                <Tile label="Offensor Score" value={d.content.score} meta={d.content.modelVersion} />
                <Tile label="Evidence" value={d.content.evidence.total} meta={`${d.content.evidence.openProven} open · proven`} />
                <Tile label="Coverage" value={`${Math.round(d.content.evidence.coverage * 100)}%`} />
                <Tile label="Active authorisations" value={d.content.authorizations.active} meta={`of ${d.content.authorizations.total}`} />
              </div>
              <p className="cx-disclaimer" style={{ marginTop: 10 }}>{d.content.disclaimer}</p>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
