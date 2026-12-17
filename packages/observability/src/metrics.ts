/**
 * In-process metrics registry.
 *
 * Counters and latency histograms with small label sets, kept in memory and
 * exposed through a snapshot (and a Prometheus-style text rendering). This is
 * deliberately dependency-free: it gives real operational signal — request
 * throughput, failure rate, latency distribution, job outcomes — without
 * pulling in a metrics backend. A host that wants Prometheus can scrape the
 * text format; a host that wants JSON can read the snapshot.
 *
 * Labels are kept low-cardinality on purpose (method, route TEMPLATE, status
 * class, outcome) — never raw paths, ids or user input — so the series count
 * stays bounded and no identifier leaks into a metric name.
 */

export type Labels = Record<string, string>;

/** Default latency buckets in milliseconds (upper bounds). */
export const DEFAULT_BUCKETS_MS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];

interface CounterState { help: string; values: Map<string, { labels: Labels; count: number }> }
interface HistogramState {
  help: string; buckets: number[];
  values: Map<string, { labels: Labels; counts: number[]; sum: number; total: number }>;
}

function labelKey(labels: Labels): string {
  return Object.keys(labels).sort().map((k) => `${k}=${labels[k]}`).join(",");
}

export interface CounterSnapshot { name: string; help: string; series: { labels: Labels; count: number }[] }
export interface HistogramSnapshot {
  name: string; help: string; buckets: number[];
  series: { labels: Labels; counts: number[]; sum: number; total: number }[];
}
export interface MetricsSnapshot { counters: CounterSnapshot[]; histograms: HistogramSnapshot[] }

export class MetricsRegistry {
  #counters = new Map<string, CounterState>();
  #histograms = new Map<string, HistogramState>();

  counter(name: string, help = ""): void {
    if (!this.#counters.has(name)) this.#counters.set(name, { help, values: new Map() });
  }

  histogram(name: string, help = "", buckets: number[] = DEFAULT_BUCKETS_MS): void {
    if (!this.#histograms.has(name)) {
      this.#histograms.set(name, { help, buckets: [...buckets].sort((a, b) => a - b), values: new Map() });
    }
  }

  inc(name: string, labels: Labels = {}, by = 1): void {
    this.counter(name);
    const c = this.#counters.get(name)!;
    const k = labelKey(labels);
    const cur = c.values.get(k) ?? { labels, count: 0 };
    cur.count += by;
    c.values.set(k, cur);
  }

  observe(name: string, valueMs: number, labels: Labels = {}): void {
    this.histogram(name);
    const h = this.#histograms.get(name)!;
    const k = labelKey(labels);
    const cur = h.values.get(k) ?? { labels, counts: new Array(h.buckets.length + 1).fill(0), sum: 0, total: 0 };
    let placed = false;
    for (let i = 0; i < h.buckets.length; i++) {
      if (valueMs <= h.buckets[i]!) { cur.counts[i]!++; placed = true; break; }
    }
    if (!placed) cur.counts[h.buckets.length]!++; // +Inf overflow bucket
    cur.sum += valueMs;
    cur.total += 1;
    h.values.set(k, cur);
  }

  /** Time a function, recording its duration and (optionally) incrementing a counter. */
  async time<T>(name: string, labels: Labels, fn: () => Promise<T>): Promise<T> {
    const start = performance.now();
    try {
      return await fn();
    } finally {
      this.observe(name, performance.now() - start, labels);
    }
  }

  snapshot(): MetricsSnapshot {
    return {
      counters: [...this.#counters.entries()].map(([name, c]) => ({
        name, help: c.help, series: [...c.values.values()],
      })),
      histograms: [...this.#histograms.entries()].map(([name, h]) => ({
        name, help: h.help, buckets: h.buckets, series: [...h.values.values()],
      })),
    };
  }

  /** Prometheus text exposition format. */
  toPrometheus(): string {
    const lines: string[] = [];
    const fmtLabels = (l: Labels) => {
      const entries = Object.entries(l);
      return entries.length ? `{${entries.map(([k, v]) => `${k}="${String(v).replace(/"/g, '\\"')}"`).join(",")}}` : "";
    };
    for (const c of this.snapshot().counters) {
      if (c.help) lines.push(`# HELP ${c.name} ${c.help}`);
      lines.push(`# TYPE ${c.name} counter`);
      for (const s of c.series) lines.push(`${c.name}${fmtLabels(s.labels)} ${s.count}`);
    }
    for (const h of this.snapshot().histograms) {
      if (h.help) lines.push(`# HELP ${h.name} ${h.help}`);
      lines.push(`# TYPE ${h.name} histogram`);
      for (const s of h.series) {
        let cumulative = 0;
        for (let i = 0; i < h.buckets.length; i++) {
          cumulative += s.counts[i]!;
          lines.push(`${h.name}_bucket${fmtLabels({ ...s.labels, le: String(h.buckets[i]) })} ${cumulative}`);
        }
        cumulative += s.counts[h.buckets.length]!;
        lines.push(`${h.name}_bucket${fmtLabels({ ...s.labels, le: "+Inf" })} ${cumulative}`);
        lines.push(`${h.name}_sum${fmtLabels(s.labels)} ${s.sum}`);
        lines.push(`${h.name}_count${fmtLabels(s.labels)} ${s.total}`);
      }
    }
    return lines.join("\n") + "\n";
  }

  reset(): void { this.#counters.clear(); this.#histograms.clear(); }
}

/** The process-wide default registry. */
export const metrics = new MetricsRegistry();

/** Map a numeric HTTP status to a low-cardinality class label (2xx…5xx). */
export function statusClass(status: number): string {
  return `${Math.floor(status / 100)}xx`;
}
