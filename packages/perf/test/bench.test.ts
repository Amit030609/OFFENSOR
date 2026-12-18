import { describe, it, expect } from "vitest";
import { runCase, runSuite, resultsToMarkdownRows } from "../src/bench.js";

describe("runCase", () => {
  it("measures exactly `iterations` samples after discarding warmup", async () => {
    let calls = 0;
    const r = await runCase(
      { name: "counter", run: async () => { calls++; } },
      { iterations: 10, warmup: 3 },
    );
    expect(calls).toBe(13); // 3 warmup + 10 measured
    expect(r.summary.n).toBe(10);
    expect(r.iterations).toBe(10);
    expect(r.warmup).toBe(3);
  });

  it("measures a real delay (a ~15ms op is not reported as ~0)", async () => {
    const r = await runCase(
      { name: "sleep", run: async () => { await new Promise((res) => setTimeout(res, 15)); } },
      { iterations: 5, warmup: 1 },
    );
    // Timing is environment-dependent, so assert only a loose, honest lower bound.
    expect(r.summary.p50).toBeGreaterThanOrEqual(10);
    expect(r.opsPerSecond).toBeGreaterThan(0);
  });

  it("captures a units-per-op count when the case reports one", async () => {
    const r = await runCase(
      { name: "rows", run: async () => ({ units: 194 }) },
      { iterations: 3, warmup: 0 },
    );
    expect(r.unitsPerOp).toBe(194);
  });

  it("rejects fewer than one iteration", async () => {
    await expect(runCase({ name: "x", run: async () => {} }, { iterations: 0 })).rejects.toThrow(
      /iterations must be/,
    );
  });
});

describe("runSuite + markdown", () => {
  it("runs every case and renders a table row per result", async () => {
    const results = await runSuite(
      [
        { name: "a", run: async () => {} },
        { name: "b", run: async () => ({ units: 5 }) },
      ],
      { iterations: 3, warmup: 0 },
    );
    expect(results).toHaveLength(2);
    const rows = resultsToMarkdownRows(results).split("\n");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain("| a |");
    expect(rows[1]).toContain("| 5 |"); // units for case b
  });
});
