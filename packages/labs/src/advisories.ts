/**
 * Lab advisories — the tenant research & advisory library. Curated entries
 * (threat intel, detection content, playbooks, research) keyed on the Engine
 * assessment domains, optionally grounded in the org's own signed evidence.
 */
import { type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { ValidationError, NotFoundError } from "@offensor/platform-core";
import { type Severity } from "@offensor/evidence-schema";
import { AdvisoryId } from "./ids.js";

export type AdvisoryCategory = "threat_intel" | "detection" | "playbook" | "research";
export type AdvisoryStatus = "draft" | "published" | "archived";

const CATEGORIES: AdvisoryCategory[] = ["threat_intel", "detection", "playbook", "research"];
const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];

export interface AdvisoryReference {
  title: string;
  url?: string;
}

export interface Advisory {
  id: string;
  title: string;
  category: AdvisoryCategory;
  severity: Severity;
  domains: string[];
  summary?: string;
  body?: string;
  references: AdvisoryReference[];
  evidenceIds: string[];
  tags: string[];
  status: AdvisoryStatus;
  publishedAt?: string;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

interface Row {
  id: string; title: string; category: AdvisoryCategory; severity: Severity;
  domains: unknown; summary: string | null; body: string | null;
  references: unknown; evidence_ids: unknown; tags: unknown;
  status: AdvisoryStatus; published_at: string | null; created_by: string | null;
  created_at: string; updated_at: string;
}
const COLS = `id, title, category, severity, domains, summary, body, "references",
  evidence_ids, tags, status, published_at, created_by, created_at, updated_at`;

function arr(v: unknown): string[] {
  return Array.isArray(v) ? (v as string[]) : [];
}
function toAdvisory(r: Row): Advisory {
  return {
    id: r.id, title: r.title, category: r.category, severity: r.severity,
    domains: arr(r.domains),
    ...(r.summary ? { summary: r.summary } : {}),
    ...(r.body ? { body: r.body } : {}),
    references: Array.isArray(r.references) ? (r.references as AdvisoryReference[]) : [],
    evidenceIds: arr(r.evidence_ids),
    tags: arr(r.tags),
    status: r.status,
    ...(r.published_at ? { publishedAt: r.published_at } : {}),
    ...(r.created_by ? { createdBy: r.created_by } : {}),
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

type Ctx = TenantContext & { principal?: Principal };

export interface CreateAdvisoryInput {
  title: string;
  category?: AdvisoryCategory;
  severity?: Severity;
  domains?: string[];
  summary?: string;
  body?: string;
  references?: AdvisoryReference[];
  evidenceIds?: string[];
  tags?: string[];
}

export async function createAdvisory(ctx: Ctx, input: CreateAdvisoryInput): Promise<Advisory> {
  if (!input.title || input.title.trim() === "") {
    throw new ValidationError("advisory title is required", { safeMessage: "an advisory title is required" });
  }
  const category = input.category ?? "research";
  if (!CATEGORIES.includes(category)) {
    throw new ValidationError(`unknown advisory category: ${category}`, { safeMessage: "unknown advisory category" });
  }
  const severity = input.severity ?? "info";
  if (!SEVERITIES.includes(severity)) {
    throw new ValidationError(`unknown severity: ${severity}`, { safeMessage: "unknown severity" });
  }
  return withTenant(ctx, async (db) => {
    const id = AdvisoryId.generate();
    const row = await db.one<Row>(
      `INSERT INTO lab_advisories
         (id, org_id, title, category, severity, domains, summary, body, "references", evidence_ids, tags, created_by)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9::jsonb,$10::jsonb,$11::jsonb,$12)
       RETURNING ${COLS}`,
      [
        id, ctx.orgId, input.title.trim(), category, severity,
        JSON.stringify(input.domains ?? []), input.summary ?? null, input.body ?? null,
        JSON.stringify(input.references ?? []), JSON.stringify(input.evidenceIds ?? []),
        JSON.stringify(input.tags ?? []), ctx.principal ? String(ctx.principal.id) : null,
      ],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "labs" },
      action: "labs.advisory.create",
      resourceType: "lab_advisory",
      resourceId: id,
      outcome: "success",
      metadata: { category, severity },
    });
    return toAdvisory(row);
  });
}

export interface UpdateAdvisoryInput {
  title?: string;
  category?: AdvisoryCategory;
  severity?: Severity;
  domains?: string[];
  summary?: string;
  body?: string;
  references?: AdvisoryReference[];
  evidenceIds?: string[];
  tags?: string[];
}

export async function updateAdvisory(ctx: Ctx, id: string, patch: UpdateAdvisoryInput): Promise<Advisory> {
  return withTenant(ctx, async (db) => {
    const existing = await db.maybeOne<Row>(`SELECT ${COLS} FROM lab_advisories WHERE id = $1 FOR UPDATE`, [id]);
    if (!existing) throw new NotFoundError("advisory not found");
    if (patch.category && !CATEGORIES.includes(patch.category)) {
      throw new ValidationError("unknown advisory category", { safeMessage: "unknown advisory category" });
    }
    if (patch.severity && !SEVERITIES.includes(patch.severity)) {
      throw new ValidationError("unknown severity", { safeMessage: "unknown severity" });
    }
    const row = await db.one<Row>(
      `UPDATE lab_advisories SET
         title = $2, category = $3, severity = $4, domains = $5::jsonb,
         summary = $6, body = $7, "references" = $8::jsonb, evidence_ids = $9::jsonb, tags = $10::jsonb,
         updated_at = now()
       WHERE id = $1 RETURNING ${COLS}`,
      [
        id,
        patch.title?.trim() || existing.title,
        patch.category ?? existing.category,
        patch.severity ?? existing.severity,
        JSON.stringify(patch.domains ?? arr(existing.domains)),
        patch.summary !== undefined ? patch.summary : existing.summary,
        patch.body !== undefined ? patch.body : existing.body,
        JSON.stringify(patch.references ?? (Array.isArray(existing.references) ? existing.references : [])),
        JSON.stringify(patch.evidenceIds ?? arr(existing.evidence_ids)),
        JSON.stringify(patch.tags ?? arr(existing.tags)),
      ],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "labs" },
      action: "labs.advisory.update",
      resourceType: "lab_advisory",
      resourceId: id,
      outcome: "success",
      metadata: {},
    });
    return toAdvisory(row);
  });
}

