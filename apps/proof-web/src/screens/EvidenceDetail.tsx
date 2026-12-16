import { useState, useEffect } from "react";
import { api, type VerifyResult } from "../api.js";
import { useAsync } from "../hooks.js";
import { PageHeader } from "../components/Shell.js";
import { SeverityPill, StatusPill, FreshnessBadge, CopyHash, Skeleton, Spinner } from "../components/ui.js";
import { Link, navigate } from "../router.js";

const CHECK_LABELS: { key: keyof VerifyResult["crypto"]["checks"]; label: string }[] = [
  { key: "signaturePresent", label: "Signature present" },
  { key: "algSupported", label: "Algorithm (Ed25519)" },
  { key: "keyKnown", label: "Signing key known" },
  { key: "merkleConsistent", label: "Merkle root matches" },
  { key: "signatureValid", label: "Signature verifies" },
];

function VerifyPanel({ id }: { id: string }) {
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true); setError(null);
    try { setResult((await api.verifyEvidence(id)).verification); }
    catch (e) { setError(e instanceof Error ? e.message : "verification failed"); }
    finally { setBusy(false); }
  }
  // auto-verify on mount / when the record changes
  useEffect(() => { void run(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const tone = !result ? "warn" : result.trusted ? "ok" : result.crypto.valid ? "warn" : "bad";
  const icon = !result ? "…" : result.trusted ? "✓" : result.crypto.valid ? "!" : "✕";
  const headline = !result
    ? "Verifying…"
    : result.trusted
      ? "Verified & trusted"
      : result.crypto.valid
        ? "Cryptographically valid — key not trusted"
        : "Verification failed";

  return (
    <div className={`proof-verify proof-verify--${tone}`} data-testid="verify-banner">
      <div className="proof-verify__icon" aria-hidden>{busy && !result ? <Spinner /> : icon}</div>
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 600, fontSize: 16 }}>{headline}</div>
        {error ? <div className="proof-error">{error}</div> : null}
        {result ? (
          <>
            <div className="ofs-muted" style={{ fontSize: 13 }}>
              Signed by <span className="proof-code">{result.keyId}</span> · key status <strong>{result.keyStatus}</strong> · checked {new Date(result.verifiedAt).toLocaleString()}
            </div>
            <div className="proof-checks">
              {CHECK_LABELS.map((c) => {
                const ok = result.crypto.checks[c.key];
                return (
                  <span key={c.key} className={`proof-check proof-check--${ok ? "ok" : "no"}`}>
                    <span className="proof-check__mark">{ok ? "✓" : "✕"}</span> {c.label}
                  </span>
                );
              })}
            </div>
            {result.reasons.length > 0 ? (
              <ul className="proof-error" style={{ margin: "10px 0 0", paddingLeft: 18 }}>
                {result.reasons.map((r) => <li key={r}>{r}</li>)}
              </ul>
            ) : null}
          </>
        ) : null}
      </div>
      <button type="button" className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => void run()} disabled={busy}>Re-verify</button>
    </div>
  );
}

