import { describe, it, expect } from "vitest";
import {
  redact, maskString, isSensitiveKey, REDACTED,
  createLogger, nullLogger, type LogRecord,
  MetricsRegistry, statusClass,
  runHealthChecks,
} from "../src/index.js";

describe("redact — never emit secrets or PII", () => {
  it("removes values under sensitive key names", () => {
    const out = redact({
      password: "hunter2", apiKey: "sk-live-abc", authorization: "Bearer x",
      credential_ref: "secretmanager://x", sessionToken: "abc", nested: { secret: "s", ok: "visible" },
    }) as any;
    expect(out.password).toBe(REDACTED);
    expect(out.apiKey).toBe(REDACTED);
    expect(out.authorization).toBe(REDACTED);
    expect(out.credential_ref).toBe(REDACTED);
    expect(out.sessionToken).toBe(REDACTED);
    expect(out.nested.secret).toBe(REDACTED);
    expect(out.nested.ok).toBe("visible");
  });

  it("masks email addresses wherever they appear", () => {
    expect(maskString("contact security.lead@meridian-demo.offensor.com now"))
      .toBe("contact s***@meridian-demo.offensor.com now");
    const out = redact({ note: "user alice@example.com did x" }) as any;
    expect(out.note).toContain("a***@example.com");
    expect(out.note).not.toContain("alice@example.com");
  });

  it("masks long opaque tokens even under an innocuous key", () => {
    const jwt = "a".repeat(60);
    const out = redact({ value: jwt }) as any;
    expect(out.value).not.toContain(jwt);
    expect(out.value).toContain("[REDACTED:60]");
  });

  it("is cycle-safe and depth-bounded", () => {
    const a: any = { name: "a" }; a.self = a;
    const out = redact(a) as any;
    expect(out.name).toBe("a");
    expect(out.self).toBe("[Circular]");
    const deep = { l1: { l2: { l3: { l4: { l5: { l6: { l7: "x" } } } } } } };
    expect(JSON.stringify(redact(deep, { maxDepth: 3 }))).toContain("max depth");
  });

  it("does not mutate its input", () => {
    const input = { password: "p", ok: "v" };
    redact(input);
    expect(input.password).toBe("p");
  });

  it("classifies sensitive key names", () => {
    for (const k of ["password", "api_key", "secretKey", "authToken", "privateKey", "cookie", "ssn"]) {
      expect(isSensitiveKey(k)).toBe(true);
    }
    expect(isSensitiveKey("title")).toBe(false);
    expect(isSensitiveKey("orgId")).toBe(false);
  });
});

describe("logger — structured, levelled, redacting", () => {
  function capture(level?: any) {
    const lines: LogRecord[] = [];
    const log = createLogger({ ...(level ? { level } : {}), sink: (r) => lines.push(r) });
    return { log, lines };
  }

  it("emits one JSON record per call with ts/level/msg", () => {
    const { log, lines } = capture();
    log.info("hello", { a: 1 });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ level: "info", msg: "hello", a: 1 });
    expect(typeof lines[0]!.ts).toBe("string");
  });

  it("redacts fields on the way out", () => {
    const { log, lines } = capture();
    log.info("auth", { password: "hunter2", email: "x@y.com" });
    expect(lines[0]!.password).toBe(REDACTED);
    expect(String(lines[0]!.email)).toContain("***@y.com");
  });

  it("honours the level threshold", () => {
    const { log, lines } = capture("warn");
    log.debug("d"); log.info("i"); log.warn("w"); log.error("e");
    expect(lines.map((l) => l.level)).toEqual(["warn", "error"]);
  });

  it("child loggers bind context onto every record", () => {
    const { log, lines } = capture();
    const child = log.child({ requestId: "req-1", orgId: "org_1" });
    child.info("x");
    expect(lines[0]).toMatchObject({ requestId: "req-1", orgId: "org_1" });
  });

  it("never throws into the caller if the sink fails", () => {
    const log = createLogger({ sink: () => { throw new Error("sink down"); } });
    expect(() => log.info("x")).not.toThrow();
  });

  it("nullLogger drops everything", () => {
    expect(() => nullLogger.info("x", { password: "p" })).not.toThrow();
  });
});

