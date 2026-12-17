/**
 * Connector-adapter SDK.
 *
 * Every external tool is integrated through ONE standard adapter contract, so a
 * new connector is added without touching the gateway, orchestrator or store.
 * The gateway runs an adapter inside an isolated boundary (see gateway.ts): the
 * adapter receives a `ConnectorRuntime` — a connection STATUS and a structured
 * logger — never a raw secret and never a database handle. An adapter that
 * throws, hangs or misbehaves is contained; it cannot corrupt a job or leak.
 *
 * A real connector must refuse to produce data until it is genuinely connected
 * with credentials: the gateway enforces this before the adapter is even called,
 * so adapters never need to fabricate a "no credentials" result.
 */
import type {
  ConnectorDescriptor, ConnectionStatus, LogLevel,
  NormalizedFindingInput, Severity,
} from "../types.js";

/** The connection state handed to an adapter. Carries no secret material. */
export interface RuntimeConnection {
  connectorKey: string;
  status: ConnectionStatus;
  /** True when an operator has provisioned credentials out-of-band. */
  credentialsProvisioned: boolean;
}

/** The sandboxed context an adapter runs with. No DB, no secrets, no tenant id. */
export interface ConnectorRuntime {
  connection: RuntimeConnection;
  /** Structured, captured logging — surfaced on the job, never to stdout. */
  log(level: LogLevel, message: string, data?: Record<string, unknown>): void;
  /** The gateway's clock, so adapters are deterministic under test. */
  now(): string;
}

export interface HealthResult {
  status: "ok" | "degraded" | "not_connected" | "error";
  note: string;
}

export interface IngestInput {
  /** Only pull records changed since this ISO time, when supported. */
  since?: string;
}

export interface IngestResult {
  findings: NormalizedFindingInput[];
  /** True when these are demonstration records (simulated connector only). */
  simulated: boolean;
}

export interface DispatchItem {
  ref: string;
  title: string;
  severity: Severity;
  link?: string;
}

export interface DispatchInput {
  items: DispatchItem[];
}

export interface DispatchResult {
  delivered: number;
  /** An external reference for the dispatched batch, where the tool returns one. */
  reference?: string;
  simulated: boolean;
}

/** The contract every connector adapter implements. */
export interface ConnectorAdapter {
  descriptor(): ConnectorDescriptor;
  health(rt: ConnectorRuntime): Promise<HealthResult>;
  /** Present when the connector supports `ingest`. */
  ingest?(rt: ConnectorRuntime, input: IngestInput): Promise<IngestResult>;
  /** Present when the connector supports `dispatch`. */
  dispatch?(rt: ConnectorRuntime, input: DispatchInput): Promise<DispatchResult>;
}

/** Thrown when a connector is run before it is operational. */
export class ConnectorNotOperationalError extends Error {
  constructor(public readonly connectorKey: string) {
    super(`connector '${connectorKey}' is not operational — provision credentials before running it`);
    this.name = "ConnectorNotOperationalError";
  }
}

/** Thrown when a connector is asked to do something it does not support. */
export class DirectionNotSupportedError extends Error {
  constructor(public readonly connectorKey: string, public readonly direction: string) {
    super(`connector '${connectorKey}' does not support '${direction}'`);
    this.name = "DirectionNotSupportedError";
  }
}
