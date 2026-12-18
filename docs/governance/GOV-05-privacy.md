# GOV-05 — Privacy & Data Protection Policy

> See [README.md](./README.md) for the status legend and no-certification note.

## Purpose

Protect personal data: know where it is, minimise it, restrict access, and
support erasure.

## Policy & Controls

| Control | Status | Evidence |
|---|---|---|
| PII is explicitly flagged per data category | Implemented | `pii` flag in `DATA_CATEGORIES` (`packages/governance/src/inventory.ts`) |
| Right-to-erasure: verifiable, complete tenant data deletion | Implemented | `eraseTenant()` with residual check + `erasure_log` (GOV-04) |
| Sensitive values redacted from logs | Implemented | `packages/observability/src/redact.ts`; GOV-10 |
| Access to personal data restricted by classification/clearance | Implemented | ABAC clearance (GOV-02, GOV-03) |
| Data minimisation in third-party AI paths — no personal data sent to an external model | Implemented | AI threat-intel layer calls no external provider and treats intel strings as data (`docs/AI_THREAT_INTEL.md`); M8.4 review |
| Data processing records / DPA templates for customers | Policy commitment / Planned | Organisational; templates not in repo |

## Responsibilities

Engineering maintains the PII registry, redaction and erasure; the business owns
customer-facing privacy commitments and data-processing agreements.

## Gaps & not-yet-done

- Formal records of processing activities and customer DPA templates are a
  business/legal deliverable, not yet in the repository.
