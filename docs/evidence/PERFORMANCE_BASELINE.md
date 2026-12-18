# Performance Baseline — Measured Evidence

> **This is measured evidence, not a target or a claim.** Every figure below was
> produced by running `scripts/perf-baseline.mjs` on the environment described
> under *Measurement environment*. The harness uses warmup-excluded timing and
> nearest-rank percentiles (`@offensor/perf`), so each percentile is a value an
> actual request exhibited.

**Generated:** 2026-12-18T06:06:17.443Z
**Iterations per path:** 60 measured (8 warmup iterations discarded)

## Measurement environment

| Property | Value |
|---|---|
| Node.js | v22.23.5 |
| Platform | linux 6.18.44-fc-v2836 (x64) |
| CPU | Intel(R) Xeon(R) Processor @ 2.10GHz × 4 vCPU |
| Total memory | 15.7 GiB |
| Database | PostgreSQL, **co-located on the same host** (loopback) |
| Dataset | Single demonstration tenant (fictional seed data) |

> ⚠️ **Caveats — read before quoting any number.**
> 1. This is a **shared developer/CI container**, not production-class hardware;
>    CPU and I/O are not isolated, so absolute numbers will vary run to run.
> 2. The database is **co-located on loopback** — real deployments add network
>    latency between the API and the database that these figures do **not**
>    include.
> 3. Figures reflect a **single seeded tenant** with modest row counts, measured
>    **single-threaded with no concurrency**. They characterise per-query cost on
>    warm caches; they are **not** a load test, a concurrency test, or a
>    capacity statement.
> 4. These numbers establish a **relative baseline** for regression tracking on
>    this harness. Production SLOs must be measured on production infrastructure
>    with production-representative data and load before they are committed to.

## Results (milliseconds)

| Path | Iterations | p50 | p95 | p99 | max | ops/s (1 thread) | units/op |
|---|---:|---:|---:|---:|---:|---:|---:|
| getOwnOrganization (1 row, PK) | 60 | 0.427 | 0.94 | 1.337 | 1.337 | 2032.38 | — |
| listAssets (tenant inventory) | 60 | 0.446 | 1.185 | 1.85 | 1.85 | 1786.67 | 5 |
| consolidatedFindings (cross-product join) | 60 | 0.763 | 1.594 | 2.863 | 2.863 | 1098.96 | 18 |
| listRemediation (board aggregation) | 60 | 0.394 | 0.979 | 2.565 | 2.565 | 1921.78 | 1 |
| queryAudit (append-only scan, limit) | 60 | 0.705 | 2.196 | 2.592 | 2.592 | 1177.76 | 50 |
| planTenantErasure (count across all tenant tables) | 60 | 6.421 | 11.875 | 16.669 | 16.669 | 138.27 | 194 |

- **p50 / p95 / p99 / max** — per-call latency in milliseconds.
- **ops/s (1 thread)** — `1000 / mean`, i.e. single-threaded throughput implied
  by the mean; it is **not** a measured concurrent throughput.
- **units/op** — rows returned (or counted) by the last iteration, to show the
  query did real work rather than hitting an empty table.

## How to reproduce

```bash
node scripts/demo-seed.mjs        # populate the demo tenant
node scripts/perf-baseline.mjs    # measure and regenerate this file
```

Override iteration counts with `PERF_ITER` and `PERF_WARMUP`.
