# Offensor — Master Execution Plan

_Last updated: 2026-12-17 · Canonical status source for the Offensor platform._

This document is the single truthful record of what Offensor **is today**, what
it **must become**, and the **prioritised, acceptance-gated roadmap** to get
there. It is maintained alongside the code. Where a previous progress report and
this document disagree, **this document and `docs/BACKLOG.md` win**.

> **Honesty gate.** Nothing is marked complete here unless it is implemented,
> integrated, tested (automated), and committed. Integration boundaries that
> await external credentials are labelled *awaiting credentials*, never
> *operational*. No fabricated data, metrics, certifications or test results.

---

## 1. Product inventory & current status (audited)

The platform is a pnpm monorepo: `packages/*` (domains), `services/*` (gateway),
`apps/*` (web). Postgres 16 with per-tenant Row-Level Security; dependency-free
crypto on Node built-ins. **233 automated tests green** at the time of writing
(`pnpm -r --workspace-concurrency=1 test`).

### Shared foundations (M0) — ✅ complete, tested
| Package | Role | Tests |
| --- | --- | --- |
| `platform-core` | ULID/typed ids, Result, error taxonomy, tenant context | 8 |
| `data` | Postgres pool (app/owner), migrations, RLS tenant-db, repositories | 8 |
| `iam` | password hashing, sessions, RBAC, ABAC, `authorize()` | 41 |
| `assets` | shared asset model | (in assets) 6 |
| `audit` | immutable audit log + event bus | 12 |
| `evidence-schema` | `offensor.evidence/v1`: canonicalisation, SHA-256+Merkle, Ed25519, score | 54 |
| `design-system` | brand tokens, fonts, logo, `ofs-*` primitives | 11 |
| `services/api` | HTTP gateway: bearer→session→role→ABAC subject, audit/events | 34 (all products) |

### Products
| # | Product | Backend domain | API | UI | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | **Engine** | `@offensor/engine` | `/engine/*` | `apps/console` | ✅ backend+API+tests (23) + console UI |
| 2 | **Arena** | `@offensor/arena` | `/arena/*` | `apps/console` | ✅ backend+API+tests (10) + console UI |
| 3 | **Forecast** | `@offensor/forecast` | `/forecast` | `apps/console` | ✅ backend+API+tests (9) + console UI |
| 4 | **Proof** | `@offensor/proof` | `/proof/*` | `apps/proof-web` + `apps/console` | ✅ backend+API+tests (17+9) + console UI |
| 5 | **Elite** | `@offensor/elite` | `/elite/*` | `apps/console` | ✅ backend+API+tests (10+API) + console UI |
| 6 | **Sovereign** | `@offensor/sovereign` | `/sovereign/*` | `apps/console` | ✅ backend+API+tests (9+3) + console UI (governance + rendered deploy config) |
| 7 | **Labs** | `@offensor/labs` | `/labs/*` | `apps/console` | ✅ backend+API+tests (6+3) + console UI |
| 8 | **Trust Centre** | `@offensor/trust` | `/trust/*` | `apps/console` | ✅ backend+API+tests (7+API) + console UI |
| 9 | **Compliance Hub** | `@offensor/compliance` | `/compliance/*` | `apps/console` | ✅ backend+API+tests (12+API) + console UI |
| 10 | **Partners** | `@offensor/partners` | `/partners/*` | `apps/console` | ✅ backend+API+tests (19+8) + console UI (portfolio + customer-controlled delegation; no RLS bypass) |
| 11 | **DarkWatch** | `@offensor/darkwatch` | `/darkwatch/*` | `apps/console` | ✅ backend+API+tests (22+5) + console UI (4 screens). Lawful provider framework (11 licensed + simulated demo); real providers awaiting credentials, demo data flagged; no cleartext creds; ADR-014 |
| 12 | **Command Centre** | `@offensor/command` | `/command/*` | `apps/console` | ✅ M9: read-only composition over every product — unified overview (exec⇄technical), consolidated findings, transparent risk prioritisation, cross-product search, persisted real-event notifications + append-only remediation tracking. backend+API+tests (14+7) + console UI (6 screens); migration 0015 (RLS-forced); reuses each product's read model, invents no data. See `docs/COMMAND_CENTRE.md` |
| — | **Integration framework** | `@offensor/integrations` | `/integrations/*` | `apps/console` | ✅ M8.3: unified connector registry (16 real + simulated demo), adapter SDK, isolated gateway (operational-gate, hard timeout, error containment), job orchestrator (ingest/dispatch + append-only event log), results normalisation + findings de-dup. backend+API+tests (26) + console UI (3 screens: Marketplace, Ingested findings, Activity); migration 0017 (RLS-forced). Real connectors `awaiting_credentials` until an operator provisions them; no secrets stored (opaque `credential_ref` only); gateway refuses non-operational connectors; demo data flagged. See `docs/INTEGRATIONS.md` |
| — | **AI threat intel** | `@offensor/intel-ai` | `/intel/*` | `apps/console` | ✅ M8.4: epistemically honest threat-intel layer. **Deterministic** engine over real DarkWatch intel + integration findings → typed, cited claims (`source_fact`/`correlated_indicator`/`inference`/`hypothesis`), cross-source correlations, MITRE ATT&CK mapping (inference-only) and conservative hypotheses — never fabricating facts, sources, attribution or certainty. Optional model provider (Anthropic/OpenAI/Azure/Bedrock/Vertex) is `awaiting_credentials` until an operator provisions an opaque handle; a model only re-narrates, never changes a finding. backend+API+tests (19+6) + console UI (2 screens: Briefs, Model providers); migration 0018 (RLS-forced, briefs append-only). See `docs/AI_THREAT_INTEL.md` |

