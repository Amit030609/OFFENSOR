# Offensor — Architecture

_Last updated: 2026-12-16._

## Shape

A pnpm/TypeScript monorepo. Strict TS (NodeNext, ES2023,
`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`).
Node 22, pnpm 10. Dependency-free crypto on Node built-ins.

```
packages/   domain logic (platform-core, data, iam, assets, audit,
            evidence-schema, proof, engine, arena, forecast, design-system)
services/   api (HTTP gateway)
apps/       proof-web (and, from M5, the unified console)
```

## Layers

1. **platform-core** — ULID-based branded ids (`idType`), `Result`, the
   `PlatformError` taxonomy (stable `code` + HTTP `status` + `safeMessage`), and
   `TenantContext`/`Principal`.
2. **data** — two Postgres pools: `app` (runtime, non-superuser, **non-BYPASSRLS**)
   and `owner` (migrations/control-plane). `withTenant(ctx, fn)` opens a
   transaction and sets `app.current_org` (and user/workspace) via
   `set_config(..., true)` bound parameters; `withAdmin(fn)` runs on the owner
   role for control-plane work. Migration runner takes an advisory lock and
   records checksums in `_schema_migrations`.
3. **iam** — scrypt passwords, opaque signed sessions, RBAC (role→`resource:action`
   with wildcards), ABAC (deny-overrides, clearance ladder), and the single
   `authorize(subject, action, resource)` decision point.
4. **assets / audit** — shared asset model; append-only audit log + domain event
   bus (`appendAuditIn`/`recordEventIn` inside the tenant transaction).
5. **evidence-schema** — the open `offensor.evidence/v1` reference: JCS
   canonicalisation, SHA-256 + Merkle binding, Ed25519 sign/verify, JSON-Schema
   validation, and the transparent Offensor Score model.
6. **product domains** — proof, engine, arena, forecast (see their docs).
7. **services/api** — a dependency-free HTTP core: `bearer token → session →
   role → ABAC subject`, `authorize()` on every route, audit + events on
   mutations, typed `json()` responses.
8. **apps** — web clients that consume only the API (public data + public keys).

## Tenancy & isolation

- **Row-Level Security** is the isolation boundary, not application `WHERE`
  clauses. Tenant **data** tables are `ENABLE` + **`FORCE`** RLS (the policy binds
  even the table owner). Control-plane tables (`organizations`,
  `signing_key_secrets`, `benchmark_scores`) are `ENABLE` only, so the owner role
  can legitimately operate across tenants for provisioning and anonymised
  aggregates.
- `app_current_org()` returns NULL when unset ⇒ **default-deny**.
- Append-only tables (`audit_log`, retests, snapshots, forecasts) use a
  `deny_mutation()` trigger.

## Data flow (evidence)

```
Engine run (safe module) ─> ModuleFinding
  ─> offensor.evidence/v1 record (hash artefacts, Merkle, Ed25519 sign)
  ─> Proof: validate → persist (versioned) → audit + event
  ─> Arena: snapshot scores current evidence; benchmark feed
  ─> Forecast: projects from snapshot history + current evidence
```

## Security architecture

See `OFFENSOR_SECURITY_MODEL.md`. Highlights: private signing keys are
envelope-encrypted (AES-256-GCM) under a master key held outside the DB and never
served to any caller or browser; the Engine safety kernel enforces authorisation
scopes and an emergency stop; all mutations are audited.

## Key decisions

Recorded as ADRs in `docs/DECISIONS.md` (ADR-0001…ADR-0012), covering the
monorepo, RLS model, evidence schema, signing, key rotation, the Proof console,
the Engine safe-module/gating model, Arena benchmarking, and Forecast honesty.
