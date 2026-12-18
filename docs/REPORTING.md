# Offensor Enterprise Reporting (M8.6-D)

Provenanced, classified, integrity-verifiable reports rendered from **real read
models** — not a PDF button over nothing. Built on `@offensor/reporting`
(depends on `platform-core`, `data`, `audit`).

> Design stance: a PDF export is not enterprise reporting. An enterprise report
> states its provenance, declares its classification, is reproducible from live
> data, and its production is itself a recorded fact. Every report here does all
> four.

## 1. What a report is

A **report definition** (`catalogue.ts`) declares a report's key, title,
description, owning source, data classification and ordered columns — the
contract. It carries no data. The API layer gathers the real rows from the
owning product's read model (under the caller's tenant, so RLS applies) and
hands them to the renderer.

Reports available today, each over an existing read model:

| Key | Source | Classification |
|---|---|---|
| `evidence_register` | Proof — signed evidence | confidential |
| `consolidated_findings` | Command Centre — unified findings | confidential |
| `remediation_status` | Command Centre — remediation board | confidential |
| `asset_inventory` | Assets | confidential |
| `compliance_posture` | Compliance Hub — assessments | confidential |
| `audit_trail` | Audit log | restricted |

## 2. Formats

- **CSV** — RFC-4180 field quoting, booleans normalised to yes/no. For
  spreadsheets and pipelines.
- **Print-ready HTML** — a self-contained document with a provenance header, a
  classification banner, and print CSS. Print to PDF from any browser for an
  identical, shareable artefact.

We deliberately do **not** emit a binary PDF. That would need a heavyweight
dependency and a headless renderer we do not control at runtime; print-ready HTML
is honest about what it is and produces the same PDF the recipient would expect.

## 3. Provenance & integrity

Every report carries a header: organisation, who generated it, when, record
count, classification and report key. A simulated-data banner appears when every
row is demonstration data (e.g. DarkWatch simulated intel), so a demo export is
never mistaken for a real one.

The **integrity hash** is the SHA-256 of the report's *data rows* (their stable
CSV form). Because it is computed over the data — not the timestamped HTML — a
CSV and an HTML export of the same dataset share one hash, and regenerating a
report over unchanged data reproduces it. Keep the hash with a saved export to
prove later that the file was not altered.

## 4. The run ledger (append-only)

Every generation writes a row to `report_runs` (migration `0020_reporting.sql`):
report key, format, classification, row count, content hash, the parameters
applied, who requested it, and when. The table is RLS-protected (`ENABLE` +
`FORCE`) and **append-only** — a `deny_mutation` trigger blocks UPDATE/DELETE, so
a provenance record cannot be rewritten. Generation is also written to the audit
log (`reporting.report.generated`).

## 5. API

| Route | Permission | Purpose |
|---|---|---|
| `GET /reporting/catalogue` | `reporting:read` | list available reports |
| `GET /reporting/runs` | `reporting:read` | run history (own tenant) |
| `GET /reporting/runs/:id` | `reporting:read` | one run's provenance |
| `POST /reporting/runs` | `reporting:generate` | generate `{reportKey, format}` → `{run, filename, mediaType, content}` |

RBAC: `reporting:read` is held by every role; `reporting:generate` by owner,
admin, operator and analyst (not viewer). The **`audit_trail` export is gated
additionally behind `audit:read`** (owner/admin only) — a per-report sensitivity
gate on top of the resource permission. Every route is tenant-scoped: a report
can only ever contain, and a history can only ever list, the caller's own data.

## 6. Console

**Reports → Reports & exports** lists the catalogue with classification badges,
offers CSV and print-ready-HTML generation per report, and shows the run history
with truncated integrity hashes.

## 7. Honest limitations

- Reports reflect **tenant data at the time of generation**; they are point-in-time.
- The rendered content is returned to the caller and **not stored server-side** —
  only its provenance and hash are persisted. Re-download means re-generate (and
  the hash lets you confirm equivalence).
- No binary PDF engine; print-ready HTML is the PDF path.
- No certification is claimed; these reports *support* audit and assurance
  workflows.

## 8. Evidence

- Domain tests: `packages/reporting/test/reporting.test.ts` (9) — CSV quoting,
  HTML escaping + provenance, hash stability, append-only ledger, tenant isolation.
- API tests: `services/api/test/reporting-api.test.ts` (6) — catalogue, CSV/HTML
  generation, RBAC (viewer denied, audit-trail owner/admin-only), isolation.
- Migration: `packages/data/migrations/0020_reporting.sql`.
