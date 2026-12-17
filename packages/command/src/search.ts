/**
 * Cross-product search — one query across the products that hold named,
 * user-facing records: Proof evidence, DarkWatch intelligence, Labs advisories
 * and Elite engagements. Read-only, RLS-scoped, case-insensitive. Each hit deep
 * links into the owning product. Results never cross a tenant boundary (every
 * query runs inside withTenant).
 */

import { type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import type { SearchHit, SearchResult, Severity } from "./types.js";

export async function crossProductSearch(
  ctx: TenantContext,
  query: string,
  limitPerProduct = 10,
): Promise<SearchResult> {
  const q = query.trim();
  if (q.length === 0) {
    return { query: q, hits: [], total: 0, byProduct: {} };
  }
  const like = `%${q}%`;

  const hits = await withTenant(ctx, async (db) => {
    const out: SearchHit[] = [];

    const evidence = await db.query<{ id: string; finding_text: string; severity: Severity; status: string }>(
      `SELECT id, finding_text, severity, status FROM evidence_records
         WHERE org_id=$1 AND is_current=true AND finding_text ILIKE $2
         ORDER BY created_at DESC LIMIT $3`,
      [ctx.orgId, like, limitPerProduct],
    );
    for (const r of evidence) out.push({
      product: "proof", type: "Evidence", id: r.id, title: r.finding_text,
      subtitle: `${r.status}`, severity: r.severity, to: `#/proof/evidence/${r.id}`,
    });

    const intel = await db.query<{ id: string; title: string; severity: Severity; category: string; simulated: boolean }>(
      `SELECT id, title, severity, category, simulated FROM darkwatch_intel
         WHERE org_id=$1 AND (title ILIKE $2 OR summary ILIKE $2)
         ORDER BY detected_at DESC LIMIT $3`,
      [ctx.orgId, like, limitPerProduct],
    );
    for (const r of intel) out.push({
      product: "darkwatch", type: r.simulated ? "Exposure (demo)" : "Exposure", id: r.id, title: r.title,
      subtitle: r.category.replace(/_/g, " "), severity: r.severity, to: `#/darkwatch/intel`,
    });

    const advisories = await db.query<{ id: string; title: string; severity: Severity; status: string }>(
      `SELECT id, title, severity, status FROM lab_advisories
         WHERE org_id=$1 AND (title ILIKE $2 OR coalesce(summary,'') ILIKE $2)
         ORDER BY created_at DESC LIMIT $3`,
      [ctx.orgId, like, limitPerProduct],
    );
    for (const r of advisories) out.push({
      product: "labs", type: "Advisory", id: r.id, title: r.title,
      subtitle: r.status, severity: r.severity, to: `#/labs/advisories/${r.id}`,
    });

    const engagements = await db.query<{ id: string; name: string; status: string }>(
      `SELECT id, name, status FROM engagements
         WHERE org_id=$1 AND name ILIKE $2
         ORDER BY created_at DESC LIMIT $3`,
      [ctx.orgId, like, limitPerProduct],
    );
    for (const r of engagements) out.push({
      product: "elite", type: "Engagement", id: r.id, title: r.name,
      subtitle: r.status, to: `#/elite/engagements/${r.id}`,
    });

    return out;
  });

  const byProduct: Record<string, number> = {};
  for (const h of hits) byProduct[h.product] = (byProduct[h.product] ?? 0) + 1;

  return { query: q, hits, total: hits.length, byProduct };
}
