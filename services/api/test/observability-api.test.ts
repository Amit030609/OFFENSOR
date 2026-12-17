/**
 * API-level tests for the M8.6-B observability surface: readiness reflects the
 * real database, metrics are gated and reflect real traffic, security response
 * headers are present, and every response carries a correlation id. Also asserts
 * the access log is structured and redacted by capturing the injected logger.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { closeAllPools, loadDotenv } from "@offensor/data";
import { createLogger, MetricsRegistry, type LogRecord } from "@offensor/observability";
import { buildApp } from "../src/app.js";

loadDotenv();
if (!process.env.OFFENSOR_KMS_MASTER_KEY) {
  process.env.OFFENSOR_KMS_MASTER_KEY = Buffer.alloc(32, 7).toString("base64");
  process.env.OFFENSOR_KMS_MASTER_KEY_ID = "mk-test";
}

let server: Server;
let base: string;
let logs: LogRecord[];
let metrics: MetricsRegistry;
const METRICS_TOKEN = "test-ops-token";

beforeAll(async () => {
  process.env.OFFENSOR_METRICS_TOKEN = METRICS_TOKEN;
  logs = [];
  metrics = new MetricsRegistry();
  const logger = createLogger({ level: "debug", sink: (r) => logs.push(r) });
  const app = buildApp({ logger, metrics });
  server = app.server;
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  delete process.env.OFFENSOR_METRICS_TOKEN;
  await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  await closeAllPools();
});

describe("observability API (M8.6-B)", () => {
  it("liveness responds and carries a request id + security headers", async () => {
    const res = await fetch(`${base}/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-request-id")).toBeTruthy();
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
  });

  it("readiness exercises the real database and reports ready", async () => {
    const res = await fetch(`${base}/health/ready`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("ready");
    const db = body.checks.find((c: any) => c.name === "database");
    expect(db.status).toBe("up");
    expect(typeof db.latencyMs).toBe("number");
  });

  it("metrics requires the ops token and reflects real traffic", async () => {
    // generate some traffic first
    await fetch(`${base}/health`);
    const unauth = await fetch(`${base}/metrics`);
    expect(unauth.status).toBe(401);

    const res = await fetch(`${base}/metrics`, { headers: { authorization: `Bearer ${METRICS_TOKEN}` } });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain("http_requests_total");
    expect(text).toContain("http_request_duration_ms_bucket");

    const json = await (await fetch(`${base}/metrics?format=json`, { headers: { authorization: `Bearer ${METRICS_TOKEN}` } })).json();
    const reqCounter = json.counters.find((c: any) => c.name === "http_requests_total");
    expect(reqCounter.series.reduce((n: number, s: any) => n + s.count, 0)).toBeGreaterThan(0);
  });

  it("emits a structured access log per request, carrying the correlation id", async () => {
    const before = logs.length;
    await fetch(`${base}/health/ready`);
    const access = logs.slice(before).find((l) => l.msg === "request" && l.route === "/health/ready");
    expect(access).toBeDefined();
    expect(access!.requestId).toBeTruthy();
    expect(typeof access!.durationMs).toBe("number");
    expect(access!.status).toBe(200);
  });

  it("never writes credentials to the access/error log", async () => {
    // A failed login carries a password in the request body; it must not appear.
    await fetch(`${base}/auth/login`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "nobody@example.com", password: "sup3r-secret-value" }),
    });
    const serialized = JSON.stringify(logs);
    expect(serialized).not.toContain("sup3r-secret-value");
  });

  it("gates the metrics endpoint off entirely when no token is configured", async () => {
    // build a second app without the token to prove default-closed behaviour
    const saved = process.env.OFFENSOR_METRICS_TOKEN;
    delete process.env.OFFENSOR_METRICS_TOKEN;
    const app2 = buildApp({ logger: createLogger({ sink: () => {} }), metrics: new MetricsRegistry() });
    await new Promise<void>((r) => app2.server.listen(0, "127.0.0.1", r));
    const b2 = `http://127.0.0.1:${(app2.server.address() as AddressInfo).port}`;
    const res = await fetch(`${b2}/metrics`);
    expect(res.status).toBe(404);
    await new Promise<void>((resolve, reject) => app2.server.close((e) => (e ? reject(e) : resolve())));
    if (saved) process.env.OFFENSOR_METRICS_TOKEN = saved;
  });
});
