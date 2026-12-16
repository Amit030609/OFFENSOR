#!/usr/bin/env node
/**
 * offensor-verify — offline verification of an exported Offensor Proof package.
 *
 * Usage:
 *   offensor-verify <package.json>        human-readable report, exit 0 if all trusted
 *   offensor-verify <package.json> --json machine-readable JSON report
 *
 * Verifies using ONLY the public keys embedded in the bundle. No network, no
 * database, no secrets. Exit code: 0 = every record valid and trusted, 1 = a
 * verification problem, 2 = usage/read error.
 */

import { readFileSync } from "node:fs";
import { verifyPackage } from "../package-verify.js";
import type { ProofPackage } from "../export.js";

function fail(message: string, code: number): never {
  process.stderr.write(`offensor-verify: ${message}\n`);
  process.exit(code);
}

function main(argv: string[]): void {
  const args = argv.slice(2);
  const asJson = args.includes("--json");
  const path = args.find((a) => !a.startsWith("--"));
  if (!path) fail("usage: offensor-verify <package.json> [--json]", 2);

  let pkg: ProofPackage;
  try {
    pkg = JSON.parse(readFileSync(path, "utf8")) as ProofPackage;
  } catch (e) {
    fail(`cannot read or parse ${path}: ${(e as Error).message}`, 2);
  }

  if (!pkg || !pkg.manifest || !Array.isArray(pkg.records)) {
    fail(`${path} is not an Offensor Proof package`, 2);
  }

  const result = verifyPackage(pkg);

  if (asJson) {
    process.stdout.write(JSON.stringify(result, null, 2) + "\n");
    process.exit(result.allTrusted ? 0 : 1);
  }

  const tick = (ok: boolean) => (ok ? "OK  " : "FAIL");
  const lines: string[] = [];
  lines.push(`Offensor Proof package  (${result.format})`);
  lines.push(`  bundle hash : ${tick(result.bundleHashOk)} ${result.bundleHashOk ? "intact" : "MISMATCH — file altered"}`);
  lines.push(`  records     : ${result.recordCount}`);
  lines.push("");
  for (const r of result.records) {
    const status = r.trusted ? "trusted" : r.valid ? "valid but not trusted" : "INVALID";
    lines.push(`  [${tick(r.trusted)}] ${r.id}  (${status}; key ${r.keyId} ${r.keyStatus})`);
    for (const reason of r.reasons) lines.push(`         - ${reason}`);
  }
  lines.push("");
  lines.push(
    result.allTrusted
      ? "RESULT: all records verified and trusted."
      : result.allValid
        ? "RESULT: all signatures valid, but some keys are not trusted (see above)."
        : "RESULT: verification FAILED for one or more records.",
  );
  process.stdout.write(lines.join("\n") + "\n");
  process.exit(result.allTrusted ? 0 : 1);
}

main(process.argv);
