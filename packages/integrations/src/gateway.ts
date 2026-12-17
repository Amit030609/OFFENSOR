/**
 * The integration gateway — the isolated execution boundary.
 *
 * Adapters are third-party-shaped code: they may throw, hang or log noisily.
 * The gateway contains them. It builds a sandboxed `ConnectorRuntime` (a
 * connection STATUS and a captured logger — never a secret, never a DB handle),
 * enforces the operational gate BEFORE any adapter method runs, applies a hard
 * timeout, and turns a thrown error or a hang into a structured outcome instead
 * of a crash. The orchestrator persists; the gateway isolates.
 */
import type { ConnectionStatus, LogLevel } from "./types.js";
import {
  type ConnectorAdapter, type ConnectorRuntime, type RuntimeConnection,
  type HealthResult, type IngestInput, type IngestResult,
  type DispatchInput, type DispatchResult,
  ConnectorNotOperationalError, DirectionNotSupportedError,
} from "./connectors/sdk.js";
import { SIMULATED_CONNECTOR_KEY } from "./connectors/registry.js";

export interface GatewayLogLine {
  level: LogLevel;
  message: string;
  data: Record<string, unknown>;
  at: string;
}

export interface GatewayOutcome<T> {
  ok: boolean;
  result?: T;
  error?: string;
  logs: GatewayLogLine[];
  /** Milliseconds the adapter method ran for. */
  durationMs: number;
}

export interface RunOptions {
  /** Hard timeout; the adapter is abandoned and the run fails past this. */
  timeoutMs?: number;
  /** Injectable clock for deterministic tests. */
  now?: () => string;
}

const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * Whether a connector may actually run. It must first be `connected` for this
 * tenant. The simulated connector is then operational (demonstration data); a
 * real connector is operational only once credentials have also been
 * provisioned out-of-band. Everything else — not connected, awaiting
 * credentials, disabled, errored — is non-operational and the gateway refuses
 * to invoke it: the honest production boundary.
 */
export function isOperational(
  connectorKey: string,
  status: ConnectionStatus,
  credentialsProvisioned: boolean,
): boolean {
  if (status !== "connected") return false;
  if (connectorKey === SIMULATED_CONNECTOR_KEY) return true;
  return credentialsProvisioned;
}

function makeRuntime(
  connection: RuntimeConnection,
  logs: GatewayLogLine[],
  nowFn: () => string,
): ConnectorRuntime {
  return {
    connection,
    log(level: LogLevel, message: string, data?: Record<string, unknown>) {
      logs.push({ level, message, data: data ?? {}, at: nowFn() });
    },
    now: nowFn,
  };
}

async function withTimeout<T>(p: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`adapter timed out after ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function run<T>(
  connection: RuntimeConnection,
  opts: RunOptions,
  requireOperational: boolean,
  fn: (rt: ConnectorRuntime) => Promise<T>,
): Promise<GatewayOutcome<T>> {
  const nowFn = opts.now ?? (() => new Date().toISOString());
  const logs: GatewayLogLine[] = [];
  const rt = makeRuntime(connection, logs, nowFn);
  const started = Date.now();

  if (requireOperational && !isOperational(connection.connectorKey, connection.status, connection.credentialsProvisioned)) {
    const err = new ConnectorNotOperationalError(connection.connectorKey);
    rt.log("warn", err.message);
    return { ok: false, error: err.message, logs, durationMs: Date.now() - started };
  }

  try {
    const result = await withTimeout(fn(rt), opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    return { ok: true, result, logs, durationMs: Date.now() - started };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    rt.log("error", "adapter threw", { error: message });
    return { ok: false, error: message, logs, durationMs: Date.now() - started };
  }
}

export function runHealth(
  adapter: ConnectorAdapter,
  connection: RuntimeConnection,
  opts: RunOptions = {},
): Promise<GatewayOutcome<HealthResult>> {
  // Health is always permitted — reporting "not connected" is the point.
  return run(connection, opts, false, (rt) => adapter.health(rt));
}

export function runIngest(
  adapter: ConnectorAdapter,
  connection: RuntimeConnection,
  input: IngestInput,
  opts: RunOptions = {},
): Promise<GatewayOutcome<IngestResult>> {
  if (!adapter.ingest) {
    const err = new DirectionNotSupportedError(connection.connectorKey, "ingest");
    return Promise.resolve({ ok: false, error: err.message, logs: [], durationMs: 0 });
  }
  const ingest = adapter.ingest.bind(adapter);
  return run(connection, opts, true, (rt) => ingest(rt, input));
}

export function runDispatch(
  adapter: ConnectorAdapter,
  connection: RuntimeConnection,
  input: DispatchInput,
  opts: RunOptions = {},
): Promise<GatewayOutcome<DispatchResult>> {
  if (!adapter.dispatch) {
    const err = new DirectionNotSupportedError(connection.connectorKey, "dispatch");
    return Promise.resolve({ ok: false, error: err.message, logs: [], durationMs: 0 });
  }
  const dispatch = adapter.dispatch.bind(adapter);
  return run(connection, opts, true, (rt) => dispatch(rt, input));
}
