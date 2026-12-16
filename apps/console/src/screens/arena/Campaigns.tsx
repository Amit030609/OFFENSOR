import { useState } from "react";
import { api, type Campaign } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Badge, Loading, ErrorNote, Empty, Drawer, Field, useToast } from "../../components/ui.js";
import { relTime } from "../../format.js";

const DOMAIN_OPTIONS: { id: string; label: string }[] = [
  { id: "web_api", label: "Web & API" },
  { id: "identity_cloud", label: "Identity & Cloud" },
  { id: "ai_agents", label: "AI & Agents" },
  { id: "quantum_exposure", label: "Quantum exposure" },
  { id: "human_layer", label: "Human layer" },
  { id: "ot_ics", label: "OT / ICS" },
];

export function Campaigns() {
  const { data, loading, error, reload } = useAsync(() => api.listCampaigns(), []);
  const [open, setOpen] = useState(false);
  const toast = useToast();

  async function close(c: Campaign) {
    try { await api.closeCampaign(c.id); toast.push("ok", `Campaign "${c.name}" closed`); reload(); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
  }

  return (
    <>
      <PageHead
        eyebrow="Arena"
        title="Campaigns"
        sub="Group assessment activity into named engagements so posture is tracked against a defined objective and window."
        actions={<button className="ofs-btn ofs-btn--primary" onClick={() => setOpen(true)}>New campaign</button>}
      />
      {loading ? <Loading /> : error ? <ErrorNote message={error} /> : (data!.campaigns.length === 0 ? (
        <Empty title="No campaigns yet" hint="Create a campaign to frame a set of assessments — a quarterly review, a pre-launch hardening pass, a specific product scope — and track its posture over time." action={<button className="ofs-btn ofs-btn--primary" onClick={() => setOpen(true)}>Create campaign</button>} />
      ) : (
        <Card pad0>
          <table className="cx-table">
            <thead><tr><th>Campaign</th><th>Status</th><th>Domains</th><th>Started</th><th /></tr></thead>
            <tbody>
              {data!.campaigns.map((c) => (
                <tr key={c.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{c.name}</div>
                    {c.description ? <div className="cx-hint">{c.description}</div> : null}
                  </td>
                  <td><Badge kind={c.status}>{c.status}</Badge></td>
                  <td className="cx-hint">{(c.objective.domains ?? []).join(", ") || "—"}</td>
                  <td className="cx-muted">{relTime(c.startedAt)}</td>
                  <td style={{ textAlign: "right" }}>
                    {c.status === "active" ? <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => void close(c)}>Close</button> : <span className="cx-hint">closed {c.closedAt ? relTime(c.closedAt) : ""}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ))}
      {open ? <NewCampaignDrawer onClose={() => setOpen(false)} onCreated={() => { setOpen(false); reload(); }} /> : null}
    </>
  );
}

function NewCampaignDrawer({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [domains, setDomains] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  function toggle(id: string) {
    setDomains((d) => (d.includes(id) ? d.filter((x) => x !== id) : [...d, id]));
  }

  async function submit() {
    if (!name.trim()) { toast.push("error", "Name is required"); return; }
    setBusy(true);
    try {
      await api.createCampaign({ name: name.trim(), description: description.trim() || undefined, objective: { domains } });
      toast.push("ok", "Campaign created");
      onCreated();
    } catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); setBusy(false); }
  }

  return (
    <Drawer title="New campaign" onClose={onClose}>
      <div className="cx-stack">
        <Field label="Name"><input className="ofs-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Q1 external posture review" /></Field>
        <Field label="Description" hint="Optional — what this engagement covers."><textarea className="ofs-textarea" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} /></Field>
        <Field label="Objective domains" hint="Which security domains this campaign focuses on.">
          <div className="cx-stack" style={{ gap: 8 }}>
            {DOMAIN_OPTIONS.map((d) => (
              <label key={d.id} className="cx-row" style={{ gap: 8, cursor: "pointer" }}>
                <input type="checkbox" checked={domains.includes(d.id)} onChange={() => toggle(d.id)} /> {d.label}
              </label>
            ))}
          </div>
        </Field>
        <div className="cx-row" style={{ justifyContent: "flex-end" }}>
          <button className="ofs-btn ofs-btn--ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="ofs-btn ofs-btn--primary" onClick={() => void submit()} disabled={busy}>{busy ? "Creating…" : "Create campaign"}</button>
        </div>
      </div>
    </Drawer>
  );
}
