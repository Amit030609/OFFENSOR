/**
 * Postgres connection pools. Two roles:
 *  - app pool:   runtime queries; RLS applies (non-superuser, non-BYPASSRLS).
 *  - owner pool: migrations / schema only. Used sparingly.
 *
 * Pools are created lazily and cached per (role, database) so a process shares
 * one pool. Call closeAllPools() on shutdown and between test files.
 */

import pg from "pg";
import { dbConfig, isTestEnv, type DbRole } from "./config.js";

const { Pool } = pg;
export type { PoolClient, QueryResult, QueryResultRow } from "pg";

const pools = new Map<string, pg.Pool>();

function key(role: DbRole, testDb: boolean): string {
  return `${role}:${testDb ? "test" : "main"}`;
}

export function getPool(role: DbRole, useTestDb: boolean = isTestEnv()): pg.Pool {
  const k = key(role, useTestDb);
  let pool = pools.get(k);
  if (!pool) {
    const cfg = dbConfig(role, useTestDb);
    pool = new Pool({
      host: cfg.host,
      port: cfg.port,
      database: cfg.database,
      user: cfg.user,
      password: cfg.password,
      max: role === "owner" ? 2 : 10,
      idleTimeoutMillis: 10_000,
      // Fail fast rather than hang if the DB is unreachable.
      connectionTimeoutMillis: 5_000,
      application_name: `offensor-${role}`,
    });
    // Surface background pool errors instead of crashing the process silently.
    pool.on("error", (err) => {
      // eslint-disable-next-line no-console
      console.error(`[data] idle client error on ${k} pool:`, err.message);
    });
    pools.set(k, pool);
  }
  return pool;
}

export async function closeAllPools(): Promise<void> {
  const open = [...pools.values()];
  pools.clear();
  await Promise.all(open.map((p) => p.end()));
}
