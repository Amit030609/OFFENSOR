import { describe, it, expect } from "vitest";
import { percentile, summarize, ms, opsPerSecond } from "../src/stats.js";

describe("percentile (nearest-rank)", () => {
  const data = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

  it("returns the minimum at p0 and maximum at p100", () => {
    expect(percentile(data, 0)).toBe(1);
    expect(percentile(data, 100)).toBe(10);
  });

  it("computes p50 by nearest-rank (ceil(0.5*10)=5 -> 5th value)", () => {
    expect(percentile(data, 50)).toBe(5);
  });

  it("computes p90/p95/p99 by nearest-rank", () => {
    expect(percentile(data, 90)).toBe(9);
    expect(percentile(data, 95)).toBe(10);
    expect(percentile(data, 99)).toBe(10);
  });

  it("does not mutate the caller's array", () => {
    const unsorted = [5, 1, 3];
    const copy = [...unsorted];
    percentile(unsorted, 50);
    expect(unsorted).toEqual(copy);
  });

  it("returns an actually-observed value, never an interpolated one", () => {
    // Nearest-rank guarantees the result is a member of the sample set.
    const samples = [10, 20, 40, 80];
    for (const p of [25, 33, 50, 66, 75, 90]) {
      expect(samples).toContain(percentile(samples, p));
    }
  });

  it("rejects empty input and out-of-range p", () => {
    expect(() => percentile([], 50)).toThrow(/no samples/);
    expect(() => percentile(data, -1)).toThrow(/out of range/);
    expect(() => percentile(data, 101)).toThrow(/out of range/);
  });
});

describe("summarize", () => {
  it("derives every figure arithmetically from the samples", () => {
    const s = summarize([2, 4, 6, 8, 10]);
    expect(s.n).toBe(5);
    expect(s.min).toBe(2);
    expect(s.max).toBe(10);
    expect(s.mean).toBe(6);
    expect(s.total).toBe(30);
    expect(s.p50).toBe(6);
  });

  it("handles a single sample", () => {
    const s = summarize([42]);
    expect(s).toMatchObject({ n: 1, min: 42, max: 42, mean: 42, p50: 42, p99: 42 });
  });

  it("rejects empty input", () => {
    expect(() => summarize([])).toThrow(/no samples/);
  });
});

describe("helpers", () => {
  it("ms rounds to 3 decimal places", () => {
    expect(ms(1.23456)).toBe(1.235);
    expect(ms(10)).toBe(10);
  });

  it("opsPerSecond inverts a mean latency and guards zero", () => {
    expect(opsPerSecond(10)).toBe(100);
    expect(opsPerSecond(0)).toBe(0);
    expect(opsPerSecond(-5)).toBe(0);
  });
});
