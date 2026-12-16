# Offensor Forecast

**Predictive cyber-risk intelligence — stated honestly.** Forecast turns your
own posture history (from [Arena](./ARENA.md) snapshots) and current signed
evidence (from [Proof](./PROOF.md)) into readiness tiers, scenario score
projections and an exposure outlook.

> **Projections are not facts.** Every projection is scenario-based, carries its
> assumption and a confidence driven by how much history supports it, and
> includes a disclaimer. The exposure outlook quantifies *demonstrated* exposure
> today and states plainly that it persists until remediated — it never claims an
> incident will occur. This is structural, not stylistic (ADR-0012): each
> projection object literally carries `kind: "projection"` and a `disclaimer`.

## What it produces

| Output | Description |
| --- | --- |
| **Readiness tier** | `resilient` / `managed` / `developing` / `exposed` — a transparent, reproducible classification from score, trend, evidence coverage and open-proven count. A description of current state, not a prediction. |
| **Score projections** | Scenario estimates over a horizon (default 90 days, 1–365). Always a `hold` scenario (posture unchanged); a `trend` scenario (recent rate of change continues) is added when there is enough dated history to fit a slope. Clamped 0–1000. |
| **Exposure outlook** | Count and severity profile of open, proven findings, plus a weighted exposure index and an honest statement about persistence. |
| **Confidence** | `low` / `medium` / `high`, derived from the number of supporting snapshots. Short history ⇒ low confidence, stated explicitly. |

## Method

- **Tiers** (`tiers.ts`) — deterministic, order-sensitive rules (first match wins). Documented and reproducible.
- **Projections** (`project.ts`) — pure functions. `dailySlope` is an ordinary least-squares fit of score against time (days); `projectScores` extrapolates under each scenario and clamps to the valid range.
- **Exposure** (`exposure.ts`) — reads current open, proven evidence through Proof (RLS-scoped) and weights by severity.
- **Generation** (`forecast.ts`) — assembles tier + projections + exposure, records the basis (samples, window, coverage) and assumptions, and persists an **immutable** forecast record (append-only).

The reference method id is `offensor.forecast/v1`.

## API

Authenticated; `forecast:*` RBAC family + ABAC tenant checks; generation is audited.

| Method & path | Permission | Purpose |
| --- | --- | --- |
| `GET /forecast` | `forecast:read` | List forecasts + latest |
| `POST /forecast` | `forecast:create` | Generate a forecast (optional `horizonDays`) |
| `GET /forecast/:id` | `forecast:read` | Retrieve one forecast |

## Data model (migration `0008_forecast.sql`)

`forecasts` — tenant-scoped `ENABLE + FORCE` RLS, append-only via the shared
`deny_mutation()` trigger. Stores horizon, method, tier, confidence, basis,
projections, exposure and assumptions — a durable, auditable record of exactly
what was projected and on what evidence.

## Tests

`packages/forecast` (9 tests): tier classification, the pure projection engine
(confidence, slope, scenarios, clamping), exposure outlook (including the
non-prediction disclaimer), forecast generation/persistence (including the
no-history low-confidence path), and tenant isolation. `services/api` adds
Forecast API E2E tests (generation + labelling, RBAC, tenancy).

```bash
pnpm --filter @offensor/forecast test
pnpm --filter @offensor/api test
```
