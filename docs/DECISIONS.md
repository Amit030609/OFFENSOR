# Architecture Decision Records

Short, dated records of significant decisions, with context and consequences.

## ADR-0001 — Monorepo with pnpm workspaces + TypeScript
**2026-12-15 · Accepted**
Context: Ten products sharing one identity, evidence, audit and integration
model. Independent-repo sprawl would fragment the shared core.
Decision: Single pnpm/TypeScript monorepo. Shared concerns live in `packages/*`;
product services in `services/*`; UIs in `apps/*`.
Consequences: One dependency graph, atomic cross-cutting changes, shared tooling.
Requires workspace discipline and clear package boundaries.

## ADR-0002 — Proof is the evidence backbone; Engine is the orchestration backbone
**2026-12-15 · Accepted**
Context: Engine, Arena and Elite all generate findings that must be trusted by
boards, auditors and insurers.
Decision: Every product emits `offensor.evidence/v1` records consumed by Proof.
Engine owns execution orchestration; other products schedule work through it.
Consequences: One evidence contract across the ecosystem; Proof and Engine are
the two load-bearing packages and get the most rigour.

## ADR-0003 — Evidence crypto uses only Node built-in `crypto`
**2026-12-15 · Accepted**
Context: Proof's integrity guarantees are the product. Third-party crypto is
supply-chain risk for the most security-critical code.
Decision: Ed25519 and SHA-256 come from Node's standard library. The
`evidence-schema` crypto core has **zero runtime dependencies**. JSON-Schema
validation (non-cryptographic) may use a vetted validator (ajv).
Consequences: Smaller trusted computing base; portable; no transitive crypto
deps to audit.

## ADR-0004 — Canonicalisation for signing
**2026-12-15 · Accepted**
Context: A signature must cover a byte-stable form of the record, independent of
key order or whitespace.
Decision: Canonical form = recursively key-sorted, minimally-serialised JSON
(JCS/RFC-8785 style) of the record **excluding** the `signature` field. Signing
bytes = UTF-8 of that canonical string.
Consequences: Any party can recompute the exact signing bytes. Documented in
`packages/evidence-schema` so independent implementations interoperate.

## ADR-0005 — Merkle construction for the evidence set (v1 reference)
**2026-12-15 · Accepted**
Context: The published schema shows per-artefact `sha256` plus a `merkle_root`,
but does not pin the tree construction.
Decision: v1 reference construction:
- leaf(i) = SHA-256( utf8( `evidence[i].kind` + "\x00" + `evidence[i].sha256` ) )
- internal node = SHA-256( left_bytes ‖ right_bytes ) over raw 32-byte digests
- odd level: the last node is duplicated
- empty set: root = SHA-256(empty)
Decision is documented and tested so other implementations match. Revisit if
Offensor Labs publishes a formal construction.
Consequences: Deterministic, verifiable binding of all evidence to one root.

## ADR-0006 — Safe-reference-module-only offensive capability
**2026-12-15 · Accepted**
Context: Offensor is an offensive-security platform; the build must be
responsible and match Offensor's own Trust-centre model.
Decision: This codebase implements orchestration, scope/authorisation/approval/
stop controls, and **safe reference modules only** (read-only discovery, posture
analysis, crypto inventory, authorised-environment AI-agent evaluation). No
autonomous exploitation, persistence or propagation; no action outside a signed
scope. Live exploitation is a gated, authorised-operator integration interface.
Consequences: The platform is fully buildable and testable here without creating
weaponised tooling.

## ADR-0007 — Private signing keys: envelope encryption + control-plane split
**2026-12-16 · Accepted**
Context: Proof must sign evidence per tenant without ever exposing private keys
to the application role, the API response surface, or the browser.
Decision: Each tenant's private Ed25519 key is AES-256-GCM envelope-encrypted
under a master key held only in the process environment
(`OFFENSOR_KMS_MASTER_KEY`), and stored in `signing_key_secrets` — a table the
RLS app role is fully REVOKED from. A narrow, single-file "control plane"
(`withControlPlane`) runs on the owner role **with the tenant GUC set**, so RLS
still scopes the tenant tables while the owner can atomically write the key and
its wrapped secret and read it back to sign. The stored `master_key_id` lets the
master key be rotated / moved to a managed KMS/HSM without changing callers.
Consequences: Private keys never leave the server and are never serialised to
any caller. The control-plane escalation is small, named and auditable.

