import { useState } from "react";
import { api, type Domain, type Scope } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Badge, Loading, ErrorNote, Empty, Drawer, Field, useToast } from "../../components/ui.js";
import { relTime, titleCase } from "../../format.js";

const DOMAINS: Domain[] = ["web_api", "identity_cloud", "ai_agents", "quantum_exposure", "human_layer", "ot_ics"];

export function Scopes() {
  const { data, loading, error, reload } = useAsync(() => api.listScopes(), []);
  const [open, setOpen] = useState(false);
  const toast = useToast();

  async function act(fn: () => Promise<unknown>, ok: string) {
    try { await fn(); toast.push("ok", ok); reload(); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
  }

  return (
    <>
      <PageHead
        eyebrow="Engine"
        title="Authorisation scopes"
        sub="Every assessment runs inside an explicit, time-boxed, approved scope. No scope, no run."
        actions={<button className="ofs-btn ofs-btn--primary" onClick={() => setOpen(true)}>New scope</button>}
      />
      {loading ? <Loading /> : error ? <ErrorNote message={error} /> : (data!.scopes.length === 0 ? (
        <Empty title="No authorisation scopes yet" hint="A scope declares which domains and targets may be assessed, for how long, and whether AI-agent testing is permitted. Create one, approve it, then launch runs against it." action={<button className="ofs-btn ofs-btn--primary" onClick={() => setOpen(true)}>Create the first scope</button>} />
      ) : (
        <Card pad0>
          <table className="cx-table">
            <thead><tr><th>Scope</th><th>Domains</th><th>Targets</th><th>AI testing</th><th>Window</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {data!.scopes.map((s) => <ScopeRow key={s.id} s={s} act={act} />)}
            </tbody>
          </table>
        </Card>
      ))}
      {open ? <NewScopeDrawer onClose={() => setOpen(false)} onCreated={() => { setOpen(false); reload(); toast.push("ok", "Scope created (draft)"); }} /> : null}
    </>
  );
}

function ScopeRow({ s, act }: { s: Scope; act: (fn: () => Promise<unknown>, ok: string) => void }) {
  return (
    <tr>
      <td style={{ fontWeight: 500 }}>{s.name}<div className="cx-muted cx-mono" style={{ fontSize: 11 }}>{s.id.slice(0, 16)}…</div></td>
      <td className="cx-muted">{s.domains.map(titleCase).join(", ")}</td>
      <td className="cx-muted">{s.targets.length}</td>
      <td>{s.allowAiTesting ? <Badge kind="running">Allowed</Badge> : <Badge kind="draft">Off</Badge>}</td>
      <td className="cx-muted">{s.windowEnd ? `until ${relTime(s.windowEnd)}` : "—"}</td>
      <td><Badge kind={s.status} /></td>
      <td>
        <div className="cx-row" style={{ justifyContent: "flex-end" }}>
          {s.status === "draft" ? <button className="ofs-btn ofs-btn--sm ofs-btn--primary" onClick={() => act(() => api.approveScope(s.id), "Scope approved")}>Approve</button> : null}
          {(s.status === "active" || s.status === "draft") ? <button className="ofs-btn ofs-btn--sm ofs-btn--ghost" onClick={() => act(() => api.revokeScope(s.id), "Scope revoked")}>Revoke</button> : null}
        </div>
      </td>
    </tr>
  );
}

function NewScopeDrawer({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [name, setName] = useState("");
  const [domains, setDomains] = useState<Domain[]>(["web_api"]);
  const [targets, setTargets] = useState("");
  const [allowAi, setAllowAi] = useState(false);
  const [windowDays, setWindowDays] = useState("30");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  function toggle(d: Domain) { setDomains((cur) => cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]); }

  async function submit() {
    setBusy(true); setErr(null);
    try {
      const targetList = targets.split(/[\n,]/).map((t) => t.trim()).filter(Boolean).map((identifier) => ({ identifier }));
      const days = Math.max(1, Number(windowDays) || 30);
      await api.createScope({
        name,
        domains,
        targets: targetList,
        allowAiTesting: allowAi,
        windowStart: new Date().toISOString(),
        windowEnd: new Date(Date.now() + days * 86_400_000).toISOString(),
      });
      onCreated();
    } catch (e) { setErr(e instanceof Error ? e.message : "failed"); }
    finally { setBusy(false); }
  }

  return (
    <Drawer title="New authorisation scope" onClose={onClose}>
      <div className="cx-stack">
        {err ? <ErrorNote message={err} /> : null}
        <Field label="Name"><input className="ofs-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Q1 external web assessment" /></Field>
        <div className="ofs-field">
          <span className="ofs-label">Authorised domains</span>
          <div className="cx-row">
            {DOMAINS.map((d) => (
              <label key={d} className={`cx-badge ${domains.includes(d) ? "cx-badge--running" : "cx-badge--neutral"}`} style={{ cursor: "pointer" }}>
                <input type="checkbox" checked={domains.includes(d)} onChange={() => toggle(d)} style={{ marginRight: 6 }} />
                {titleCase(d)}
              </label>
            ))}
          </div>
        </div>
        <Field label="Targets" hint="One identifier per line (e.g. https://acme.example, agent://acme/support).">
          <textarea className="ofs-textarea" rows={4} value={targets} onChange={(e) => setTargets(e.target.value)} />
        </Field>
        <Field label="Authorisation window (days)"><input className="ofs-input" type="number" min={1} value={windowDays} onChange={(e) => setWindowDays(e.target.value)} /></Field>
        <label className="cx-row" style={{ gap: 8 }}>
          <input type="checkbox" checked={allowAi} onChange={(e) => setAllowAi(e.target.checked)} />
          <span>Permit AI-agent testing within this scope</span>
        </label>
        <div className="cx-row">
          <button className="ofs-btn ofs-btn--primary" disabled={busy || !name || domains.length === 0 || !targets.trim()} onClick={() => void submit()}>{busy ? "Creating…" : "Create scope"}</button>
          <button className="ofs-btn ofs-btn--ghost" onClick={onClose}>Cancel</button>
        </div>
        <p className="cx-disclaimer">Scopes are created in <strong>draft</strong>. A scope must be approved before any run can execute against it, and every decision is audited.</p>
      </div>
    </Drawer>
  );
}
