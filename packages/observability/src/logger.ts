/**
 * Structured JSON logger.
 *
 * One JSON object per line: `{ts, level, msg, ...fields}`. Every field payload is
 * run through `redact()` so secrets and PII never reach a sink — the logger is
 * the enforcement point, not a convention. Child loggers carry bound context
 * (e.g. requestId, orgId) onto every line, which is how a request or job is
 * traced end to end.
 *
 * The sink is injectable so the API can send lines to stdout in production and a
 * test can collect them in memory. No transport, rotation or shipping is assumed
 * here — that is the platform's (stdout → the host's log pipeline).
 */
import { systemClock, type Clock } from "@offensor/platform-core";
import { redact, type RedactOptions } from "./redact.js";

export type LogLevel = "debug" | "info" | "warn" | "error";
const LEVEL_ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

export type LogFields = Record<string, unknown>;

export interface LogRecord {
  ts: string;
  level: LogLevel;
  msg: string;
  [key: string]: unknown;
}

/** Where a finished log record goes. Default writes one JSON line to stdout/stderr. */
export type LogSink = (record: LogRecord) => void;

export interface Logger {
  debug(msg: string, fields?: LogFields): void;
  info(msg: string, fields?: LogFields): void;
  warn(msg: string, fields?: LogFields): void;
  error(msg: string, fields?: LogFields): void;
  /** A logger that adds `bindings` (redacted) to every record it emits. */
  child(bindings: LogFields): Logger;
  readonly level: LogLevel;
}

export interface LoggerOptions {
  level?: LogLevel;
  sink?: LogSink;
  clock?: Clock;
  /** Context merged into every record (redacted). */
  bindings?: LogFields;
  redactOptions?: RedactOptions;
}

export const stdoutSink: LogSink = (record) => {
  const line = JSON.stringify(record) + "\n";
  if (record.level === "error") process.stderr.write(line);
  else process.stdout.write(line);
};

export function createLogger(opts: LoggerOptions = {}): Logger {
  const level = opts.level ?? (process.env.OFFENSOR_LOG_LEVEL as LogLevel) ?? "info";
  const sink = opts.sink ?? stdoutSink;
  const clock = opts.clock ?? systemClock;
  const bindings = opts.bindings ?? {};
  const redactOptions = opts.redactOptions;
  const threshold = LEVEL_ORDER[level] ?? LEVEL_ORDER.info;

  function emit(recordLevel: LogLevel, msg: string, fields?: LogFields): void {
    if (LEVEL_ORDER[recordLevel] < threshold) return;
    const merged = { ...bindings, ...(fields ?? {}) };
    const safe = redact(merged, redactOptions) as Record<string, unknown>;
    const record: LogRecord = {
      ts: clock.nowISO(),
      level: recordLevel,
      msg: typeof msg === "string" ? msg : String(msg),
      ...safe,
    };
    try { sink(record); } catch { /* logging must never throw into the caller */ }
  }

  return {
    level,
    debug: (m, f) => emit("debug", m, f),
    info: (m, f) => emit("info", m, f),
    warn: (m, f) => emit("warn", m, f),
    error: (m, f) => emit("error", m, f),
    child: (childBindings) =>
      createLogger({ level, sink, clock, bindings: { ...bindings, ...childBindings }, ...(redactOptions ? { redactOptions } : {}) }),
  };
}

/** A logger that drops everything — for tests and silent contexts. */
export const nullLogger: Logger = {
  level: "error",
  debug: () => {}, info: () => {}, warn: () => {}, error: () => {},
  child: () => nullLogger,
};
