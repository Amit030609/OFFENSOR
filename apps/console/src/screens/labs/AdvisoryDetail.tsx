import { useState } from "react";
import { api, type Advisory, type AdvisoryStatus, type Severity } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Badge, Loading, ErrorNote, useToast } from "../../components/ui.js";
import { navigate } from "../../router.js";
import { relTime, titleCase } from "../../format.js";

const STATUS_BADGE: Record<AdvisoryStatus, string> = { draft: "draft", published: "ok", archived: "neutral" };
const SEV_BADGE: Record<Severity, string> = {
  critical: "failed", high: "declining", medium: "running", low: "neutral", info: "neutral",
};

export function AdvisoryDetail({ id }: { id: string }) {
  const { data, loading, error, reload } = useAsync(() => api.getAdvisory(id), [id]);
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  async function run(key: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(key);
    try { await fn(); toast.push("ok", ok); reload(); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(null); }
  }

  return (
    <>
      <PageHead
        eyebrow="Labs · Advisory"
        title={data?.advisory.title ?? "Advisory"}
        sub="A single library entry. Publish to make it visible across your organisation; archive to retire it. Everything here is private to your tenant."
        actions={<button className="ofs-btn ofs-btn--ghost" onClick={() => navigate("#/labs/advisories")}>All advisories</button>}
      />
      {loading ? <Loading /> : error ? <ErrorNote message={error} /> : (
        <AdvisoryView a={data!.advisory} busy={busy} run={run} />
      )}
    </>
  );
}

function AdvisoryView({ a, busy, run }: { a: Advisory; busy: string | null; run: (k: string, fn: () => Promise<unknown>, ok: string) => Promise<void> }) {
  return (
    <div className="cx-stack">
      <Card>
        <div className="cx-row cx-row--between" style={{ flexWrap: "wrap", gap: 12 }}>
          <div className="cx-row" style={{ gap: 10, flexWrap: "wrap" }}>
            <Badge kind={STATUS_BADGE[a.status]}>{titleCase(a.status)}</Badge>
            <Badge kind={SEV_BADGE[a.severity]}>{titleCase(a.severity)}</Badge>
            <span className="cx-muted">{titleCase(a.category)}</span>
          </div>
          <div className="cx-row" style={{ gap: 6 }}>
            {a.status !== "published" ? (
              <button className="ofs-btn ofs-btn--primary ofs-btn--sm" disabled={busy === "status"} onClick={() => void run("status", () => api.setAdvisoryStatus(a.id, "published"), "Advisory published")}>Publish</button>
            ) : null}
            {a.status === "published" ? (
              <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === "status"} onClick={() => void run("status", () => api.setAdvisoryStatus(a.id, "draft"), "Returned to draft")}>Unpublish</button>
            ) : null}
            {a.status !== "archived" ? (
              <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === "status"} onClick={() => void run("status", () => api.setAdvisoryStatus(a.id, "archived"), "Advisory archived")}>Archive</button>
            ) : (
              <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === "status"} onClick={() => void run("status", () => api.setAdvisoryStatus(a.id, "draft"), "Restored to draft")}>Restore</button>
            )}
          </div>
        </div>
        <div className="cx-hint" style={{ marginTop: 10 }}>
          Updated {relTime(a.updatedAt)}{a.publishedAt ? ` · Published ${relTime(a.publishedAt)}` : ""}
        </div>
        {a.domains.length ? (
          <div className="cx-row" style={{ gap: 6, flexWrap: "wrap", marginTop: 12 }}>
            {a.domains.map((d) => <Badge key={d} kind="neutral">{titleCase(d)}</Badge>)}
          </div>
        ) : null}
        {a.tags.length ? (
          <div className="cx-row" style={{ gap: 6, flexWrap: "wrap", marginTop: 8 }}>
            {a.tags.map((t) => <span key={t} className="cx-hint">#{t}</span>)}
          </div>
        ) : null}
      </Card>

      {a.summary ? (
        <Card title="Summary"><p className="cx-muted" style={{ margin: 0 }}>{a.summary}</p></Card>
      ) : null}

      {a.body ? (
        <Card title="Analysis"><pre className="cx-pre" style={{ whiteSpace: "pre-wrap", margin: 0, fontFamily: "inherit" }}>{a.body}</pre></Card>
      ) : null}

      {a.references.length ? (
        <Card title="References" pad0>
          <table className="cx-table">
            <thead><tr><th>Reference</th><th>Link</th></tr></thead>
            <tbody>
              {a.references.map((r, i) => (
                <tr key={i}>
                  <td>{r.title}</td>
                  <td className="cx-mono">{r.url ? <a href={r.url} target="_blank" rel="noreferrer noopener">{r.url}</a> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : null}

      <Card title="Linked evidence" actions={<span className="cx-hint">{a.evidenceIds.length} record{a.evidenceIds.length === 1 ? "" : "s"}</span>}>
        {a.evidenceIds.length === 0 ? (
          <p className="cx-hint" style={{ margin: 0 }}>No evidence linked. Advisories can cite your own signed evidence from Proof to ground their claims.</p>
        ) : (
          <div className="cx-row" style={{ gap: 6, flexWrap: "wrap" }}>
            {a.evidenceIds.map((e) => (
              <button key={e} className="cx-badge cx-badge--neutral" style={{ cursor: "pointer" }} onClick={() => navigate(`#/proof/evidence/${e}`)}>{e}</button>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

export type { Advisory };