function RetestPanel({ findingId }: { findingId: string }) {
  const { data, loading, reload } = useAsync(() => api.retests(findingId), [findingId]);
  const [passed, setPassed] = useState("true");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add() {
    setBusy(true); setError(null);
    try {
      await api.addRetest(findingId, { passed: passed === "true", ...(notes.trim() ? { notes: notes.trim() } : {}) });
      setNotes("");
      reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "could not add retest");
    } finally { setBusy(false); }
  }

  return (
    <div className="ofs-card">
      <div className="ofs-card__title">Retest &amp; remediation history</div>
      {loading ? <Skeleton height={60} /> : (
        (data?.retests.length ?? 0) === 0 ? (
          <p className="ofs-muted" style={{ marginTop: 0 }}>No retests recorded yet.</p>
        ) : (
          <div className="proof-timeline" style={{ marginBottom: "var(--ofs-sp-4)" }}>
            {data!.retests.map((r) => (
              <div key={r.id} className="proof-timeline__item">
                <span className={`proof-timeline__dot ${r.passed ? "proof-timeline__dot--pass" : "proof-timeline__dot--fail"}`} />
                <div className="ofs-row" style={{ justifyContent: "space-between" }}>
                  <strong>Round {r.round} — {r.passed ? "passed" : "failed"}</strong>
                  <span className="ofs-muted" style={{ fontSize: 12 }}>{new Date(r.at).toLocaleString()}</span>
                </div>
                {r.notes ? <div className="ofs-muted" style={{ fontSize: 13 }}>{r.notes}</div> : null}
              </div>
            ))}
          </div>
        )
      )}
      <div className="proof-toolbar" style={{ marginBottom: 0 }}>
        <select className="ofs-select" value={passed} onChange={(e) => setPassed(e.target.value)} aria-label="Retest outcome">
          <option value="true">Passed</option>
          <option value="false">Failed</option>
        </select>
        <input className="ofs-input proof-search" placeholder="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
        <button type="button" className="ofs-btn ofs-btn--inverse ofs-btn--sm" onClick={() => void add()} disabled={busy}>{busy ? <Spinner /> : "Record retest"}</button>
      </div>
      {error ? <div className="proof-error" style={{ marginTop: 8 }}>{error}</div> : null}
    </div>
  );
}