## ADR-0008 — Non-destructive key rotation; trust reported separately
**2026-12-16 · Accepted**
Context: Rotating or revoking a signing key must not invalidate historical
evidence, but revocation must still change how that evidence is trusted.
Decision: Rotation retires the current key (kept in the verification KeyRing)
and activates a new one. Verification reports cryptographic validity
(signature + Merkle) and key trust (active/retired/revoked) **separately**; a
record is "trusted" only when the crypto is valid AND the key is not revoked. A
revoked key's records remain cryptographically valid but are surfaced as
untrusted, with reasons.
Consequences: Honest, legible trust semantics; historical evidence stays
verifiable across rotations.

## ADR-0009 — Proof console is a separate SPA over the API; public data only
**2026-12-16 · Accepted**
Context: The customer-facing console must be premium and brand-faithful without
widening the security surface.
Decision: `@offensor/proof-web` is a React + Vite SPA built on
`@offensor/design-system`, talking only to the `/proof/*` API over a proxy. It
receives signed records and **public** keys only; all signing, decryption and
authorization happen server-side. A dependency-free hash router and typed client
keep the bundle lean.
Consequences: The browser never holds secrets; the UI is a pure consumer of the
authorized API.

## ADR-0010 — Engine executes safe reference modules only; live exploitation is gated
**2026-12-16 · Accepted**
Context: The Engine is the orchestration/execution backbone across six domains.
It must demonstrate real, end-to-end assessment and evidence production without
performing uncontrolled or unauthorised offensive action.
Decision: Runs execute **only** within an explicit, time-boxed authorisation
scope, enforced by a single deterministic kernel (`safety.ts`) at creation and
before/between every step, with an emergency stop re-read from the database each
step. Modules are **safe reference modules**: pure, read-only analysers of
declared target metadata that never contact third-party systems. Capabilities
that would require live exploitation are *registered but gated* — the
orchestrator records a `gated` step and refuses to execute them; they remain
behind the authorised-operator integration boundary. Every finding is emitted
into Proof as a signed `offensor.evidence/v1` record (`source: "engine"`).
Consequences: The platform shows a complete, tested orchestration + evidence
pipeline that is honest about its boundaries; no autonomous exploitation,
persistence or propagation exists in this codebase.

## ADR-0011 — Arena benchmarks are anonymised, aggregate, and cohort-gated
**2026-12-16 · Accepted**
Context: Arena must let a tenant compare its posture against peers, but tenant
evidence is isolated by FORCE RLS and must never leak, and Offensor must not
invent "industry" figures.
Decision: Snapshots are immutable (append-only) projections of current evidence.
For benchmarking, each snapshot also writes the tenant's **latest score only**
to a control-plane table (`benchmark_scores`, ENABLE but NOT forced RLS). The
cross-tenant aggregate runs on the owner role over that table and returns
aggregate figures only — cohort size, the tenant's percentile, cohort
min/median/max — never a tenant identity or per-tenant figure. Below a minimum
cohort (5 peers) the result is `insufficient_peers` with no percentile, and the
figure is labelled the Offensor platform cohort, not an external standard.
Consequences: Honest, privacy-preserving benchmarking that respects the tenant
isolation boundary; no manufactured peer or regulatory claims.

## ADR-0012 — Forecast is explicitly probabilistic; projections are never facts
**2026-12-16 · Accepted**
Context: Forecast must deliver predictive risk value without presenting
speculation as established fact, and without claiming incidents will occur.
Decision: Forecasting is scenario-based and structural about its honesty. Every
projection object carries `kind: "projection"`, its assumption, a confidence
derived from the number of supporting snapshots, and a disclaimer. The default
`hold` scenario (posture unchanged) always exists; a `trend` scenario (recent
rate of change continues, via least-squares slope) is added only when dated
history supports it; scores are clamped 0–1000. Readiness tiers are a
deterministic, documented classification of current state. The exposure outlook
quantifies demonstrated open+proven exposure and states that it persists until
remediated — it never predicts a breach. Forecast records are immutable.
Consequences: Real predictive value with no overclaiming; the honesty cannot be
styled away because it is encoded in the data shapes and stored records.

