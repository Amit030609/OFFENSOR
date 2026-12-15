/**
 * Structural validation against the published Offensor Evidence JSON Schema
 * (`offensor.evidence/v1`). This checks SHAPE only — that a record conforms to
 * the public contract at https://offensor.com/offensor-evidence-schema.json.
 * Cryptographic trust (signature, Merkle root) is verified separately in
 * `sign.ts`; a record can be structurally valid yet cryptographically invalid.
 */

import { createRequire } from "node:module";
import { Ajv2020, type ErrorObject, type ValidateFunction } from "ajv/dist/2020.js";
import type { EvidenceRecord } from "./types.js";

// Load the canonical schema at runtime. Both the compiled file (dist/) and the
// source file (src/) are one level below the package root, so the relative path
// to schema/ resolves identically under tsc-built Node and under vitest.
const require = createRequire(import.meta.url);
const schema = require("../schema/offensor.evidence.v1.json") as object;

const ajv = new Ajv2020({ allErrors: true, strict: false });
const validateFn: ValidateFunction = ajv.compile(schema);

export interface ValidationResult {
  valid: boolean;
  /** Human-readable error strings (empty when valid). */
  errors: string[];
  /** Raw Ajv error objects, for programmatic inspection. */
  rawErrors: ErrorObject[];
}

function formatError(e: ErrorObject): string {
  const path = e.instancePath === "" ? "(root)" : e.instancePath;
  return `${path} ${e.message ?? "is invalid"}`;
}

/** Validate an unknown value against the published Evidence JSON Schema. */
export function validateRecord(value: unknown): ValidationResult {
  const valid = validateFn(value) as boolean;
  const rawErrors = valid ? [] : (validateFn.errors ?? []);
  return {
    valid,
    errors: rawErrors.map(formatError),
    rawErrors,
  };
}

/** Type guard: true when `value` conforms to the published Evidence schema. */
export function isEvidenceRecord(value: unknown): value is EvidenceRecord {
  return validateRecord(value).valid;
}
