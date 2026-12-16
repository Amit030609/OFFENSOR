import { useState } from "react";
import { api, type VerifyResult } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { navigate } from "../../router.js";
import { PageHead, Card, Badge, SeverityPill, Loading, ErrorNote, CopyHash, useToast } from "../../components/ui.js";
import { relTime, titleCase } from "../../format.js";

export function EvidenceDetail({ id }: { id: string }) {
  const { data, loading, error } = useAsync(() => api.getEvidence(id), [id]);
  const [verify, setVerify] = useState<VerifyResult | null>(null);
  const [verifying, setVerifying] = useState(false);
  const toast = useToast();

  async function runVerify() {
    setVerifying(true);
    try { const r = await api.verifyEvidence(id); setVerify(r.verification); toast.push(r.verification.trusted ? "ok" : "error", r.verification.trusted ? "Signature verified — record is trusted" : "Verification failed"); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setVerifying(false); }
  }

  return (
    <>
      <PageHead
        eyebrow="Proof · Evidence"
        title="Evidence record"
        sub="A signed, append-only attestation. Verification is performed by the server against the recorded public key — no private key ever reaches the browser."
        actions={
          <div className="cx-row">
            <button className="ofs-btn ofs-btn--ghost" onClick={() => navigate("#/proof/evidence")}>Back</button>
            <button className="ofs-btn ofs-btn--primary" onClick={() => void runVerify()} disabled={verifying}>{verifying ? "Verifying…" : "Verify signature"}</button>
          </div>
        }
      />
      {loading ? <Loading /> : error ? <ErrorNote message={error} /> : (() => {
        const ev = data!.evidence;
        const rec = ev.record;
        return (
          <div className="cx-stack">
            <Card>
              <div className="cx-row cx-row--between">
                <div>
                  <h2 className="cx-card__title" style={{ marginBottom: 6 }}>{ev.finding}</h2>
                  <div className="cx-row" style={{ gap: 8 }}>
                    <SeverityPill severity={ev.severity} />
                    <Badge kind={ev.status === "open" ? "running" : ev.status === "fixed" ? "ok" : "neutral"}>{ev.status}</Badge>
                    {ev.proven ? <Badge kind="ok">proven</Badge> : null}
                    {!ev.isCurrent ? <Badge kind="neutral">superseded</Badge> : null}
                  </div>
                </div>
              </div>
              <dl className="cx-kv" style={{ marginTop: 16 }}>
                <dt>Record ID</dt><dd><CopyHash value={ev.id} chars={30} /></dd>
                <dt>Finding ID</dt><dd><CopyHash value={ev.findingId} chars={30} /></dd>
                <dt>Version</dt><dd>v{ev.version}{ev.supersedesId ? <> · supersedes <CopyHash value={ev.supersedesId} /></> : null}</dd>
                <dt>Source</dt><dd>{ev.source}</dd>
                <dt>Asset</dt><dd>{rec.asset}</dd>
                <dt>Classification</dt><dd>{ev.classification}</dd>
                <dt>Merkle root</dt><dd>{ev.merkleRoot ? <CopyHash value={ev.merkleRoot} chars={34} /> : "—"}</dd>
                <dt>Signing key</dt><dd><CopyHash value={ev.keyId} /></dd>
                <dt>Issued</dt><dd>{ev.issued ? relTime(ev.issued) : "—"}</dd>
                <dt>Recorded</dt><dd>{relTime(ev.createdAt)} · {ev.freshness}</dd>
              </dl>
            </Card>

            {verify ? (
              <Card title="Verification result" actions={<Badge kind={verify.trusted ? "ok" : "failed"}>{verify.trusted ? "Trusted" : "Not trusted"}</Badge>}>
                <dl className="cx-kv">
                  <dt>Signature valid</dt><dd>{verify.crypto.valid ? "yes" : "no"}</dd>
                  <dt>Key status</dt><dd>{verify.keyStatus}</dd>
                  <dt>Verified at</dt><dd>{relTime(verify.verifiedAt)}</dd>
                </dl>
                <div className="cx-stack" style={{ gap: 6, marginTop: 14 }}>
                  {Object.entries(verify.crypto.checks).map(([k, ok]) => (
                    <div key={k} className="cx-row" style={{ gap: 8 }}>
                      <span className={`cx-dot-sev ${ok ? "sev-info" : "sev-critical"}`} style={{ background: ok ? "var(--ofs-success)" : "var(--ofs-iron)" }} />
                      <span className="cx-mono" style={{ fontSize: "var(--ofs-fs-sm)" }}>{titleCase(k)}</span>
                      <span className="cx-hint">{ok ? "passed" : "failed"}</span>
                    </div>
                  ))}
                </div>
                {verify.reasons.length ? <p className="cx-disclaimer" style={{ marginTop: 14 }}>{verify.reasons.join(" · ")}</p> : null}
                {verify.crypto.failures.length ? <p className="cx-error" style={{ marginTop: 10 }}>{verify.crypto.failures.join(" · ")}</p> : null}
              </Card>
            ) : null}

            <div className="cx-grid cx-grid--2">
              <Card title={`Evidence items (${rec.evidence.length})`} pad0>
                <table className="cx-table">
                  <thead><tr><th>Kind</th><th>SHA-256</th></tr></thead>
                  <tbody>
                    {rec.evidence.map((it, i) => (
                      <tr key={i}><td>{it.kind}</td><td><CopyHash value={it.sha256} chars={24} /></td></tr>
                    ))}
                  </tbody>
                </table>
              </Card>
              <Card title="Controls & steps">
                {rec.controls?.length ? (
                  <div style={{ marginBottom: 14 }}>
                    <div className="cx-tile__label">Mapped controls</div>
                    <div className="cx-row" style={{ gap: 6, marginTop: 6 }}>
                      {rec.controls.map((c, i) => <Badge key={i} kind="neutral">{c.framework} {c.ref}</Badge>)}
                    </div>
                  </div>
                ) : null}
                {rec.steps?.length ? (
                  <ol className="cx-stack" style={{ gap: 4, paddingLeft: 18, margin: 0 }}>
                    {rec.steps.map((s) => <li key={s.n} className="cx-muted" style={{ fontSize: "var(--ofs-fs-sm)" }}>{s.action}</li>)}
                  </ol>
                ) : (!rec.controls?.length ? <p className="cx-hint" style={{ margin: 0 }}>No steps or control mappings recorded.</p> : null)}
              </Card>
            </div>

            <Card title="Signature">
              <dl className="cx-kv">
                <dt>Algorithm</dt><dd>{rec.signature.alg}</dd>
                <dt>Key ID</dt><dd><CopyHash value={rec.signature.key_id} /></dd>
                <dt>Signature</dt><dd><CopyHash value={rec.signature.sig} chars={44} /></dd>
              </dl>
            </Card>
          </div>
        );
      })()}
    </>
  );
}
