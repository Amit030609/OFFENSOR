# Offensor Platform — Live Backlog & Completion Register

This file is the **single source of truth for status**. A capability is only
marked ✅ Done when it is implemented *and* has passing automated tests in the
repo. Anything needing infrastructure, credentials or external services that
cannot be genuinely stood up here is marked 🚧 Blocked, never Done.

Status legend: ✅ Done · 🟡 In progress · ⬜ Not started · 🚧 Blocked (needs infra/creds)

_Last updated: 2026-12-15 · whole monorepo gate: typecheck + build + **140 tests** green_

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

## M1 — Offensor Proof + Evidence Schema
| Item | Status | Notes |
|---|---|---|
| Canonical `offensor.evidence/v1` schema preserved | ✅ | Copied verbatim from offensor.com |
| TypeScript types for a record | ✅ | `src/types.ts`, mirrors the JSON Schema |
| JSON-Schema validation | ✅ | Ajv 2020 against the published schema; `validate.test.ts` |
| Deterministic canonicalisation (JCS-style) | ✅ | `src/canonical.ts`; 8 tests inc. key-order + non-finite rejection |
| SHA-256 evidence hashing | ✅ | Known-vector tested |
| Merkle root build + verify | ✅ | v1 reference construction; 10 tests inc. order/kind/content sensitivity |
| Ed25519 signing | ✅ | Node built-in crypto, zero third-party deps |
| Ed25519 verification | ✅ | Round-trip + 8 tamper-detection vectors; reports all failing checks |
| Key management + rotation (KeyRing) | ✅ | `src/keys.ts`, `off1:` fingerprints, PEM round-trip, rotation-aware trust store |
| Offensor Score calculation | ✅ | Documented reference model `offensor.score/v1` (0–1000) with transparent components |
| Control/framework mapping | 🟡 | Carried on records; framework **content** library is M2–M6 / Compliance Hub |
| Evidence viewer / timeline UI | ⬜ | Needs design-system primitives first |
| Evidence export + verification CLI | ⬜ | Core verify logic done; CLI wrapper pending |

## M2–M6 — Products & ecosystem
| Item | Status | Notes |
|---|---|---|
| Engine orchestration + safety controls | ⬜ | |
| Engine safe reference modules (6 domains) | ⬜ | Read-only / authorised-only |
| Arena scoring engine | ⬜ | |
| Forecast tier model | ⬜ | |
| Elite engagement management | ⬜ | |
| Sovereign deployment management | ⬜ | |
| Labs research → product workflow | ⬜ | |
| Trust Centre | ⬜ | |
| Compliance Hub framework library | ⬜ | Content must be sourced & versioned |
| Partners multi-tenant / white-label | ⬜ | |
| Ecosystem integration + E2E tests | ⬜ | |

## Blocked (needs infrastructure / credentials / authorisation)
| Item | Needs |
|---|---|
| GitHub repository + push | 🚧 User to connect GitHub to Claude, then create `offensor-platform` |
| Live deployment (any env) | 🚧 Hosting, domains, secrets management |
| SSO with a real IdP | 🚧 IdP tenant + client credentials |
| Jira / ServiceNow / Slack / SIEM connectors | 🚧 Customer credentials + endpoints |
| Billing integration | 🚧 Payment/billing provider account |
| Regulatory framework content (Compliance Hub) | 🚧 Licensed/authoritative source texts to version |

## Decisions & debt
Tracked in [`DECISIONS.md`](DECISIONS.md).