### Security domains (assessment coverage, via Engine safe modules)
Web & API ✅ · Identity & Cloud ✅ · AI Agents ✅ (scope-gated) · Quantum
Exposure ✅ · Human Layer ✅ · OT & Critical Infrastructure ✅ — all as
**read-only safe reference modules**; live exploitation is gated.

---

## 2. Architecture & dependencies

```
platform-core ─┬─> data ─┬─> iam ───────────────┐
               │         ├─> assets             │
               │         └─> audit              ├─> services/api ─> apps/* (web)
evidence-schema ┴─> proof ─┬─> engine ──────────┤
                           ├─> arena ───────────┤
                           └─> forecast ────────┘   (forecast depends on arena+proof)
```

- **Proof** is the common *evidence* backbone; every product emits
  `offensor.evidence/v1` records that Proof signs, stores and verifies.
- **Engine** is the common *orchestration/execution* backbone.
- **Arena** builds on Proof+Engine; **Forecast** builds on Arena+Proof.
- All products share one identity, tenancy, RBAC/ABAC, asset, audit, event and
  (soon) notification/integration model. See `OFFENSOR_ARCHITECTURE.md`.

---

## 3. Product-to-product integration requirements

| From → To | Integration |
| --- | --- |
| Engine → Proof | each finding ingested as a signed evidence record (`source: engine`) ✅ |
| Arena → Proof/Engine | snapshots score Proof evidence; campaigns group Engine runs ✅ |
| Forecast → Arena/Proof | projections from snapshot history + current evidence ✅ |
| Compliance Hub → Proof | adoptions + control ownership overlay the evidence→control coverage Proof computes; immutable assessments ✅ |
| Trust Centre → Engine | Trust Centre reads Engine authorisation scopes (single source of truth) for its authorisations surface ✅ |
| Trust Centre → Proof | assurance documents snapshot the Offensor Score, evidence totals and framework coverage ✅ |
| Partners → all | partner org → explicitly-linked customer tenants; consent-scoped portfolio roll-ups and customer-granted, revocable delegations for tenant data; every cross-tenant read runs inside the customer's RLS context (no super-tenant, no bypass) ✅ |
| Elite → Engine/Proof | engagements link authorised scopes; overview rolls up runs→findings; deliverables reference evidence ✅ |
| Labs → Engine/Proof | advisories keyed to Engine assessment domains; may cite the org's own signed Proof evidence ✅ |
| Sovereign → platform | governs residency/deployment declarations, flags out-of-region subprocessors, renders a deployment config artifact (honest: declared/attested, not enforced here) ✅ |
| DarkWatch → Partners | `darkwatch` is a delegatable product; customers grant partners revocable, audited read access under the same delegation model ✅ |
| DarkWatch → Command Centre | exposure findings feed the unified org risk view via the Command Centre's consolidated findings, risk prioritisation and posture panels ✅ (M9). |
| DarkWatch + Integrations → AI threat intel | the AI threat-intel layer correlates exposure intelligence and normalised integration findings into typed, cited briefs with MITRE ATT&CK mapping ✅ (M8.4) — deterministically, never fabricating |

