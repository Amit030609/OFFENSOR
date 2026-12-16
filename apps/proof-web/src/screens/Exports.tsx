import { useState } from "react";
import { api, type BuiltPackage } from "../api.js";
import { useAsync } from "../hooks.js";
import { PageHeader } from "../components/Shell.js";
import { CopyHash, Skeleton, Spinner, EmptyState } from "../components/ui.js";

function downloadJson(filename: string, contents: string) {
  const blob = new Blob([contents], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function Exports() {
  const { data, loading, error, reload } = useAsync(() => api.listExports(), []);
  const [built, setBuilt] = useState<BuiltPackage | null>(null);
  const [busy, setBusy] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);

  async function build() {
    setBusy(true); setBuildError(null);
    try {
      const pkg = await api.buildExport({});
      setBuilt(pkg);
      downloadJson(`offensor-proof-${pkg.id}.json`, pkg.serialized);
      reload();
    } catch (e) {
      setBuildError(e instanceof Error ? e.message : "export failed");
    } finally { setBusy(false); }
  }

  return (
    <>
      <PageHeader
        eyebrow="Trust"
        title="Export centre"
        sub="Download a self-contained, independently-verifiable evidence package — signed records plus the public keys to check them. No private keys, ever."
        actions={<button type="button" className="ofs-btn ofs-btn--primary ofs-btn--sm" onClick={() => void build()} disabled={busy}>{busy ? <Spinner /> : "Build & download package"}</button>}
      />

      {buildError ? <div className="ofs-card proof-error">{buildError}</div> : null}

      {built ? (
        <div className="ofs-card proof-verify proof-verify--ok" style={{ marginBottom: "var(--ofs-sp-4)" }}>
          <div className="proof-verify__icon" aria-hidden>⇩</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 600 }}>Package built — {built.manifest.recordCount} record{built.manifest.recordCount === 1 ? "" : "s"}</div>
            <div className="ofs-muted" style={{ fontSize: 13 }}>
              Bundle SHA-256 <CopyHash value={built.manifest.bundleSha256} chars={40} /> · format {built.manifest.format}
            </div>
            <div className="ofs-muted" style={{ fontSize: 13, marginTop: 6 }}>
              Verify offline: <span className="proof-code">offensor-verify offensor-proof-{built.id}.json</span>
            </div>
          </div>
          <button type="button" className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => downloadJson(`offensor-proof-${built.id}.json`, built.serialized)}>Download again</button>
        </div>
      ) : null}

      {error ? <div className="ofs-card proof-error">{error}</div> : null}
      {loading ? (
        <div className="ofs-card"><Skeleton height={160} /></div>
      ) : !data || data.exports.length === 0 ? (
        <EmptyState title="No packages yet" hint="Build your first verifiable evidence package above." />
      ) : (
        <div className="ofs-card" style={{ padding: 0 }}>
          <div className="proof-table-wrap">
            <table className="ofs-table">
              <thead><tr><th>Package</th><th style={{ textAlign: "right" }}>Records</th><th>Bundle SHA-256</th><th>Created</th></tr></thead>
              <tbody>
                {data.exports.map((x) => (
                  <tr key={x.id}>
                    <td className="ofs-mono" style={{ fontSize: 12 }}>{x.id}</td>
                    <td style={{ textAlign: "right" }} className="ofs-mono">{x.recordCount}</td>
                    <td><CopyHash value={x.bundleSha256} chars={28} /></td>
                    <td className="ofs-muted" style={{ fontSize: 13 }}>{new Date(x.createdAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
