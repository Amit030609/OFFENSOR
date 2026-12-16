import { useState } from "react";
import { api } from "../api.js";
import { useAsync } from "../hooks.js";
import { PageHeader } from "../components/Shell.js";
import { CopyHash, Skeleton, Spinner, EmptyState } from "../components/ui.js";

const STATUS_PILL: Record<string, string> = { active: "ofs-pill--success", retired: "ofs-pill--medium", revoked: "ofs-pill--critical" };

export function Keys() {
  const { data, loading, error, reload } = useAsync(() => api.keys(), []);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  async function rotate() {
    if (!window.confirm("Rotate the active signing key? The current key is retired (kept for verification) and a new key signs future evidence.")) return;
    setBusy(true); setActionError(null);
    try { await api.rotateKey(); reload(); }
    catch (e) { setActionError(e instanceof Error ? e.message : "rotate failed"); }
    finally { setBusy(false); }
  }
  async function revoke(id: string) {
    if (!window.confirm(`Revoke key ${id}? Records signed by it will be flagged untrusted (their signatures still verify cryptographically).`)) return;
    setBusy(true); setActionError(null);
    try { await api.revokeKey(id); reload(); }
    catch (e) { setActionError(e instanceof Error ? e.message : "revoke failed"); }
    finally { setBusy(false); }
  }

  const forbidden = error && /permission|denied|403/i.test(error);

  return (
    <>
      <PageHeader
        eyebrow="Trust"
        title="Signing keys"
        sub="Per-tenant Ed25519 keys. Private keys are envelope-encrypted at rest and never leave the server — this console shows public metadata only."
        actions={!forbidden ? <button type="button" className="ofs-btn ofs-btn--primary ofs-btn--sm" onClick={() => void rotate()} disabled={busy}>{busy ? <Spinner /> : "Rotate key"}</button> : undefined}
      />

      {forbidden ? (
        <EmptyState title="Administrator access required" hint="Signing-key management is limited to owners and admins." />
      ) : error ? (
        <div className="ofs-card proof-error">{error}</div>
      ) : loading || !data ? (
        <div className="ofs-card"><Skeleton height={160} /></div>
      ) : (
        <div className="ofs-stack">
          {actionError ? <div className="ofs-card proof-error">{actionError}</div> : null}
          {data.keys.length === 0 ? (
            <EmptyState title="No keys yet" hint="A signing key is created automatically on first evidence ingest." />
          ) : (
            data.keys.map((k) => (
              <div key={k.id} className="ofs-card">
                <div className="ofs-row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div className="ofs-stack" style={{ gap: 8 }}>
                    <div className="ofs-row proof-chiprow">
                      <span className={`ofs-pill ${STATUS_PILL[k.status] ?? ""}`}>{k.status}</span>
                      <span className="ofs-mono" style={{ fontSize: 12 }}>{k.alg}</span>
                    </div>
                    <CopyHash value={k.id} chars={44} />
                    <div className="ofs-muted" style={{ fontSize: 12 }}>
                      created {new Date(k.createdAt).toLocaleString()}
                      {k.retiredAt ? ` · retired ${new Date(k.retiredAt).toLocaleString()}` : ""}
                      {k.revokedAt ? ` · revoked ${new Date(k.revokedAt).toLocaleString()}` : ""}
                    </div>
                  </div>
                  {k.status !== "revoked" ? (
                    <button type="button" className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => void revoke(k.id)} disabled={busy}>Revoke</button>
                  ) : null}
                </div>
                <details style={{ marginTop: "var(--ofs-sp-3)" }}>
                  <summary className="ofs-muted" style={{ cursor: "pointer", fontSize: 13 }}>Public key (PEM)</summary>
                  <pre className="proof-pre" style={{ marginTop: 8 }}>{k.publicKeyPem}</pre>
                </details>
              </div>
            ))
          )}
        </div>
      )}
    </>
  );
}
