import { useMemo, useState } from "react";
import { api, type DataCategoryView } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Tile, Badge, Loading, ErrorNote } from "../../components/ui.js";

const CLASS_BADGE: Record<string, string> = {
  public: "neutral", internal: "neutral", confidential: "running", restricted: "failed",
};

/**
 * The authoritative data map. This is not a hand-maintained spreadsheet: the
 * backend registry that drives it is cross-checked against the live database
 * schema by a test, so every tenant table a tenant actually owns is accounted
 * for here, with its classification, whether it holds personal data, and
 * whether it is immutable.
 */
export function Inventory() {
  const inv = useAsync(() => api.governanceInventory(), []);
  const [product, setProduct] = useState<string>("all");

  const categories = inv.data?.categories ?? [];
  const products = useMemo(
    () => ["all", ...Array.from(new Set(categories.map((c) => c.product))).sort()],
    [categories],
  );
  const shown = product === "all" ? categories : categories.filter((c) => c.product === product);
  const s = inv.data?.summary;

  return (
    <>
      <PageHead
        eyebrow="Governance · Data inventory"
        title="Data inventory"
        sub="Every category of tenant data Offensor holds on your behalf, with its classification, whether it contains personal data, and whether it is immutable. This map is reconciled against the live database schema automatically — it cannot drift out of step with what is actually stored."
      />

      {inv.loading ? <Loading /> : inv.error ? <ErrorNote message={inv.error} /> : (
        <>
          <div className="cx-grid cx-grid--4" style={{ marginBottom: "var(--ofs-sp-5)" }}>
            <Tile label="Data categories" value={s?.tenantTables ?? 0} meta="tenant-scoped tables" />
            <Tile label="Hold personal data" value={s?.piiCategories ?? 0} meta="categories flagged PII" />
            <Tile label="Immutable" value={s?.appendOnlyCategories ?? 0} meta="append-only / tamper-evident" />
            <Tile label="Retention-eligible" value={s?.retentionEligible ?? 0} meta="can be aged out by policy" />
          </div>

          <Card
            title="Categories"
            pad0
            actions={
              <select className="ofs-select" value={product} onChange={(e) => setProduct(e.target.value)}>
                {products.map((p) => <option key={p} value={p}>{p === "all" ? "All products" : p}</option>)}
              </select>
            }
          >
            <table className="cx-table">
              <thead>
                <tr><th>Category</th><th>Product</th><th>Classification</th><th>Personal data</th><th>Immutable</th><th>Retention</th></tr>
              </thead>
              <tbody>
                {shown.map((c) => <Row key={c.table} c={c} />)}
              </tbody>
            </table>
          </Card>

          <p className="cx-hint" style={{ padding: "10px 2px", margin: 0, maxWidth: "88ch" }}>
            Immutable categories are protected by a database-level trigger that blocks updates and deletes for every
            role under normal operation — they can only be removed by a deliberate, privileged tenant erasure.
            Classification follows a four-level scale (public, internal, confidential, restricted).
          </p>
        </>
      )}
    </>
  );
}

function Row({ c }: { c: DataCategoryView }) {
  return (
    <tr>
      <td>
        {c.label}
        <div className="cx-hint" style={{ maxWidth: "48ch" }}>{c.description}</div>
      </td>
      <td className="cx-muted" style={{ fontSize: 12 }}>{c.product}</td>
      <td><Badge kind={CLASS_BADGE[c.classification] ?? "neutral"}>{c.classification}</Badge></td>
      <td>{c.pii ? <Badge kind="running">PII</Badge> : <span className="cx-muted">—</span>}</td>
      <td>{c.appendOnly ? <Badge kind="neutral">append-only</Badge> : <span className="cx-muted">—</span>}</td>
      <td>{c.retentionEligible ? <span style={{ color: "var(--ofs-success)" }}>eligible</span> : <span className="cx-muted">—</span>}</td>
    </tr>
  );
}
