# GOV-10 — Logging, Monitoring & Audit Policy

> See [README.md](./README.md) for the status legend and no-certification note.

## Purpose

Produce the operational and security telemetry needed to detect, investigate and
prove what happened, without leaking sensitive data.

## Policy & Controls

| Control | Status | Evidence |
|---|---|---|
| Structured application logging | Implemented | `packages/observability/src/logger.ts`; per-request child loggers (`ctx.log`) in `services/api` |
| Sensitive values redacted from logs | Implemented | `packages/observability/src/redact.ts` |
| Operational metrics, scrape-ready | Implemented | `packages/observability/src/metrics.ts`; `GET /metrics` (Prometheus/JSON) gated by `OFFENSOR_METRICS_TOKEN`, 404 when unset |
| Health & readiness signals | Implemented | `GET /health`, `GET /health/ready` (exercises the DB, 503 when down); `packages/observability/src/health.ts` |
| **Immutable** security audit trail | Implemented | `audit_log` append-only via `deny_mutation` trigger; `packages/audit` + `audit-db.test.ts` |
| Audit records attribute actor, action, resource, outcome | Implemented | `appendAudit`/`queryAudit` schema (`packages/audit`) |
| Tenant-scoped audit querying | Implemented | `queryAudit` under RLS |
| HTTP security response headers (nosniff, frame-deny, referrer-policy, request-id) | Implemented | `services/api/src/http/server.ts` sets them on every response; `services/api/test/security-hardening.test.ts` |

## Responsibilities

Engineering maintains logging/metrics/audit; operators wire `/metrics` to a
scraper and ship logs to a retention-compliant sink.

## Gaps & not-yet-done

- Centralised log aggregation/alerting is an operator deployment choice.
- HSTS/CSP are set at the TLS-terminating edge in production, not by the app.
