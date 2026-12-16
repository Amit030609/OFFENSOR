import { useState } from "react";
import { api, type Engagement, type EngagementType, type Scope } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Badge, Field, Loading, ErrorNote, Empty, useToast } from "../../components/ui.js";
import { navigate } from "../../router.js";
import { relTime, titleCase, shortId } from "../../format.js";

const STATUS_BADGE: Record<string, string> = {
  proposed: "draft", scoping: "authorized", active: "running", delivered: "completed", closed: "neutral",
};
const TYPES: EngagementType[] = ["penetration_test", "red_team", "advisory", "incident_response", "tabletop"];

export function Engagements() {
  const { data, loading, error, reload } = useAsync(() => api.listEngagements(), []);
  const scopes = useAsync(() => api.listScopes(), []);
  const toast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <>
      <PageHead
        eyebrow="Elite"
        title="Expert-led engagements"
        sub="Client-facing units of expert work. Each engagement references authorised testing (Engine scopes) and the signed evidence it produces (Proof) — with a lifecycle, milestones and deliverables. Nothing here is invented; rolled-up findings come from live runs."
        actions={<button className="ofs-btn ofs-btn--primary" onClick={() => setOpen((o) => !o)}>{open ? "Cancel" : "New engagement"}</button>}
      />
      {open ? <CreateForm scopes={scopes.data?.scopes ?? []} onCreated={() => { setOpen(false); reload(); }} toast={toast} /> : null}
      {loading ? <Loading /> : error ? <ErrorNote message={error} /> : (
        (data!.engagements.length === 0 && !open) ? (
          <Empty title="No engagements yet" hint="Create an engagement to coordinate expert-led work — link it to authorised Engine scopes, track milestones, and attach evidence-backed deliverables." action={<button className="ofs-btn ofs-btn--primary" onClick={() => setOpen(true)}>Create first engagement</button>} />
        ) : (
          <Card pad0>
            <table className="cx-table">
              <thead><tr><th>Engagement</th><th>Type</th><th>Status</th><th>Scopes</th><th>Lead</th><th>Created</th></tr></thead>
              <tbody>
                {data!.engagements.map((e) => (
                  <tr key={e.id} style={{ cursor: "pointer" }} onClick={() => navigate(`#/elite/engagements/${e.id}`)}>
                    <td>{e.name}{e.clientReference ? <div className="cx-hint">{e.clientReference}</div> : null}</td>
                    <td className="cx-muted">{titleCase(e.type)}</td>
                    <td><Badge kind={STATUS_BADGE[e.status] ?? "neutral"}>{titleCase(e.status)}</Badge></td>
                    <td className="cx-mono">{e.scopeIds.length}</td>
                    <td className="cx-muted cx-mono">{e.leadUserId ? shortId(e.leadUserId, 10) : "—"}</td>
                    <td className="cx-muted">{relTime(e.createdAt)}</td>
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

function CreateForm({ scopes, onCreated, toast }: { scopes: Scope[]; onCreated: () => void; toast: { push: (k: "ok" | "error", t: string) => void } }) {
  const [name, setName] = useState("");
  const [type, setType] = useState<EngagementType>("penetration_test");
  const [clientReference, setClientReference] = useState("");
  const [summary, setSummary] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  function toggle(id: string) {
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  }
  async function submit() {
    setBusy(true);
    try {
      await api.createEngagement({
        name: name.trim(), type,
        ...(clientReference.trim() ? { clientReference: clientReference.trim() } : {}),
        ...(summary.trim() ? { summary: summary.trim() } : {}),
        ...(picked.length ? { scopeIds: picked } : {}),
      });
      toast.push("ok", "Engagement created");
      onCreated();
    } catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(false); }
  }

  return (
    <Card title="New engagement">
      <div className="cx-grid cx-grid--2">
        <Field label="Name"><input className="ofs-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Q1 external pentest" /></Field>
        <Field label="Type">
          <select className="ofs-select" value={type} onChange={(e) => setType(e.target.value as EngagementType)}>
            {TYPES.map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Client reference (optional)"><input className="ofs-input" value={clientReference} onChange={(e) => setClientReference(e.target.value)} placeholder="ACME-2026-Q1" /></Field>
      <Field label="Summary (optional)"><textarea className="ofs-textarea" rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} /></Field>
      <Field label="Link authorised scopes" hint="Runs executed under these Engine scopes roll up into this engagement.">
        <div className="cx-row" style={{ flexWrap: "wrap", gap: 8 }}>
          {scopes.length === 0 ? <span className="cx-hint">No scopes yet — create and approve one in Engine.</span> : scopes.map((s) => (
            <label key={s.id} className={`cx-badge ${picked.includes(s.id) ? "cx-badge--running" : "cx-badge--neutral"}`} style={{ cursor: "pointer" }}>
              <input type="checkbox" checked={picked.includes(s.id)} onChange={() => toggle(s.id)} style={{ marginRight: 6 }} />
              {s.name}
            </label>
          ))}
        </div>
      </Field>
      <div className="cx-row" style={{ marginTop: 12 }}>
        <button className="ofs-btn ofs-btn--primary" disabled={busy || !name.trim()} onClick={() => void submit()}>{busy ? "Creating…" : "Create engagement"}</button>
      </div>
    </Card>
  );
}

export type { Engagement };