export function EvidenceDetail({ id }: { id: string }) {
  const { data, loading, error } = useAsync(() => api.getEvidence(id), [id]);
  const versions = useAsync(() => data ? api.versions(data.evidence.findingId) : Promise.resolve({ versions: [] }), [data?.evidence.findingId]);
  const [showJson, setShowJson] = useState(false);

  if (loading) return <div className="ofs-card"><Skeleton height={320} /></div>;
  if (error || !data) return <div className="ofs-card proof-error">{error ?? "not found"}</div>;
  const e = data.evidence;
  const rec = e.record;

  return (
    <>
      <PageHeader
        eyebrow="Evidence record"
        title={e.finding}
        sub={`${e.findingId} · version ${e.version} · source ${e.source}`}
        actions={<Link to="#/evidence" className="ofs-btn ofs-btn--ghost ofs-btn--sm">← Repository</Link>}
      />

      <div className="ofs-stack">
        <div className="ofs-row proof-chiprow">
          <SeverityPill severity={e.severity} />
          <StatusPill status={e.status} />
          {e.proven ? <span className="ofs-pill ofs-pill--critical">proven</span> : <span className="ofs-pill">unproven</span>}
          <FreshnessBadge freshness={e.freshness} />
          <span className="ofs-pill">{e.classification}</span>
        </div>

        <VerifyPanel id={e.id} />

        <div className="ofs-grid ofs-grid--3">
          <div className="ofs-card">
            <div className="ofs-card__title">Record</div>
            <div className="proof-metricgrid" style={{ gridTemplateColumns: "1fr" }}>
              <div className="proof-metric"><span className="proof-metric__k">Asset</span><span className="proof-metric__v" style={{ textTransform: "none" }}>{rec.asset}</span></div>
              <div className="proof-metric"><span className="proof-metric__k">Schema</span><span className="proof-metric__v">{rec.schema}</span></div>
              {rec.technique ? <div className="proof-metric"><span className="proof-metric__k">Technique</span><span className="proof-metric__v">{rec.technique.framework} {rec.technique.id}</span></div> : null}
              {e.issued ? <div className="proof-metric"><span className="proof-metric__k">Run</span><span className="proof-metric__v">{e.issued}</span></div> : null}
              <div className="proof-metric"><span className="proof-metric__k">Captured</span><span className="proof-metric__v">{new Date(e.createdAt).toLocaleString()}</span></div>
            </div>
          </div>

          <div className="ofs-card">
            <div className="ofs-card__title">Cryptographic binding</div>
            <div className="ofs-stack" style={{ gap: 10 }}>
              <div><div className="proof-tile__label">Merkle root</div><CopyHash value={e.merkleRoot ?? "—"} chars={32} /></div>
              <div><div className="proof-tile__label">Signing key</div><CopyHash value={e.keyId} chars={32} /></div>
              <div><div className="proof-tile__label">Signature (Ed25519)</div><CopyHash value={rec.signature.sig} chars={32} /></div>
            </div>
          </div>

          <div className="ofs-card">
            <div className="ofs-card__title">Control mapping</div>
            {(rec.controls?.length ?? 0) === 0 ? <p className="ofs-muted" style={{ marginTop: 0 }}>No controls mapped.</p> : (
              <div className="ofs-stack" style={{ gap: 6 }}>
                {rec.controls!.map((c) => (
                  <div key={`${c.framework}:${c.ref}`} className="ofs-row" style={{ justifyContent: "space-between" }}>
                    <span className="proof-code">{c.framework}</span>
                    <span style={{ fontWeight: 500 }}>{c.ref}</span>
                  </div>
                ))}
              </div>
            )}
            <Link className="proof-link" to="#/mapping" style={{ display: "inline-block", marginTop: 10 }}>View full mapping →</Link>
          </div>
        </div>

        <div className="ofs-card">
          <div className="ofs-card__title">Evidence artefacts ({rec.evidence.length})</div>
          <p className="ofs-muted" style={{ marginTop: 0, fontSize: 13 }}>Only content hashes are stored — never the raw artefacts. Each leaf binds the artefact kind to its SHA-256.</p>
          <div className="proof-table-wrap">
            <table className="ofs-table">
              <thead><tr><th>#</th><th>Kind</th><th>SHA-256</th></tr></thead>
              <tbody>
                {rec.evidence.map((a, i) => (
                  <tr key={i}><td className="ofs-mono">{i + 1}</td><td>{a.kind}</td><td><CopyHash value={a.sha256} chars={44} /></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {rec.steps && rec.steps.length > 0 ? (
          <div className="ofs-card">
            <div className="ofs-card__title">Proven attack path</div>
            <ol style={{ margin: 0, paddingLeft: 20 }}>
              {rec.steps.sort((a, b) => a.n - b.n).map((s) => <li key={s.n} style={{ marginBottom: 6 }}>{s.action}</li>)}
            </ol>
          </div>
        ) : null}

        <RetestPanel findingId={e.findingId} />

        <div className="ofs-card">
          <div className="ofs-card__title">Version history</div>
          {versions.loading ? <Skeleton height={60} /> : (
            <div className="proof-table-wrap">
              <table className="ofs-table">
                <thead><tr><th>Version</th><th>Status</th><th>Severity</th><th>Captured</th><th></th></tr></thead>
                <tbody>
                  {(versions.data?.versions ?? []).map((v) => (
                    <tr key={v.id} className={v.id === e.id ? "" : "proof-rowbtn"} onClick={() => v.id !== e.id && navigate(`#/evidence/${v.id}`)}>
                      <td className="ofs-mono">v{v.version}{v.isCurrent ? " (current)" : ""}</td>
                      <td><StatusPill status={v.status} /></td>
                      <td><SeverityPill severity={v.severity} /></td>
                      <td className="ofs-muted" style={{ fontSize: 13 }}>{new Date(v.createdAt).toLocaleString()}</td>
                      <td>{v.id !== e.id ? <span className="proof-link">open →</span> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="ofs-card">
          <div className="ofs-row" style={{ justifyContent: "space-between" }}>
            <div className="ofs-card__title" style={{ margin: 0 }}>Signed record (offensor.evidence/v1)</div>
            <button type="button" className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => setShowJson((s) => !s)}>{showJson ? "Hide" : "Show"} JSON</button>
          </div>
          {showJson ? <pre className="proof-pre" style={{ marginTop: "var(--ofs-sp-4)" }}>{JSON.stringify(rec, null, 2)}</pre> : null}
        </div>
      </div>
    </>
  );
}
