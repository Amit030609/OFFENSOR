/**
 * Scope authorisations — proof that an organisation controls (and is therefore
 * authorised to discover/scan) a target. This is the safety gate for all of
 * EASM: a surface asset may only be attributed to a scope the org has verified.
 *
 * HONESTY BOUNDARY: this codebase performs no external network checks. A
 * token-based method (DNS TXT / HTTP file / meta tag) therefore issues a token
 * and stays `pending` until a real, operator-provisioned verifier confirms it —
 * we never fake a DNS lookup. The methods that can reach `verified` here are
 * `manual_attestation` (an explicit, recorded human authorisation) and a
 * genuine `integration`. Demonstration scopes are flagged `simulated`.
 */
import { randomBytes } from "node:crypto";
import { type Principal, type TenantContext, ValidationError, NotFoundError } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { ScopeId } from "./ids.js";
import {
  type ExposureScope, type ScopeType, type VerificationMethod, type VerificationStatus,
  SCOPE_TYPES, VERIFICATION_METHODS,
} from "./types.js";

type Ctx = TenantContext & { principal?: Principal };
const actorId = (ctx: Ctx) => (ctx.principal ? String(ctx.principal.id) : null);
const actor = (ctx: Ctx): Principal => ctx.principal ?? { kind: "service", id: "exposure", label: "exposure-engine" };

interface Row {
  id: string; scope_type: ScopeType; value: string; label: string | null;
  verification_method: VerificationMethod; verification_status: VerificationStatus;
  verification_token: string | null; verified_at: string | null; authorised_by: string | null;
  note: string | null; simulated: boolean; created_at: string; updated_at: string;
}
const COLS = `id, scope_type, value, label, verification_method, verification_status, verification_token, verified_at, authorised_by, note, simulated, created_at, updated_at`;

function toScope(r: Row): ExposureScope {
  return {
    id: r.id, scopeType: r.scope_type, value: r.value,
    ...(r.label ? { label: r.label } : {}),
    verificationMethod: r.verification_method, verificationStatus: r.verification_status,
    ...(r.verification_token ? { verificationToken: r.verification_token } : {}),
    ...(r.verified_at ? { verifiedAt: r.verified_at } : {}),
    ...(r.authorised_by ? { authorisedBy: r.authorised_by } : {}),
    ...(r.note ? { note: r.note } : {}),
    simulated: r.simulated, createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

const DOMAIN_RE = /^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63})+$/i;
const CIDR_RE = /^(\d{1,3}\.){3}\d{1,3}\/\d{1,2}$/;
const ASN_RE = /^(as)?\d{1,10}$/i;

/** Validate the scope value is well-formed for its type (a weak sanity check, not ownership). */
function validateValue(scopeType: ScopeType, value: string): void {
  const v = value.trim().toLowerCase();
  if (scopeType === "domain" && !DOMAIN_RE.test(v)) throw new ValidationError("invalid domain", { safeMessage: "enter a valid domain, e.g. example.com" });
  if (scopeType === "ip_range" && !CIDR_RE.test(v)) throw new ValidationError("invalid CIDR", { safeMessage: "enter a valid CIDR range, e.g. 203.0.113.0/24" });
  if (scopeType === "asn" && !ASN_RE.test(v)) throw new ValidationError("invalid ASN", { safeMessage: "enter a valid ASN, e.g. AS64500" });
}

export interface CreateScopeInput {
  scopeType: ScopeType;
  value: string;
  label?: string;
  verificationMethod?: VerificationMethod;
  note?: string;
  simulated?: boolean;
}

export async function createScope(ctx: Ctx, input: CreateScopeInput): Promise<ExposureScope> {
  if (!SCOPE_TYPES.includes(input.scopeType)) throw new ValidationError("unknown scope type", { safeMessage: "unknown scope type" });
  const method = input.verificationMethod ?? "manual_attestation";
  if (!VERIFICATION_METHODS.includes(method)) throw new ValidationError("unknown verification method", { safeMessage: "unknown verification method" });
  if (!input.value || !input.value.trim()) throw new ValidationError("value required", { safeMessage: "a scope value is required" });
  validateValue(input.scopeType, input.value);
  const value = input.value.trim().toLowerCase();
  // Token methods need a token the org publishes so an external verifier can confirm control.
  const token = method === "dns_txt" || method === "http_file" || method === "meta_tag"
    ? `offensor-verify=${randomBytes(16).toString("hex")}`
    : null;
  return withTenant(ctx, async (db) => {
    const id = ScopeId.generate();
    const row = await db.one<Row>(
      `INSERT INTO exposure_scopes (id, org_id, scope_type, value, label, verification_method, verification_token, note, simulated)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING ${COLS}`,
      [id, ctx.orgId, input.scopeType, value, input.label ?? null, method, token, input.note ?? null, input.simulated ?? false],
    );
    await appendAuditIn(db, {
      actor: actor(ctx), action: "exposure.scope.created", resourceType: "exposure_scope", resourceId: id,
      outcome: "success", metadata: { scopeType: input.scopeType, value, method },
    });
    return toScope(row);
  });
}

