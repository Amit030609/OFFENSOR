import { useState } from "react";
import { api, type ReportCatalogueEntry } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Badge, Loading, ErrorNote, useToast } from "../../components/ui.js";

const CLASS_BADGE: Record<string, string> = {
  public: "neutral", internal: "neutral", confidential: "running", restricted: "failed",
};

function download(filename: string, content: string, mediaType: string) {
  const blob = new Blob([content], { type: mediaType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function openPrintView(content: string) {
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.open(); w.document.write(content); w.document.close();
  return true;
}

/**
 * Enterprise reporting. Each report is rendered from real, tenant-scoped data,
 * carries a provenance header and classification, and is recorded in an
 * append-only run ledger with an integrity hash. CSV for data; print-ready HTML
 * (print to PDF in the browser) for a shareable document.
 */
export function Reports() {
  const catalogue = useAsync(() => api.reportCatalogue(), []);
  const runs = useAsync(() => api.reportRuns(), []);
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const generate = async (entry: ReportCatalogueEntry, format: "csv" | "html") => {
    setBusy(`${entry.key}:${format}`);
    try {
      const out = await api.generateReport(entry.key, format);
      if (format === "csv") {
        download(out.filename, out.content, out.mediaType);
        toast.push("ok", `${entry.title} exported (${out.run.rowCount} rows)`);
      } else {
        const opened = openPrintView(out.content);
        if (!opened) { download(out.filename, out.content, out.mediaType); }
        toast.push("ok", `${entry.title} generated (${out.run.rowCount} rows)`);
      }
      runs.reload();
    } catch (e) {
      toast.push("error", e instanceof Error ? e.message : "failed");
    } finally { setBusy(null); }
  };

  const reports = catalogue.data?.reports ?? [];

  return (
    <>
      <PageHead
        eyebrow="Reporting · Exports"
        title="Reports & exports"
        sub="Produce provenanced, classified exports from your live data. Every report carries a header stating who generated it and when, a data classification, and an integrity hash recorded in an append-only ledger. CSV for data pipelines; print-ready HTML to print to PDF."
      />

      {catalogue.loading ? <Loading /> : catalogue.error ? <ErrorNote message={catalogue.error} /> : (
        <div className="cx-grid cx-grid--2" style={{ marginBottom: "var(--ofs-sp-5)" }}>
          {reports.map((r) => (
            <Card key={r.key} title={r.title} actions={<Badge kind={CLASS_BADGE[r.classification] ?? "neutral"}>{r.classification}</Badge>}>
              <p className="cx-muted" style={{ marginTop: 0, minHeight: 40 }}>{r.description}</p>
              <div className="cx-hint" style={{ marginBottom: 10 }}>Source: {r.source} · {r.columns.length} columns</div>
              <div className="cx-row" style={{ gap: 8 }}>
                <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === `${r.key}:csv`}
                  onClick={() => void generate(r, "csv")}>Export CSV</button>
                <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === `${r.key}:html`}
                  onClick={() => void generate(r, "html")}>Print-ready HTML</button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Card title="Report history" pad0>
        {runs.loading ? <Loading /> : runs.error ? <ErrorNote message={runs.error} /> : (
          <table className="cx-table">
            <thead><tr><th>When</th><th>Report</th><th>Format</th><th>Rows</th><th>By</th><th>Integrity hash</th></tr></thead>
            <tbody>
              {(runs.data?.runs ?? []).length === 0 ? (
                <tr><td colSpan={6} className="cx-muted">No reports generated yet.</td></tr>
              ) : runs.data!.runs.map((run) => (
                <tr key={run.id}>
                  <td>{new Date(run.createdAt).toLocaleString()}</td>
                  <td>{run.reportKey}</td>
                  <td><Badge kind="neutral">{run.format.toUpperCase()}</Badge></td>
                  <td>{run.rowCount}</td>
                  <td className="cx-muted">{run.requestedBy ?? "—"}</td>
                  <td className="cx-mono" style={{ fontSize: 11 }} title={run.contentHash}>{run.contentHash.slice(0, 16)}…</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <p className="cx-hint" style={{ padding: "10px 2px", margin: 0, maxWidth: "88ch" }}>
        The integrity hash is the SHA-256 of a report's data rows. Keep it with a saved export to prove later that the
        file was not altered — regenerating the same report over unchanged data yields the same hash.
      </p>
    </>
  );
}
