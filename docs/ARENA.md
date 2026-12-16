# Offensor Arena

**Continuous validation & benchmarking.** Arena turns the signed evidence that
[Proof](./PROOF.md) holds and the runs that [Engine](./ENGINE.md) produces into
posture you can track over time and compare — honestly — against your peers.

> **Arena invents nothing.** Every number is a projection of evidence that
> already exists. Snapshots are immutable. Peer benchmarks are computed from
> real participating-tenant data, are anonymised and aggregate-only, and are
> withheld entirely below a minimum cohort size — Arena never manufactures an
> "industry average" or presents a comparison it cannot substantiate. See
> ADR-0011 in [DECISIONS.md](./DECISIONS.md).

## Concepts

| Concept | What it is |
| --- | --- |
| **Campaign** | A named, time-bounded validation programme grouping one or more Engine assessment runs. Created `active`, closed one-way. |
| **Snapshot** | An immutable, point-in-time capture of the Offensor Score and finding profile, computed from current evidence. Optionally tagged to a campaign. |
| **Trend** | The movement between the two most recent snapshots: improving / declining / flat (or `insufficient_data`). |
| **Grade** | A fixed, documented letter band (A–F) derived from the score — Offensor's own reference banding, not an external rating. |
| **Benchmark** | Where the tenant's latest score sits within the anonymised cohort of other tenants' latest scores. |

## Grade bands

| Grade | Score ≥ | Meaning |
| --- | --- | --- |
| A | 850 | Strong posture |
| B | 700 | Good posture |
| C | 500 | Fair posture |
| D | 300 | Weak posture |
| F | 0 | Critical exposure |

## Honest benchmarking

Tenant history (`arena_snapshots`) is `ENABLE + FORCE` RLS — not even the
control-plane role can read another tenant's history. To compute a platform-wide
statistic without breaching that boundary, each snapshot also writes the tenant's
**latest score only** to a dedicated control-plane table (`benchmark_scores`,
`ENABLE` RLS, not forced). The benchmark aggregate runs on the owner role over
that table and returns **aggregate figures only** — cohort size, the tenant's
percentile, and the cohort min/median/max. No tenant identity or per-tenant
figure is ever returned, and below `MIN_COHORT` (5) peers the result is
`insufficient_peers` with no percentile.

## API

All routes require authentication and the `arena:*` permission family (RBAC) plus
ABAC tenant checks; mutations are audited.

| Method & path | Permission | Purpose |
| --- | --- | --- |
| `GET /arena/campaigns` | `arena:read` | List campaigns |
| `POST /arena/campaigns` | `arena:create` | Create a campaign |
| `GET /arena/campaigns/:id` | `arena:read` | Campaign detail + its runs and snapshots |
| `POST /arena/campaigns/:id/runs` | `arena:update` | Attach an Engine run |
| `POST /arena/campaigns/:id/close` | `arena:update` | Close a campaign |
| `GET /arena/snapshots` | `arena:read` | Snapshot history + latest + trend |
| `POST /arena/snapshots` | `arena:create` | Capture a posture snapshot |
| `GET /arena/benchmark` | `arena:read` | Anonymised peer benchmark |

## Data model (migrations `0006_arena.sql`, `0007_arena_benchmark.sql`)

`arena_campaigns`, `campaign_runs`, `arena_snapshots` — tenant-scoped
`ENABLE + FORCE` RLS; snapshots are append-only via the shared `deny_mutation()`
trigger. `benchmark_scores` is a control-plane table (`ENABLE` RLS, not forced,
latest score per org only) that powers the anonymised cohort aggregate.

## Tests

`packages/arena` (10 tests): grade bands, campaign lifecycle + guards, snapshot
capture from real evidence, trend detection, benchmark (insufficient and
sufficient cohorts, anonymity), and tenant isolation. `services/api` adds Arena
API E2E tests (campaign → snapshot → trend, honest benchmark, RBAC, tenancy).

```bash
pnpm --filter @offensor/arena test
pnpm --filter @offensor/api test
```
