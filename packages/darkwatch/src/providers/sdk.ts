/**
 * DarkWatch provider-adapter SDK.
 *
 * Every dark/deep-web intelligence provider is integrated through one standard
 * adapter contract, so new providers are added without touching the core
 * product. The platform does NOT crawl criminal marketplaces or forums — it
 * integrates lawful, licensed intelligence providers. Until a provider has real
 * credentials and a commercial agreement, its adapter reports `not_connected`
 * and `search()` refuses: we never fabricate intelligence.
 */
import type {
  IntelCategory, RecordType, Severity, Confidence, Verification, DataClassification, Indicator,
} from "../types.js";

/** Where a provider's data comes from — surfaced to the customer honestly. */
export type DataProvenance =
  | "licensed_provider_api"
  | "breach_notification_service"
  | "subscription_research"
  | "public_osint"
  | "customer_private_feed"
  | "simulated_demo";

export interface ProviderDescriptor {
  /** Stable catalogue key, e.g. "spycloud". */
  key: string;
  /** Official product name, e.g. "SpyCloud". */
  name: string;
  /** One-line description of the provider's real coverage. */
  summary: string;
  /** Intelligence categories this provider can actually serve. */
  categories: IntelCategory[];
  provenance: DataProvenance;
  /** True for every real provider: a connection needs licensed credentials. */
  requiresCredentials: boolean;
  /** Honest note on coverage/limitations shown in the provider catalogue. */
  coverageNote: string;
}

/**
 * A normalised record as returned by an adapter — the canonical shape minus the
 * tenant/id fields the store assigns. Adapters must set provenance fields
 * truthfully; they must never return a cleartext secret in `indicators`.
 */
export interface NormalizedIntel {
  category: IntelCategory;
  recordType: RecordType;
  title: string;
  summary?: string;
  sourceRef: string;
  severity: Severity;
  confidence: Confidence;
  verification: Verification;
  assetRef?: string;
  dataClassification: DataClassification;
  indicators: Indicator[];
  metadata?: Record<string, unknown>;
  firstSeenAt?: string;
  lastSeenAt?: string;
}

export interface ProviderQuery {
  monitorKind: string;
  value: string;
  categories: IntelCategory[];
  /** Only collect records newer than this ISO time, when the provider supports it. */
  since?: string;
}

/** The per-tenant connection state passed to an adapter (never holds raw secrets). */
export interface ProviderConnection {
  providerKey: string;
  status: "not_connected" | "awaiting_credentials" | "connected" | "error" | "disabled";
}

export interface HealthResult {
  status: "ok" | "degraded" | "not_connected" | "error";
  note: string;
}

export interface SearchResult {
  records: NormalizedIntel[];
  /** True for demo/simulated output so the store can flag it and the UI label it. */
  simulated: boolean;
}

/** The contract every provider adapter implements. */
export interface DarkWebIntelProvider {
  descriptor(): ProviderDescriptor;
  health(conn: ProviderConnection): Promise<HealthResult>;
  search(conn: ProviderConnection, query: ProviderQuery): Promise<SearchResult>;
}

/** Thrown when a real provider is queried before it has been connected. */
export class ProviderNotConnectedError extends Error {
  constructor(public readonly providerKey: string) {
    super(`provider '${providerKey}' is not connected — connect licensed credentials before collection`);
    this.name = "ProviderNotConnectedError";
  }
}
