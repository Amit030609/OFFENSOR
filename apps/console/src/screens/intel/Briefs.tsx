import { useState } from "react";
import { api, type Brief, type BriefSummary, type Claim, type IntelOverview } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Tile, Badge, SeverityPill, Loading, ErrorNote, Empty, Drawer, useToast } from "../../components/ui.js";
import { relTime, titleCase } from "../../format.js";

const CLAIM_LABEL: Record<Claim["type"], string> = {
  source_fact: "Source fact", correlated_indicator: "Correlated indicator",
  inference: "Inference", hypothesis: "Hypothesis",
};
const CLAIM_BADGE: Record<Claim["type"], string> = {
  source_fact: "ok", correlated_indicator: "running", inference: "neutral", hypothesis: "draft",
};
const CONF_BADGE: Record<string, string> = {
  high: "ok", medium: "running", low: "neutral", unverified: "draft",
};

/**
 * AI threat-intelligence briefs. The shipped engine is DETERMINISTIC: it reads
 * the exposure and findings Offensor already holds and produces typed, cited
 * claims — source facts, correlations, inferences and explicit hypotheses —
 * without inventing facts, sources, attribution or certainty. A brief is only
 * ever "model-assisted" in that a configured provider may rephrase its
 * narrative; the findings themselves are produced here, from real records.
 */
export function Briefs() {
  const overview = useAsync(() => api.intelOverview(), []);
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const generate = async (kind: Brief["kind"]) => {
    setBusy(kind);
    try {
      const { brief } = await api.generateBrief(kind);
      toast.push("ok", `Brief generated from ${brief.sourceCount} source${brief.sourceCount === 1 ? "" : "s"}`);
      overview.reload();
      setOpenId(brief.id);
    } catch (e) {
      toast.push("error", e instanceof Error ? e.message : "failed");
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHead
        eyebrow="Intel · Briefs"
        title="AI threat intelligence"
        sub="Typed, cited analysis of the exposure and findings Offensor already holds — source facts, cross-source correlations, MITRE ATT&CK inferences and explicit hypotheses. The engine is deterministic and never fabricates; a model provider, if configured, may only rephrase a narrative."
        actions={
          <div className="cx-row" style={{ gap: 8 }}>
            <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy !== null}
              onClick={() => void generate("correlation_brief")}>
              {busy === "correlation_brief" ? "Generating…" : "Correlation brief"}
            </button>
            <button className="ofs-btn ofs-btn--primary ofs-btn--sm" disabled={busy !== null}
              onClick={() => void generate("exposure_brief")}>
              {busy === "exposure_brief" ? "Generating…" : "Generate brief"}
            </button>
          </div>
        }
      />

      {overview.loading ? <Loading /> : overview.error ? <ErrorNote message={overview.error} /> : overview.data ? (
        <OverviewBody data={overview.data.overview} onOpen={setOpenId} />
      ) : null}

      {openId ? <BriefDrawer id={openId} onClose={() => setOpenId(null)} /> : null}
    </>
  );
}

