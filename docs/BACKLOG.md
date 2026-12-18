# Offensor Platform — Live Backlog & Completion Register

This file is the **single source of truth for status**. A capability is only
marked ✅ Done when it is implemented *and* has passing automated tests in the
repo. Anything needing infrastructure, credentials or external services that
cannot be genuinely stood up here is marked 🚧 Blocked, never Done.

Status legend: ✅ Done · 🟡 In progress · ⬜ Not started · 🚧 Blocked (needs infra/creds)

_Last updated: 2026-12-17 · whole monorepo gate: typecheck + build + **359 tests** green (+ full Playwright customer-journey E2E)_

## M0 — Shared foundations
| Item | Status | Notes |
|---|---|---|
| Monorepo + toolchain (pnpm, TS, vitest) | ✅ | Workspace, strict base tsconfig; gate green |
| `@offensor/platform-core` | ✅ | ULID/typed ids, Result, error taxonomy, tenant context, clock (8 tests) |
| Multi-tenant data core + migrations | ✅ | `@offensor/data`: Postgres RLS (ENABLE+FORCE), app/owner roles, migration runner, withTenant/withAdmin (8 isolation tests vs real DB) |
| Secure DB design + tenant isolation | ✅ | Default-deny, WITH CHECK anti-forgery, FORCE RLS binds owner, exact-match boundary — all tested |
| IAM: RBAC | ✅ | `@offensor/iam` roles→permissions, wildcard matching (7 tests) |
| IAM: ABAC | ✅ | Deny-overrides policy engine, tenant + clearance baselines (8 tests) |
| IAM: authN (passwords, sessions) | ✅ | scrypt creds, Ed25519 signed sessions w/ revocation, anti-enumeration login (DB-tested) |
| IAM: authorize() = RBAC ∧ ABAC | ✅ | Single decision point (7 tests) |
| IAM: SSO (OIDC/SAML with real IdP) | 🚧 | Needs IdP tenant + client credentials |
| Org / user / membership model | ✅ | organizations, workspaces, users, org_memberships; membership isolation DB-tested |
| Shared asset model | ✅ | `@offensor/assets`: tenant-scoped inventory (10 kinds, classification, filters, archive); RLS isolation tested |
| Audit log (append-only) | ✅ | `@offensor/audit`: RLS + DB trigger immutability + app-role REVOKE; tamper attempts rejected (tested both layers) |
| Event bus | ✅ | In-process typed bus + transactional outbox (domain_events) with at-least-once drain; isolation tested |
| Notification + workflow engine | ⬜ | Deferred to a later milestone |
| API gateway | ✅ | `@offensor/api`: dependency-free HTTP core, bearer auth → session → role → ABAC subject, authorize() on every route, audit + events; 11 E2E tests over real HTTP + DB |
| Design system — brand tokens | ✅ | `@offensor/design-system`: real offensor.com palette (verbatim) + Geist, typed tokens ↔ CSS vars (consistency + WCAG contrast tested) |
| Design system — primitives (buttons, tables, status) | ✅ | Pill buttons, cards, severity pills, tables, forms, obsidian app shell w/ real logo, responsive; rendered gallery verified |

## M1 — Offensor Proof (complete product)

### Evidence schema (`@offensor/evidence-schema`) — the open backbone
| Item | Status | Notes |
|---|---|---|
| Canonical `offensor.evidence/v1` schema preserved | ✅ | Copied verbatim from offensor.com |
| TypeScript types for a record | ✅ | `src/types.ts`, mirrors the JSON Schema |
| JSON-Schema validation | ✅ | Ajv 2020 against the published schema |
| Deterministic canonicalisation (JCS-style) | ✅ | `src/canonical.ts`; key-order + non-finite rejection |
| SHA-256 evidence hashing + Merkle root | ✅ | v1 reference construction; order/kind/content sensitive |
| Ed25519 signing + verification | ✅ | Node built-in crypto; round-trip + tamper vectors |
| Key management + rotation (KeyRing) | ✅ | `off1:` fingerprints, PEM round-trip, rotation-aware trust store |
| Offensor Score calculation | ✅ | Documented reference model `offensor.score/v1` (0–1000), transparent components |

