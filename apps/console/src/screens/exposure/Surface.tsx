import { useState } from "react";
import { api, type SurfaceAssetKind, type SurfaceAssetState } from "../../api.js";
import { useAuth } from "../../auth.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Badge, Drawer, Loading, ErrorNote, Empty, useToast } from "../../components/ui.js";
import { titleCase, relTime } from "../../format.js";

const STATE_BADGE: Record<string, string> = { confirmed: "ok", managed: "ok", candidate: "running", dismissed: "neutral" };
const KINDS: SurfaceAssetKind[] = ["domain", "subdomain", "ip", "host", "service", "certificate", "web_endpoint", "cloud_resource"];

/** External attack-surface inventory — every discovered asset, with its source and first/last-seen. */
export function ExposureSurface() {
  const { session } = useAuth();
  const canManage = session?.role === "owner" || session?.role === "admin" || session?.role === "operator";
  const [kind, setKind] = useState<SurfaceAssetKind | "">("");
  const assets = useAsync(() => api.exposureSurface(kind ? { kind } : {}), [kind]);
  const [openId, setOpenId] = useState<string | null>(null);
  const toast = useToast();

  return (
    <>
      <PageHead
        eyebrow="CTEM · Discover"
        title="Attack-surface inventory"
        sub="Every externally-discovered asset, with the source that reported it and when it was first and last seen. Confirm what is yours; dismiss what is not."
      />
      <Card>
        <label className="cx-hint">Filter by kind{" "}
          <select className="ofs-select" value={kind} onChange={(e) => setKind(e.target.value as SurfaceAssetKind | "")}>
            <option value="">All kinds</option>
            {KINDS.map((k) => <option key={k} value={k}>{titleCase(k.replace(/_/g, " "))}</option>)}
          </select>
        </label>
      </Card>

      {assets.loading ? <Loading /> : assets.error ? <ErrorNote message={assets.error} /> : (assets.data?.assets.length ?? 0) === 0 ? (
        <Empty title="No surface assets" hint="Run discovery from Scopes & sources to populate the inventory." />
      ) : (
        <Card pad0>
          <table className="cx-table"><thead><tr><th>Value</th><th>Kind</th><th>Source</th><th>State</th><th>Last seen</th></tr></thead>
            <tbody>
              {assets.data!.assets.map((a) => (
                <tr key={a.id} style={{ cursor: "pointer" }} onClick={() => setOpenId(a.id)}>
                  <td><strong>{a.value}</strong>{a.simulated ? <> <Badge kind="neutral">sim</Badge></> : null}</td>
                  <td>{titleCase(a.kind.replace(/_/g, " "))}</td>
                  <td className="cx-hint">{a.sourceKey}</td>
                  <td><Badge kind={STATE_BADGE[a.state] ?? "neutral"}>{titleCase(a.state)}</Badge></td>
                  <td className="cx-hint">{relTime(a.lastSeenAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {openId ? <AssetDrawer id={openId} canManage={canManage} onClose={() => setOpenId(null)} onChange={() => assets.reload()} toast={toast} /> : null}
    </>
  );
}

function AssetDrawer({ id, canManage, onClose, onChange, toast }: {
  id: string; canManage: boolean; onClose: () => void; onChange: () => void; toast: ReturnType<typeof useToast>;
}) {
  const detail = useAsync(() => api.exposureSurfaceDetail(id), [id]);
  const [busy, setBusy] = useState(false);
  const a = detail.data?.asset;
  const children = detail.data?.children ?? [];

  async function setState(state: SurfaceAssetState) {
    setBusy(true);
    try { await api.updateExposureSurface(id, { state }); toast.push("ok", `Marked ${state}`); detail.reload(); onChange(); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(false); }
  }

  return (
    <Drawer title="Surface asset" onClose={onClose}>
      {detail.loading ? <Loading /> : detail.error ? <ErrorNote message={detail.error} /> : a ? (
        <>
          <h3 style={{ margin: "0 0 4px" }}>{a.value}</h3>
          <div style={{ marginBottom: 12 }}>
            <Badge kind="neutral">{titleCase(a.kind.replace(/_/g, " "))}</Badge>{" "}
            <Badge kind={STATE_BADGE[a.state] ?? "neutral"}>{titleCase(a.state)}</Badge>{a.simulated ? <> <Badge kind="neutral">simulated</Badge></> : null}
          </div>
          <div className="cx-hint" style={{ marginBottom: 12 }}>Source: {a.sourceKey} · first seen {relTime(a.firstSeenAt)} · last seen {relTime(a.lastSeenAt)}</div>

          {Object.keys(a.attributes).length > 0 ? (
            <>
              <h4 style={{ margin: "8px 0" }}>Attributes</h4>
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {Object.entries(a.attributes).map(([k, v]) => (
                  <li key={k} className="cx-hint" style={{ padding: "3px 0" }}><strong>{k}</strong>: {String(v)}</li>
                ))}
              </ul>
            </>
          ) : null}

          {canManage ? (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "14px 0" }}>
              <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy} onClick={() => setState("confirmed")}>Confirm</button>
              <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy} onClick={() => setState("managed")}>Mark managed</button>
              <button className="ofs-btn ofs-btn--danger ofs-btn--sm" disabled={busy} onClick={() => setState("dismissed")}>Dismiss (not ours)</button>
            </div>
          ) : null}

          {children.length > 0 ? (
            <>
              <h4 style={{ margin: "8px 0" }}>Related assets ({children.length})</h4>
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {children.map((c) => (
                  <li key={c.id} style={{ padding: "6px 0", borderTop: "1px solid var(--ofs-border,#eee)", fontSize: 13 }}>
                    <strong>{c.value}</strong> <span className="cx-hint">· {titleCase(c.kind.replace(/_/g, " "))}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </>
      ) : null}
    </Drawer>
  );
}
