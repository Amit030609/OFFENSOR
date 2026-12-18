import { summarize, type LatencySummary, ms, opsPerSecond } from "./stats.js";

/** A single timing sample in milliseconds, measured with a monotonic clock. */
export type Sample = number;

export interface BenchResult {
  readonly name: string;
  readonly iterations: number;
  readonly warmup: number;
  readonly summary: LatencySummary;
  readonly opsPerSecond: number;
  /** An optional, operation-specific scalar the case reported (e.g. rows read). */
  readonly unitsPerOp?: number;
}

export interface BenchCase {
  readonly name: string;
  /**
   * The operation to measure. Resolve the returned promise only once the work
   * is genuinely complete. Optionally return a count of units processed (e.g.
   * rows) so the report can show it — never a latency.
   */
  readonly run: () => Promise<void | { units: number }>;
}

export interface BenchOptions {
  /** Measured iterations (default 50). */
  readonly iterations?: number;
  /** Warmup iterations discarded before measurement (default 5). */
  readonly warmup?: number;
}

/** High-resolution monotonic clock reading in milliseconds. */
function nowMs(): number {
  const [s, ns] = process.hrtime();
  return s * 1000 + ns / 1e6;
}

/**
 * Run one case: `warmup` discarded iterations, then `iterations` measured ones.
 * Warmup exists so JIT/connection-pool/plan-cache warm effects are excluded
 * from the reported figures rather than hidden inside them.
 */
export async function runCase(c: BenchCase, opts: BenchOptions = {}): Promise<BenchResult> {
  const iterations = opts.iterations ?? 50;
  const warmup = opts.warmup ?? 5;
  if (iterations < 1) throw new Error("iterations must be >= 1");

  for (let i = 0; i < warmup; i++) await c.run();

  const samples: Sample[] = [];
  let lastUnits: number | undefined;
  for (let i = 0; i < iterations; i++) {
    const t0 = nowMs();
    const out = await c.run();
    const t1 = nowMs();
    samples.push(ms(t1 - t0));
    if (out && typeof out === "object" && "units" in out) lastUnits = out.units;
  }

  const summary = summarize(samples);
  const base = {
    name: c.name,
    iterations,
    warmup,
    summary,
    opsPerSecond: opsPerSecond(summary.mean),
  };
  return lastUnits === undefined ? base : { ...base, unitsPerOp: lastUnits };
}

export async function runSuite(cases: readonly BenchCase[], opts: BenchOptions = {}): Promise<BenchResult[]> {
  const results: BenchResult[] = [];
  for (const c of cases) results.push(await runCase(c, opts));
  return results;
}

/** Render results as a Markdown table body (no header) for an evidence report. */
export function resultsToMarkdownRows(results: readonly BenchResult[]): string {
  return results
    .map((r) => {
      const s = r.summary;
      const units = r.unitsPerOp === undefined ? "—" : String(r.unitsPerOp);
      return `| ${r.name} | ${r.iterations} | ${s.p50} | ${s.p95} | ${s.p99} | ${s.max} | ${r.opsPerSecond} | ${units} |`;
    })
    .join("\n");
}
