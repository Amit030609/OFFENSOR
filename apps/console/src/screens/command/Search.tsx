import { useState } from "react";
import { api } from "../../api.js";
import { PageHead, Card, Badge, Loading, ErrorNote, Empty } from "../../components/ui.js";
import { titleCase } from "../../format.js";
import { navigate } from "../../router.js";
import type { SearchResult } from "../../api.js";

const SEV_BADGE: Record<string, string> = { critical: "failed", high: "declining", medium: "running", low: "neutral", info: "neutral" };

/**
 * Cross-product search. One query runs, RLS-scoped, across Proof evidence,
 * DarkWatch intelligence, Labs advisories and Elite engagements, returning deep
 * links to the owning records. It searches only this organisation's data.
 */
export function Search() {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(e?: React.FormEvent) {
    e?.preventDefault();
    const q = query.trim();
    if (!q) { setResult(null); return; }
    setLoading(true); setError(null);
    try {
      const r = await api.commandSearch(q);
      setResult(r.result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "search failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <PageHead
        eyebrow="Command Centre"
        title="Cross-product search"
        sub="Search every product at once — evidence, exposure intelligence, advisories and engagements — scoped strictly to your organisation."
      />

      <Card>
        <form onSubmit={run} style={{ display: "flex", gap: 10 }}>
          <input
            className="ofs-input"
            style={{ flex: 1 }}
            placeholder="Search findings, intel, advisories, engagements…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search query"
          />
          <button className="ofs-btn ofs-btn--primary" type="submit">Search</button>
        </form>
      </Card>

      {loading ? <Loading /> : error ? <ErrorNote message={error} /> : result ? (
        result.total === 0 ? (
          <Empty title="No matches" hint={`Nothing found for "${result.query}".`} />
        ) : (
          <>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", margin: "0 0 12px" }}>
              <span className="cx-hint">{result.total} results</span>
              {Object.entries(result.byProduct).map(([prod, n]) => <span key={prod} className="cx-hint">{titleCase(prod)}: <strong>{n}</strong></span>)}
            </div>
            <Card pad0>
              <table className="cx-table">
                <thead><tr><th>Result</th><th>Product</th><th>Type</th><th>Severity</th></tr></thead>
                <tbody>
                  {result.hits.map((h) => (
                    <tr key={`${h.product}:${h.id}`} style={{ cursor: "pointer" }} onClick={() => navigate(h.to)}>
                      <td>{h.title}{h.subtitle ? <div className="cx-hint">{h.subtitle}</div> : null}</td>
                      <td className="cx-muted">{titleCase(h.product)}</td>
                      <td className="cx-muted">{titleCase(h.type.replace(/_/g, " "))}</td>
                      <td>{h.severity ? <Badge kind={SEV_BADGE[h.severity] ?? "neutral"}>{titleCase(h.severity)}</Badge> : <span className="cx-muted">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </>
        )
      ) : <p className="cx-hint">Enter a query to search across every product.</p>}
    </>
  );
}
