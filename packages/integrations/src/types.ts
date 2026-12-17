/**
 * Integration framework — shared types.
 *
 * One vocabulary for every external tool Offensor connects to. A CONNECTOR is a
 * catalogue entry (a kind of tool and what it can do); a CONNECTION is a
 * tenant's state for that connector; a JOB is one orchestrated ingest/dispatch
 * run; a FINDING is a normalised, de-duplicated record pulled in from a
 * connector. Nothing here invents data: a connector is operational only once
 * real credentials exist, and until then the gateway refuses to run it.
 */

export type Severity = "critical" | "high" | "medium" | "low" | "info";
export const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];

/** The functional family a connector belongs to (drives marketplace grouping). */
export type ConnectorCategory =
  | "siem"
  | "ticketing"
  | "cloud_security"
  | "vulnerability_scanner"
  | "identity"
  | "messaging"
  | "demo";

export const CONNECTOR_CATEGORIES: ConnectorCategory[] = [
  "siem", "ticketing", "cloud_security", "vulnerability_scanner", "identity", "messaging", "demo",
];

export const CATEGORY_LABELS: Record<ConnectorCategory, string> = {
  siem: "SIEM & log analytics",
  ticketing: "Ticketing & workflow",
  cloud_security: "Cloud security posture",
  vulnerability_scanner: "Vulnerability scanners",
  identity: "Identity & access",
  messaging: "Messaging & alerting",
  demo: "Demonstration",
};

/** What a connector can do. `ingest` pulls findings in; `dispatch` pushes out. */
export type ConnectorDirection = "ingest" | "dispatch";

/** Per-tenant lifecycle state of a connection. */
export type ConnectionStatus =
  | "not_connected"
  | "awaiting_credentials"
  | "connected"
  | "error"
  | "disabled";

/** A job's lifecycle state. `skipped` = the connector was not operational. */
export type JobStatus = "queued" | "running" | "succeeded" | "failed" | "skipped";
export type JobKind = "ingest" | "dispatch";

export type FindingStatus = "open" | "in_progress" | "resolved" | "suppressed";
export type LogLevel = "debug" | "info" | "warn" | "error";

// ---- Catalogue ------------------------------------------------------------

export interface ConnectorDescriptor {
  /** Stable catalogue key, e.g. "splunk". */
  key: string;
  /** Official product name, e.g. "Splunk Enterprise Security". */
  name: string;
  category: ConnectorCategory;
  /** One-line description of what the connector actually does. */
  summary: string;
  /** Directions this connector supports. */
  directions: ConnectorDirection[];
  /** True for every real connector: an operational link needs credentials. */
  requiresCredentials: boolean;
  /** Honest note on coverage / current support shown in the marketplace. */
  coverageNote: string;
}

// ---- Connection view ------------------------------------------------------

export interface ConnectionView {
  connectorKey: string;
  name: string;
  category: ConnectorCategory;
  categoryLabel: string;
  summary: string;
  directions: ConnectorDirection[];
  requiresCredentials: boolean;
  coverageNote: string;
  status: ConnectionStatus;
  /** True once an operator has provisioned credentials out-of-band. */
  credentialsProvisioned: boolean;
  /** True when the connector can actually run (connected + creds, or demo). */
  operational: boolean;
  note?: string;
  lastJobAt?: string;
}

// ---- Normalised finding (canonical shape) --------------------------------

/** A finding as an adapter returns it — before the store assigns id/tenant. */
export interface NormalizedFindingInput {
  /** The connector's own id for the finding, where it has one. */
  externalId?: string;
  title: string;
  severity: Severity;
  category?: string;
  assetRef?: string;
  status?: FindingStatus;
  /** Extra normalised detail (no secrets); kept for traceability. */
  raw?: Record<string, unknown>;
}

export interface IntegrationFinding {
  id: string;
  connectorKey: string;
  externalId?: string;
  fingerprint: string;
  title: string;
  severity: Severity;
  category: string;
  status: FindingStatus;
  assetRef?: string;
  sourceJobId?: string;
  simulated: boolean;
  raw: Record<string, unknown>;
  firstSeenAt: string;
  lastSeenAt: string;
  seenCount: number;
}

// ---- Jobs -----------------------------------------------------------------

export interface JobEvent {
  id: string;
  jobId: string;
  level: LogLevel;
  message: string;
  data: Record<string, unknown>;
  at: string;
}

export interface IntegrationJob {
  id: string;
  connectorKey: string;
  kind: JobKind;
  status: JobStatus;
  simulated: boolean;
  stats: Record<string, number>;
  error?: string;
  startedAt?: string;
  finishedAt?: string;
  createdBy?: string;
  createdAt: string;
}

export interface JobDetail {
  job: IntegrationJob;
  events: JobEvent[];
}

// ---- Overview / marketplace ----------------------------------------------

export interface MarketplaceGroup {
  category: ConnectorCategory;
  label: string;
  connectors: ConnectionView[];
}

export interface IntegrationsOverview {
  groups: MarketplaceGroup[];
  totals: {
    connectors: number;
    connected: number;
    awaitingCredentials: number;
    operational: number;
  };
  findings: {
    total: number;
    bySeverity: Record<string, number>;
    simulatedOnly: boolean;
  };
  recentJobs: IntegrationJob[];
  generatedAt: string;
}
