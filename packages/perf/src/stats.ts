/**
 * Deterministic latency-statistics core.
 *
 * These functions are pure and fully unit-tested. They turn a set of measured
 * durations (milliseconds) into an honest summary. They do NOT invent numbers:
 * every value is derived arithmetically from the samples passed in.
 */

export interface LatencySummary {
  /** Number of samples. */
  readonly n: number;
  readonly min: number;
  readonly p50: number;
  readonly p90: number;
  readonly p95: number;
  readonly p99: number;
  readonly max: number;
  readonly mean: number;
  /** Sum of all samples, in milliseconds. */
  readonly total: number;
}

/**
 * The p-th percentile (0..100) of a sample set using the nearest-rank method
 * on a sorted copy. Nearest-rank is chosen over interpolation because it is
 * unambiguous, returns an actually-observed value, and never fabricates a
 * value that no request exhibited — which matters for honest reporting.
 */
export function percentile(samples: readonly number[], p: number): number {
  if (samples.length === 0) throw new Error("percentile: no samples");
  if (p < 0 || p > 100) throw new Error(`percentile: p out of range: ${p}`);
  const sorted = [...samples].sort((a, b) => a - b);
  if (p === 0) return sorted[0]!;
  // Nearest-rank: rank = ceil(p/100 * n), clamped to [1, n].
  const rank = Math.ceil((p / 100) * sorted.length);
  const idx = Math.min(Math.max(rank, 1), sorted.length) - 1;
  return sorted[idx]!;
}

/** Summarise a set of measured durations (ms). */
export function summarize(samples: readonly number[]): LatencySummary {
  if (samples.length === 0) throw new Error("summarize: no samples");
  const sorted = [...samples].sort((a, b) => a - b);
  const total = sorted.reduce((acc, v) => acc + v, 0);
  return {
    n: sorted.length,
    min: sorted[0]!,
    p50: percentile(sorted, 50),
    p90: percentile(sorted, 90),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: sorted[sorted.length - 1]!,
    mean: total / sorted.length,
    total,
  };
}

/** Round a millisecond figure to a sensible fixed precision for reporting. */
export function ms(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Throughput in operations per second implied by a mean latency (ms), single-threaded. */
export function opsPerSecond(meanMs: number): number {
  if (meanMs <= 0) return 0;
  return Math.round((1000 / meanMs) * 100) / 100;
}
