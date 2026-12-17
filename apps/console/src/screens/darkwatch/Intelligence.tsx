import { useState } from "react";
import {
  api, type DwIntel, type IntelCategory, type Severity, type Verification,
  INTEL_CATEGORIES,
} from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Badge, Field, Loading, ErrorNote, Drawer, useToast } from "../../components/ui.js";
import { relTime, titleCase } from "../../format.js";

const SEV_BADGE: Record<string, string> = { critical: "failed", high: "declining", medium: "running", low: "neutral", info: "neutral" };
const VERIF_LABEL: Record<string, string> = {
  unverified: "Unverified", provider_reported: "Provider-reported", corroborated: "Corroborated", confirmed: "Confirmed",
};
const RECTYPE_LABEL: Record<string, string> = {
  exposure_alert: "Exposure alert", provider_claim: "Provider claim", ioc: "Indicator of compromise",
  corroborated_incident: "Corroborated incident", analyst_conclusion: "Analyst conclusion", ai_inference: "AI inference",
};
const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];
const VERIFICATIONS: Verification[] = ["unverified", "provider_reported", "corroborated", "confirmed"];

/**
 * Intelligence & alerts — the exposure findings themselves. Each record keeps
 * its provenance (source, reference, timestamps), and severity (business
 * impact) is shown separately from confidence (reliability) and verification
 * (how far it has been corroborated). Sensitive records are redacted by the
 * server for roles without darkwatch:read_sensitive. From here an analyst can
 * open an investigation case.
 */
