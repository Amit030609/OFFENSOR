/**
 * The migration manifest verifier is a deployment preflight: it proves the
 * real migration directory is a gapless, strictly ordered sequence before a
 * deploy applies it. This exercises the verifier against the actual shipped
 * migrations (no database required) and against crafted fixtures.
 */

import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { verifyMigrationManifest, defaultMigrationsDir } from "../src/migrate.js";

function fixtureDir(files: string[]): string {
  const dir = mkdtempSync(join(tmpdir(), "ofs-mig-"));
  for (const f of files) writeFileSync(join(dir, f), `-- ${f}\nSELECT 1;\n`);
  return dir;
}

describe("verifyMigrationManifest — shipped migrations", () => {
  it("the real migration set is a clean, gapless, ordered sequence", () => {
    const m = verifyMigrationManifest(defaultMigrationsDir());
    expect(m.problems).toEqual([]);
    expect(m.gapless).toBe(true);
    expect(m.entries.length).toBeGreaterThanOrEqual(20);
    // First is 0001, numbering increases by exactly one.
    expect(m.entries[0]!.sequence).toBe(1);
    expect(m.entries[m.entries.length - 1]!.sequence).toBe(m.entries.length);
    // Every entry carries a 64-hex SHA-256 checksum.
    for (const e of m.entries) expect(e.checksum).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("verifyMigrationManifest — fixtures", () => {
  it("accepts a well-formed sequence", () => {
    const dir = fixtureDir(["0001_a.sql", "0002_b.sql", "0003_c.sql"]);
    try {
      const m = verifyMigrationManifest(dir);
      expect(m.gapless).toBe(true);
      expect(m.problems).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("flags a gap in the sequence", () => {
    const dir = fixtureDir(["0001_a.sql", "0003_c.sql"]);
    try {
      const m = verifyMigrationManifest(dir);
      expect(m.gapless).toBe(false);
      expect(m.problems.join(" ")).toMatch(/0003_c\.sql: sequence 3 out of order \(expected 2\)/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("flags a duplicate sequence number", () => {
    const dir = fixtureDir(["0001_a.sql", "0002_b.sql", "0002_c.sql"]);
    try {
      const m = verifyMigrationManifest(dir);
      expect(m.gapless).toBe(false);
      expect(m.problems.join(" ")).toMatch(/duplicate migration sequence 2/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("flags a file with no leading sequence number", () => {
    const dir = fixtureDir(["0001_a.sql", "oops.sql"]);
    try {
      const m = verifyMigrationManifest(dir);
      expect(m.gapless).toBe(false);
      expect(m.problems.join(" ")).toMatch(/oops\.sql: missing leading numeric sequence/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
