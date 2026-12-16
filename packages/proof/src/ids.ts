/**
 * Proof-specific identifier types, built on the shared ULID id factory so they
 * sort by creation time and are branded distinctly at the type level.
 */

import { idType } from "@offensor/platform-core";

/** A single stored evidence record (one version of a finding). */
export const EvidenceId = idType<"EvidenceId">("evr");
export type EvidenceId = ReturnType<typeof EvidenceId.generate>;

/** A retest / remediation-check entry. */
export const RetestId = idType<"RetestId">("rtx");
export type RetestId = ReturnType<typeof RetestId.generate>;

/** An export package manifest. */
export const ExportId = idType<"ExportId">("exp");
export type ExportId = ReturnType<typeof ExportId.generate>;
