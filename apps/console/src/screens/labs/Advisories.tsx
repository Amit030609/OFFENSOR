import { useMemo, useState } from "react";
import {
  api,
  type Advisory,
  type AdvisoryCategory,
  type AdvisoryStatus,
  type Severity,
} from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Tile, Badge, Field, Loading, ErrorNote, Empty, useToast } from "../../components/ui.js";
import { navigate } from "../../router.js";
import { relTime, titleCase } from "../../format.js";

const CATEGORIES: AdvisoryCategory[] = ["threat_intel", "detection", "playbook", "research"];
const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];
const DOMAINS = ["web_api", "identity_cloud", "ai_agents", "quantum_exposure", "human_layer", "ot_ics"];

const STATUS_BADGE: Record<AdvisoryStatus, string> = { draft: "draft", published: "ok", archived: "neutral" };
const SEV_BADGE: Record<Severity, string> = {
  critical: "failed", high: "declining", medium: "running", low: "neutral", info: "neutral",
};

export function Advisories() {
  const stats = useAsync(() => api.labsStats(), []);
  const [status, setStatus] = useState<"" | AdvisoryStatus>("");
  const [category, setCategory] = useState<"" | AdvisoryCategory>("");
  const [domain, setDomain] = useState("");
  const q = useMemo(() => {
    const p = new URLSearchParams();
    if (status) p.set("status", status);
    if (category) p.set("category", category);
    if (domain) p.set("domain", domain);
    const s = p.toString();
    return s ? `?${s}` : "";
  }, [status, category, domain]);
  const { data, loading, error, reload } = useAsync(() => api.listAdvisories(q), [q]);
  const toast = useToast();
  const [open, setOpen] = useState(false);

  const s = stats.data?.stats;

  return (
    <>
      <PageHead
        eyebrow="Labs"
        title="Research & advisory library"
        sub="Your tenant's curated knowledge base — threat intelligence, detection content, response playbooks and research, keyed to the Offensor assessment domains and, where relevant, grounded in your own signed evidence. Entries are private to your organisation; publish to make them visible to your team."
        actions={<button className="ofs-btn ofs-btn--primary" onClick={() => setOpen((o) => !o)}>{open ? "Cancel" : "New advisory"}</button>}
      />

      {s ? (
        <div className="cx-grid cx-grid--4" style={{ marginBottom: 16 }}>
          <Tile label="Advisories" value={String(s.total)} meta="in your library" />
          <Tile label="Published" value={String(s.byStatus.published)} meta={`${s.byStatus.draft} draft`} />
          <Tile label="Threat intel" value={String(s.byCategory.threat_intel)} meta="live entries" />
          <Tile label="Detection & playbooks" value={String(s.byCategory.detection + s.byCategory.playbook)} meta="operational content" />
        </div>
      ) : null}

      {open ? <CreateForm onCreated={() => { setOpen(false); reload(); stats.reload(); }} toast={toast} /> : null}

      <Card>
        <div className="cx-grid cx-grid--3">
          <Field label="Status">
            <select className="ofs-select" value={status} onChange={(e) => setStatus(e.target.value as "" | AdvisoryStatus)}>
              <option value="">All statuses</option>
              {(["draft", "published", "archived"] as AdvisoryStatus[]).map((x) => <option key={x} value={x}>{titleCase(x)}</option>)}
            </select>
          </Field>
          <Field label="Category">
            <select className="ofs-select" value={category} onChange={(e) => setCategory(e.target.value as "" | AdvisoryCategory)}>
              <option value="">All categories</option>
              {CATEGORIES.map((x) => <option key={x} value={x}>{titleCase(x)}</option>)}
            </select>
          </Field>
          <Field label="Domain">
            <select className="ofs-select" value={domain} onChange={(e) => setDomain(e.target.value)}>
              <option value="">All domains</option>
              {DOMAINS.map((x) => <option key={x} value={x}>{titleCase(x)}</option>)}
            </select>
          </Field>
        </div>
      </Card>

      {loading ? <Loading /> : error ? <ErrorNote message={error} /> : (
        data!.advisories.length === 0 ? (
          <Empty
            title={status || category || domain ? "No advisories match these filters" : "No advisories yet"}
            hint="Capture threat intelligence, detection logic, a response playbook or a research note. Tag it to the assessment domains it touches and link your own evidence to ground it."
            action={!open ? <button className="ofs-btn ofs-btn--primary" onClick={() => setOpen(true)}>Create first advisory</button> : undefined}
          />
        ) : (
          <Card pad0>
            <table className="cx-table">
              <thead><tr><th>Advisory</th><th>Category</th><th>Severity</th><th>Domains</th><th>Status</th><th>Updated</th></tr></thead>
              <tbody>
                {data!.advisories.map((a) => (
                  <tr key={a.id} style={{ cursor: "pointer" }} onClick={() => navigate(`#/labs/advisories/${a.id}`)}>
                    <td>{a.title}{a.summary ? <div className="cx-hint">{a.summary.length > 80 ? `${a.summary.slice(0, 80)}…` : a.summary}</div> : null}</td>
                    <td className="cx-muted">{titleCase(a.category)}</td>
                    <td><Badge kind={SEV_BADGE[a.severity]}>{titleCase(a.severity)}</Badge></td>
                    <td className="cx-muted">{a.domains.length ? a.domains.map(titleCase).join(", ") : "—"}</td>
                    <td><Badge kind={STATUS_BADGE[a.status]}>{titleCase(a.status)}</Badge></td>
                    <td className="cx-muted">{relTime(a.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )
      )}
    </>
  );
}

function CreateForm({ onCreated, toast }: { onCreated: () => void; toast: { push: (k: "ok" | "error", t: string) => void } }) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<AdvisoryCategory>("threat_intel");
  const [severity, setSeverity] = useState<Severity>("medium");
  const [summary, setSummary] = useState("");
  const [body, setBody] = useState("");
  const [domains, setDomains] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  function toggle(d: string) {
    setDomains((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d]));
  }
  async function submit() {
    setBusy(true);
    try {
      await api.createAdvisory({
        title: title.trim(), category, severity,
        ...(domains.length ? { domains } : {}),
        ...(summary.trim() ? { summary: summary.trim() } : {}),
        ...(body.trim() ? { body: body.trim() } : {}),
      });
      toast.push("ok", "Advisory drafted");
      onCreated();
    } catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(false); }
  }

  return (
    <Card title="New advisory">
      <Field label="Title"><input className="ofs-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="SSO password-spray campaign — detection & response" /></Field>
      <div className="cx-grid cx-grid--2">
        <Field label="Category">
          <select className="ofs-select" value={category} onChange={(e) => setCategory(e.target.value as AdvisoryCategory)}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}
          </select>
        </Field>
        <Field label="Severity">
          <select className="ofs-select" value={severity} onChange={(e) => setSeverity(e.target.value as Severity)}>
            {SEVERITIES.map((sv) => <option key={sv} value={sv}>{titleCase(sv)}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Summary (optional)"><textarea className="ofs-textarea" rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="One-line brief for the library index." /></Field>
      <Field label="Body (optional)"><textarea className="ofs-textarea" rows={5} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Full analysis, detection logic or playbook steps." /></Field>
      <Field label="Assessment domains" hint="Tag the Offensor domains this advisory applies to.">
        <div className="cx-row" style={{ flexWrap: "wrap", gap: 8 }}>
          {DOMAINS.map((d) => (
            <label key={d} className={`cx-badge ${domains.includes(d) ? "cx-badge--running" : "cx-badge--neutral"}`} style={{ cursor: "pointer" }}>
              <input type="checkbox" checked={domains.includes(d)} onChange={() => toggle(d)} style={{ marginRight: 6 }} />
              {titleCase(d)}
            </label>
          ))}
        </div>
      </Field>
      <div className="cx-row" style={{ marginTop: 12 }}>
        <button className="ofs-btn ofs-btn--primary" disabled={busy || !title.trim()} onClick={() => void submit()}>{busy ? "Saving…" : "Save draft"}</button>
      </div>
    </Card>
  );
}

export type { Advisory };
