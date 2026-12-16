/**
 * Intelligence records — the canonical, provenance-preserving store.
 *
 * Safety invariants enforced here:
 *   * NO cleartext credentials. An indicator whose type names a secret
 *     (password, api_key, private_key, …) is refused at ingest; we never store
 *     a raw stolen secret, only minimal non-sensitive indicators.
 *   * Provenance preserved: provider, source reference, timestamps, severity,
 *     confidence and verification are all retained; severity and confidence are
 *     distinct fields and are never conflated.
 *   * Dedup: one record per (provider, source reference) per tenant; a repeat
 *     collection refreshes last-seen rather than duplicating.
 */
import { type Principal, type TenantContext, ValidationError, NotFoundError } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { IntelId } from "./ids.js";
import {
  type IntelRecord, type IntelCategory, type RecordType, type Severity, type Confidence,
  type Verification, type DataClassification, type Indicator,
  INTEL_CATEGORIES, RECORD_TYPES, SEVERITIES, CONFIDENCES, VERIFICATIONS, DATA_CLASSIFICATIONS,
  FORBIDDEN_INDICATOR_TYPES,
} from "./types.js";

type Ctx = TenantContext & { principal?: Principal };

interface Row {
  id: string; monitor_id: string | null; category: IntelCategory; record_type: RecordType;
  title: string; summary: string | null; provider_key: string; source_ref: string | null;
  severity: Severity; confidence: Confidence; verification: Verification;
  asset_ref: string | null; data_classification: DataClassification;
  indicators: unknown; metadata: unknown; simulated: boolean;
  first_seen_at: string | null; last_seen_at: string | null; detected_at: string; created_at: string;
}
const COLS = `id, monitor_id, category, record_type, title, summary, provider_key, source_ref,
  severity, confidence, verification, asset_ref, data_classification, indicators, metadata,
  simulated, first_seen_at, last_seen_at, detected_at, created_at`;

function indicatorsOf(v: unknown): Indicator[] {
  return Array.isArray(v) ? (v as Indicator[]) : [];
}
function toIntel(r: Row): IntelRecord {
  return {
    id: r.id,
    ...(r.monitor_id ? { monitorId: r.monitor_id } : {}),
    category: r.category, recordType: r.record_type, title: r.title,
    ...(r.summary ? { summary: r.summary } : {}),
    providerKey: r.provider_key,
    ...(r.source_ref ? { sourceRef: r.source_ref } : {}),
    severity: r.severity, confidence: r.confidence, verification: r.verification,
    ...(r.asset_ref ? { assetRef: r.asset_ref } : {}),
    dataClassification: r.data_classification,
    indicators: indicatorsOf(r.indicators),
    metadata: (r.metadata && typeof r.metadata === "object" ? r.metadata : {}) as Record<string, unknown>,
    simulated: r.simulated,
    ...(r.first_seen_at ? { firstSeenAt: r.first_seen_at } : {}),
    ...(r.last_seen_at ? { lastSeenAt: r.last_seen_at } : {}),
    detectedAt: r.detected_at, createdAt: r.created_at,
  };
}

/**
 * Reject any indicator that would carry a secret, and drop blank entries.
 * Returns a safe indicator list or throws if a forbidden type is present.
 */
export function sanitiseIndicators(indicators: Indicator[] | undefined): Indicator[] {
  if (!indicators) return [];
  const out: Indicator[] = [];
  for (const ind of indicators) {
    if (!ind || typeof ind.type !== "string" || typeof ind.value !== "string") continue;
    if (FORBIDDEN_INDICATOR_TYPES.has(ind.type.toLowerCase())) {
      throw new ValidationError(
        `refusing to store a '${ind.type}' indicator — DarkWatch never stores cleartext credentials`,
        { safeMessage: "cleartext credentials are never stored" },
      );
    }
    const value = ind.value.trim();
    if (value === "") continue;
    out.push({ type: ind.type, value, ...(ind.note ? { note: ind.note } : {}) } as Indicator);
  }
  return out;
}

export interface IngestIntelInput {
  monitorId?: string | null;
  category: IntelCategory;
  recordType?: RecordType;
  title: string;
  summary?: string;
  providerKey: string;
  sourceRef: string;
  severity?: Severity;
  confidence?: Confidence;
  verification?: Verification;
  assetRef?: string;
  dataClassification?: DataClassification;
  indicators?: Indicator[];
  metadata?: Record<string, unknown>;
  simulated?: boolean;
  firstSeenAt?: string;
  lastSeenAt?: string;
}

