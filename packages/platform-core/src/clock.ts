/**
 * Clock abstraction so time-dependent logic (token expiry, audit timestamps,
 * rate limits) is deterministic under test.
 */

export interface Clock {
  /** Milliseconds since the Unix epoch. */
  now(): number;
  /** Current instant as an ISO-8601 string. */
  nowISO(): string;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  nowISO: () => new Date().toISOString(),
};

/** A controllable clock for tests. */
export class FixedClock implements Clock {
  #t: number;
  constructor(startMs = 0) {
    this.#t = startMs;
  }
  now(): number {
    return this.#t;
  }
  nowISO(): string {
    return new Date(this.#t).toISOString();
  }
  /** Advance the clock by `ms` milliseconds. */
  advance(ms: number): this {
    this.#t += ms;
    return this;
  }
  set(ms: number): this {
    this.#t = ms;
    return this;
  }
}
