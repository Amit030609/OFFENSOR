/**
 * Offensor — performance baseline harness.
 *
 * Measures real end-to-end latency of representative tenant-scoped read paths
 * against a live Postgres database seeded with the demonstration tenant. It
 * uses the @offensor/perf statistics core (warmup-excluded, nearest-rank
 * percentiles) and writes a MEASURED, caveated evidence report to
 * docs/evidence/PERFORMANCE_BASELINE.md.
 *
 * This fabricates nothing: every number is produced by running the queries on
 * the machine this executes on. Those numbers describe THIS environment (a
 * shared developer/CI container with a co-located database), not production
 * hardware — the report states so explicitly.
 *
 * Prereq: `node scripts/demo-seed.mjs` has populated the demo tenant.
 * Run:     node scripts/perf-baseline.mjs
 */

import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { writeFileSync, mkdirSync } from "node:fs";
import os from "node:os";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const d = (p) => join(root, p);

const { runSuite, resultsToMarkdownRows } = await import(d("packages/perf/dist/index.js"));
const { withAdmin, getOwnOrganization, closeAllPools, loadDotenv } = await import(
  d("packages/data/dist/index.js")
);
const { tenant } = await import(d("packages/platform-core/dist/index.js"));
const { listAssets } = await import(d("packages/assets/dist/index.js"));
const { queryAudit } = await import(d("packages/audit/dist/index.js"));
const { consolidatedFindings, listRemediation } = await import(d("packages/command/dist/index.js"));
const { planTenantErasure } = await import(d("packages/governance/dist/index.js"));

loadDotenv?.();

const ITER = Number(process.env.PERF_ITER ?? 60);
const WARMUP = Number(process.env.PERF_WARMUP ?? 8);

async function main() {
  // Resolve the demo tenant's org id (organizations is not FORCE-RLS, so the
  // owner role may read it directly).
  const orgRow = await withAdmin(async (db) => {
    const rows = await db.query(
      "SELECT id FROM organizations WHERE slug LIKE 'meridian%' ORDER BY created_at LIMIT 1",
    );
    return rows[0];
  });
  if (!orgRow) {
    console.error("No demo tenant found. Run: node scripts/demo-seed.mjs");
    process.exit(2);
  }
  const ctx = tenant(orgRow.id);

  const cases = [
    { name: "getOwnOrganization (1 row, PK)", run: async () => { await getOwnOrganization(ctx); } },
    { name: "listAssets (tenant inventory)", run: async () => { const r = await listAssets(ctx); return { units: r.length }; } },
    { name: "consolidatedFindings (cross-product join)", run: async () => { const r = await consolidatedFindings(ctx); return { units: Array.isArray(r) ? r.length : (r?.findings?.length ?? r?.items?.length ?? 0) }; } },
    { name: "listRemediation (board aggregation)", run: async () => { const r = await listRemediation(ctx); return { units: r?.items?.length ?? r?.length ?? 0 }; } },
    { name: "queryAudit (append-only scan, limit)", run: async () => { const r = await queryAudit(ctx, { limit: 50 }); return { units: r.length }; } },
    { name: "planTenantErasure (count across all tenant tables)", run: async () => { const p = await planTenantErasure(orgRow.id); return { units: p?.totalRows ?? p?.rows ?? 0 }; } },
  ];

  console.log(`Measuring ${cases.length} paths — ${ITER} iterations each (${WARMUP} warmup discarded)…`);
  const results = await runSuite(cases, { iterations: ITER, warmup: WARMUP });

  const cpu = os.cpus();
  const now = new Date().toISOString();
  const body = resultsToMarkdownRows(results);

  const md = `# Performance Baseline — Measured Evidence

> **This is measured evidence, not a target or a claim.** Every figure below was
> produced by running \`scripts/perf-baseline.mjs\` on the environment described
> under *Measurement environment*. The harness uses warmup-excluded timing and
> nearest-rank percentiles (\`@offensor/perf\`), so each percentile is a value an
> actual request exhibited.

**Generated:** ${now}
**Iterations per path:** ${ITER} measured (${WARMUP} warmup iterations discarded)

## Measurement environment

| Property | Value |
|---|---|
| Node.js | ${process.version} |
| Platform | ${process.platform} ${os.release()} (${process.arch}) |
| CPU | ${cpu[0]?.model ?? "unknown"} × ${cpu.length} vCPU |
| Total memory | ${(os.totalmem() / 1024 ** 3).toFixed(1)} GiB |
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
${body}

- **p50 / p95 / p99 / max** — per-call latency in milliseconds.
- **ops/s (1 thread)** — \`1000 / mean\`, i.e. single-threaded throughput implied
  by the mean; it is **not** a measured concurrent throughput.
- **units/op** — rows returned (or counted) by the last iteration, to show the
  query did real work rather than hitting an empty table.

## How to reproduce

\`\`\`bash
node scripts/demo-seed.mjs        # populate the demo tenant
node scripts/perf-baseline.mjs    # measure and regenerate this file
\`\`\`

Override iteration counts with \`PERF_ITER\` and \`PERF_WARMUP\`.
`;

  mkdirSync(d("docs/evidence"), { recursive: true });
  writeFileSync(d("docs/evidence/PERFORMANCE_BASELINE.md"), md);
  console.log("Wrote docs/evidence/PERFORMANCE_BASELINE.md");
  for (const r of results) {
    console.log(`  ${r.name}: p50=${r.summary.p50}ms p95=${r.summary.p95}ms p99=${r.summary.p99}ms`);
  }
}

main()
  .then(() => closeAllPools())
  .catch(async (e) => {
    console.error(e);
    await closeAllPools();
    process.exit(1);
  });
