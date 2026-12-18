# GOV-14 — Third-Party / Vendor Risk Management Policy

> See [README.md](./README.md) for the status legend and no-certification note.

## Purpose

Manage the risk introduced by third-party services, data providers and
integrations.

## Policy & Controls

| Control | Status | Evidence |
|---|---|---|
| Controlled integration framework (registry, gateway, orchestrator, normalisation) | Implemented | `docs/INTEGRATIONS.md`; M8.3 |
| Provider isolation behind a typed SDK boundary | Implemented | Provider SDK; DarkWatch provider health (`/darkwatch/providers/:key/health`) |
| Integration job events are append-only (auditable provider interactions) | Implemented | `integration_job_events` append-only (GOV-10) |
| Provider/data classification and minimal-indicator handling | Implemented | DarkWatch classification handling (`docs/DARKWATCH.md`) |
| No secrets or personal data sent to external AI providers | Implemented | AI layer calls no external provider (`docs/AI_THREAT_INTEL.md`; M8.4 review) |
| Vendor security assessment & onboarding process | Policy commitment | Documented here; executed per vendor |
| Dependency (software supplier) hygiene | Partially implemented | Pinned workspace deps (GOV-08/09); automated SCA Planned |

## Responsibilities

Engineering owns the integration boundary and provider isolation; the business
owns vendor due-diligence and contracts.

## Gaps & not-yet-done

- Formal vendor-assessment records are a business process artifact.
- Automated supplier (dependency) CVE scanning is Planned.
