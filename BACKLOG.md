# Offensor — Backlog (root status board)

_Last updated: 2026-12-18 · full suite green (typecheck + build + Postgres/RLS tests + console visual review)._

This is the top-line status board. The **detailed, line-item register** lives in
[`docs/BACKLOG.md`](docs/BACKLOG.md); the strategy and roadmap live in
[`OFFENSOR_MASTER_EXECUTION_PLAN.md`](OFFENSOR_MASTER_EXECUTION_PLAN.md).

| Milestone | Status |
| --- | --- |
| M0 — Shared foundations (platform-core, data+RLS, iam, assets, audit, evidence-schema, api, design-system) | ✅ |
| M1 — Offensor Proof (backend + API + web console + CLI + E2E) | ✅ |
| M2 — Offensor Engine (authorised orchestration, safe modules, safety kernel) | ✅ |
| M3 — Offensor Arena (campaigns, snapshots, trends, honest benchmarking) | ✅ |
| M4 — Offensor Forecast (tiers, projections, exposure; honest) | ✅ |
| M5 — Unified web console (premium shell + data-connected product UIs) | ✅ |
| M6 — Compliance Hub + Trust Centre (backend + API + console UI + tests) | ✅ |
| M7 — Elite · Labs · Sovereign · Partners | ✅ |
| M8 — DarkWatch, integration framework, AI intel, admin & enterprise readiness | ✅ |
| M9 — Command Centre (aggregation, notifications, remediation, console) | ✅ |
| M10 — CTEM + External Attack Surface Management (`@offensor/exposure`) | ✅ |

Branches/PRs: M1 `claude/m1-proof` (#1) · M2 `claude/m2-engine` (#2) · M3
`claude/m3-arena` (#3) · M4 `claude/m4-forecast` (#4) · master docs
`claude/m5-master-plan` (#5) · M5 console `claude/m5-console` — stacked, each
targeting the previous; merge into `main` in order.

Honesty: a milestone is ✅ only when implemented, integrated, tested and pushed.
Integration boundaries awaiting credentials are labelled as such, never
operational.
