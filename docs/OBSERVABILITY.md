# Offensor Observability (M8.6-B)

Production observability for the Offensor API: **structured redacting logs**,
**in-process metrics**, **dependency-aware health**, and **AI/job pipeline
visibility**. Built on `@offensor/observability` (dependency-free; Node built-ins
+ `platform-core` only). Wired into the real request path, not bolted on.

> Design stance: a dashboard is not observability. These are the signals an
> operator actually needs — trace a request or job end to end, know whether the
> service can serve, see throughput/latency/failure — and the enforcement point
> that keeps secrets and PII out of all of it.

## 1. Structured logging

Every log line is a single JSON object on stdout (errors on stderr):

```json
{"ts":"2026-12-17T21:17:34.458Z","level":"info","msg":"request",
 "requestId":"f4b4cf6c-…","method":"POST","route":"/intel/briefs","status":200,"durationMs":42,
 "orgId":"org_…","role":"analyst"}
```

- **Levels:** `debug` < `info` < `warn` < `error`. Set the floor with
  `OFFENSOR_LOG_LEVEL` (default `info`). Health-probe traffic logs at `debug`.
- **Correlation:** one `requestId` (also returned as the `x-request-id` response
  header) is bound to every line for that request. Once authenticated, `orgId`
  and `role` are bound too — so a request is traceable end to end, and you can
  scope a search to one tenant.
- **Access log:** exactly one `msg:"request"` line per request, with method,
  route **template** (never the raw path), status and duration. `4xx` logs at
  `warn`, `5xx` at `error`.
- **Error log:** an unhandled (non-`PlatformError`) failure logs `msg:"unhandled
  request error"` at `error` with the route and a redacted error. Typed
  `PlatformError`s (401/403/404/422…) are expected outcomes and are not logged
  as faults — they still appear in the access line with their status.

### Redaction — the enforcement point

Every log payload passes through `redact()` before it is written. It is
**key-based first** (any field whose name matches a secret/identifier pattern —
`password`, `token`, `secret`, `authorization`, `api_key`, `credential`,
`session`, `cookie`, `key`, `private`, `ssn`, `hash`, …) is replaced with
`[REDACTED]`) and **value-aware second** (email addresses are masked, and long
opaque tokens anywhere in a string are truncated to `xxxx…[REDACTED:N]`). It is
cycle-safe, depth- and size-bounded. This is defence in depth: callers should
still not log secrets, but a single missed field cannot become a breach. Proven
by test (`observability.test.ts`, `observability-api.test.ts`: a login password
never appears in the logs).

## 2. Metrics

An in-process `MetricsRegistry` (counters + latency histograms) with
**low-cardinality labels only** (method, route template, status class, outcome —
never raw paths, ids or user input, so series count stays bounded and no
identifier leaks into a metric name).

Wired signals:

| Metric | Type | Labels | Meaning |
|---|---|---|---|
| `http_requests_total` | counter | method, route, status(2xx…5xx) | throughput + failure rate |
| `http_request_duration_ms` | histogram | method, route | latency distribution |
| `http_errors_total` | counter | route | unhandled 500s |
| `intel_briefs_generated_total` | counter | kind, mode | AI brief runs |
| `integration_jobs_total` | counter | kind, status | connector job runs |

### `GET /metrics`

- **Gated by a static ops token.** Set `OFFENSOR_METRICS_TOKEN`; scrape with
  `Authorization: Bearer <token>` (or `x-metrics-token`). **Default-closed:** with
  no token set the endpoint returns `404`, so metrics are never exposed
  anonymously.
- `GET /metrics` → Prometheus text exposition (`text/plain; version=0.0.4`).
- `GET /metrics?format=json` → the raw snapshot.

## 3. Health & readiness

- `GET /health` — **liveness**. Static `200`; the process is up. No dependencies,
  safe for a liveness probe that must not cascade.
- `GET /health/ready` — **readiness**. Runs the real dependency checks
  (`checkDbHealth()` does a `SELECT 1` on the application pool and reports pool
  saturation). Returns `200 {status:"ready"|"degraded"}` or `503
  {status:"unavailable"}` when a **required** dependency is down — so a load
  balancer drains a node that cannot actually serve. No credentials or sensitive
  detail are returned.

Check shape:

```json
{"status":"ready","checkedAt":"…","checks":[
  {"name":"database","status":"up","latencyMs":3,"detail":"2/10 in use","required":true}]}
```

## 4. AI & background-job observability

- **AI pipeline:** each brief generation emits `intel.brief.generated`
  (kind, modelMode, sourceCount, claimCount, simulatedOnly, durationMs) and
  increments `intel_briefs_generated_total`. Provider availability is visible
  via `modelMode` (`deterministic` vs `model_assisted`).
- **Integration jobs:** each ingest emits `integration.ingest.ran`
  (connector, status, counts) and increments `integration_jobs_total`; the
  orchestrator's own append-only `integration_job_events` remain the per-job
  detail record.

## 5. Investigating an incident

1. Find the `x-request-id` the client saw (returned on every response).
2. `grep` the logs for that `requestId` — the access line gives route, status
   and duration; any `error` line gives the redacted cause.
3. For tenant-scoped questions, filter by `orgId`.
4. For rates/latency/failures over time, scrape `/metrics`.
5. For "can it serve?", hit `/health/ready`.

## 6. Configuration

| Variable | Purpose | Default |
|---|---|---|
| `OFFENSOR_LOG_LEVEL` | log floor (`debug`/`info`/`warn`/`error`) | `info` |
| `OFFENSOR_METRICS_TOKEN` | bearer token for `/metrics`; unset ⇒ endpoint disabled | unset (disabled) |

## 7. Honest limitations

- Metrics are **in-process**: they reflect one API instance and reset on restart.
  For a multi-instance deployment, scrape each instance (`/metrics` per pod) and
  aggregate in your metrics backend. No cross-instance aggregation is done here.
- Logs are written to **stdout/stderr**; shipping, retention and indexing are the
  host platform's responsibility (documented in the deployment guide).
- No distributed tracing spans (single-service correlation id only) and no
  alerting engine in-process — alerts are defined against the scraped metrics in
  your monitoring stack. Recommended starter alerts: `http_errors_total` rate > 0
  sustained; `http_request_duration_ms` p95 regression; `/health/ready` failing.