describe("metrics — counters + latency histograms", () => {
  it("counts with labels", () => {
    const m = new MetricsRegistry();
    m.inc("http_requests_total", { method: "GET", status: "2xx" });
    m.inc("http_requests_total", { method: "GET", status: "2xx" });
    m.inc("http_requests_total", { method: "GET", status: "5xx" });
    const snap = m.snapshot().counters.find((c) => c.name === "http_requests_total")!;
    const ok = snap.series.find((s) => s.labels.status === "2xx")!;
    const err = snap.series.find((s) => s.labels.status === "5xx")!;
    expect(ok.count).toBe(2);
    expect(err.count).toBe(1);
  });

  it("buckets latency observations and tracks sum/total", () => {
    const m = new MetricsRegistry();
    m.observe("http_request_duration_ms", 7, { route: "/x" });
    m.observe("http_request_duration_ms", 120, { route: "/x" });
    m.observe("http_request_duration_ms", 99999, { route: "/x" }); // overflow
    const h = m.snapshot().histograms.find((x) => x.name === "http_request_duration_ms")!;
    const s = h.series[0]!;
    expect(s.total).toBe(3);
    expect(s.sum).toBeGreaterThan(100000);
    // overflow bucket (last index) caught the 99999 observation
    expect(s.counts[s.counts.length - 1]).toBe(1);
  });

  it("time() records duration of an async fn", async () => {
    const m = new MetricsRegistry();
    await m.time("op_ms", { op: "x" }, async () => { await new Promise((r) => setTimeout(r, 5)); });
    const h = m.snapshot().histograms.find((x) => x.name === "op_ms")!;
    expect(h.series[0]!.total).toBe(1);
  });

  it("renders Prometheus text with cumulative buckets", () => {
    const m = new MetricsRegistry();
    m.inc("c_total", { a: "b" });
    m.observe("d_ms", 7, {});
    const text = m.toPrometheus();
    expect(text).toContain("# TYPE c_total counter");
    expect(text).toContain('c_total{a="b"} 1');
    expect(text).toContain("d_ms_bucket");
    expect(text).toContain('le="+Inf"');
    expect(text).toContain("d_ms_count");
  });

  it("statusClass maps codes to classes", () => {
    expect(statusClass(200)).toBe("2xx");
    expect(statusClass(404)).toBe("4xx");
    expect(statusClass(503)).toBe("5xx");
  });
});

describe("health — dependency aggregation", () => {
  it("is ready when all required checks are up", async () => {
    const r = await runHealthChecks([
      { name: "db", run: async () => ({ status: "up", detail: "pool 1/10" }) },
      { name: "cache", required: false, run: async () => ({ status: "up" }) },
    ]);
    expect(r.status).toBe("ready");
    expect(r.checks).toHaveLength(2);
  });

  it("is unavailable when a required check is down", async () => {
    const r = await runHealthChecks([
      { name: "db", run: async () => ({ status: "down", detail: "refused" }) },
    ]);
    expect(r.status).toBe("unavailable");
    expect(r.checks[0]!.status).toBe("down");
  });

  it("is degraded when only optional checks are down", async () => {
    const r = await runHealthChecks([
      { name: "db", run: async () => ({ status: "up" }) },
      { name: "provider", required: false, run: async () => ({ status: "down" }) },
    ]);
    expect(r.status).toBe("degraded");
  });

  it("treats a timeout/throw as down, bounded by the timeout", async () => {
    const r = await runHealthChecks([
      { name: "slow", run: () => new Promise(() => {}) },
    ], 50);
    expect(r.status).toBe("unavailable");
    expect(r.checks[0]!.detail).toBe("timeout");
  });
});
