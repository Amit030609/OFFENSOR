/**
 * @offensor/observability — production observability primitives.
 *
 * Structured redacting logger, in-process metrics registry, and dependency
 * health aggregation. Dependency-free (Node built-ins + platform-core only) and
 * safe by construction: every log payload is redacted, and metric labels are
 * low-cardinality so no identifier leaks into a series name.
 */
export { redact, maskString, isSensitiveKey, REDACTED, type RedactOptions } from "./redact.js";
export {
  createLogger, nullLogger, stdoutSink,
  type Logger, type LogLevel, type LogFields, type LogRecord, type LogSink, type LoggerOptions,
} from "./logger.js";
export {
  MetricsRegistry, metrics, statusClass, DEFAULT_BUCKETS_MS,
  type Labels, type MetricsSnapshot, type CounterSnapshot, type HistogramSnapshot,
} from "./metrics.js";
export {
  runHealthChecks,
  type HealthCheck, type HealthReport, type CheckResult, type HealthStatus,
} from "./health.js";
