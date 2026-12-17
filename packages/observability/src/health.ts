/**
 * Dependency health aggregation.
 *
 * A readiness check is only meaningful if it exercises the real dependencies a
 * request needs. This module runs a set of named async checks (each returning
 * up/down with a latency and optional detail), bounds each with a timeout, and
 * aggregates them: the service is READY only if every required check is up.
 * The individual check implementations live with their dependency (e.g. the DB
 * check in @offensor/data); this just composes and times them.
 */

export type HealthStatus = "up" | "down";

export interface CheckResult {
  name: string;
  status: HealthStatus;
  latencyMs: number;
  /** Non-sensitive detail, e.g. "pool: 2/10" or a safe error label. */
  detail?: string;
  /** A failing optional check degrades but does not fail overall readiness. */
  required: boolean;
}

export interface HealthCheck {
  name: string;
  required?: boolean;
  run: () => Promise<{ status: HealthStatus; detail?: string }>;
}

export interface HealthReport {
  status: "ready" | "degraded" | "unavailable";
  checkedAt: string;
  checks: CheckResult[];
}

async function runOne(check: HealthCheck, timeoutMs: number): Promise<CheckResult> {
  const start = performance.now();
  const required = check.required ?? true;
  try {
    const result = await Promise.race([
      check.run(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), timeoutMs)),
    ]);
    return {
      name: check.name, status: result.status, required,
      latencyMs: Math.round(performance.now() - start),
      ...(result.detail ? { detail: result.detail } : {}),
    };
  } catch (e) {
    return {
      name: check.name, status: "down", required,
      latencyMs: Math.round(performance.now() - start),
      detail: e instanceof Error ? e.message : "check failed",
    };
  }
}

/**
 * Run all checks concurrently and aggregate.
 * - `unavailable` — a REQUIRED dependency is down (service cannot serve).
 * - `degraded`    — only OPTIONAL dependencies are down.
 * - `ready`       — everything up.
 */
export async function runHealthChecks(checks: HealthCheck[], timeoutMs = 2000): Promise<HealthReport> {
  const results = await Promise.all(checks.map((c) => runOne(c, timeoutMs)));
  const requiredDown = results.some((r) => r.required && r.status === "down");
  const anyDown = results.some((r) => r.status === "down");
  const status: HealthReport["status"] = requiredDown ? "unavailable" : anyDown ? "degraded" : "ready";
  return { status, checkedAt: new Date().toISOString(), checks: results };
}