### Proof backend (`@offensor/proof`) — evidence made operational
| Item | Status | Notes |
|---|---|---|
| Persistence (migration 0004, RLS) | ✅ | signed records + versions, keys, retests, exports, framework catalogue; all tenant tables ENABLE+FORCE RLS |
| KMS — private-key envelope encryption | ✅ | AES-256-GCM under env master key; secrets table REVOKED from app role; control-plane only |
| Signing-key lifecycle | ✅ | ensure / rotate (non-destructive) / revoke; one active key per tenant |
| Evidence ingestion (validate→sign→persist) | ✅ | from engine/arena/elite/manual; version supersede; audit + event |
| Repository: search / filter / classification | ✅ | full-text + severity/status/source/asset/classification, paged |
| Lifecycle & version history | ✅ | current flag, supersedes chain, version list |
| Verification (integrity + key trust) | ✅ | signature + Merkle tamper detection; revoked-key flagging reported separately |
| Retest / remediation history | ✅ | append-only (DB trigger), auto-incrementing rounds |
| Freshness / validity indicators | ✅ | documented fresh/aging/stale thresholds |
| Framework / control mapping | ✅ | coverage per framework + unmapped-control surfacing |
| Export + downloadable packages | ✅ | portable bundle (public keys only), bundle SHA-256, manifest |
| Verification API + offline CLI | ✅ | `offensor-verify` verifies a package with no DB/secrets |
| Full audit history & access controls | ✅ | every mutation audited; RBAC/ABAC enforced at the API |

### Proof API (`@offensor/api`) & console (`@offensor/proof-web`)
| Item | Status | Notes |
|---|---|---|
| `/proof/*` routes (auth→RBAC→ABAC→audit) | ✅ | overview, evidence, verify, versions, retests, score, frameworks, mapping, keys, exports; 9 E2E tests |
| Overview dashboard | ✅ | Offensor Score gauge, severity distribution, freshness, status, key status |
| Evidence repository | ✅ | search + filters, paged table |
| Evidence detail & verification viewer | ✅ | live crypto verify banner, hashes, artefacts, attack path, controls, versions, retests, raw JSON |
| Evidence timeline / version history | ✅ | per-finding versions + retest timeline |
| Offensor Score visualisation | ✅ | donut gauge + transparent model explainer |
| Framework/control mapping screen | ✅ | per-framework coverage + unmapped |
| Export centre | ✅ | build & download verifiable packages |
| Admin / key management | ✅ | rotate/revoke, public PEM only (403-aware) |
| Demo data + E2E customer journey | ✅ | labelled Meridian demo tenant; Playwright login→verify→export journey; 10 screenshots in `docs/screenshots` |
| Private keys never exposed to browser | ✅ | envelope-encrypted at rest; API returns public keys only |

## M2 — Offensor Engine (shipped)
| Item | Status | Notes |
|---|---|---|
| Authorisation scopes + lifecycle | ✅ | `@offensor/engine` draft→active→revoked/expired, named approver, time window; tenant RLS (migration 0005) |
| Deterministic safety kernel | ✅ | scope enforced at creation + before/between every step; emergency stop re-read per step; every decision audited |
| Run lifecycle + orchestrator | ✅ | draft→running→completed/failed/stopped across Discover→…→Retest; emits signed Proof evidence (`source: engine`) |
| Safe reference modules (6 domains) | ✅ | headers, TLS, exposed-paths, IAM exposure, quantum crypto inventory, OT passive visibility, human posture, AI prompt-injection (scope-gated) — all read-only |
| Live exploitation gated | ✅ | `web.exploit-validate` registered but never executed; orchestrator records a `gated` step |
| `/engine/*` API routes | ✅ | scopes + runs (list/create/get/approve/revoke/execute/stop); RBAC `assessment:*` + ABAC + audit |
| Engine tests | ✅ | 23 package tests + Engine API E2E (scope/run lifecycle, controlled execution with verifiable findings, stop, RBAC, tenancy) |

