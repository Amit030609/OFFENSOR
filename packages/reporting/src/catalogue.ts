/**
 * The report catalogue.
 *
 * Each entry declares a report the platform can produce: its key, a title and
 * description, the product/source it reads from, the data classification of its
 * output, and its ordered columns. The catalogue carries NO data — it is the
 * contract. The API layer gathers the real rows from the owning product's read
 * model and hands them to the renderer; the column list here guarantees a
 * stable, documented shape for every export.
 */

import type { Classification } from "./provenance.js";

export interface ReportColumn {
  /** Field key in the row objects. */
  key: string;
  /** Human header for CSV/HTML. */
  label: string;
}

export interface ReportDef {
  key: string;
  title: string;
  description: string;
  /** The owning product / data source, shown in provenance. */
  source: string;
  classification: Classification;
  columns: ReportColumn[];
  /** Permission needed beyond reporting:generate, if any (none today). */
}

const col = (key: string, label: string): ReportColumn => ({ key, label });

export const REPORTS: ReportDef[] = [
  {
    key: "evidence_register",
    title: "Evidence register",
    description:
      "Every current signed evidence record: finding, severity, status, whether it is proven, its signing key and issue date.",
    source: "Offensor Proof",
    classification: "confidential",
    columns: [
      col("findingId", "Finding ID"),
      col("source", "Source"),
      col("severity", "Severity"),
      col("status", "Status"),
      col("proven", "Proven"),
      col("classification", "Classification"),
      col("assetId", "Asset"),
      col("keyId", "Signing key"),
      col("issued", "Issued"),
      col("createdAt", "Recorded"),
      col("finding", "Finding"),
    ],
  },
  {
    key: "consolidated_findings",
    title: "Consolidated findings register",
    description:
      "Findings unified across every product, with product of origin, severity, lifecycle status and whether the finding is proven.",
    source: "Offensor Command Centre",
    classification: "confidential",
    columns: [
      col("product", "Product"),
      col("title", "Finding"),
      col("severity", "Severity"),
      col("status", "Status"),
      col("proven", "Proven"),
      col("kind", "Record type"),
      col("assetRef", "Asset"),
      col("simulated", "Simulated"),
      col("detectedAt", "Detected"),
    ],
  },
  {
    key: "remediation_status",
    title: "Remediation status report",
    description:
      "Open and closed remediation items with severity, status, owner and due date — the state of outstanding work.",
    source: "Offensor Command Centre",
    classification: "confidential",
    columns: [
      col("title", "Item"),
      col("sourceProduct", "Source"),
      col("severity", "Severity"),
      col("status", "Status"),
      col("ownerUserId", "Owner"),
      col("dueAt", "Due"),
      col("createdAt", "Opened"),
      col("updatedAt", "Updated"),
    ],
  },
  {
    key: "asset_inventory",
    title: "Asset inventory",
    description: "The tenant's asset inventory: kind, identifier, classification and status.",
    source: "Offensor (assets)",
    classification: "confidential",
    columns: [
      col("name", "Name"),
      col("kind", "Kind"),
      col("identifier", "Identifier"),
      col("classification", "Classification"),
      col("status", "Status"),
      col("createdAt", "Added"),
    ],
  },
  {
    key: "compliance_posture",
    title: "Compliance posture report",
    description:
      "Point-in-time compliance assessments per framework: coverage ratio, gap and attention control counts.",
    source: "Offensor Compliance Hub",
    classification: "confidential",
    columns: [
      col("frameworkId", "Framework"),
      col("coverageRatio", "Coverage"),
      col("gapControls", "Gaps"),
      col("attentionControls", "Attention"),
      col("createdAt", "Assessed"),
    ],
  },
  {
    key: "audit_trail",
    title: "Audit trail export",
    description:
      "The tamper-evident record of who did what in this organisation: actor, action, resource, outcome and time.",
    source: "Offensor (audit log)",
    classification: "restricted",
    columns: [
      col("at", "Time"),
      col("actorLabel", "Actor"),
      col("action", "Action"),
      col("resourceType", "Resource type"),
      col("resourceId", "Resource"),
      col("outcome", "Outcome"),
    ],
  },
];

export function reportDef(key: string): ReportDef | undefined {
  return REPORTS.find((r) => r.key === key);
}