## ADR-0013 — A single unified console; every surface is data-backed and honest
**2026-12-16 · Accepted**
Context: The platform needed one coherent, premium operator experience across
Proof, Engine, Arena and Forecast rather than per-product one-off UIs, and the
UI had to connect to the real backend with no fabricated metrics, dead buttons
or fake responses.
Decision: `apps/console` is a dependency-free React 18 + Vite app that presents
all shipped products behind one application shell — obsidian top bar, a product
switcher, a contextual left sidebar, org/user chips and a skip link — built
only on `@offensor/design-system` tokens and `ofs-*` primitives (no new colour
or font invention). A single typed API client (`src/api.ts`) is the only path
to data; every screen renders real server responses through the `/api` gateway
(auth → RBAC/ABAC → tenant isolation → audit). Forthcoming products (Compliance
Hub, Trust Centre, Elite, Partners) appear in the switcher as explicitly
disabled "coming soon" entries so the portfolio is complete and honest.
Visualisations are strictly data-backed: the score gauge, severity bars,
sparklines and trend badges are computed from signed evidence and captured
snapshots only, empty states give an actionable next step, and all sample data
is clearly labelled "(Demo)". The gated Engine capability is surfaced as a
`Gated` pipeline step, never as an executed action.
Consequences: One world-class surface that is faithful to the backend and to
the honesty constraints; nothing in the UI can overclaim because it only ever
renders what the server computed and signed.

