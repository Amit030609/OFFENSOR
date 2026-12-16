import { useState } from "react";
import { api, type Domain, type Scope } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Badge, Loading, ErrorNote, Empty, Drawer, Field, useToast } from "../../components/ui.js";
import { relTime, titleCase } from "../../format.js";

export function Runs() {
  const { data, loading, error, reload } = useAsync(() => api.listRuns(), []);
  const [open, setOpen] = useState(false);
  const toast = useToast();

  async function execute(id: string) {
    toast.push("ok", "Run executing…");
    try { const r = await api.executeRun(id); toast.push("ok", `Run ${r.run.status} · ${r.summary.findings ?? 0} findings`); reload(); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "run failed"); }
  }

  return (
    <>
      <PageHead
        eyebrow="Engine"
        title="Assessment runs"
        sub="Authorised, scoped assessments across the six domains. Findings become signed evidence in Proof."
        actions={<button className="ofs-btn ofs-btn--primary" onClick={() => setOpen(true)}>New run</button>}
      />
      {loading ? <Loading /> : error ? <ErrorNote message={error} /> : (data!.runs.length === 0 ? (
        <Empty title="No assessment runs yet" hint="Create a run against an approved scope. The orchestrator executes safe reference modules and records every step." action={<button className="ofs-btn ofs-btn--primary" onClick={() => setOpen(true)}>Create a run</button>} />
      ) : (
        <Card pad0>
          <table className="cx-table">
            <thead><tr><th>Run</th><th>Domain</th><th>Target</th><th>Status</th><th>Findings</th><th>Gated</th><th>When</th><th></th></tr></thead>
            <tbody>
              {data!.runs.map((r) => (
                <tr key={r.id} className="is-link" onClick={() => { window.location.hash = `#/engine/runs/${r.id}`; }}>
                  <td style={{ fontWeight: 500 }}>{r.name}</td>
                  <td className="cx-muted">{titleCase(r.domain)}</td>
                  <td className="cx-muted cx-mono" style={{ fontSize: 12 }}>{r.target.identifier}</td>
                  <td><Badge kind={r.status} /></td>
                  <td className="cx-mono">{r.summary.findings ?? 0}</td>
                  <td className="cx-mono cx-muted">{r.summary.gated ?? 0}</td>
                  <td className="cx-muted">{relTime(r.createdAt)}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    {r.status === "draft" ? <button className="ofs-btn ofs-btn--sm ofs-btn--primary" onClick={() => void execute(r.id)}>Execute</button> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ))}
      {open ? <NewRunDrawer onClose={() => setOpen(false)} onCreated={() => { setOpen(false); reload(); toast.push("ok", "Run created (draft)"); }} /> : null}
    </>
  );
}

function NewRunDrawer({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { data } = useAsync(() => api.listScopes(), []);
  const activeScopes = (data?.scopes ?? []).filter((s) => s.status === "active");
  const [scopeId, setScopeId] = useState("");
  const [name, setName] = useState("");
  const [domain, setDomain] = useState<Domain>("web_api");
  const [target, setTarget] = useState("");
  const [metadata, setMetadata] = useState("{\n  \"responseHeaders\": {},\n  \"tlsVersions\": [\"TLS1.2\"]\n}");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const scope: Scope | undefined = activeScopes.find((s) => s.id === scopeId);

  async function submit() {
    setBusy(true); setErr(null);
    try {
      let meta: Record<string, unknown> = {};
      if (metadata.trim()) { try { meta = JSON.parse(metadata); } catch { throw new Error("target metadata is not valid JSON"); } }
      await api.createRun({ scopeId, name, domain, target: { identifier: target, metadata: meta } });
      onCreated();
    } catch (e) { setErr(e instanceof Error ? e.message : "failed"); }
    finally { setBusy(false); }
  }

  return (
    <Drawer title="New assessment run" onClose={onClose}>
      <div className="cx-stack">
        {err ? <ErrorNote message={err} /> : null}
        {activeScopes.length === 0 ? <div className="cx-error">No active scopes. Approve a scope first — runs can only target approved scopes.</div> : null}
        <Field label="Authorisation scope">
          <select className="ofs-select" value={scopeId} onChange={(e) => { setScopeId(e.target.value); }}>
            <option value="">Select an approved scope…</option>
            {activeScopes.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Run name"><input className="ofs-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Login service assessment" /></Field>
        <Field label="Domain">
          <select className="ofs-select" value={domain} onChange={(e) => setDomain(e.target.value as Domain)}>
            {(scope?.domains ?? ["web_api"]).map((d) => <option key={d} value={d}>{titleCase(d)}</option>)}
          </select>
        </Field>
        <Field label="Target" hint="Must be a target declared in the scope.">
          <select className="ofs-select" value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Select a target…</option>
            {(scope?.targets ?? []).map((t) => <option key={t.identifier} value={t.identifier}>{t.identifier}</option>)}
          </select>
        </Field>
        <Field label="Target metadata (JSON)" hint="Declared posture the safe modules analyse — e.g. response headers, TLS versions, IAM policy.">
          <textarea className="ofs-textarea cx-mono" rows={6} value={metadata} onChange={(e) => setMetadata(e.target.value)} />
        </Field>
        <div className="cx-row">
          <button className="ofs-btn ofs-btn--primary" disabled={busy || !scopeId || !name || !target} onClick={() => void submit()}>{busy ? "Creating…" : "Create run"}</button>
          <button className="ofs-btn ofs-btn--ghost" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Drawer>
  );
}
