# Offensor — Product Catalog

_Last updated: 2026-12-16. Status is truthful; see `OFFENSOR_MASTER_EXECUTION_PLAN.md`._

Offensor is one integrated platform. Products share identity, tenancy, RBAC/ABAC,
assets, audit, events, the evidence backbone (Proof) and the orchestration
backbone (Engine).

| Product | Purpose | Status | Deep-dive |
| --- | --- | --- | --- |
| **Engine** | Authorised assessment orchestration across six domains; emits signed evidence. | ✅ backend+API+tests | [docs/ENGINE.md](docs/ENGINE.md) |
| **Arena** | Continuous validation: campaigns, posture snapshots, trends, honest peer benchmarking. | ✅ backend+API+tests | [docs/ARENA.md](docs/ARENA.md) |
| **Forecast** | Probabilistic posture projections, exposure outlook, readiness tiers. | ✅ backend+API+tests | [docs/FORECAST.md](docs/FORECAST.md) |
| **Proof** | Evidence backbone: sign/store/verify/score/map/export signed evidence; console. | ✅ backend+API+UI+tests | [docs/PROOF.md](docs/PROOF.md) |
| **Elite** | Expert-led engagement management: onboarding, planning, deliverables, remediation. | ⬜ planned (M7) | — |
| **Sovereign** | Private/in-country/air-gapped deployment, data residency, customer-managed keys. | ⬜ planned (M7, architecture-first) | — |
| **Labs** | Threat research: models, technique libraries, versioned research artefacts, validated publication. | ⬜ planned (M7) | — |
| **Trust Centre** | Governance: authorisation scopes surface, consent, risk acceptance, assurance docs. | 🟡 scopes live in Engine; surface planned (M6) | — |
| **Compliance Hub** | Framework libraries, control/evidence mapping, assessments, gap analysis, reporting. | 🟡 framework catalogue + mapping live in Proof; hub planned (M6) | — |
| **Partners** | Multi-tenant partner/MSSP delivery: partner orgs, customer portfolios, white-label. | ⬜ planned (M7; org model exists) | — |

## Responsibilities (target scope)

Each product's full responsibility list is in the founder directive (Part 2) and
is tracked as acceptance criteria per milestone in `docs/BACKLOG.md`. Products
marked ⬜/🟡 are documented here so the catalog is complete, but are **not** built
yet and are not represented as operational anywhere in the product or docs.

## Honesty rules for this catalog
- A product is ✅ only when it has a real backend, API, automated tests, and
  (for customer-facing claims) a UI.
- 🟡 means partial foundations exist (named precisely).
- ⬜ means not started; only a plan exists.
- Integration points awaiting external credentials are labelled as such.