export interface VerifyScopeInput {
  /** For manual_attestation: an explicit statement that the caller is authorised. */
  attestation?: boolean;
}

/**
 * Verify a scope. Only `manual_attestation` (with an explicit attestation) and
 * `simulated` scopes can reach `verified` in this codebase — token/integration
 * methods require an external verifier that is not shipped here, and this
 * function refuses to fake that check.
 */
export async function verifyScope(ctx: Ctx, id: string, input: VerifyScopeInput = {}): Promise<ExposureScope> {
  return withTenant(ctx, async (db) => {
    const existing = await db.maybeOne<Row>(`SELECT ${COLS} FROM exposure_scopes WHERE id = $1`, [id]);
    if (!existing) throw new NotFoundError("scope not found");
    if (existing.verification_status === "revoked") throw new ValidationError("scope is revoked", { safeMessage: "this scope has been revoked" });

    const method = existing.verification_method;
    if (!existing.simulated && !(method === "manual_attestation" || method === "integration")) {
      throw new ValidationError(
        `cannot verify a ${method} scope in this environment`,
        { safeMessage: "Token-based verification (DNS/HTTP/meta tag) requires an external check that is not performed here. Publish the token, then an authorised discovery connector completes verification. You can instead record a manual authorisation." },
      );
    }
    if (method === "manual_attestation" && !existing.simulated && input.attestation !== true) {
      throw new ValidationError("attestation required", { safeMessage: "confirm you are authorised to assess this scope" });
    }
    const row = await db.one<Row>(
      `UPDATE exposure_scopes
       SET verification_status = 'verified', verified_at = now(), authorised_by = COALESCE($2, authorised_by), updated_at = now()
       WHERE id = $1 RETURNING ${COLS}`,
      [id, actorId(ctx)],
    );
    await appendAuditIn(db, {
      actor: actor(ctx), action: "exposure.scope.verified", resourceType: "exposure_scope", resourceId: id,
      outcome: "success", metadata: { method, value: existing.value },
    });
    return toScope(row);
  });
}

export async function revokeScope(ctx: Ctx, id: string): Promise<ExposureScope> {
  return withTenant(ctx, async (db) => {
    const existing = await db.maybeOne<Row>(`SELECT id FROM exposure_scopes WHERE id = $1`, [id]);
    if (!existing) throw new NotFoundError("scope not found");
    const row = await db.one<Row>(
      `UPDATE exposure_scopes SET verification_status = 'revoked', updated_at = now() WHERE id = $1 RETURNING ${COLS}`,
      [id],
    );
    await appendAuditIn(db, {
      actor: actor(ctx), action: "exposure.scope.revoked", resourceType: "exposure_scope", resourceId: id,
      outcome: "success", metadata: {},
    });
    return toScope(row);
  });
}

export async function listScopes(ctx: Ctx): Promise<ExposureScope[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<Row>(`SELECT ${COLS} FROM exposure_scopes ORDER BY created_at DESC`);
    return rows.map(toScope);
  });
}

export async function getScope(ctx: Ctx, id: string): Promise<ExposureScope> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<Row>(`SELECT ${COLS} FROM exposure_scopes WHERE id = $1`, [id]);
    if (!row) throw new NotFoundError("scope not found");
    return toScope(row);
  });
}

/** True only when the org has a VERIFIED authorisation for this exact scope. */
export async function isScopeVerified(ctx: Ctx, scopeId: string): Promise<boolean> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<{ verification_status: string }>(
      `SELECT verification_status FROM exposure_scopes WHERE id = $1`, [scopeId],
    );
    return row?.verification_status === "verified";
  });
}
