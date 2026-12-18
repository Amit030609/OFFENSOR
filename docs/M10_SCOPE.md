# M10 — CTEM + External Attack Surface Management (EASM)

**Status:** in progress
**Branch track:** `claude/m10-*` → `main` (one PR per milestone)
**Roadmap anchor:** [`docs/BACKLOG.md`](BACKLOG.md) — "CTEM + External Attack Surface continuous monitoring … M10 (commercial wedge with DarkWatch)".

M10 turns OFFENSOR's existing detection, risk and remediation building blocks
into a single, continuous **exposure-management lifecycle**:
**Discover → Prioritise → Validate → Mobilise → Verify → (continuously) Reassess.**

---

## 1. Inspection findings — what already exists (reuse, do not recreate)

| Capability | Package / location | M10 relationship |
|---|---|---|
| Managed asset inventory (owner-declared: host, web_app, api, cloud, identity…) | `@offensor/assets` | EASM adds a **discovered external-surface** layer that links to or proposes these managed assets; it does not duplicate the inventory. |
| Consolidated findings across products (`source`-tagged) | `@offensor/command` `findings.ts` | Exposures reference findings; CTEM does not re-store product findings. |
| Explainable risk prioritisation (severity × proven × recency × product) | `@offensor/command` `risk.ts` | M10 adds **exposure-specific factors** (internet exposure, KEV/exploit intel, asset criticality, confidence/freshness) in the same transparent, per-factor style. |
| Remediation lifecycle — append-only history, owner, SLA/due date | `@offensor/command` `remediation.ts` | Validated exposures **mobilise** by creating/reusing remediation items; M10 does not build a second remediation engine. |
| Notifications (real-event-only) | `@offensor/command` `notifications.ts` | Exposure changes (new/returned) raise notifications through the existing channel. |
| External monitors + provenance intel + cases (domain/brand/ip) | `@offensor/darkwatch` | DarkWatch watches **threat-intel sources** for an org's identifiers; EASM builds an **asset-surface inventory**. Complementary, distinct: a DarkWatch domain monitor ≠ a discovered subdomain/service surface. |
| Grounded AI (deterministic facts; model only rephrases; ATT&CK = labelled INFERENCE; citations) | `@offensor/intel-ai` | M10 AI reuses this exact grounding + citation pattern over exposure evidence. |
| Gated live exploitation (registered, never executed) | `@offensor/engine` | Defines the **validation honesty boundary**: M10 "validation" records status/evidence; it never claims active exploitation the platform does not perform. |
| Tenant isolation (RLS ENABLE+FORCE), RBAC/ABAC, audit, append-only triggers | `@offensor/data`, `@offensor/iam`, `@offensor/audit` | M10 tables and routes follow these patterns unchanged. |
| Org & user administration (owners/admins, roles, audit) | M8.5 `/admin/*` | Exposure ownership/assignment reuses M8.5 membership + roles. |

## 2. Dependency map

- **M8.3** (integration framework) — future real discovery sources plug in as integrations; M10 ships the source SDK + a `simulated_demo` source now, real connectors stay `awaiting_credentials`.
- **M8.4** (intel-ai) — grounding/citation engine reused by M10.4.
- **M8.5** (admin/membership) — exposure assignment & ownership.
- **M8.6** (governance/observability/reporting) — exposure data is covered by the data inventory, retention and reporting surfaces.
- **@offensor/command** — findings/risk/remediation/notifications are the CTEM spine.

## 3. Scope boundary (what M10 is NOT)

- **No unauthorised scanning.** OFFENSOR never implies it can scan, resolve or validate an asset without a connected, authorised discovery source and a recorded **scope authorization** proving the org controls the target. Third-party infrastructure is refused.
- **No fabricated exploitability or attack-path validation.** Exploit/KEV signals are used only when backed by real evidence; inferred relationships and unverified hypotheses are labelled as such, never presented as confirmed.
- **No active exploitation.** Validation records status and evidence; it does not perform live exploitation (that stays gated in Engine).
- **No real external network calls in this codebase.** The shipped discovery source is `simulated_demo` (clearly flagged); real network discovery requires an operator-provisioned, authorised connector.
- Not a replacement for DarkWatch, Command Centre, Engine or Compliance — M10 composes them.

## 4. Implementation matrix

