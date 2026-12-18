# GOV-08 — Secure Software Development Lifecycle Policy

> See [README.md](./README.md) for the status legend and no-certification note.

## Purpose

Build security into every stage of development rather than testing for it at the
end.

## Policy & Controls

| Control | Status | Evidence |
|---|---|---|
| Strict typing across the codebase | Implemented | TypeScript strict mode + `noUncheckedIndexedAccess`; `tsconfig.base.json`; CI typecheck |
| Automated tests including the top security property (tenant isolation) | Implemented | `packages/data/test/tenant-isolation.test.ts`; append-only tests; per-package suites in CI against real Postgres |
| Security tests run on every change | Implemented | CI gate (GOV-07) |
| Security-relevant code review | Implemented (process) | PR review; `security-review` review workflow available |
| No secrets in the repository | Implemented | `.env` gitignored; secrets provided via environment (GOV-15); credential-leak guardrails observed in tooling |
| Dependency minimisation | Implemented | Dependency-free API gateway and migration runner; Node built-ins + workspace only (`docs/M8.6_READINESS_ASSESSMENT.md` §4) |
| Untrusted input treated as data (no execution of external intel) | Implemented | M8.4 AI review; `docs/AI_THREAT_INTEL.md` |

## Responsibilities

Engineering owns secure coding, tests and review; CI enforces gates.

## Gaps & not-yet-done

- Automated dependency-vulnerability scanning (SCA) in CI is **Planned**.
- HTTP security response headers are **Planned** (GOV-10).
