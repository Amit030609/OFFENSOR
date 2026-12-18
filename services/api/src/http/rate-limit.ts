/**
 * Generic in-memory sliding-window rate limiter.
 *
 * Shared by the public lead intake and by login brute-force throttling. In a
 * single-process deployment this is sufficient; a multi-instance deployment
 * should back it with a shared store (e.g. Redis) so the window is global —
 * documented as a deployment consideration rather than claimed here.
 */

export interface SlidingWindowLimiter {
  /** Record a hit for `key`; returns true if still within the allowed rate. */
  hit(key: string, now?: number): boolean;
  /** How many hits remain for `key` in the current window without throttling. */
  remaining(key: string, now?: number): number;
  /** Clear a single key (e.g. on a successful login) or, with no key, all. */
  reset(key?: string): void;
}

export interface LimiterOptions {
  readonly windowMs: number;
  readonly max: number;
}

export function createSlidingWindowLimiter(opts: LimiterOptions): SlidingWindowLimiter {
  if (opts.max < 1) throw new Error("limiter max must be >= 1");
  if (opts.windowMs < 1) throw new Error("limiter windowMs must be >= 1");
  const hits = new Map<string, number[]>();

  const recentFor = (key: string, now: number): number[] =>
    (hits.get(key) ?? []).filter((t) => now - t < opts.windowMs);

  return {
    hit(key: string, now: number = Date.now()): boolean {
      if (!key) return true; // no key (e.g. tests without a client id) — don't throttle
      const recent = recentFor(key, now);
      if (recent.length >= opts.max) {
        hits.set(key, recent); // prune expired timestamps even when throttled
        return false;
      }
      recent.push(now);
      hits.set(key, recent);
      return true;
    },
    remaining(key: string, now: number = Date.now()): number {
      if (!key) return opts.max;
      return Math.max(0, opts.max - recentFor(key, now).length);
    },
    reset(key?: string): void {
      if (key === undefined) hits.clear();
      else hits.delete(key);
    },
  };
}
