import { useState } from "react";
import { api, type ExposureScopeType, type ExposureVerificationMethod } from "../../api.js";
import { useAuth } from "../../auth.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Badge, Field, Drawer, Loading, ErrorNote, Empty, useToast } from "../../components/ui.js";
import { titleCase, relTime } from "../../format.js";

const STATUS_BADGE: Record<string, string> = { verified: "ok", pending: "running", failed: "failed", revoked: "neutral" };
const SOURCE_BADGE: Record<string, string> = { connected: "ok", awaiting_credentials: "running", not_connected: "neutral", error: "failed", disabled: "neutral" };

/**
 * Scopes & sources — the authorisation gate for all discovery. A scope must be
 * verified before any discovery runs against it, so the platform never scans
 * infrastructure the org has not proven it controls.
 */
export function ExposureScopes() {
  const { session } = useAuth();
  const canManage = session?.role === "owner" || session?.role === "admin" || session?.role === "operator";
  const canCreate = canManage || session?.role === "analyst";
  const scopes = useAsync(() => api.exposureScopes(), []);
  const sources = useAsync(() => api.exposureSources(), []);
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  async function act(label: string, fn: () => Promise<unknown>, reload: () => void) {
    setBusy(label);
    try { await fn(); toast.push("ok", label); reload(); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(null); }
  }

  return (
    <>
      <PageHead
        eyebrow="CTEM · Discover"
        title="Scopes & discovery sources"
        sub="Authorise the targets you control, then run discovery. Discovery is refused against any scope that is not verified — the platform never scans third-party infrastructure."
        actions={canCreate ? <button className="ofs-btn ofs-btn--primary" onClick={() => setCreating(true)}>Add scope</button> : undefined}
      />

      <Card title="Authorisation scopes">
        {scopes.loading ? <Loading /> : scopes.error ? <ErrorNote message={scopes.error} /> : (scopes.data?.scopes.length ?? 0) === 0 ? (
          <Empty title="No scopes yet" hint="Add a domain, IP range, ASN or cloud account you are authorised to assess." />
        ) : (
          <table className="cx-table"><thead><tr><th>Target</th><th>Type</th><th>Method</th><th>Status</th><th>Verified</th><th></th></tr></thead>
            <tbody>
              {scopes.data!.scopes.map((s) => (
                <tr key={s.id}>
                  <td><strong>{s.value}</strong>{s.simulated ? <> <Badge kind="neutral">sim</Badge></> : null}</td>
                  <td>{titleCase(s.scopeType.replace(/_/g, " "))}</td>
                  <td>{titleCase(s.verificationMethod.replace(/_/g, " "))}</td>
                  <td><Badge kind={STATUS_BADGE[s.verificationStatus] ?? "neutral"}>{titleCase(s.verificationStatus)}</Badge></td>
                  <td className="cx-hint">{s.verifiedAt ? relTime(s.verifiedAt) : "—"}</td>
                  <td style={{ textAlign: "right" }}>
                    {canManage && s.verificationStatus === "pending" && s.verificationMethod === "manual_attestation" ? (
                      <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy !== null}
                        onClick={() => act("Scope verified", () => api.verifyExposureScope(s.id, true), () => scopes.reload())}>Attest & verify</button>
                    ) : null}
                    {canManage && s.verificationStatus === "verified" ? (
                      <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy !== null}
                        onClick={() => act("Discovery complete", async () => { const r = await api.runExposureDiscovery(s.id); toast.push("ok", `Discovered ${r.summary.assetsDiscovered} assets, ${r.summary.exposuresFound} exposures`); }, () => scopes.reload())}>Run discovery</button>
                    ) : null}
                    {canManage && s.verificationStatus !== "revoked" ? (
                      <button className="ofs-btn ofs-btn--danger ofs-btn--sm" disabled={busy !== null}
                        onClick={() => act("Scope revoked", () => api.revokeExposureScope(s.id), () => scopes.reload())}>Revoke</button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Card title="Discovery sources">
        <p className="cx-hint" style={{ marginTop: 0 }}>A real source never reports <em>connected</em> without licensed credentials — it shows <em>awaiting credentials</em>. Only the simulated source runs here, and its output is flagged.</p>
        {sources.loading ? <Loading /> : sources.error ? <ErrorNote message={sources.error} /> : (
          <table className="cx-table"><thead><tr><th>Source</th><th>Status</th><th>Last run</th><th></th></tr></thead>
            <tbody>
              {(sources.data?.sources ?? []).map((src) => (
                <tr key={src.sourceKey}>
                  <td><strong>{src.sourceKey}</strong></td>
                  <td><Badge kind={SOURCE_BADGE[src.status] ?? "neutral"}>{titleCase(src.status.replace(/_/g, " "))}</Badge></td>
                  <td className="cx-hint">{src.lastRunAt ? relTime(src.lastRunAt) : "—"}</td>
                  <td style={{ textAlign: "right" }}>
                    {canManage ? (src.status === "connected" || src.status === "awaiting_credentials" ? (
                      <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy !== null} onClick={() => act("Source disconnected", () => api.disconnectExposureSource(src.sourceKey), () => sources.reload())}>Disconnect</button>
                    ) : (
                      <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy !== null} onClick={() => act("Source connect requested", () => api.connectExposureSource(src.sourceKey), () => sources.reload())}>Connect</button>
                    )) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {creating ? <CreateScope onClose={() => setCreating(false)} onCreated={() => { setCreating(false); scopes.reload(); }} toast={toast} /> : null}
    </>
  );
}

function CreateScope({ onClose, onCreated, toast }: { onClose: () => void; onCreated: () => void; toast: ReturnType<typeof useToast> }) {
  const [scopeType, setScopeType] = useState<ExposureScopeType>("domain");
  const [value, setValue] = useState("");
  const [method, setMethod] = useState<ExposureVerificationMethod>("manual_attestation");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!value.trim()) { toast.push("error", "A scope value is required"); return; }
    setBusy(true);
    try {
      await api.createExposureScope({ scopeType, value: value.trim(), verificationMethod: method });
      toast.push("ok", "Scope added");
      onCreated();
    } catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(false); }
  }

  return (
    <Drawer title="Add authorisation scope" onClose={onClose}>
      <Field label="Scope type"><select className="ofs-select" value={scopeType} onChange={(e) => setScopeType(e.target.value as ExposureScopeType)}>
        {(["domain", "ip_range", "asn", "cloud_account"] as const).map((t) => <option key={t} value={t}>{titleCase(t.replace(/_/g, " "))}</option>)}
      </select></Field>
      <Field label="Value" hint="e.g. example.com, 203.0.113.0/24, AS64500"><input className="ofs-input" value={value} onChange={(e) => setValue(e.target.value)} placeholder="example.com" /></Field>
      <Field label="Verification method" hint="Only manual attestation can be verified in-app; token methods issue a token for an external verifier.">
        <select className="ofs-select" value={method} onChange={(e) => setMethod(e.target.value as ExposureVerificationMethod)}>
          {(["manual_attestation", "dns_txt", "http_file", "meta_tag", "integration"] as const).map((m) => <option key={m} value={m}>{titleCase(m.replace(/_/g, " "))}</option>)}
        </select>
      </Field>
      <div style={{ marginTop: 12 }}><button className="ofs-btn ofs-btn--primary" disabled={busy} onClick={submit}>Add scope</button></div>
    </Drawer>
  );
}