/** Transition the publish lifecycle (draft → published → archived, idempotent). */
export async function setAdvisoryStatus(ctx: Ctx, id: string, status: AdvisoryStatus): Promise<Advisory> {
  if (!(["draft", "published", "archived"] as AdvisoryStatus[]).includes(status)) {
    throw new ValidationError(`unknown advisory status: ${status}`, { safeMessage: "unknown advisory status" });
  }
  return withTenant(ctx, async (db) => {
    const setPublished = status === "published";
    const row = await db.maybeOne<Row>(
      `UPDATE lab_advisories SET
         status = $2,
         published_at = CASE WHEN $3 AND published_at IS NULL THEN now() ELSE published_at END,
         updated_at = now()
       WHERE id = $1 RETURNING ${COLS}`,
      [id, status, setPublished],
    );
    if (!row) throw new NotFoundError("advisory not found");
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "labs" },
      action: "labs.advisory.status",
      resourceType: "lab_advisory",
      resourceId: id,
      outcome: "success",
      metadata: { status },
    });
    return toAdvisory(row);
  });
}

export interface AdvisoryFilter {
  status?: AdvisoryStatus;
  category?: AdvisoryCategory;
  domain?: string;
}

export async function listAdvisories(ctx: TenantContext, filter: AdvisoryFilter = {}): Promise<Advisory[]> {
  return withTenant(ctx, async (db) => {
    const where: string[] = ["org_id = $1"];
    const params: unknown[] = [ctx.orgId];
    if (filter.status) { params.push(filter.status); where.push(`status = $${params.length}`); }
    if (filter.category) { params.push(filter.category); where.push(`category = $${params.length}`); }
    if (filter.domain) { params.push(JSON.stringify([filter.domain])); where.push(`domains @> $${params.length}::jsonb`); }
    const rows = await db.query<Row>(
      `SELECT ${COLS} FROM lab_advisories WHERE ${where.join(" AND ")} ORDER BY created_at DESC`,
      params,
    );
    return rows.map(toAdvisory);
  });
}

export async function getAdvisory(ctx: TenantContext, id: string): Promise<Advisory | null> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<Row>(`SELECT ${COLS} FROM lab_advisories WHERE id = $1`, [id]);
    return row ? toAdvisory(row) : null;
  });
}

export interface LibraryStats {
  total: number;
  byStatus: Record<AdvisoryStatus, number>;
  byCategory: Record<AdvisoryCategory, number>;
}

export async function libraryStats(ctx: TenantContext): Promise<LibraryStats> {
  const all = await listAdvisories(ctx);
  const byStatus: Record<AdvisoryStatus, number> = { draft: 0, published: 0, archived: 0 };
  const byCategory: Record<AdvisoryCategory, number> = { threat_intel: 0, detection: 0, playbook: 0, research: 0 };
  for (const a of all) {
    byStatus[a.status] += 1;
    byCategory[a.category] += 1;
  }
  return { total: all.length, byStatus, byCategory };
}