## M3 — Offensor Arena (shipped)
| Item | Status | Notes |
|---|---|---|
| Campaigns (group runs) | ✅ | `@offensor/arena` create/add-run/close/list; tenant RLS (migration 0006) |
| Immutable posture snapshots | ✅ | Offensor Score + finding profile from current evidence; append-only history (deny_mutation trigger) |
| Trend analysis | ✅ | improving/declining/flat from last two snapshots; insufficient_data honest fallback |
| Grade bands (A–F) | ✅ | fixed, documented, reproducible from score |
| Honest peer benchmarking | ✅ | anonymised aggregate over control-plane `benchmark_scores` (migration 0007, ENABLE-not-forced); cohort-gated (≥5), percentile + min/median/max, no identities |
| `/arena/*` API routes | ✅ | campaigns + snapshots + trend + benchmark; RBAC `arena:*` + ABAC + audit |
| Arena tests | ✅ | 10 package tests + Arena API E2E (campaign→snapshot→trend, benchmark honesty, RBAC, tenancy) |

## M4 — Offensor Forecast (shipped)
| Item | Status | Notes |
|---|---|---|
| Readiness tiers | ✅ | `@offensor/forecast` deterministic resilient/managed/developing/exposed from score+trend+coverage+open-proven |
| Scenario score projections | ✅ | hold + trend (least-squares slope), clamped 0–1000, confidence-rated, each labelled `kind: projection` with disclaimer |
| Exposure outlook | ✅ | open-proven profile + weighted index; honest, non-predictive (no breach claims) |
| Immutable forecast records | ✅ | migration 0008; tenant RLS + append-only (deny_mutation) |
| `/forecast` API routes | ✅ | generate/list/get; RBAC `forecast:*` + ABAC + audit |
| Forecast tests | ✅ | 9 package tests + Forecast API E2E (generation+labelling, RBAC, tenancy) |

## M5–M8 — Products, unified experience & readiness
| Item | Status | Notes |
|---|---|---|
| Unified web console (shell + product UIs) | ✅ | premium UI/UX transformation (founder directive); all 10 products in-shell |
| Compliance Hub framework library | ✅ | M6 `@offensor/compliance`; adoption/control owners/assessments; demo frameworks labelled |
| Trust Centre | ✅ | M6 `@offensor/trust`; profile, authorizations, risk acceptance, assurance docs |
| Elite engagement management | ✅ | M7 `@offensor/elite`; engagements, milestones, deliverables over authorised scopes |
| Sovereign deployment management | ✅ | M7 `@offensor/sovereign`; residency/processing/subprocessors + rendered deployment config (declared, not enforced) |
| Labs research → product workflow | ✅ | M7 `@offensor/labs`; advisories grounded in signed evidence |
| Partners portfolio + customer-controlled delegation | ✅ | M7 `@offensor/partners`; consent-scoped portfolio, revocable delegations, no RLS bypass (ADR-0019) |
| Ecosystem integration + E2E tests | 🚧 | per-product E2E + demo seed green; cross-product journey E2E pending (M8) |