export function Intelligence() {
  const [category, setCategory] = useState<IntelCategory | "">("");
  const [severity, setSeverity] = useState<Severity | "">("");
  const [verification, setVerification] = useState<Verification | "">("");
  const page = useAsync(
    () => api.darkwatchIntel({
      ...(category ? { category } : {}),
      ...(severity ? { severity } : {}),
      ...(verification ? { verification } : {}),
      limit: 100,
    }),
    [category, severity, verification],
  );
  const [selected, setSelected] = useState<DwIntel | null>(null);
  const toast = useToast();

  const items = page.data?.intel.items ?? [];
  const sensitiveVisible = page.data?.sensitiveVisible ?? false;

  return (
    <>
      <PageHead
        eyebrow="DarkWatch · Intelligence"
        title="Exposure intelligence & alerts"
        sub="Every finding DarkWatch has collected, with full provenance. Severity reflects business impact; confidence and verification reflect how reliable and how corroborated the finding is. A provider's claim is never shown as a confirmed breach."
      />

      <Card>
        <div className="cx-grid cx-grid--3">
          <Field label="Category">
            <select className="ofs-select" value={category} onChange={(e) => setCategory(e.target.value as IntelCategory | "")}>
              <option value="">All categories</option>
              {INTEL_CATEGORIES.map((c) => <option key={c} value={c}>{titleCase(c.replace(/_/g, " "))}</option>)}
            </select>
          </Field>
          <Field label="Severity">
            <select className="ofs-select" value={severity} onChange={(e) => setSeverity(e.target.value as Severity | "")}>
              <option value="">Any severity</option>
              {SEVERITIES.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
            </select>
          </Field>
          <Field label="Verification">
            <select className="ofs-select" value={verification} onChange={(e) => setVerification(e.target.value as Verification | "")}>
              <option value="">Any verification</option>
              {VERIFICATIONS.map((v) => <option key={v} value={v}>{VERIF_LABEL[v]}</option>)}
            </select>
          </Field>
        </div>
        {!sensitiveVisible ? (
          <p className="cx-hint" style={{ marginBottom: 0 }}>Your role sees a redacted view: sensitive record details are hidden. Users with sensitive-read permission see full indicators.</p>
        ) : null}
      </Card>

      <Card title={`Findings${page.data ? ` (${page.data.intel.total})` : ""}`} pad0>
        {page.loading ? <div style={{ padding: 16 }}><Loading /></div> : page.error ? <div style={{ padding: 16 }}><ErrorNote message={page.error} /></div> : items.length === 0 ? (
          <p className="cx-muted" style={{ padding: "var(--ofs-sp-4) var(--ofs-sp-5)", margin: 0 }}>No findings match these filters. Configure monitors and run a collection to populate intelligence.</p>
        ) : (
          <table className="cx-table">
            <thead><tr><th>Finding</th><th>Severity</th><th>Confidence</th><th>Verification</th><th>Source</th><th /></tr></thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id} style={{ cursor: "pointer" }} onClick={() => setSelected(r)}>
                  <td>
                    {r.title}{r.simulated ? <Badge kind="draft">simulated</Badge> : null}
                    <div className="cx-hint">{titleCase(r.category.replace(/_/g, " "))} · {RECTYPE_LABEL[r.recordType] ?? r.recordType} · {relTime(r.detectedAt)}</div>
                  </td>
                  <td><Badge kind={SEV_BADGE[r.severity] ?? "neutral"}>{titleCase(r.severity)}</Badge></td>
                  <td className="cx-muted">{titleCase(r.confidence)}</td>
                  <td className="cx-muted">{VERIF_LABEL[r.verification] ?? r.verification}</td>
                  <td className="cx-muted" style={{ fontSize: 12 }}>{r.providerKey}</td>
                  <td className="cx-muted" aria-hidden>›</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {selected ? (
        <IntelDrawer record={selected} onClose={() => setSelected(null)} onCased={() => { toast.push("ok", "Investigation case opened"); setSelected(null); }} />
      ) : null}
    </>
  );
}

function IntelDrawer({ record, onClose, onCased }: { record: DwIntel; onClose: () => void; onCased: () => void }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  async function openCase() {
    setBusy(true);
    try {
      await api.openCase({ title: `Investigate: ${record.title}`, severity: record.severity, intelIds: [record.id] });
      onCased();
    } catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(false); }
  }

  return (
    <Drawer title="Exposure finding" onClose={onClose}>
      <h3 style={{ margin: "0 0 6px" }}>{record.title}{record.simulated ? <Badge kind="draft">simulated</Badge> : null}</h3>
      <div className="cx-row" style={{ gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <Badge kind={SEV_BADGE[record.severity] ?? "neutral"}>{titleCase(record.severity)} severity</Badge>
        <Badge kind="neutral">{titleCase(record.confidence)} confidence</Badge>
        <Badge kind="neutral">{VERIF_LABEL[record.verification] ?? record.verification}</Badge>
      </div>

      {record.summary ? <p style={{ lineHeight: 1.6 }}>{record.summary}</p> : null}

      <dl className="cx-deflist" style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "6px 14px", fontSize: 13, margin: "12px 0" }}>
        <dt className="cx-muted">Category</dt><dd style={{ margin: 0 }}>{titleCase(record.category.replace(/_/g, " "))}</dd>
        <dt className="cx-muted">Record type</dt><dd style={{ margin: 0 }}>{RECTYPE_LABEL[record.recordType] ?? record.recordType}</dd>
        <dt className="cx-muted">Source</dt><dd style={{ margin: 0 }}>{record.providerKey}{record.sourceRef ? ` · ${record.sourceRef}` : ""}</dd>
        <dt className="cx-muted">Classification</dt><dd style={{ margin: 0 }}>{titleCase(record.dataClassification)}</dd>
        <dt className="cx-muted">First seen</dt><dd style={{ margin: 0 }}>{record.firstSeenAt ? relTime(record.firstSeenAt) : "—"}</dd>
        <dt className="cx-muted">Last seen</dt><dd style={{ margin: 0 }}>{record.lastSeenAt ? relTime(record.lastSeenAt) : "—"}</dd>
        <dt className="cx-muted">Detected</dt><dd style={{ margin: 0 }}>{relTime(record.detectedAt)}</dd>
      </dl>

      <div style={{ fontSize: 12, color: "var(--ofs-muted,#6b6b6b)", margin: "0 0 6px" }}>Indicators</div>
      {record.indicators.length === 0 ? (
        <p className="cx-muted" style={{ marginTop: 0, fontSize: 13 }}>{record.dataClassification === "sensitive" ? "Redacted — sensitive indicators are available only to authorised users." : "No structured indicators on this record."}</p>
      ) : (
        <ul style={{ margin: "0 0 12px", paddingLeft: 18, fontSize: 13, lineHeight: 1.6 }}>
          {record.indicators.map((ind, i) => (
            <li key={i}><span className="cx-mono">{ind.type}</span>: {ind.value}{ind.note ? <span className="cx-hint"> — {ind.note}</span> : null}</li>
          ))}
        </ul>
      )}

      <div className="ofs-note" style={{ padding: "8px 12px", borderRadius: 8, background: "var(--ofs-surface-2,#f3f3f1)", fontSize: 12, marginBottom: 12 }}>
        DarkWatch never stores or displays cleartext credentials. Indicators are minimal, non-sensitive references only.
      </div>

      <button className="ofs-btn ofs-btn--primary" disabled={busy} onClick={() => void openCase()}>{busy ? "Opening…" : "Open investigation case"}</button>
    </Drawer>
  );
}
