# Offensor — Test Strategy

_Last updated: 2026-12-16. **233 automated tests green** across the monorepo._

## Principles
- Tests run against **real Postgres with RLS**, not mocks, for anything touching
  the data or security boundary.
- Deterministic fixtures; test data is clearly separated from any live/demo data.
- A feature is not done until its tests pass; no fabricated results, ever.

## Layers (current coverage)
| Layer | Status |
| --- | --- |
| Unit (pure logic: ids, errors, score, projections, grades, scope kernel) | ✅ broad |
| Integration (domains against real DB + RLS) | ✅ proof, engine, arena, forecast |
| API (real HTTP server + DB: auth→RBAC→ABAC→audit) | ✅ 34 tests, all products |
| Database / RLS / tenant isolation | ✅ per product (cross-tenant denial) |
| Authentication / authorisation | ✅ iam (41) + per-API |
| Security (safety kernel, gating, key trust, evidence verification) | ✅ engine, proof |
| Frontend component | 🟡 planned with the console (M5) |
| End-to-end browser | 🟡 Proof journey exists; expand in M5/M8 |
| Accessibility | ⬜ planned (M5) |
| Performance / load | ⬜ planned (M8) |
| Build & deployment | 🟡 local build/typecheck gate; CI planned (M8) |

## Running
```bash
pnpm -r --workspace-concurrency=1 test   # full suite, serial (shared test DB)
pnpm --filter @offensor/<pkg> test        # one package
pnpm -r build && pnpm -r typecheck        # build + typecheck gate
```
The suite runs serially because packages share one test database
(`OFFENSOR_USE_TEST_DB=true`); each package sets `fileParallelism:false`.

## Journey tests (target, M8)
The full customer journey listed in `OFFENSOR_CUSTOMER_JOURNEY.md` is the E2E
acceptance set: registration → org → invite → role → assets → assessment →
Engine run (authorised) → Arena campaign → Proof evidence → verification →
compliance mapping → report → partner access → cross-tenant denial → suspension.

## Gate (quality, non-negotiable)
A milestone passes only when functionality is implemented, frontend+backend
integrated, DB operations work, security controls validated, critical journeys
work, automated tests pass, UI reviewed, docs accurate, limits disclosed, and the
work is committed and pushed.
