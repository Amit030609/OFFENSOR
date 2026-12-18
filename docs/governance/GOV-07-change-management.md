# GOV-07 — Change Management Policy

> See [README.md](./README.md) for the status legend and no-certification note.

## Purpose

Ensure changes to the platform are reviewed, tested and traceable before they
reach any protected environment.

## Policy & Controls

| Control | Status | Evidence |
|---|---|---|
| All changes land via reviewed pull requests into `main` | Implemented | Milestone PR history; branch-per-change workflow |
| Automated quality gate blocks merge on failure | Implemented | GitHub Actions check "Install · typecheck · build · test (Postgres + RLS)" runs on every PR |
| Database changes are versioned, checksummed and immutable once applied | Implemented | `_schema_migrations` SHA-256 tracking; a modified-after-apply migration is refused (`packages/data/src/migrate.ts`) |
| Migration ordering verified before deploy | Implemented | `verifyMigrationManifest()` gapless-sequence preflight + tests (`packages/data/test/migration-manifest.test.ts`) |
| Change traceability (authorship, session) | Implemented | Commit trailers on every commit/PR |
| Separation of migration application from code roll (safe ordering) | Implemented (documented) | `docs/DEPLOYMENT.md` §4.3 |

## Responsibilities

Engineering reviews and merges; CI enforces the gate; the owner controls
production cut-over.

## Gaps & not-yet-done

- Branch protection requiring the check on `main` is an owner-configured GitHub
  setting (the check exists and runs; enforcement is a repo setting).
