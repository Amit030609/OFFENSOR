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
