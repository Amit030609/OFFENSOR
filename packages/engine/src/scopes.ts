/**
 * Authorisation scopes: the explicit, time-boxed mandate every assessment run
 * must execute under. No run runs outside an ACTIVE scope whose window covers
 * "now" and whose declared domains and targets include the run's target.
 *
 * Lifecycle: draft -> active (approve) -> revoked (revoke). A scope whose
 * window_end is in the past reads as `expired` regardless of stored status.
 * Every transition is audited.
 */

import {
  NotFoundError,
  ValidationError,
  type Principal,
  type TenantContext,
} from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { isDomain, type Domain } from "./domains.js";
import { ScopeId } from "./ids.js";

export type ScopeStatus = "draft" | "active" | "revoked" | "expired";

export interface ScopeTarget {
  identifier: string;
  assetId?: string;
}

export interface Scope {
  id: string;
  name: string;
  description?: string;
  status: ScopeStatus;
  domains: Domain[];
  targets: ScopeTarget[];
  allowAiTesting: boolean;
  windowStart?: string;
  windowEnd?: string;
  authorizedBy?: string;
  approvedAt?: string;
  createdBy?: string;
  createdAt: string;
}

export interface CreateScopeInput {
  name: string;
  description?: string;
  domains: string[];
  targets: ScopeTarget[];
  allowAiTesting?: boolean;
  windowStart?: string;
  windowEnd?: string;
}

interface ScopeRow {
  id: string;
  name: string;
  description: string | null;
  status: ScopeStatus;
  domains: string[];
  targets: unknown;
  allow_ai_testing: boolean;
  window_start: Date | null;
  window_end: Date | null;
  authorized_by: string | null;
  approved_at: Date | null;
  created_by: string | null;
  created_at: Date;
}

const COLS =
  "id, name, description, status, domains, targets, allow_ai_testing, " +
  "window_start, window_end, authorized_by, approved_at, created_by, created_at";

function iso(d: Date | null): string | undefined {
  return d ? d.toISOString() : undefined;
}

/** Project a row to a Scope, deriving `expired` from the window at read time. */
function toScope(r: ScopeRow, now: Date = new Date()): Scope {
  let status = r.status;
  if (status === "active" && r.window_end && r.window_end.getTime() < now.getTime()) {
    status = "expired";
  }
  const targets = Array.isArray(r.targets) ? (r.targets as ScopeTarget[]) : [];
  const scope: Scope = {
    id: r.id,
    name: r.name,
    status,
    domains: r.domains.filter(isDomain),
    targets,
    allowAiTesting: r.allow_ai_testing,
    createdAt: r.created_at.toISOString(),
  };
  if (r.description !== null) scope.description = r.description;
  const ws = iso(r.window_start);
  if (ws) scope.windowStart = ws;
  const we = iso(r.window_end);
  if (we) scope.windowEnd = we;
  if (r.authorized_by !== null) scope.authorizedBy = r.authorized_by;
  const ap = iso(r.approved_at);
  if (ap) scope.approvedAt = ap;
  if (r.created_by !== null) scope.createdBy = r.created_by;
  return scope;
}

function validateInput(input: CreateScopeInput): { domains: Domain[]; targets: ScopeTarget[] } {
  if (!input.name || input.name.trim() === "") {
    throw new ValidationError("scope name is required", { safeMessage: "scope name is required" });
  }
  const domains: Domain[] = [];
  for (const d of input.domains) {
    if (!isDomain(d)) {
      throw new ValidationError(`unknown assessment domain: ${d}`, {
        safeMessage: `unknown assessment domain: ${d}`,
      });
    }
    domains.push(d);
  }
  if (domains.length === 0) {
    throw new ValidationError("a scope must authorise at least one domain", {
      safeMessage: "a scope must authorise at least one domain",
    });
  }
  const targets = input.targets.filter((t) => t && typeof t.identifier === "string" && t.identifier.trim() !== "");
  if (targets.length === 0) {
    throw new ValidationError("a scope must declare at least one target", {
      safeMessage: "a scope must declare at least one target",
    });
  }
  if (input.windowStart && input.windowEnd && new Date(input.windowStart) >= new Date(input.windowEnd)) {
    throw new ValidationError("scope window_start must precede window_end", {
      safeMessage: "scope window must start before it ends",
    });
  }
  return { domains, targets };
}

