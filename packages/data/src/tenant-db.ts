/**
 * Tenant-scoped database access.
 *
 * withTenant() runs a function inside a transaction on the application role with
 * the `app.current_org` GUC set to the caller's organisation. Every query in
 * that transaction is therefore constrained by Row-Level Security to that one
 * tenant — isolation is enforced by Postgres, not by hoping the application
 * remembered a WHERE clause.
 *
 * withAdmin() runs on the owner role for system tasks that legitimately span
 * tenants (migrations, platform metrics). It is deliberately separate and
 * named so such access is explicit and auditable in code review.
 */

import type { OrgId, WorkspaceId, Principal, TenantContext } from "@offensor/platform-core";
import { getPool, type PoolClient, type QueryResultRow } from "./pool.js";

export interface Querier {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: readonly unknown[],
  ): Promise<T[]>;
  /** Exactly one row, or throw. */
  one<T extends QueryResultRow = QueryResultRow>(text: string, params?: readonly unknown[]): Promise<T>;
  /** Zero or one row. */
  maybeOne<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: readonly unknown[],
  ): Promise<T | null>;
}

function querier(client: PoolClient): Querier {
  const run = async <T extends QueryResultRow>(text: string, params?: readonly unknown[]) => {
    const res = await client.query<T>(text, params ? [...params] : undefined);
    return res.rows;
  };
  return {
    query: run,
    async one<T extends QueryResultRow>(text: string, params?: readonly unknown[]) {
      const rows = await run<T>(text, params);
      if (rows.length !== 1) {
        throw new Error(`expected exactly 1 row, got ${rows.length}`);
      }
      return rows[0]!;
    },
    async maybeOne<T extends QueryResultRow>(text: string, params?: readonly unknown[]) {
      const rows = await run<T>(text, params);
      if (rows.length > 1) {
        throw new Error(`expected at most 1 row, got ${rows.length}`);
      }
      return rows[0] ?? null;
    },
  };
}

export interface TenantSession extends Querier {
  readonly orgId: OrgId;
  readonly workspaceId?: WorkspaceId;
}

/**
 * Run `fn` in a transaction scoped to `ctx.orgId`. Sets the tenant GUCs with
 * bound parameters (never string interpolation) and commits on success,
 * rolling back on any thrown error.
 */
export async function withTenant<T>(
  ctx: TenantContext & { principal?: Principal },
  fn: (db: TenantSession) => Promise<T>,
): Promise<T> {
  const client = await getPool("app").connect();
  try {
    await client.query("BEGIN");
    // set_config(..., true) => transaction-local; parameterised, not interpolated.
    await client.query("SELECT set_config('app.current_org', $1, true)", [ctx.orgId]);
    if (ctx.workspaceId) {
      await client.query("SELECT set_config('app.current_workspace', $1, true)", [ctx.workspaceId]);
    }
    if (ctx.principal) {
      await client.query("SELECT set_config('app.current_user', $1, true)", [String(ctx.principal.id)]);
    }
    const base = querier(client);
    const session: TenantSession = Object.assign(base, {
      orgId: ctx.orgId,
      ...(ctx.workspaceId ? { workspaceId: ctx.workspaceId } : {}),
    });
    const result = await fn(session);
    await client.query("COMMIT");
    return result;
  } catch (e) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* ignore rollback error; surface the original */
    }
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Run `fn` on the owner role (bypasses tenant scoping). For system tasks only.
 * No tenant GUC is set. Use with care; prefer withTenant() everywhere else.
 */
export async function withAdmin<T>(fn: (db: Querier) => Promise<T>): Promise<T> {
  const client = await getPool("owner").connect();
  try {
    await client.query("BEGIN");
    const result = await fn(querier(client));
    await client.query("COMMIT");
    return result;
  } catch (e) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* ignore */
    }
    throw e;
  } finally {
    client.release();
  }
}
