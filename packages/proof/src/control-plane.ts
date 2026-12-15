/**
 * The Proof control plane.
 *
 * A narrow, deliberately-named escalation used only by Proof's key management.
 * It runs on the Postgres OWNER role — the only role permitted to read the
 * `signing_key_secrets` table that holds envelope-encrypted private keys — but
 * still sets the `app.current_org` GUC so that Row-Level Security continues to
 * scope the tenant-owned tables (`signing_keys`, `evidence_records`,
 * `audit_log`, `domain_events`). That combination lets a single atomic
 * transaction create a tenant's signing key AND store its wrapped private key,
 * which `withTenant` (app role, no secrets access) and `withAdmin` (owner role,
 * no tenant scoping) cannot do individually.
 *
 * Everything else in Proof uses the ordinary tenant-scoped `withTenant`. This
 * path exists solely for signing-key material and is kept in one file so its use
 * is obvious and auditable in review.
 */

import type { OrgId, Principal, TenantContext } from "@offensor/platform-core";
import { getPool, type PoolClient, type QueryResultRow } from "@offensor/data";
import type { TenantSession } from "@offensor/data";

function querier(client: PoolClient, orgId: OrgId): TenantSession {
  const run = async <T extends QueryResultRow>(text: string, params?: readonly unknown[]) => {
    const res = await client.query<T>(text, params ? [...params] : undefined);
    return res.rows;
  };
  return {
    orgId,
    query: run,
    async one<T extends QueryResultRow>(text: string, params?: readonly unknown[]) {
      const rows = await run<T>(text, params);
      if (rows.length !== 1) throw new Error(`expected exactly 1 row, got ${rows.length}`);
      return rows[0]!;
    },
    async maybeOne<T extends QueryResultRow>(text: string, params?: readonly unknown[]) {
      const rows = await run<T>(text, params);
      if (rows.length > 1) throw new Error(`expected at most 1 row, got ${rows.length}`);
      return rows[0] ?? null;
    },
  };
}

/**
 * Run `fn` in a transaction on the owner role with the tenant GUC set to
 * `ctx.orgId`. RLS still scopes tenant tables; the owner role additionally has
 * access to `signing_key_secrets`. Use ONLY for signing-key material.
 */
export async function withControlPlane<T>(
  ctx: TenantContext & { principal?: Principal },
  fn: (db: TenantSession) => Promise<T>,
): Promise<T> {
  const client = await getPool("owner").connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.current_org', $1, true)", [ctx.orgId]);
    if (ctx.principal) {
      await client.query("SELECT set_config('app.current_user', $1, true)", [String(ctx.principal.id)]);
    }
    const result = await fn(querier(client, ctx.orgId));
    await client.query("COMMIT");
    return result;
  } catch (e) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* surface original */
    }
    throw e;
  } finally {
    client.release();
  }
}
