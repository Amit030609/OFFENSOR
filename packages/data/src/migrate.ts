/**
 * Minimal, dependency-free SQL migration runner.
 *
 * - Migrations are .sql files in `migrations/`, applied in filename order.
 * - Each file runs inside its own transaction on the owner role.
 * - Applied migrations are recorded in `_schema_migrations` (owner-only, no RLS)
 *   with a SHA-256 checksum; re-running is a no-op, and a changed-after-apply
 *   file is refused so history can't drift silently.
 */

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createHash } from "node:crypto";
import { getPool } from "./pool.js";

export function defaultMigrationsDir(): string {
  // src/migrate.ts and dist/migrate.js are both one level below the package
  // root, so ../migrations resolves correctly whether built or run via vitest.
  const here = dirname(fileURLToPath(import.meta.url));
  return join(here, "..", "migrations");
}

export interface MigrateResult {
  applied: string[];
  skipped: string[];
}

export interface MigrationEntry {
  /** Filename, e.g. "0007_arena_benchmark.sql". */
  readonly file: string;
  /** Parsed leading sequence number, e.g. 7. */
  readonly sequence: number;
  /** SHA-256 of the file contents (hex). */
  readonly checksum: string;
}

export interface MigrationManifest {
  readonly entries: MigrationEntry[];
  /** True when numbering starts at 1 and increases by exactly 1 with no gaps or duplicates. */
  readonly gapless: boolean;
  /** Human-readable problems; empty when the manifest is a clean, ordered sequence. */
  readonly problems: string[];
}

/**
 * Read and verify the migration directory as a deployment preflight, WITHOUT
 * touching a database. A production deploy runs migrations in filename order
 * (see {@link runMigrations}); this proves that order is a gapless, strictly
 * increasing sequence `0001, 0002, …` with unique numbers, so a mis-numbered
 * or duplicated file is caught before it reaches a cluster. The checksums are
 * the same SHA-256 the runner records, so this also surfaces the exact set a
 * deploy will apply.
 */
export function verifyMigrationManifest(dir: string = defaultMigrationsDir()): MigrationManifest {
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const problems: string[] = [];
  const entries: MigrationEntry[] = files.map((file) => {
    const m = /^(\d+)[_-]/.exec(file);
    const sequence = m ? Number.parseInt(m[1]!, 10) : Number.NaN;
    if (!m) problems.push(`${file}: missing leading numeric sequence (expected e.g. 0007_name.sql)`);
    const checksum = createHash("sha256").update(readFileSync(join(dir, file), "utf8")).digest("hex");
    return { file, sequence, checksum };
  });

  // Gapless check: sequences must be 1,2,3,… with no repeats or holes.
  let gapless = entries.length > 0 && entries.every((e) => Number.isInteger(e.sequence));
  const seen = new Set<number>();
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i]!;
    if (!Number.isInteger(e.sequence)) continue;
    if (seen.has(e.sequence)) {
      problems.push(`duplicate migration sequence ${e.sequence} (${e.file})`);
      gapless = false;
    }
    seen.add(e.sequence);
    const expected = i + 1;
    if (e.sequence !== expected) {
      problems.push(`${e.file}: sequence ${e.sequence} out of order (expected ${expected})`);
      gapless = false;
    }
  }

  return { entries, gapless, problems };
}

export async function runMigrations(
  options: { dir?: string; useTestDb?: boolean } = {},
): Promise<MigrateResult> {
  const dir = options.dir ?? defaultMigrationsDir();
  const pool = getPool("owner", options.useTestDb);
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const applied: string[] = [];
  const skipped: string[] = [];

  // Fixed advisory-lock key so concurrent migration runners (e.g. several test
  // suites starting at once) serialise instead of racing on CREATE TABLE.
  const LOCK_KEY = 490274658;

  const client = await pool.connect();
  let locked = false;
  try {
    await client.query("SELECT pg_advisory_lock($1)", [LOCK_KEY]);
    locked = true;
    await client.query(`
      CREATE TABLE IF NOT EXISTS _schema_migrations (
        name        text PRIMARY KEY,
        checksum    text NOT NULL,
        applied_at  timestamptz NOT NULL DEFAULT now()
      )
    `);

    for (const file of files) {
      const sql = readFileSync(join(dir, file), "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");

      const existing = await client.query<{ checksum: string }>(
        "SELECT checksum FROM _schema_migrations WHERE name = $1",
        [file],
      );
      if (existing.rows.length > 0) {
        if (existing.rows[0]!.checksum !== checksum) {
          throw new Error(
            `migration ${file} was modified after being applied (checksum mismatch)`,
          );
        }
        skipped.push(file);
        continue;
      }

      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          "INSERT INTO _schema_migrations (name, checksum) VALUES ($1, $2)",
          [file, checksum],
        );
        await client.query("COMMIT");
        applied.push(file);
      } catch (e) {
        await client.query("ROLLBACK");
        throw new Error(`migration ${file} failed: ${(e as Error).message}`, { cause: e });
      }
    }
  } finally {
    if (locked) {
      try {
        await client.query("SELECT pg_advisory_unlock($1)", [LOCK_KEY]);
      } catch {
        /* lock is released on disconnect regardless */
      }
    }
    client.release();
  }

  return { applied, skipped };
}