export async function createScope(
  ctx: TenantContext & { principal?: Principal },
  input: CreateScopeInput,
): Promise<Scope> {
  const { domains, targets } = validateInput(input);
  const id = ScopeId.generate();
  return withTenant(ctx, async (db) => {
    const row = await db.one<ScopeRow>(
      `INSERT INTO authorization_scopes
         (id, org_id, name, description, status, domains, targets, allow_ai_testing,
          window_start, window_end, created_by)
       VALUES ($1,$2,$3,$4,'draft',$5,$6::jsonb,$7,$8,$9,$10)
       RETURNING ${COLS}`,
      [
        id,
        ctx.orgId,
        input.name,
        input.description ?? null,
        domains,
        JSON.stringify(targets),
        input.allowAiTesting ?? false,
        input.windowStart ?? null,
        input.windowEnd ?? null,
        ctx.principal ? String(ctx.principal.id) : null,
      ],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "engine" },
      action: "engine.scope.create",
      resourceType: "authorization_scope",
      resourceId: id,
      outcome: "success",
      metadata: { domains, targetCount: targets.length, allowAiTesting: input.allowAiTesting ?? false },
    });
    return toScope(row);
  });
}

/**
 * Approve (authorise) a draft scope. Records who authorised it and when, and
 * flips it to `active`. Authorisation is the human gate before any run executes.
 */
export async function approveScope(
  ctx: TenantContext & { principal?: Principal },
  scopeId: string,
  authorizedBy: string,
): Promise<Scope> {
  if (!authorizedBy || authorizedBy.trim() === "") {
    throw new ValidationError("authorizedBy is required to approve a scope", {
      safeMessage: "an approver must be named",
    });
  }
  return withTenant(ctx, async (db) => {
    const existing = await db.maybeOne<ScopeRow>(
      `SELECT ${COLS} FROM authorization_scopes WHERE id = $1 FOR UPDATE`,
      [scopeId],
    );
    if (!existing) throw new NotFoundError("scope not found");
    if (existing.status === "revoked") {
      throw new ValidationError("a revoked scope cannot be re-approved", {
        safeMessage: "a revoked scope cannot be re-approved",
      });
    }
    const row = await db.one<ScopeRow>(
      `UPDATE authorization_scopes
         SET status = 'active', authorized_by = $2, approved_at = now()
       WHERE id = $1
       RETURNING ${COLS}`,
      [scopeId, authorizedBy],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "engine" },
      action: "engine.scope.approve",
      resourceType: "authorization_scope",
      resourceId: scopeId,
      outcome: "success",
      metadata: { authorizedBy },
    });
    return toScope(row);
  });
}

/** Revoke a scope. Running runs under it will stop at their next safety check. */
export async function revokeScope(
  ctx: TenantContext & { principal?: Principal },
  scopeId: string,
): Promise<Scope> {
  return withTenant(ctx, async (db) => {
    const existing = await db.maybeOne<{ id: string }>(
      `SELECT id FROM authorization_scopes WHERE id = $1 FOR UPDATE`,
      [scopeId],
    );
    if (!existing) throw new NotFoundError("scope not found");
    const row = await db.one<ScopeRow>(
      `UPDATE authorization_scopes SET status = 'revoked' WHERE id = $1 RETURNING ${COLS}`,
      [scopeId],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "engine" },
      action: "engine.scope.revoke",
      resourceType: "authorization_scope",
      resourceId: scopeId,
      outcome: "success",
    });
    return toScope(row);
  });
}

export async function getScope(ctx: TenantContext, scopeId: string): Promise<Scope | null> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<ScopeRow>(
      `SELECT ${COLS} FROM authorization_scopes WHERE id = $1`,
      [scopeId],
    );
    return row ? toScope(row) : null;
  });
}

export async function listScopes(ctx: TenantContext): Promise<Scope[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<ScopeRow>(
      `SELECT ${COLS} FROM authorization_scopes ORDER BY created_at DESC`,
    );
    return rows.map((r) => toScope(r));
  });
}
