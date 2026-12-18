# GOV-03 — Data Classification & Handling Policy

> See [README.md](./README.md) for the status legend and no-certification note.

## Purpose

Define data classification levels and ensure every category of tenant data has
a known classification that drives handling, access and reporting.

## Classification levels

`public` · `internal` · `confidential` · `restricted`. Higher levels require
higher clearance (enforced by ABAC `deny-above-clearance`, GOV-02).

## Policy & Controls

| Control | Status | Evidence |
|---|---|---|
| Authoritative inventory of every tenant data category with its classification and PII flag | Implemented | `packages/governance/src/inventory.ts` (`DATA_CATEGORIES`) |
| Inventory completeness is **enforced** against the live schema | Implemented | `packages/governance/test/governance.test.ts` fails if any `org_id` table is missing from the registry |
| Classification surfaced to operators | Implemented | Governance console (Inventory screen); `inventorySummary()` |
| Generated reports/exports carry a classification banner and provenance | Implemented | `packages/reporting/src/provenance.ts` (`toHtml` banner); `docs/REPORTING.md` |
| Handling rules bound to classification at access time | Implemented | ABAC clearance check (GOV-02) |

## Responsibilities

Engineering keeps the inventory synchronized with the schema (the completeness
test enforces this on every change). Product owners assign classification to new
data categories at design time.

## Gaps & not-yet-done

- Classification is applied at the table/category granularity; field-level
  classification within a table is not separately modelled.
