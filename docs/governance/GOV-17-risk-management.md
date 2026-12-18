# GOV-17 — Risk Management Policy

> See [README.md](./README.md) for the status legend and no-certification note.

## Purpose

Identify, assess, treat and monitor risk to the platform and to customers'
security posture.

## Policy & Controls

| Control | Status | Evidence |
|---|---|---|
| Quantified exposure/risk forecasting for customers | Implemented | `@offensor/forecast` (projections, exposure, tiers; `docs/FORECAST.md`) |
| Risk-based remediation prioritisation | Implemented | `@offensor/command` remediation board + forecast inputs |
| Platform readiness/risk self-assessment | Implemented | `docs/M8.6_READINESS_ASSESSMENT.md` (honest gap analysis) |
| Compliance posture tracking for customers | Implemented | Compliance Hub (`docs/` compliance/trust; M6) |
| Risk register for the platform itself | Partially implemented | Captured across the readiness assessment and this governance set's "gaps" sections; a single consolidated register is Planned |
| Risk treatment decisions recorded | Implemented | `docs/DECISIONS.md` |

## Responsibilities

Engineering maintains the risk-analytics products and the platform readiness
assessment; the business owns enterprise risk acceptance.

## Gaps & not-yet-done

- A single consolidated platform risk register (vs. distributed gap sections) is
  Planned.
