import { useState } from "react";
import {
  api,
  type DeploymentModel,
  type EncryptionPosture,
  type DataClassification,
  type CheckState,
} from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Tile, Badge, Field, Loading, ErrorNote, useToast } from "../../components/ui.js";
import { relTime, titleCase } from "../../format.js";

const MODELS: DeploymentModel[] = ["shared_cloud", "dedicated_cloud", "self_hosted", "air_gapped"];
const ENC: EncryptionPosture[] = ["provider_managed", "customer_managed_key", "hold_your_own_key"];
const CLASS: DataClassification[] = ["public", "internal", "confidential", "restricted"];
const CHECK_BADGE: Record<CheckState, string> = { ok: "ok", attention: "running", gap: "failed" };
const CHECK_GLYPH: Record<CheckState, string> = { ok: "✓", attention: "!", gap: "×" };
const SUB_BADGE: Record<string, string> = { active: "ok", pending: "running", removed: "neutral" };

export function Sovereign() {
  const posture = useAsync(() => api.sovereignPosture(), []);
  const profile = useAsync(() => api.sovereignProfile(), []);
  const records = useAsync(() => api.listProcessingRecords(), []);
  const subs = useAsync(() => api.listSubprocessors(), []);
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [showConfig, setShowConfig] = useState(false);
  const [config, setConfig] = useState<string | null>(null);

  function reloadAll() {
    posture.reload(); profile.reload(); records.reload(); subs.reload();
  }
  async function run(key: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(key);
    try { await fn(); toast.push("ok", ok); reloadAll(); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(null); }
  }
  async function loadConfig() {
    setBusy("config");
    try {
      const r = await api.deploymentConfig();
      setConfig(JSON.stringify(r.config, null, 2));
      setShowConfig(true);
    } catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(null); }
  }

  const p = posture.data?.posture;
  const prof = profile.data?.profile;

  return (
    <>
      <PageHead
        eyebrow="Sovereign"
        title="Data residency & sovereign deployment"
        sub="Govern where your data lives and how Offensor is deployed for your organisation — residency region, deployment model, encryption posture, your data-processing inventory and subprocessors. Offensor renders a deployment configuration artifact from these declarations."
        actions={<button className="ofs-btn ofs-btn--primary" disabled={busy === "config"} onClick={() => void loadConfig()}>{busy === "config" ? "Rendering…" : "Render deployment config"}</button>}
      />

      {posture.loading ? <Loading /> : posture.error ? <ErrorNote message={posture.error} /> : p ? (
        <>
          <Card>
            <div className="cx-grid cx-grid--4" style={{ marginBottom: 14 }}>
              <Tile label="Readiness" value={`${p.readyChecks}/${p.totalChecks}`} meta="controls satisfied" />
              <Tile label="Residency" value={p.residencyRegion ?? "—"} meta={p.attested ? "attested" : "not attested"} />
              <Tile label="Processing records" value={String(p.counts.processingRecords)} meta={`${p.counts.piiRecords} with PII`} />
              <Tile label="Subprocessors" value={String(p.counts.subprocessors)} meta={`${p.counts.outOfRegionSubprocessors} out of region`} />
            </div>
            <div className="ofs-note" style={{ padding: "10px 14px", borderRadius: 8, background: "var(--ofs-surface-2, #f3f3f1)", fontSize: 13 }}>
              <strong>How enforcement works.</strong> {p.enforcement}
            </div>
          </Card>

          <Card title="Sovereignty posture" pad0>
            <table className="cx-table">
              <thead><tr><th /><th>Control</th><th>Detail</th></tr></thead>
              <tbody>
                {p.checks.map((c) => (
                  <tr key={c.key}>
                    <td><Badge kind={CHECK_BADGE[c.state]}>{CHECK_GLYPH[c.state]} {titleCase(c.state)}</Badge></td>
                    <td>{c.label}</td>
                    <td className="cx-muted">{c.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      ) : null}

      {showConfig && config ? (
        <Card title="Rendered deployment configuration" actions={
          <div className="cx-row" style={{ gap: 6 }}>
            <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => { void navigator.clipboard?.writeText(config); toast.push("ok", "Config copied"); }}>Copy</button>
            <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => setShowConfig(false)}>Hide</button>
          </div>
        }>
          <p className="cx-hint" style={{ marginTop: 0 }}>Configuration artifact — a deployment plan derived from your declarations. It is not a running deployment; apply it through your platform/SRE pipeline.</p>
          <pre className="cx-pre" style={{ whiteSpace: "pre-wrap", margin: 0, fontFamily: "var(--ofs-font-mono, monospace)", fontSize: 12, maxHeight: 420, overflow: "auto" }}>{config}</pre>
        </Card>
      ) : null}

      {profile.loading ? <Card title="Residency profile"><Loading /></Card> : (
        <ProfileEditor key={prof?.updatedAt ?? "new"} prof={prof ?? null} busy={busy} run={run} />
      )}

      <ProcessingSection
        loading={records.loading} error={records.error}
        records={records.data?.records ?? []} busy={busy} run={run}
      />

      <SubprocessorSection
        loading={subs.loading} error={subs.error}
        subs={subs.data?.subprocessors ?? []} busy={busy} run={run}
      />
    </>
  );
}

type Run = (k: string, fn: () => Promise<unknown>, ok: string) => Promise<void>;

function ProfileEditor({ prof, busy, run }: { prof: import("../../api.js").ResidencyProfile | null; busy: string | null; run: Run }) {
  const [region, setRegion] = useState(prof?.residencyRegion ?? "");
  const [model, setModel] = useState<DeploymentModel>(prof?.deploymentModel ?? "shared_cloud");
  const [enc, setEnc] = useState<EncryptionPosture>(prof?.encryptionPosture ?? "provider_managed");
  const [cls, setCls] = useState<DataClassification>(prof?.dataClassification ?? "confidential");
  const [attested, setAttested] = useState<boolean>(prof?.attested ?? false);

  return (
    <Card title="Residency profile" actions={prof ? <span className="cx-hint">Updated {relTime(prof.updatedAt)}</span> : <Badge kind="draft">Not set</Badge>}>
      <div className="cx-grid cx-grid--2">
        <Field label="Residency region" hint="Declared region where your data is processed (e.g. eu-west, us, uk, in).">
          <input className="ofs-input" value={region} onChange={(e) => setRegion(e.target.value)} placeholder="eu-west" />
        </Field>
        <Field label="Deployment model">
          <select className="ofs-select" value={model} onChange={(e) => setModel(e.target.value as DeploymentModel)}>
            {MODELS.map((m) => <option key={m} value={m}>{titleCase(m)}</option>)}
          </select>
        </Field>
        <Field label="Encryption posture">
          <select className="ofs-select" value={enc} onChange={(e) => setEnc(e.target.value as EncryptionPosture)}>
            {ENC.map((x) => <option key={x} value={x}>{titleCase(x)}</option>)}
          </select>
        </Field>
        <Field label="Data classification">
          <select className="ofs-select" value={cls} onChange={(e) => setCls(e.target.value as DataClassification)}>
            {CLASS.map((x) => <option key={x} value={x}>{titleCase(x)}</option>)}
          </select>
        </Field>
      </div>
      <label className="cx-row" style={{ gap: 8, alignItems: "center", marginTop: 4 }}>
        <input type="checkbox" checked={attested} onChange={(e) => setAttested(e.target.checked)} />
        <span>I attest that these residency declarations are accurate for my organisation.</span>
      </label>
      <div className="cx-row" style={{ marginTop: 12 }}>
        <button
          className="ofs-btn ofs-btn--primary"
          disabled={busy === "profile"}
          onClick={() => void run("profile", () => api.updateSovereignProfile({
            residencyRegion: region.trim() || null,
            deploymentModel: model, encryptionPosture: enc, dataClassification: cls, attested,
          }), "Residency profile saved")}
        >{busy === "profile" ? "Saving…" : "Save profile"}</button>
      </div>
    </Card>
  );
}

function ProcessingSection({ loading, error, records, busy, run }: { loading: boolean; error: string | null; records: import("../../api.js").ProcessingRecord[]; busy: string | null; run: Run }) {
  const [cat, setCat] = useState("");
  const [region, setRegion] = useState("");
  const [pii, setPii] = useState(false);

  return (
    <Card title="Data-processing inventory" actions={
      <div className="cx-row" style={{ gap: 6 }}>
        <input className="ofs-input ofs-btn--sm" style={{ minWidth: 140 }} placeholder="Data category" value={cat} onChange={(e) => setCat(e.target.value)} />
        <input className="ofs-input ofs-btn--sm" style={{ minWidth: 100 }} placeholder="Region" value={region} onChange={(e) => setRegion(e.target.value)} />
        <label className="cx-row" style={{ gap: 4, alignItems: "center", fontSize: 13 }}><input type="checkbox" checked={pii} onChange={(e) => setPii(e.target.checked)} /> PII</label>
        <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === "rec" || !cat.trim()} onClick={() => { void run("rec", () => api.addProcessingRecord({ dataCategory: cat.trim(), ...(region.trim() ? { residencyRegion: region.trim() } : {}), containsPii: pii }), "Record added"); setCat(""); setRegion(""); setPii(false); }}>Add</button>
      </div>
    } pad0>
      {loading ? <div style={{ padding: 16 }}><Loading /></div> : error ? <div style={{ padding: 16 }}><ErrorNote message={error} /></div> : records.length === 0 ? (
        <p className="cx-muted" style={{ padding: "var(--ofs-sp-4) var(--ofs-sp-5)", margin: 0 }}>No data-processing records yet. Inventory the data categories you process and where they live.</p>
      ) : (
        <table className="cx-table">
          <thead><tr><th>Category</th><th>Region</th><th>Legal basis</th><th>Retention</th><th>PII</th></tr></thead>
          <tbody>
            {records.map((r) => (
              <tr key={r.id}>
                <td>{r.dataCategory}{r.purpose ? <div className="cx-hint">{r.purpose}</div> : null}</td>
                <td className="cx-muted">{r.residencyRegion ?? "—"}</td>
                <td className="cx-muted">{r.legalBasis ? titleCase(r.legalBasis) : "—"}</td>
                <td className="cx-mono">{r.retentionDays != null ? `${r.retentionDays}d` : "—"}</td>
                <td>{r.containsPii ? <Badge kind="running">PII</Badge> : <span className="cx-muted">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

function SubprocessorSection({ loading, error, subs, busy, run }: { loading: boolean; error: string | null; subs: import("../../api.js").Subprocessor[]; busy: string | null; run: Run }) {
  const [name, setName] = useState("");
  const [region, setRegion] = useState("");

  return (
    <Card title="Subprocessor registry" actions={
      <div className="cx-row" style={{ gap: 6 }}>
        <input className="ofs-input ofs-btn--sm" style={{ minWidth: 140 }} placeholder="Subprocessor" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="ofs-input ofs-btn--sm" style={{ minWidth: 100 }} placeholder="Region" value={region} onChange={(e) => setRegion(e.target.value)} />
        <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === "sub" || !name.trim()} onClick={() => { void run("sub", () => api.addSubprocessor({ name: name.trim(), ...(region.trim() ? { region: region.trim() } : {}) }), "Subprocessor added"); setName(""); setRegion(""); }}>Add</button>
      </div>
    } pad0>
      {loading ? <div style={{ padding: 16 }}><Loading /></div> : error ? <div style={{ padding: 16 }}><ErrorNote message={error} /></div> : subs.length === 0 ? (
        <p className="cx-muted" style={{ padding: "var(--ofs-sp-4) var(--ofs-sp-5)", margin: 0 }}>No subprocessors registered. List the third-party processors in your data path.</p>
      ) : (
        <table className="cx-table">
          <thead><tr><th>Subprocessor</th><th>Region</th><th>Status</th><th /></tr></thead>
          <tbody>
            {subs.map((s) => (
              <tr key={s.id}>
                <td>{s.name}{s.purpose ? <div className="cx-hint">{s.purpose}</div> : null}</td>
                <td className="cx-muted">{s.region ?? "—"}</td>
                <td><Badge kind={SUB_BADGE[s.status] ?? "neutral"}>{titleCase(s.status)}</Badge></td>
                <td>
                  <div className="cx-row" style={{ gap: 6 }}>
                    {s.status !== "active" ? <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === `sub:${s.id}`} onClick={() => void run(`sub:${s.id}`, () => api.setSubprocessorStatus(s.id, "active"), "Marked active")}>Activate</button> : null}
                    {s.status !== "removed" ? <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === `sub:${s.id}`} onClick={() => void run(`sub:${s.id}`, () => api.setSubprocessorStatus(s.id, "removed"), "Marked removed")}>Remove</button> : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
