# Offensor Engine

The **orchestration backbone** of the Offensor ecosystem. The Engine runs
**authorised, scoped, logged and controlled** assessments across the six
Offensor domains and turns every finding into a signed, verifiable
`offensor.evidence/v1` record in [Proof](./PROOF.md).

> **Safety first.** This codebase ships **safe reference assessment modules
> only** — read-only analysis of declared configuration and posture. The Engine
> never contacts third-party systems, never exploits, persists or propagates,
> and never executes a run outside an explicit, time-boxed authorisation scope.
> Capabilities that would require live exploitation are *registered but gated*:
> the orchestrator records a `gated` step and never runs them. See
> [SECURITY.md](./SECURITY.md) and ADR-0010 in [DECISIONS.md](./DECISIONS.md).

## Concepts

| Concept | What it is |
| --- | --- |
| **Domain** | One of the six assessment domains: Web & API, Identity & Cloud, AI Agents, Quantum Exposure, Human Layer, OT & Critical Infrastructure. |
| **Phase** | The pipeline a run walks, in order: Discover → Assess → Validate → Prove → Remediate → Retest. |
| **Authorisation scope** | The explicit mandate a run executes under: which domains and targets are in bounds, whether AI-agent testing is allowed, and the time window. Created in `draft`, approved to `active` by a named authoriser, and `revoked`/`expired` thereafter. |
| **Run** | A single authorised assessment of one target in one domain, executed against a governing scope. |
| **Module** | A self-contained unit of analysis bound to one domain and phase. Safe modules analyse declared target metadata and emit findings; gated modules are never executed here. |

## The safety kernel

Every run is funnelled through one deterministic chokepoint (`safety.ts`) at
creation **and** immediately before and during execution:

1. The governing scope must be **active** (not draft, revoked or expired).
2. "Now" must fall inside the scope window.
3. The run's **domain** must be one the scope authorises.
4. The run's **target** must be one the scope declares.
5. AI-agent probing runs **only** when the scope explicitly allows it.

In addition, the orchestrator re-reads an **emergency stop** flag from the
database before every module, and re-evaluates the scope between steps, so a
revocation or stop request takes effect mid-run. Every scope decision and run
transition is written to the immutable audit log.

## Safe reference module library

| Module | Domain · Phase | What it analyses (read-only) |
| --- | --- | --- |
| `web.headers` | Web & API · Assess | Missing security response headers from a header snapshot |
| `web.tls` | Web & API · Assess | Deprecated TLS versions from a declared protocol list |
| `web.exposed-paths` | Web & API · Discover | Sensitive paths in a provided inventory |
| `cloud.iam-exposure` | Identity & Cloud · Assess | Wildcard `Allow(*:*)` statements in an IAM policy |
| `quantum.crypto-inventory` | Quantum Exposure · Discover | Quantum-vulnerable public-key algorithms (harvest-now, decrypt-later) |
| `ot.passive-visibility` | OT & Critical Infra · Discover | Unauthenticated industrial protocols in a passive inventory |
| `human.posture` | Human Layer · Assess | MFA-coverage / awareness gaps from provided metrics |
| `ai.prompt-injection` | AI Agents · Validate | Prompt-injection success markers in a provided transcript — **only when the scope authorises AI testing** |
| `web.exploit-validate` | Web & API · Prove | **Gated.** Live exploitation validation — registered for capability description, never executed by this codebase. |

Each finding becomes a signed evidence record: artefact **hashes** (never raw
content) are Merkle-bound and Ed25519-signed with the tenant's active key, then
stored and independently verifiable through Proof.

## API

All routes require authentication and are authorised with the `assessment:*`
permission family (RBAC) plus ABAC tenant checks, and every mutation is audited.

| Method & path | Permission | Purpose |
| --- | --- | --- |
| `GET /engine/scopes` | `assessment:read` | List authorisation scopes |
| `POST /engine/scopes` | `assessment:create` | Create a draft scope |
| `GET /engine/scopes/:id` | `assessment:read` | Read one scope |
| `POST /engine/scopes/:id/approve` | `assessment:update` | Authorise a scope (records the approver) |
| `POST /engine/scopes/:id/revoke` | `assessment:update` | Revoke a scope |
| `GET /engine/runs` | `assessment:read` | List runs |
| `POST /engine/runs` | `assessment:create` | Create a draft run (validated against its scope) |
| `GET /engine/runs/:id` | `assessment:read` | Run detail with steps and findings |
| `POST /engine/runs/:id/execute` | `assessment:run` | Execute an authorised run |
| `POST /engine/runs/:id/stop` | `assessment:update` | Request emergency stop |

## Data model (migration `0005_engine.sql`)

`authorization_scopes`, `assessment_runs`, `run_steps`, `run_findings` — all
tenant-scoped with `ENABLE` + `FORCE` row-level security. `assessment_runs`
references its scope with `ON DELETE RESTRICT` so a scope that governed a run
cannot be deleted out from under it. `run_findings` links a run to the Proof
evidence ids it produced.

## Tests

`packages/engine` (23 tests) covers the scope lifecycle, the pure scope kernel,
run creation guards, full orchestration (safe modules emit trusted evidence,
unsafe modules are gated), emergency stop, the AI-testing gate, per-module
analysis, and tenant isolation. `services/api` adds end-to-end Engine API tests
(scope + run lifecycle, controlled execution with signed/verifiable findings,
stop, and RBAC/tenancy) over a real HTTP server and database.

```bash
pnpm --filter @offensor/engine test
pnpm --filter @offensor/api test
```