---

## 4. Gap analysis

### Engineering gaps
- ~~No unified **web console**~~ — ✅ resolved in M5: `apps/console` is one shell over Proof/Engine/Arena/Forecast, wired to the live API.
- **Public website** — ✅ build complete (website workstream W1–W6): `apps/website`
  is a static, prerendered, SEO-ready brand site on the real design system and the
  approved "precision-instrument" design foundation (see `docs/WEB_DESIGN_SYSTEM.md`).
  **35 prerendered routes**: homepage, platform overview, all twelve product pages,
  a solutions hub + 6 outcome pages, an industries hub + 5 sector pages, technology,
  AI, security & trust, integrations, partners, resources and company pages, and a
  **working** contact/demo form backed by a real endpoint (`POST /leads` →
  `website_leads`, migration 0016) with validation, honeypot and rate limiting.
  Includes JSON-LD structured data, per-page meta/robots, a prioritised sitemap,
  accessibility (focus, reduced-motion, skip link, one-h1) and provider-agnostic
  analytics readiness (no cookies, no third-party tracker). All content is honest:
  no fabricated metrics, customers, certifications or integrations. **Production
  deployment remains blocked** on founder-only actions — the GitHub default branch
  (still `claude/verify-access`, must become `main`) and Cloudflare credentials/DNS
  — documented precisely in `docs/DEPLOYMENT_BLOCKERS.md`. A completed build is not
  a completed deployment. See `docs/WEBSITE.md`.
- No **sign-up/onboarding** UI, or account/subscription administration UI. _(M8)_
- Compliance Hub (`@offensor/compliance`) and Trust Centre (`@offensor/trust`): ✅ delivered (M6).
- Elite (`@offensor/elite`), Labs (`@offensor/labs`), Sovereign (`@offensor/sovereign`) and Partners (`@offensor/partners`): ✅ delivered (M7 complete — all four products backend+API+console+tests).
- ~~No notification subsystem~~ — ✅ delivered (M9.2: persisted real-event notifications). ~~No integration/connector framework~~ — ✅ delivered (M8.3: `@offensor/integrations` — registry, gateway, orchestrator, normalisation, de-dup, marketplace). ~~No AI threat-intelligence layer~~ — ✅ delivered (M8.4: `@offensor/intel-ai` — deterministic, typed+cited briefs, cross-source correlation, MITRE ATT&CK mapping, optional awaiting-credentials model provider; never fabricates). _(M8)_

### UI/UX gaps
- ~~Single product console; no shared shell / product switcher~~ — ✅ resolved in M5. Still outstanding: global search, command palette, notifications centre, an org *switcher* for multi-org users. _(M8)_
- ~~No design-system coverage for tables, drawers, filters, empty/error/loading states~~ — ✅ the console adds all of these on design-system tokens.
- No data-visualisation layer (attack-surface maps, posture trends, coverage heatmaps) — must be backed by real data only.

