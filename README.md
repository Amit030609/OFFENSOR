# Offensor Platform

> We play the attacker. You win.

The Offensor product ecosystem: an autonomous (human-approved) adversary that
tests continuously, an arena that scores your defence, and signed evidence any
machine can verify.

This is a greenfield monorepo built milestone by milestone. Nothing here is
claimed "done" until it is implemented **and** tested. Live deployments and
credentialed external integrations are tracked as **blocked** in
[`docs/BACKLOG.md`](docs/BACKLOG.md) until they can be genuinely stood up.

## Products

| Product | Role in the ecosystem |
|---|---|
| **Engine** | Orchestrates authorised assessment & validation: Discover → Assess → Validate → Prove → Remediate → Retest, across six domains. |
| **Arena** | Red-vs-blue adversarial validation, scored every round. |
| **Forecast** | Models attacker capability (Assisted → Frontier) and exposure. |
| **Proof** | The evidence backbone: signed, machine-readable `offensor.evidence/v1` records + the Offensor Score. |
| **Elite** | Expert-led engagement management (red team, TLPT, purple team, exercises). |
| **Sovereign** | In-country / private-cloud / air-gapped deployment management. |
| **Labs** | Research, attacker models, and governance of the Evidence Schema. |
| **Trust Centre** | Customer authorisations, approvals, residency, licence status. |
| **Compliance Hub** | Evidence-to-control mapping across regulatory frameworks. |
| **Partners** | Multi-tenant, white-label channel for MSSPs, telcos, insurers. |

## Architecture at a glance

- **Proof** is the common *evidence* backbone — every product emits Evidence
  Schema records into it.
- **Engine** is the common *orchestration/execution* backbone.
- All products share one identity, permission, tenant, asset, event, audit and
  integration model (`packages/*`).

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Offensor Proof (M1 — shipped)

The first complete customer-facing product: signed evidence ingestion,
versioned storage under per-tenant RLS, cryptographic verification, control
mapping, the Offensor Score, verifiable exports, and a premium web console.
Private signing keys are envelope-encrypted and never leave the server.

- Product guide, security model, run & deploy steps: [`docs/PROOF.md`](docs/PROOF.md)
- Screenshots of the working console: [`docs/screenshots/`](docs/screenshots/)
- Verify an exported package offline: `node packages/proof/dist/cli/verify.js <package>.json`

## Offensor Engine (M2 — shipped)

The orchestration backbone: authorised, scoped, logged assessment runs across
the six domains (Discover → Assess → Validate → Prove → Remediate → Retest),
executing **safe reference modules only** and emitting signed evidence into
Proof. A deterministic safety kernel enforces the governing authorisation scope
at creation and before/between every step, with an emergency stop; live
exploitation is registered but gated.

- Product guide, modules, API and safety kernel: [`docs/ENGINE.md`](docs/ENGINE.md)

## Offensor Arena (M3 — shipped)

Continuous validation & benchmarking over signed evidence: campaigns group
Engine runs, immutable snapshots capture the Offensor Score over time, trends
show movement, and peer benchmarks are anonymised, aggregate-only and
cohort-gated (no manufactured "industry average").

- Product guide, grades, honest benchmarking and API: [`docs/ARENA.md`](docs/ARENA.md)

## Offensor Forecast (M4 — shipped)

Predictive cyber-risk intelligence, stated honestly: readiness tiers, scenario
score projections (hold/trend, confidence-rated) and an exposure outlook over
your own posture history and current evidence. Every projection is labelled a
projection with its assumption and a disclaimer — never presented as fact.

- Product guide, method and API: [`docs/FORECAST.md`](docs/FORECAST.md)

## Unified console (M5 — shipped)