| # | Roadmap requirement | Existing | Gap | Engineering work | Deps | Tests | Acceptance |
|---|---|---|---|---|---|---|---|
| D1 | External surface inventory (domains, subdomains, IPs, certs, services, exposed web apps) | assets (managed only) | no discovered-surface model | `surface_assets` table + `@offensor/exposure` inventory; kinds for domain/subdomain/ip/host/service/certificate/web_endpoint/cloud_resource | assets, data | domain unit + RLS isolation | discovered assets are tenant-isolated; each carries source, first/last-seen, state |
| D2 | Authorised discovery + ownership verification + scope controls | none | no authorization model | `scope_authorizations` table + verification states; discovery refused outside authorised scope | data, iam | scope-boundary refusal test | discovery/scan outside an authorised, verified scope is refused and audited |
| D3 | Discovery sources (no unauthorised scanning) | darkwatch provider SDK (pattern) | no discovery-source SDK | source SDK + `simulated_demo`; real sources `awaiting_credentials` | integrations (future) | source state tests | no source is `connected` without creds; demo data flagged simulated |
| P1 | Exposure prioritisation beyond CVSS | command risk (4-factor) | no exposure factors | exposure scoring: severity, internet-exposure, KEV/exploit, asset-criticality, confidence/freshness — explainable | command | scoring determinism + explanation tests | every exposure shows the factors that produced its priority |
| V1 | Validation & dedup, lifecycle state | command findings/remediation | no exposure lifecycle | `exposures` + `exposure_events` (append-only) state machine: discover→prioritise→validate→mobilise→verify; returned/reopened detection | command | lifecycle transition + returned-detection tests | state transitions audited; a cleared-then-reappearing exposure is detected as "returned" |
| V2 | Mobilise remediation (owner, SLA, verify) | command remediation | not linked to exposures | validated exposure → remediation item; verify closes the loop | command, iam | mobilise+verify integration test | validating mobilises remediation; verifying marks the exposure resolved |
| A1 | API + RBAC + scope enforcement | api gateway | no `/exposure/*` | routes with auth/RBAC/ABAC/audit + scope enforcement | api, iam | 401/RBAC/isolation/scope tests | unauthorised role 403; cross-tenant 404; out-of-scope discovery refused |
| AI1 | Grounded AI explanations/summaries | intel-ai | not wired to exposures | exposure explain/summary over real evidence, AI-labelled; injection-safe | intel-ai | grounding + injection tests | AI output cites real exposure records; no fabricated exploit claims |
| UX1 | World-class CTEM console | console shell | no exposure product | Exposure product: overview, surface, asset detail, findings, prioritisation, validation, remediation, trends, lifecycle | console | browser verification | workflows interact end-to-end; responsive; demo data flagged |

## 5. Milestones (each: implement → test → browser-verify → PR → CI → squash-merge → verify on main)

1. **M10.1** — EASM/exposure foundation (schema + `@offensor/exposure` domain + SDK + tests). *(this increment)*
2. **M10.2** — Exposure intelligence, prioritisation & CTEM lifecycle.
3. **M10.3** — EASM/CTEM API + RBAC + scope enforcement.
4. **M10.4** — AI exposure intelligence (grounded).
5. **M10.5** — Console CTEM/EASM experience + demo seed + browser verification.
6. **M10.6** — Docs, final acceptance & reporting.

---

## 6. Acceptance (M10 complete)

All six milestones are implemented, tested, browser-verified where applicable,
merged to `main` via CI-green PRs, and verified on `main`.

| Milestone | PR | Merge commit | Evidence |
| --- | --- | --- | --- |
| M10.1 — EASM/exposure foundation | #39 | `4fa9db4` | schema `0021` (5 RLS tables), `@offensor/exposure` domain, 17 tests |
| M10.2 — Intelligence, prioritisation & lifecycle | #40 | `6b900d6` | explainable scoring + CTEM lifecycle, remediation link (`0022`), 28 exposure tests |
| M10.3 — API + RBAC + scope enforcement | #41 | merged | `/exposure/*` routes, RBAC/ABAC, 9 API tests |
| M10.4 — AI exposure intelligence | #42 | merged | grounded, cited, AI-labelled, injection-safe; 34 exposure tests |
| M10.5 — Console + demo seed + browser verify | #43 | `3fa5290` | 4 console screens, demo seed, browser verification green |
| M10.6 — Docs & final acceptance | this PR | — | `docs/EXPOSURE.md`, this note, BACKLOG |

Honesty boundaries held throughout: authorisation gate enforced (no discovery
without a verified scope), no faked verification, real sources never
"connected", no fabricated exploitability, demonstration data flagged
`simulated`, no active exploitation.

**Known limitations.** Discovery runs only via the built-in `simulated_demo`
source; real connectors are catalogued and require licensed credentials. The two
production-only founder actions (default branch → `main`; Cloudflare DNS) remain
out of scope.