### Security & compliance gaps
- Strong core (RLS FORCE, RBAC+ABAC, Ed25519, envelope-encrypted keys, audit). Pending: session signing key is ephemeral in dev (needs `OFFENSOR_SESSION_SIGNING_KEY` in prod), dependency/supply-chain scanning in CI, rate limiting at the gateway, structured logging/metrics.
- No real compliance content library (frameworks are a small seeded catalogue; full libraries must be sourced & versioned, never invented).

### Testing gaps
- No frontend component tests, no browser E2E beyond the Proof journey, no accessibility/performance tests, no CI pipeline in-repo.

### Deployment gaps
- No containerisation, health checks, observability, migration automation in CI, or deployment/rollback docs beyond this plan set.

---

## 5. Prioritised roadmap (acceptance-gated)

Order adjusted from the founder's suggested order to respect dependencies and to
front-load the UI transformation that unlocks end-to-end customer value across
the four shipped backends.

| Milestone | Scope | Acceptance (summary) |
| --- | --- | --- |
| **M0–M4** | Foundations, Proof, Engine, Arena, Forecast | ✅ done: backend+API+tests; Proof has a console |
| **M5 — Unified Console (UI transformation)** | `apps/console`: shared shell (product switcher, contextual nav, org/user chips, skip link, auth gate), design-system-only styling, real data-connected screens for Proof/Engine/Arena/Forecast, empty/loading/error states, responsive + a11y | ✅ done: premium shell + real workflows per shipped product wired to the live `/api` gateway, browser-reviewed at desktop+mobile (22 screenshots), 11 component/session smoke tests, typecheck+build green. Deferred to M8: global search, command palette, notifications centre, org *switcher* (single-org login works today) |
| **M6 — Compliance Hub + Trust Centre** | `@offensor/compliance` (assessments, control ownership, gap analysis, evidence mapping over Proof) + `@offensor/trust` (authorisation scopes surface, consent, risk acceptance, assurance docs) + API + console UIs | backend+API+tests; console workflows; frameworks sourced & versioned, not invented |
| **M7 — Elite, Sovereign, Labs, Partners** | engagement mgmt; sovereign deployment config/architecture; research library; partner portfolio + customer-controlled delegation | ✅ done: all four products shipped backend+API+console+tests. Partners uses a portfolio + customer-controlled delegation model — consent-scoped visibility, revocable per-tenant delegations, every cross-tenant read inside the customer's RLS context (no super-tenant/bypass; ADR-0019). Sovereign delivered as governance + rendered config where infra is unavailable |
| **M8 — Unified experience & commercial readiness** | onboarding journey, account/subscription admin, entitlements, public website, notifications, reporting/exports, observability, CI/CD, deployment guide, performance baselines | end-to-end customer journey tested; commercial-readiness checklist per product |

Each milestone follows the execution method in §11 of the founder directive:
inspect → scope → backend → DB → API → UI → integrate → test → security review →
visual review → docs → commit/push → truthful report → next.

---

## 6. Acceptance criteria per product (abridged)

Full criteria tracked per milestone in `docs/BACKLOG.md`. Universal gate: real
frontend→API→authz→logic→DB→audit→response→UI chain; no dead buttons; no fake
data; RBAC+ABAC enforced and tested; tenant isolation tested; empty/loading/error
states; docs accurate; known limits disclosed; committed & pushed.

---

## 7. Deployment & commercial readiness

Tracked in `OFFENSOR_DEPLOYMENT_GUIDE.md` and `OFFENSOR_COMMERCIAL_READINESS.md`.
Both start from the honest current state (no live deployment; integration
boundaries await credentials) and define what must exist for trial, paid,
enterprise, partner and sovereign tiers.

---

## 8. Companion documents

