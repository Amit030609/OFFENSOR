/**
 * Database configuration. Reads from process.env, with a small dependency-free
 * loader that finds the monorepo-root `.env` when the var isn't already set
 * (so local dev and tests work without exporting anything by hand).
 */

import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";

let loaded = false;

/** Parse a .env file (KEY=VALUE, # comments, optional quotes). */
function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

/** Walk up from cwd to find a .env and merge it into process.env (no overwrite). */
export function loadDotenv(startDir: string = process.cwd()): void {
  if (loaded) return;
  loaded = true;
  let dir = startDir;
  for (let i = 0; i < 8; i++) {
    const candidate = join(dir, ".env");
    if (existsSync(candidate)) {
      const parsed = parseEnv(readFileSync(candidate, "utf8"));
      for (const [k, v] of Object.entries(parsed)) {
        if (process.env[k] === undefined) process.env[k] = v;
      }
      return;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
}

export interface DbConnectionConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
}

function req(name: string): string {
  const v = process.env[name];
  if (v === undefined || v === "") {
    throw new Error(`missing required env var: ${name}`);
  }
  return v;
}

export type DbRole = "owner" | "app";

/**
 * Build a connection config for a role. `owner` runs migrations and owns the
 * schema; `app` is the runtime role to which RLS applies (non-superuser,
 * non-BYPASSRLS). `useTestDb` targets the test database.
 */
export function dbConfig(role: DbRole, useTestDb = false): DbConnectionConfig {
  loadDotenv();
  const database = useTestDb
    ? req("OFFENSOR_DB_TEST_NAME")
    : req("OFFENSOR_DB_NAME");
  const user = role === "owner" ? req("OFFENSOR_DB_OWNER_USER") : req("OFFENSOR_DB_APP_USER");
  const password =
    role === "owner" ? req("OFFENSOR_DB_OWNER_PASSWORD") : req("OFFENSOR_DB_APP_PASSWORD");
  return {
    host: req("OFFENSOR_DB_HOST"),
    port: Number(req("OFFENSOR_DB_PORT")),
    database,
    user,
    password,
  };
}

/** True when the test database should be used (vitest sets this). */
export function isTestEnv(): boolean {
  return process.env.VITEST === "true" || process.env.OFFENSOR_USE_TEST_DB === "true";
}