function OverviewBody({ data, onOpen }: { data: IntelOverview; onOpen: (id: string) => void }) {
  return (
    <>
      <div className="cx-grid cx-grid--3" style={{ marginBottom: "var(--ofs-sp-5)" }}>
        <Tile label="Analysis engine" value="Deterministic" meta="no fabricated facts or sources" />
        <Tile label="Model assist" value={data.modelAssistAvailable ? "Configured" : "Off"} meta={data.modelAssistAvailable ? "may rephrase narratives only" : "findings rest on cited records"} />
        <Tile label="Recent briefs" value={data.recentBriefs.length} meta="most recent first" />
      </div>

      <Card title="Recent briefs" pad0>
        {data.recentBriefs.length === 0 ? (
          <Empty title="No briefs yet" hint="Generate a brief to analyse your current exposure and findings. With no sources connected, the brief will say so plainly rather than invent anything." />
        ) : (
          <table className="cx-table">
            <thead><tr><th>Brief</th><th>Kind</th><th>Mode</th><th>Sources</th><th>Generated</th></tr></thead>
            <tbody>
              {data.recentBriefs.map((b: BriefSummary) => (
                <tr key={b.id} style={{ cursor: "pointer" }} onClick={() => onOpen(b.id)}>
                  <td>{b.title}{b.simulatedOnly ? <Badge kind="draft">demo</Badge> : null}</td>
                  <td className="cx-muted">{titleCase(b.kind.replace(/_/g, " "))}</td>
                  <td><Badge kind={b.modelMode === "model_assisted" ? "running" : "neutral"}>{titleCase(b.modelMode.replace(/_/g, " "))}</Badge></td>
                  <td className="cx-muted">{b.sourceCount}</td>
                  <td className="cx-muted" style={{ fontSize: 12 }}>{relTime(b.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <p className="cx-hint" style={{ padding: "10px 2px", margin: 0, maxWidth: "80ch" }}>
        {data.note}
      </p>
    </>
  );
}

function BriefDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const brief = useAsync(() => api.intelBrief(id), [id]);
  return (
    <Drawer title="Threat-intelligence brief" onClose={onClose}>
      <div style={{ padding: "var(--ofs-sp-4) var(--ofs-sp-5)" }}>
        {brief.loading ? <Loading /> : brief.error ? <ErrorNote message={brief.error} /> : brief.data ? (
          <BriefBody b={brief.data.brief} />
        ) : null}
      </div>
    </Drawer>
  );
}

function BriefBody({ b }: { b: Brief }) {
  const byType = (t: Claim["type"]) => b.claims.filter((c) => c.type === t);
  return (
    <>
      <div className="cx-row" style={{ gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <Badge kind={b.modelMode === "model_assisted" ? "running" : "neutral"}>{titleCase(b.modelMode.replace(/_/g, " "))}</Badge>
        <Badge kind="neutral">{b.sourceCount} source{b.sourceCount === 1 ? "" : "s"}</Badge>
        {b.simulatedOnly ? <Badge kind="draft">demonstration data</Badge> : null}
      </div>

      <p style={{ marginTop: 0, lineHeight: 1.5 }}>{b.narrative}</p>

      {b.correlations.length ? (
        <section style={{ marginTop: 18 }}>
          <h4 style={{ margin: "0 0 8px" }}>Correlations</h4>
          {b.correlations.map((c, i) => (
            <div key={i} style={{ padding: "8px 0", borderTop: "1px solid var(--ofs-border)" }}>
              <div className="cx-row" style={{ gap: 8, alignItems: "center" }}>
                <SeverityPill severity={c.severity} />
                <strong>{c.kind}: {c.key}</strong>
              </div>
              <div className="cx-hint">{c.summary} · {c.sources.length} record{c.sources.length === 1 ? "" : "s"} cited</div>
            </div>
          ))}
        </section>
      ) : null}

      {(["source_fact", "correlated_indicator", "inference", "hypothesis"] as Claim["type"][]).map((t) => {
        const claims = byType(t);
        if (!claims.length) return null;
        return (
          <section key={t} style={{ marginTop: 18 }}>
            <h4 style={{ margin: "0 0 8px" }}>
              {CLAIM_LABEL[t]} <span className="cx-hint">({claims.length})</span>
            </h4>
            {claims.map((c) => <ClaimRow key={c.id} c={c} />)}
          </section>
        );
      })}

      {b.attckCoverage.length ? (
        <section style={{ marginTop: 18 }}>
          <h4 style={{ margin: "0 0 8px" }}>MITRE ATT&CK coverage</h4>
          <table className="cx-table">
            <thead><tr><th>Technique</th><th>Tactic</th><th>Signals</th><th>Confidence</th></tr></thead>
            <tbody>
              {b.attckCoverage.map((a) => (
                <tr key={a.techniqueId}>
                  <td><strong>{a.techniqueId}</strong> {a.name}</td>
                  <td className="cx-muted">{a.tactic}</td>
                  <td className="cx-muted">{a.claimCount}</td>
                  <td><Badge kind={CONF_BADGE[a.confidence] ?? "neutral"}>{titleCase(a.confidence)}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      <p className="cx-hint" style={{ marginTop: 18, paddingTop: 12, borderTop: "1px solid var(--ofs-border)", lineHeight: 1.5 }}>
        {b.disclaimer}
      </p>
      <p className="cx-hint" style={{ marginTop: 8, lineHeight: 1.5 }}>{b.modelProviderNote}</p>
    </>
  );
}

function ClaimRow({ c }: { c: Claim }) {
  return (
    <div style={{ padding: "8px 0", borderTop: "1px solid var(--ofs-border)" }}>
      <div className="cx-row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <Badge kind={CLAIM_BADGE[c.type]}>{CLAIM_LABEL[c.type]}</Badge>
        <Badge kind={CONF_BADGE[c.confidence] ?? "neutral"}>{titleCase(c.confidence)}</Badge>
      </div>
      <div style={{ margin: "4px 0", lineHeight: 1.45 }}>{c.statement}</div>
      <div className="cx-hint">
        Cites: {c.citations.map((s) => `${s.label}${s.simulated ? " (demo)" : ""}`).join(" · ")}
      </div>
      {c.attck.length ? (
        <div className="cx-hint" style={{ marginTop: 2 }}>
          ATT&CK: {c.attck.map((m) => `${m.techniqueId} ${m.name}`).join(" · ")}
        </div>
      ) : null}
    </div>
  );
}