## M8 — DarkWatch (external threat intelligence) & beyond
| Item | Status | Notes |
|---|---|---|
| DarkWatch data model + RLS (migration 0014) | ✅ | M8.1; 5 tenant tables ENABLE+FORCE RLS; append-only case events (deny_mutation) |
| DarkWatch domain (`@offensor/darkwatch`) | ✅ | M8.1; monitors, provider state, intel ingest/redact, collection, cases, dashboard (22 tests) |
| Provider-adapter SDK + catalogue | ✅ | M8.1; `simulated_demo` + 11 real licensed providers as descriptors (ADR-014) |
| Honest provider boundary (awaiting-credentials) | ✅ | M8.1/8.2; real providers never `connected` without creds; demo data flagged `simulated` |
| No-cleartext-credentials + severity≠confidence | ✅ | M8.1; `sanitiseIndicators` refuses secrets; distinct fields/columns (tested) |
| DarkWatch API (17 routes) + RBAC | ✅ | M8.2; auth/RBAC/ABAC/audit; provider connect = manage; sensitive redaction server-side (5 API tests) |
| DarkWatch console (4 screens, desktop+mobile) | ✅ | M8.2; dashboard, monitoring, intelligence, cases & response; demo-data labelled; visual review 21–24 |
| DarkWatch M8.2 merged to `main` + post-merge verified | ✅ | PR #13 → merge `cc7d22b`; 359 tests, clean-DB migration, live isolation + API checks on `main` |
| DarkWatch in demo seed + Partners delegation | ✅ | M8.2; Meridian monitors + simulated collection + contained case; `darkwatch` delegatable product |
| Licensed intelligence provider integrations (live) | 🚧 | Needs provider credentials + commercial agreements; boundary + fixtures in place |
| AI threat-intelligence layer (cited, no fabrication) | ⬜ | M8.4 / M11 |
| Organization & user administration | ✅ | M8.5; IAM membership exposed as tenant-scoped, audited `/admin/*` API (owner/admin only) + console Administration screen; last-owner guard; RLS isolation; invite/role/remove. Backend PR #37; console verified (18/18 browser checks). Scope & rationale in [`M8.5_SCOPE.md`](M8.5_SCOPE.md), [`ADMIN.md`](ADMIN.md) |
| CTEM + External Attack Surface continuous monitoring | ⬜ | M10 (commercial wedge with DarkWatch) |

## M9 — Unified Command Centre

Spec, acceptance criteria & dependency map: [`COMMAND_CENTRE.md`](COMMAND_CENTRE.md).

| Deliverable | State | Notes |
| --- | --- | --- |
| Aggregation backend (`@offensor/command`) | ✅ | M9.1; read-only composition — orgPosture, consolidatedFindings, riskPrioritisation, crossProductSearch; reuses each product's read model, no duplication, honest `no_data`; RLS tenant isolation (5 tests) |
| M9.1 merged to `main` + post-merge verified | ✅ | PR #15 → merge `225174e`; **364 tests, 0 failures**; typecheck + build clean pre- and post-merge on `main` |
| Notifications + remediation tracking (persisted) | ✅ | M9.2; migration 0015 (3 tables ENABLE+FORCE RLS, remediation history append-only); real-event-only idempotent notifications; remediation lifecycle + audit (9 tests); clean+upgraded DB migration verified |
| Command Centre API (`/command/*`) + RBAC | ✅ | M9.3; 13 routes, all auth+RBAC+ABAC; role-aware exec/technical; findings/risk/search/notifications(sync/read)/remediation; 7 API tests (401, RBAC, tenant isolation); suite 380 green |
| Command Centre console + demo seed + review | ✅ | M9.4; landing experience, 6 screens (overview exec⇄technical, findings, risk, search, remediation board, alerts) wired to API; demo seed extends Meridian; live browser review desktop+mobile; captures 25–30; suite 380 green |
| Notifications / alert delivery (email/webhook/SIEM) | ⬜ | M9.2 persists; external delivery channels later |

## Blocked (needs infrastructure / credentials / authorisation)
| Item | Needs |
|---|---|
| GitHub repository + push | ✅ Resolved — Amit030609/OFFENSOR connected; M0 on `main`, M1 on `claude/m1-proof`, M2 on `claude/m2-engine` |
| Live deployment (any env) | 🚧 Hosting, domains, secrets management |
| SSO with a real IdP | 🚧 IdP tenant + client credentials |
| Jira / ServiceNow / Slack / SIEM connectors | 🚧 Customer credentials + endpoints |
| Billing integration | 🚧 Payment/billing provider account |
| Regulatory framework content (Compliance Hub) | 🚧 Licensed/authoritative source texts to version |

## Decisions & debt
Tracked in [`DECISIONS.md`](DECISIONS.md).
