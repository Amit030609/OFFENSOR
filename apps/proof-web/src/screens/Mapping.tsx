import { api } from "../api.js";
import { useAsync } from "../hooks.js";
import { PageHeader } from "../components/Shell.js";
import { Skeleton } from "../components/ui.js";

export function Mapping() {
  const { data, loading, error } = useAsync(() => api.mapping(), []);

  return (
    <>
      <PageHeader
        eyebrow="Assurance"
        title="Control mapping"
        sub="How your proven findings line up against common control frameworks. A mapping is an aid to interpretation — not an assertion of compliance or certification."
      />
      {error ? <div className="ofs-card proof-error">{error}</div> : null}
      {loading || !data ? (
        <div className="ofs-card"><Skeleton height={240} /></div>
      ) : (
        <div className="ofs-stack">
          {data.mapping.frameworks.map((fw) => {
            const coverage = fw.totalControls === 0 ? 0 : fw.coveredControls / fw.totalControls;
            return (
              <div key={fw.framework.id} className="ofs-card">
                <div className="ofs-row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div>
                    <div className="ofs-card__title" style={{ marginBottom: 2 }}>{fw.framework.name}</div>
                    <div className="ofs-muted" style={{ fontSize: 13 }}>{fw.framework.authority} · {fw.framework.version}</div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: 22, fontWeight: 600 }}>{fw.coveredControls}/{fw.totalControls}</div>
                    <div className="ofs-muted" style={{ fontSize: 12 }}>controls with evidence</div>
                  </div>
                </div>
                <div className="proof-bar-mini" style={{ margin: "12px 0", height: 8 }}>
                  <div className="proof-bar-mini__fill" style={{ width: `${coverage * 100}%` }} />
                </div>
                <div className="proof-table-wrap">
                  <table className="ofs-table">
                    <thead><tr><th>Control</th><th>Title</th><th style={{ textAlign: "right" }}>Findings</th><th style={{ textAlign: "right" }}>Open &amp; proven</th></tr></thead>
                    <tbody>
                      {fw.controls.map((c) => (
                        <tr key={c.id} style={c.findingCount === 0 ? { opacity: 0.55 } : undefined}>
                          <td className="ofs-mono">{c.ref}</td>
                          <td>{c.title}</td>
                          <td style={{ textAlign: "right" }} className="ofs-mono">{c.findingCount}</td>
                          <td style={{ textAlign: "right" }}>{c.hasOpenProven ? <span className="ofs-pill ofs-pill--critical">yes</span> : <span className="ofs-muted">—</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}

          {data.mapping.unmapped.length > 0 ? (
            <div className="ofs-card">
              <div className="ofs-card__title">Referenced, not in catalogue</div>
              <p className="ofs-muted" style={{ marginTop: 0, fontSize: 13 }}>
                Controls cited by evidence that aren't in Offensor's seeded reference catalogue. Surfaced, never silently dropped.
              </p>
              <div className="proof-chiprow">
                {data.mapping.unmapped.map((u) => (
                  <span key={`${u.framework}:${u.ref}`} className="ofs-pill">{u.framework} {u.ref} · {u.findingCount}</span>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </>
  );
}
