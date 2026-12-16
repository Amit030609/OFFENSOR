/**
 * Assurance documents — immutable, point-in-time assurance summaries a customer
 * can share. Each snapshots the organisation's current, evidence-backed posture:
 * the Offensor Score, evidence totals, framework coverage and active testing
 * authorisations. Honest by construction — it records only what Offensor can
 * substantiate from signed evidence, and never asserts certification.
 */
import { type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { NotFoundError } from "@offensor/platform-core";
import { proofScore, controlMapping } from "@offensor/proof";
import { AssuranceDocId } from "./ids.js";
import { listAuthorizations } from "./authorizations.js";

export interface AssuranceContent {
  score: number;
  modelVersion: string;
  evidence: { total: number; openProven: number; verifiedFixed: number; coverage: number };
  frameworks: { id: string; name: string; totalControls: number; coveredControls: number }[];
  authorizations: { active: number; total: number };
  disclaimer: string;
}

export interface AssuranceDocument {
  id: string;
  title: string;
  kind: string;
  content: AssuranceContent;
  createdBy?: string;
  createdAt: string;
}

interface Row {
  id: string; title: string; kind: string; content: AssuranceContent;
  created_by: string | null; created_at: string;
}
const COLS = `id, title, kind, content, created_by, created_at`;
function toDoc(r: Row): AssuranceDocument {
  return {
    id: r.id, title: r.title, kind: r.kind, content: r.content,
    ...(r.created_by ? { createdBy: r.created_by } : {}),
    createdAt: r.created_at,
  };
}

type Ctx = TenantContext & { principal?: Principal };

const DISCLAIMER =
  "This assurance summary reflects the organisation's current posture as evidenced by signed records in Offensor. " +
  "It is not a certification, audit opinion or statement of regulatory compliance.";

export async function generateAssuranceDoc(ctx: Ctx, title?: string): Promise<AssuranceDocument> {
  const [score, mapping, auth] = await Promise.all([
    proofScore(ctx),
    controlMapping(ctx),
    listAuthorizations(ctx),
  ]);

  const content: AssuranceContent = {
    score: score.score,
    modelVersion: score.modelVersion,
    evidence: {
      total: score.findings,
      openProven: score.openProven,
      verifiedFixed: score.verifiedFixed,
      coverage: score.evidenceCoverage,
    },
    frameworks: mapping.frameworks.map((f) => ({
      id: f.framework.id,
      name: f.framework.name,
      totalControls: f.totalControls,
      coveredControls: f.coveredControls,
    })),
    authorizations: { active: auth.totals.active, total: auth.authorizations.length },
    disclaimer: DISCLAIMER,
  };

  return withTenant(ctx, async (db) => {
    const id = AssuranceDocId.generate();
    const row = await db.one<Row>(
      `INSERT INTO assurance_documents (id, org_id, title, kind, content, created_by)
       VALUES ($1,$2,$3,'assurance_summary',$4::jsonb,$5)
       RETURNING ${COLS}`,
      [id, ctx.orgId, title?.trim() || "Assurance summary", JSON.stringify(content), ctx.principal ? String(ctx.principal.id) : null],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "trust" },
      action: "trust.assurance.generate",
      resourceType: "assurance_document",
      resourceId: id,
      outcome: "success",
      metadata: { score: score.score },
    });
    return toDoc(row);
  });
}

export async function listAssuranceDocs(ctx: TenantContext): Promise<AssuranceDocument[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<Row>(
      `SELECT ${COLS} FROM assurance_documents WHERE org_id = $1 ORDER BY created_at DESC`,
      [ctx.orgId],
    );
    return rows.map(toDoc);
  });
}

export async function getAssuranceDoc(ctx: TenantContext, id: string): Promise<AssuranceDocument | null> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<Row>(`SELECT ${COLS} FROM assurance_documents WHERE id = $1`, [id]);
    return row ? toDoc(row) : null;
  });
}