One premium operator surface over every shipped product. `apps/console` presents
Proof, Engine, Arena and Forecast behind a single application shell — product
switcher, contextual nav, org/user chips — built entirely on the design-system
tokens. Every screen is wired to the live `/api` gateway (auth → RBAC/ABAC →
tenant isolation → audit); visualisations are strictly data-backed, actions call
the real backend, sample data is labelled `(Demo)`, and the gated Engine
capability is shown as a `Gated` step, never executed. Responsive and
keyboard-accessible.

- Console guide, screens and honesty guarantees: [`docs/CONSOLE.md`](docs/CONSOLE.md)
- Visual review (desktop + mobile): [`screenshots/console/`](screenshots/console/)

## Safety model (non-negotiable)

Offensor operates offensive capability **only** within explicit, signed
authorisation. The platform implements scope enforcement, human approval gates,
rate limits, emergency stop, and full audit trails. This codebase ships **safe
reference assessment modules only** (read-only discovery, posture/config
analysis, crypto inventory, controlled AI-agent evaluation in authorised
environments). It does **not** implement autonomous exploitation, persistence,
propagation, or any action against systems outside a signed scope. Live
exploitation remains behind authorised-operator controls and validated external
integrations. See [`OFFENSOR_SECURITY_MODEL.md`](OFFENSOR_SECURITY_MODEL.md).

## Repository layout

```
packages/
  platform-core/     ULID/typed ids, Result, error taxonomy, tenant context
  data/              Postgres + RLS, migrations, repositories, tenant-db
  iam/               auth, sessions, RBAC + ABAC, authorize()
  assets/ audit/     shared asset model; immutable audit log + event bus
  evidence-schema/   offensor.evidence/v1: types, validation, Ed25519 + Merkle (dependency-free crypto)
  proof/             Proof backend: sign/store/verify/score/export evidence
  engine/            Engine: authorised, scoped assessment orchestration (safe reference modules)
  arena/             Arena: continuous validation, posture snapshots, campaigns, honest benchmarking
  forecast/          Forecast: probabilistic posture projections, exposure outlook, readiness tiers
  design-system/     Offensor brand tokens, fonts, logo, primitives
services/
  api/               HTTP gateway: /auth, /assets, /proof/*, /engine/*, /arena/*, /forecast
apps/
  proof-web/         Offensor Proof customer console (React + Vite SPA)
  console/           Unified platform console over Proof/Engine/Arena/Forecast
docs/
  PROOF|ENGINE|ARENA|FORECAST|CONSOLE.md   per-product deep-dives
  DECISIONS.md       architecture decision records (ADRs)
  BACKLOG.md         detailed, line-item completion register
```

## Master documents (repo root)

- [`OFFENSOR_MASTER_EXECUTION_PLAN.md`](OFFENSOR_MASTER_EXECUTION_PLAN.md) — canonical status, gaps & roadmap
- [`OFFENSOR_PRODUCT_CATALOG.md`](OFFENSOR_PRODUCT_CATALOG.md) · [`OFFENSOR_ARCHITECTURE.md`](OFFENSOR_ARCHITECTURE.md) · [`OFFENSOR_SECURITY_MODEL.md`](OFFENSOR_SECURITY_MODEL.md)
- [`OFFENSOR_DESIGN_SYSTEM.md`](OFFENSOR_DESIGN_SYSTEM.md) · [`OFFENSOR_CUSTOMER_JOURNEY.md`](OFFENSOR_CUSTOMER_JOURNEY.md)
- [`OFFENSOR_TEST_STRATEGY.md`](OFFENSOR_TEST_STRATEGY.md) · [`OFFENSOR_DEPLOYMENT_GUIDE.md`](OFFENSOR_DEPLOYMENT_GUIDE.md) · [`OFFENSOR_COMMERCIAL_READINESS.md`](OFFENSOR_COMMERCIAL_READINESS.md)
- [`BACKLOG.md`](BACKLOG.md) — top-line status board

## Development

```bash
pnpm install
pnpm -r test        # run every package's tests
pnpm -r typecheck
```

Requires Node >= 22 and pnpm 10.