export async function ingestIntel(ctx: Ctx, input: IngestIntelInput): Promise<IntelRecord> {
  if (!INTEL_CATEGORIES.includes(input.category)) {
    throw new ValidationError(`unknown category: ${input.category}`, { safeMessage: "unknown category" });
  }
  if (!input.title || input.title.trim() === "") {
    throw new ValidationError("title is required", { safeMessage: "a title is required" });
  }
  if (!input.sourceRef || input.sourceRef.trim() === "") {
    throw new ValidationError("a provider source reference is required", { safeMessage: "a source reference is required" });
  }
  const recordType = input.recordType ?? "provider_claim";
  const severity = input.severity ?? "info";
  const confidence = input.confidence ?? "unverified";
  const verification = input.verification ?? "provider_reported";
  const classification = input.dataClassification ?? "restricted";
  for (const [name, val, set] of [
    ["record type", recordType, RECORD_TYPES], ["severity", severity, SEVERITIES],
    ["confidence", confidence, CONFIDENCES], ["verification", verification, VERIFICATIONS],
    ["data classification", classification, DATA_CLASSIFICATIONS],
  ] as const) {
    if (!(set as readonly string[]).includes(val)) {
      throw new ValidationError(`invalid ${name}: ${val}`, { safeMessage: `invalid ${name}` });
    }
  }
  const indicators = sanitiseIndicators(input.indicators);

  return withTenant(ctx, async (db) => {
    const id = IntelId.generate();
    const row = await db.one<Row>(
      `INSERT INTO darkwatch_intel
         (id, org_id, monitor_id, category, record_type, title, summary, provider_key, source_ref,
          severity, confidence, verification, asset_ref, data_classification, indicators, metadata,
          simulated, first_seen_at, last_seen_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16::jsonb,$17,$18,$19)
       ON CONFLICT (org_id, provider_key, source_ref) DO UPDATE SET
         last_seen_at = EXCLUDED.last_seen_at,
         severity = EXCLUDED.severity,
         confidence = EXCLUDED.confidence,
         verification = EXCLUDED.verification,
         summary = EXCLUDED.summary,
         detected_at = now()
       RETURNING ${COLS}`,
      [
        id, ctx.orgId, input.monitorId ?? null, input.category, recordType, input.title.trim(),
        input.summary ?? null, input.providerKey, input.sourceRef.trim(), severity, confidence, verification,
        input.assetRef ?? null, classification, JSON.stringify(indicators), JSON.stringify(input.metadata ?? {}),
        input.simulated ?? false, input.firstSeenAt ?? null, input.lastSeenAt ?? null,
      ],
    );
    return toIntel(row);
  });
}

export interface IntelFilter {
  category?: IntelCategory;
  severity?: Severity;
  verification?: Verification;
  monitorId?: string;
  limit?: number;
  offset?: number;
}

export interface IntelPage {
  items: IntelRecord[];
  total: number;
  limit: number;
  offset: number;
}

export async function listIntel(ctx: TenantContext, filter: IntelFilter = {}): Promise<IntelPage> {
  const limit = Math.min(Math.max(filter.limit ?? 100, 1), 500);
  const offset = Math.max(filter.offset ?? 0, 0);
  const where: string[] = [];
  const params: unknown[] = [];
  const add = (clause: string, val: unknown) => { params.push(val); where.push(clause.replace("?", `$${params.length}`)); };
  if (filter.category) add("category = ?", filter.category);
  if (filter.severity) add("severity = ?", filter.severity);
  if (filter.verification) add("verification = ?", filter.verification);
  if (filter.monitorId) add("monitor_id = ?", filter.monitorId);
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

  return withTenant(ctx, async (db) => {
    const countRow = await db.one<{ n: string }>(`SELECT count(*)::text AS n FROM darkwatch_intel ${whereSql}`, params);
    const rows = await db.query<Row>(
      `SELECT ${COLS} FROM darkwatch_intel ${whereSql} ORDER BY detected_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { items: rows.map(toIntel), total: Number(countRow.n), limit, offset };
  });
}

export async function getIntel(ctx: TenantContext, id: string): Promise<IntelRecord> {
  const row = await withTenant(ctx, async (db) =>
    db.maybeOne<Row>(`SELECT ${COLS} FROM darkwatch_intel WHERE id = $1`, [id]),
  );
  if (!row) throw new NotFoundError("intelligence record not found");
  return toIntel(row);
}

/**
 * A redacted projection for lower-privileged roles: sensitive-classified
 * records keep their headline but drop indicators and summary detail. Callers
 * with the sensitive-read permission pass `includeSensitive: true`.
 */
export function redactForRole(record: IntelRecord, includeSensitive: boolean): IntelRecord {
  if (includeSensitive || record.dataClassification !== "sensitive") return record;
  return {
    ...record,
    summary: "Restricted — sensitive details are available to authorised users only.",
    indicators: [],
  };
}