## ADR-0014 — Continuous integration, DB bootstrap, and PR-stack integration
**2026-12-16 · Accepted**
Context: The platform needed repository CI (not just local test runs) and a
safe, documented procedure for integrating the six stacked PRs (#1–#6) into
`main` without rewriting shared history.
Decision:
(1) **CI** — `.github/workflows/ci.yml` runs on every push to `main` and every
pull request: `pnpm install --frozen-lockfile`, lint (informational until a
formal ESLint config lands), `typecheck`, `build`, and the full
`pnpm -r test` gate against an ephemeral **Postgres 16** service, so the
tenant-isolation / RLS / API tests run in CI exactly as locally. CI DB
credentials are throwaway and local to the runner.
(2) **DB bootstrap** — `scripts/db/bootstrap.sql` idempotently provisions the
two non-superuser, non-BYPASSRLS roles (`offensor_owner`, `offensor_app`) and
the two databases; migrations grant table privileges to `offensor_app`. The
same script serves local dev and CI.
(3) **Integration** — the stack is strictly linear (`main` is an ancestor of
every branch up to `claude/m5-console`). PRs are merged in dependency order
(#1→#6), each PR's base retargeted to `main` as its predecessor lands, via the
REST API; branches are not deleted until integration is verified and shared
history is never rewritten. The fully-integrated tree was validated locally
(244 tests, typecheck, build all green) and by CI on PR #6, which exercises the
whole monorepo at the final state. Retroactively attaching CI checks to the
already-open PRs #1–#5 would require rewriting their shared history, which this
ADR forbids; those changes are covered by the PR-#6 and post-merge `main` CI
runs instead.
Consequences: Repository-level CI validates every future change; the stack
integrates deterministically; no shared history is rewritten.

## ADR-0015 — Compliance Hub & Trust Centre (M6)
**2026-12-16 · Accepted**
Context: M6 adds two governance products on top of the Proof evidence spine and
the Engine authorisation surface, without duplicating either.
Decision:
(1) **Compliance Hub (`@offensor/compliance`)** overlays the tenant's framework
*adoptions* and *control ownership* onto the evidence→control coverage that
Proof already computes (`controlMapping`). A control is `satisfied` when it has
supporting signed evidence and no open-and-proven finding, `attention` when it
has evidence but an open proven finding, and `gap` when it has no evidence at
all. "Satisfied" means "evidenced in Offensor", explicitly **not** "certified"
— the framework catalogue remains a representative, non-exhaustive seed.
*Compliance assessments* are immutable, point-in-time snapshots for audit prep.
(2) **Trust Centre (`@offensor/trust`)** holds a per-org trust profile, reads
testing *authorizations* from the Engine scopes (single source of truth, never
duplicated), records immutable *risk-acceptance* decisions tied to findings
(withdrawal is an audited status transition, never a delete), and generates
immutable *assurance documents* that snapshot the Offensor Score, evidence
totals, framework coverage and active authorisations. Every assurance document
carries a disclaimer that it is not a certification, audit opinion or statement
of regulatory compliance.
(3) **Storage** — migration `0009_compliance_trust.sql` adds six tenant tables,
all `ENABLE`+`FORCE` RLS with per-tenant isolation policies; assessment and
assurance tables carry the append-only `deny_mutation` trigger; risk
acceptances `REVOKE DELETE` from the app role.
(4) **API/RBAC** — `/compliance/*` and `/trust/*` routes enforce the standard
`authorize(subject, action, resource)` gate; `compliance:*` and `trust:*`
permissions are granted per role (owner/admin full; operator read+write;
analyst read+limited-write; viewer read).
(5) **Console** — Compliance Hub and Trust Centre screens are now available
(no longer "coming soon"); every control, decision and document shown is
data-backed from the API.
Consequences: Governance is evidence-backed and honest by construction; neither
product forks scope management or evidence. 271 tests green (typecheck + build +
full suite + desktop/mobile visual review).

## ADR-0016 — Offensor Elite: expert-led engagements (M7)
**2026-12-16 · Accepted**
Context: Elite is the professional-services layer. It must coordinate expert-led
work over the existing platform without forking scope or evidence management.
Decision:
(1) **`@offensor/elite`** models an **engagement** — a client-facing unit of work
with a forward-only lifecycle (proposed → scoping → active → delivered → closed),
an optional lead, linked Engine authorisation scopes, ordered **milestones**, and
**deliverables** (report / briefing / attestation / rules-of-engagement) that may
reference Proof evidence.
(2) **Integration, not duplication** — `engagementOverview` derives the
engagement's rolled-up work from live data: it lists the Engine runs executed
under the engagement's linked scopes, aggregates their findings and severities,
and counts milestones/deliverables. Findings are never invented; an engagement
with no linked scopes rolls up zero.
(3) **Storage** — migration `0010_elite.sql` adds three tenant tables
(engagements, engagement_milestones, engagement_deliverables), all `ENABLE`+`FORCE`
RLS with per-tenant isolation. These are mutable (status transitions are audited);
no append-only trigger, because professional-services artefacts iterate before
delivery.
(4) **API/RBAC** — `/elite/*` routes behind `authorize()`; `elite:*` permissions
per role (owner/admin full; operator read+write; analyst read+create; viewer read).
(5) **Console** — Elite is now available: an engagements list (create, link scopes)
and an engagement detail that shows the live Engine/Proof rollup and drives the
lifecycle, milestones and deliverables. Every number is data-backed.
Consequences: Expert-led delivery is coordinated over real authorised testing and
signed evidence. 284 tests green (typecheck + build + full suite + visual review).

## ADR-0017 — Offensor Labs: research & advisory library (M7)
**2026-12-16 · Accepted**
Context: Labs is the tenant knowledge layer — curated threat intelligence,
detection content, response playbooks and research. It must be organised around
the platform's own assessment domains and, where possible, grounded in the
organisation's own signed evidence, without becoming a disconnected CMS.
Decision:
(1) **`@offensor/labs`** models an **advisory** — a library entry with a category
(threat_intel / detection / playbook / research), a severity on the shared
`@offensor/evidence-schema` scale, the Engine assessment domains it applies to,
free-form summary/body, external references, optional linked Proof evidence IDs,
tags, and a publish lifecycle (draft → published → archived, idempotent, stamping
`published_at` once). `libraryStats` reports live counts by status and category.
(2) **Grounded, not fabricated** — advisories may cite the org's own evidence by
ID (surfaced in the console as links into Proof). The library invents no counts;
stats and filters are derived from stored rows only.
(3) **Storage** — migration `0011_labs.sql` adds the tenant table `lab_advisories`,
`ENABLE`+`FORCE` RLS with per-tenant isolation. Mutable (edits/status transitions
are audited); no append-only trigger, because library content iterates. The
`references` column is quoted (`"references"`) as it is a reserved word.
(4) **API/RBAC** — `/labs/*` routes behind `authorize()`; `labs:*` permissions per
role (owner/admin full; operator read/create/update; analyst read/create; viewer
read). Publishing/archiving requires `update`, so analysts can draft but not
publish.
(5) **Console** — Labs is now available: an advisory library (stat tiles, status/
category/domain filters, create form) and an advisory detail that drives the
publish lifecycle, shows domains/tags/references and links any grounded evidence.
Consequences: Tenant research is organised around real assessment domains and
grounded in signed evidence. 293 tests green (typecheck + build + full suite +
desktop/mobile visual review).

## ADR-0018 — Offensor Sovereign: data-residency & sovereign-deployment governance (M7)
**2026-12-16 · Accepted**
Context: Sovereign serves customers with data-sovereignty and sovereign-
deployment requirements (region residency, dedicated/self-hosted/air-gapped
topologies, customer-held keys). In this environment the platform cannot
technically ENFORCE region pinning or run the deployment, so Sovereign must be
honest: it governs and DECLARES sovereignty and renders deployment config, and
never claims enforcement it does not perform.
Decision:
(1) **`@offensor/sovereign`** models a per-tenant **residency profile**
(residency region, deployment model shared/dedicated/self-hosted/air-gapped,
encryption posture provider/CMK/HYOK, data classification, customer attestation),
a **data-processing inventory** (category, region, legal basis, retention, PII
flag) and a **subprocessor registry** (name, region, status).
(2) **Honest posture** — `sovereigntyPosture` derives a readiness view (per-
control ok/attention/gap) and an explicit `enforcement` statement that these
controls are declared/attested and NOT technically enforced by the running
platform here; enforcement is delivered through the deployment architecture and
contracted model. It flags active subprocessors processing outside the declared
region.
(3) **Architecture-as-config** — `renderDeploymentConfig` emits a deterministic
`SovereignDeployment` configuration artifact (status `configuration_only`) from
the declarations, carrying notes that make clear it is a plan to apply through a
platform/SRE pipeline, not a running deployment. This satisfies the directive's
"deliver Sovereign as architecture + config where infrastructure is unavailable".
(4) **Storage** — migration `0012_sovereign.sql` adds three tenant tables
(residency_profiles [org_id PK], data_processing_records, subprocessors), all
`ENABLE`+`FORCE` RLS; mutable (declarations iterate; changes are audited).
(5) **API/RBAC** — `/sovereign/*` routes behind `authorize()`; `sovereign:*` per
role (owner/admin full; operator read/create/update; analyst read; viewer read).
(6) **Console** — Sovereign is now available: posture tiles + honest enforcement
banner, a per-control posture table, a residency-profile editor, the processing
inventory and subprocessor registry, and a one-click rendered deployment config.
Consequences: Sovereignty requirements are governed, declared and rendered as
deployable configuration, without overstating technical enforcement. 305 tests
green (typecheck + build + full suite + desktop/mobile visual review).

## ADR-0019 — Offensor Partners: portfolio visibility + customer-controlled delegation (M7)
**2026-12-16 · Accepted**
Context: Partners (MSSPs, resellers, advisories) need portfolio-level oversight
of the customers they serve, but a partner must never silently inherit a
customer's tenant data. The mandated model is **Partner Portfolio +
Customer-Controlled Delegation**: a partner sees only consented portfolio
summaries, and all findings/evidence/reports/inventories require an explicit,
revocable, customer-granted delegation. Existing per-tenant RLS isolation must
remain intact — no partner super-tenant, no RLS bypass.
Decision:
(1) **Two explicit relationships, both RLS-isolated to the two orgs.** Migration
`0013_partners.sql` adds `partner_links` (partner_org_id, customer_org_id,
status pending/active/revoked/rejected, portfolio_scopes jsonb) and
`access_delegations` (customer_org_id, partner_org_id, nullable partner_user_id,
product, nullable resource_id, actions jsonb, status, nullable expires_at). Both
`ENABLE`+`FORCE` RLS with policy `USING (partner_org_id = app_current_org() OR
customer_org_id = app_current_org())`, so each relationship row is visible only
to the two orgs it concerns; no shared partner tenant exists.
(2) **Customer-controlled state machine.** A partner *requests* a link (pending);
only the customer may *approve* (active, choosing portfolio scopes), *reject* or
*revoke*. Only the customer may *grant* or *revoke* a delegation, and only to a
partner with an active link. Enforced in `@offensor/partners` and audited.
(3) **No-bypass cross-tenant reads.** Every read of customer data for a partner
runs inside `withTenant(customerOrgId)`, so Postgres RLS scopes it to that single
authorised customer. The authorization gate (`authorizePartnerAccess`) runs
first and requires (a) an active link, (b) no Sovereign boundary block, (c) a
matching active, non-expired delegation (product/resource/user/action). There is
no code path that reads across tenants without passing this gate.
(4) **Portfolio is consent-scoped and withholds raw data.** `partnerPortfolio`
returns only the categories the customer consented to (identity, status,
products, deployment, posture summary, commercial) — aggregate counts only, never
findings, evidence, signatures or keys. Partner evidence views strip
signature/keyId/merkleRoot entirely.
(5) **Sovereign boundary.** Customers on `air_gapped`/`self_hosted` residency are
treated as separately-governed: portfolio detail is withheld and delegated data
access is blocked even if a delegation exists.
(6) **Anonymised benchmarking.** `portfolioBenchmark` aggregates only across
posture-consented, non-separately-governed customers and withholds all output
below a minimum cohort of 3 (anti-reidentification).
(7) **RBAC.** `partners:*` for admin/owner; operator gets read/create/update but
NOT manage; analyst/viewer read-only. Granting a delegation is a high-impact
`manage` action, so only admin/owner can delegate.
(8) **API/Console.** 14 `/partners/*` routes split partner-side (portfolio,
customers, link request/withdraw, benchmark, delegations, delegated evidence)
from customer-side (incoming links, approve/revoke/scopes, grant/revoke
delegation, access history). Two console screens: a partner **Customer
portfolio** and a customer **Partner access management** (approve with scope
chooser, grant/revoke delegations, immutable cross-tenant access history).
Consequences: Partners get real portfolio oversight with zero silent data
inheritance; customers hold the controls; tenant isolation is preserved without
any RLS bypass. 323 tests green (typecheck + build + full suite incl. 27 partners
tests + desktop/mobile visual review).

---

## ADR-014 — DarkWatch: lawful external threat intelligence with an honest provider boundary (M8.1 + M8.2)

**Context.** Offensor needs an external threat-intelligence product (dark/deep
web exposure, leaked credentials, ransomware leaks, brand abuse, threat actors)
without becoming a harmful one. The hard constraints: never crawl criminal
services, never fabricate intelligence, never handle cleartext credentials,
never test exposed credentials against real systems, and never present a
provider's claim as a confirmed breach.

**Decision.**
(1) **Lawful-provider-only collection.** DarkWatch ships a provider-adapter SDK
and a catalogue of 11 real licensed providers (Recorded Future, Flashpoint,
DarkOwl, SpyCloud, Searchlight, KELA, Intel 471, Flare, Constella, SOCRadar,
HIBP) plus one built-in `simulated_demo` source. No collector scrapes illicit
services.
(2) **Honest production boundary.** A real provider's `search()` throws
`ProviderNotConnectedError` until credentials exist; connecting one records it
as `awaiting_credentials`, never `connected`. Only the simulated source
produces data, flagged `simulated` on every record and in the UI. `runCollection`
queries only `connected` providers and skips the rest honestly.
(3) **No cleartext secrets.** `sanitiseIndicators` refuses any indicator whose
type names a secret at ingest; DarkWatch stores minimal non-sensitive
indicators only.
(4) **Distinct severity / confidence / verification.** Business impact,
reliability and corroboration are separate fields and separate UI columns; a
provider claim is never auto-promoted to `confirmed`.
(5) **Response is intent, not action.** Guided-response actions are append-only
case-event log entries (deny_mutation trigger + GRANT SELECT,INSERT only).
DarkWatch executes nothing against external/customer systems.
(6) **RBAC.** `darkwatch:*` for admin/owner; operator read/create/update/run/
read_sensitive but NOT manage (connecting a provider is a `manage` action);
analyst read/create/update/read_sensitive; viewer `read` only (redacted view).
`darkwatch:read_sensitive` gates un-redacted sensitive intel, computed
server-side so the browser never receives hidden indicators.
(7) **Isolation.** All five DarkWatch tables ENABLE + FORCE RLS; isolation
tested directly (one org sees zero of another's monitors/intel/cases).
(8) **Ecosystem.** `darkwatch` is a delegatable Partners product; same tenant
model, authorize() decision point, audit log and console shell as every other
product. Deeper cross-product correlation and the unified command-centre
surface are deferred to M9 and not claimed here.
(9) **API/Console.** 17 `/darkwatch/*` routes; four console screens (dashboard,
monitoring, intelligence, cases & response) with progressive disclosure and
prominent demo-data labelling.

**Consequences.** A customer-ready external-intelligence product that is lawful
and honest by construction: the only way to get real intelligence is to connect
a licensed provider with real credentials, and until then the product shows the
truth (not connected / demonstration data) rather than inventing findings.
Verified: 22 DarkWatch domain tests + 5 API integration tests; whole-monorepo
gate (typecheck + build + **359 tests**) green; demo seed; desktop + mobile
visual review of all four screens.

**External dependencies (tracked, not fabricated):** licensed provider
credentials + commercial agreements (owner: founder/commercial) — blocks real
collection only; everything else works on simulated data today. Default-branch
switch to `main` remains a founder action in GitHub Settings → Branches.
