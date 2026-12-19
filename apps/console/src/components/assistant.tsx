/**
 * OFFENSOR Intelligence assistant.
 *
 * A context-aware, slide-in panel. It is DELIBERATELY grounded: it surfaces the
 * organisation's real, cited threat-intelligence briefs and the live posture —
 * it never fabricates an answer or pretends to be a free-form chatbot. Where
 * model-assisted narrative is not configured, it says so plainly and links to
 * the real tools that do the work.
 */
import { api } from "../api.js";
import { useAsync } from "../hooks.js";
import { navigate } from "../router.js";
import { relTime } from "../format.js";
import { Loading } from "./ui.js";

const PRODUCT_HINT: Record<string, string> = {
  command: "your organisation-wide posture and the risks that need a decision",
  exposure: "your external attack surface and prioritised exposures",
  darkwatch: "external threat intelligence and monitored exposure",
  intel: "grounded, cited threat-intelligence briefs",
  compliance: "framework coverage and control gaps",
  forecast: "your projected risk trajectory",
  proof: "signed, verifiable evidence and your Offensor Score",
};

function productFromHash(): string {
  const p = (window.location.hash || "#/").replace(/^#/, "") || "/";
  if (p === "/" || p === "") return "command";
  return p.split("/").filter(Boolean)[0] ?? "command";
}

export function AiAssistant({ onClose }: { onClose: () => void }) {
  const product = productFromHash();
  const intel = useAsync(() => api.intelOverview().catch(() => null), []);
  const posture = useAsync(() => api.commandOverview().catch(() => null), []);

  const ov = intel.data?.overview;
  const p = posture.data?.posture;
  const briefs = ov?.recentBriefs ?? [];

  return (
    <div className="cx-ai-scrim" role="presentation" onClick={onClose}>
      <aside className="cx-ai" role="dialog" aria-modal="true" aria-label="OFFENSOR Intelligence assistant" onClick={(e) => e.stopPropagation()}>
        <div className="cx-ai__head">
          <span className="cx-ai__orb" aria-hidden />
          <div style={{ flex: 1 }}>
            <div className="cx-ai__title">OFFENSOR Intelligence</div>
            <div className="cx-hint" style={{ fontSize: 12 }}>Grounded · cited · no fabrication</div>
          </div>
          <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={onClose}>Close</button>
        </div>

        <p className="cx-hint" style={{ marginTop: 10 }}>
          I work only from your real data. Right now I can help you understand {PRODUCT_HINT[product] ?? "your security posture"}.
        </p>

        {/* Live posture snapshot — real aggregate */}
        {posture.loading ? <Loading label="Reading your posture" /> : p ? (
          <div className="cx-ai__card">
            <div className="cx-stat__k">Current posture</div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginTop: 4 }}>
              <div style={{ fontSize: 26, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                {p.overall.score ?? "—"}{p.overall.score !== null ? <span className="cx-hint" style={{ fontSize: 13 }}> /1000</span> : null}
              </div>
              {p.overall.grade ? <span className="cx-badge cx-badge--neutral">{p.overall.grade}</span> : null}
            </div>
            <p className="cx-hint" style={{ margin: "8px 0 0" }}>
              {p.exposure.openFindings > 0
                ? `You have ${p.exposure.openFindings} open finding(s) with real severity. The highest-priority ones are ranked in the Command Centre.`
                : "No open findings with record-level severity right now."}
            </p>
            <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" style={{ marginTop: 10 }} onClick={() => { navigate("#/command/risk"); onClose(); }}>Show prioritised risks</button>
          </div>
        ) : null}

        {/* Grounded intelligence briefs — real, cited */}
        <div className="cx-sec" style={{ marginTop: 20 }}>
          <span className="cx-sec__kicker">Intelligence briefs</span>
          <span className="cx-sec__line" />
        </div>
        {intel.loading ? <Loading label="Loading briefs" /> : briefs.length > 0 ? (
          <>
            {briefs.slice(0, 4).map((b) => (
              <div key={b.id} className="cx-ai__card" style={{ cursor: "pointer" }} onClick={() => { navigate(`#/intel`); onClose(); }}>
                <div style={{ fontWeight: 600 }}>{b.title}</div>
                <div className="cx-ai__cite">
                  {b.kind.replace(/_/g, " ")} · {b.sourceCount} source{b.sourceCount === 1 ? "" : "s"} · {relTime(b.createdAt)}
                  {b.simulatedOnly ? " · demonstration data" : ""}
                </div>
              </div>
            ))}
            <button className="ofs-btn ofs-btn--primary ofs-btn--sm" style={{ marginTop: 12, width: "100%" }} onClick={() => { navigate("#/intel"); onClose(); }}>Open Threat Intelligence</button>
          </>
        ) : (
          <div className="cx-ai__card">
            <p className="cx-hint" style={{ margin: 0 }}>
              No intelligence briefs generated yet. Briefs summarise your real findings with cited sources — nothing is invented.
            </p>
            <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" style={{ marginTop: 10 }} onClick={() => { navigate("#/intel"); onClose(); }}>Generate your first brief</button>
          </div>
        )}

        {ov && !ov.modelAssistAvailable ? (
          <p className="cx-hint" style={{ marginTop: 16, fontSize: 12 }}>
            Narrative is produced by the deterministic, source-grounded engine. Optional model-assisted narration is not configured for this organisation, so no un-cited free-form answers are generated.
          </p>
        ) : null}
      </aside>
    </div>
  );
}