- `OFFENSOR_PRODUCT_CATALOG.md` — every product, purpose, status, responsibilities.
- `OFFENSOR_ARCHITECTURE.md` — system design, shared models, data flow, security architecture.
- `OFFENSOR_DESIGN_SYSTEM.md` — brand, tokens, components, the UI transformation spec.
- `OFFENSOR_CUSTOMER_JOURNEY.md` — discovery → onboarding → first value → ongoing use.
- `OFFENSOR_SECURITY_MODEL.md` — tenancy, authz, crypto, safety kernel, threat model.
- `OFFENSOR_TEST_STRATEGY.md` — the test pyramid, journeys, fixtures, gates.
- `OFFENSOR_DEPLOYMENT_GUIDE.md` — environments, config, migrations, observability.
- `OFFENSOR_COMMERCIAL_READINESS.md` — tiers, entitlements, checklists.
- `docs/*` — per-product deep-dives (PROOF, ENGINE, ARENA, FORECAST, …) and ADRs.

---

## Repository audit — 2026-12-16 (definitive directive)

Verified against the live repository, not prior reports:

- **Branches:** `main` (holds M0 foundations), `claude/verify-access` (the repo's
  current default branch), and the linear feature stack
  `claude/m1-proof → m2-engine → m3-arena → m4-forecast → m5-master-plan → m5-console`.
- **PRs #1–#6:** all open, `mergeable=true`, `mergeable_state=clean`. Bases/heads
  confirmed correct and stacked. `main` is an ancestor of every branch up to
  `claude/m5-console` (strictly linear — integration cannot conflict).
- **Integrated tip (`claude/m5-console`) validated locally:** `pnpm -r typecheck`,
  `pnpm -r build`, and `pnpm -r test` (**244 tests**) all green against a real
  Postgres with RLS. No secrets are committed (`.env` is gitignored and absent
  from every tracked tree).
- **CI established:** `.github/workflows/ci.yml` + `scripts/db/bootstrap.sql`
  (ADR-0014). CI runs the full gate against an ephemeral Postgres 16.
- **Milestone truth:** M0–M5 are implemented, tested and integrated into `main`
  (PRs #1–#6 merged in dependency order; ADR-0014). **M6 (Compliance Hub + Trust
  Centre) is implemented, tested and on `claude/m6-compliance-trust`** awaiting
  merge (ADR-0015): `@offensor/compliance` and `@offensor/trust` backends,
  migration 0009 (RLS), `/compliance/*` + `/trust/*` API with RBAC, and both
  console screens are live and data-connected. M7–M8 remain the roadmap below.

### Default branch
The repository's default branch is `claude/verify-access`; all planning docs and
the PR stack treat `main` as the integration trunk. Switching the default to
`main` is **recommended and documented here** but deferred to an explicit
go-ahead, because it is a repository-wide setting that also affects how fresh
cloud sessions check the project out.

### Acceptance criteria (M6–M8)
- **M6 ✅ (delivered):** Compliance Hub + Trust Centre — backend packages
  (`@offensor/compliance`, `@offensor/trust`) + migration 0009 (ENABLE+FORCE RLS,
  append-only snapshots) + `/compliance/*` and `/trust/*` API (RBAC/ABAC) +
  console UIs + tests (12 compliance, 7 trust, 6 API, all green). Genuine
  integration with Proof (finding → evidence → control coverage → adoptions &
  ownership → governance) and Engine (authorisations surface reads scopes), not
  diagrams. Demo seed exercises the full flow; desktop/mobile visual review done.
- **M7:** Elite, Sovereign, Labs, Partners — each with real backend + API + UI +
  tests, integrated with shared identity/assets/evidence/audit; Sovereign as
  architecture + configuration where infrastructure is unavailable.
- **M8:** public website, self-service onboarding, global search/command
  palette/notifications, org/user admin, entitlements, reporting, observability,
  deployment automation, commercial-readiness documentation — all customer
  journeys tested end to end.
