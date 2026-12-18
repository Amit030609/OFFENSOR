/**
 * Command Centre — shared types for the cross-product aggregation layer.
 *
 * The Command Centre is a READ-ONLY composition over every Offensor product.
 * It calls each product's own read model (for computed values such as the
 * Offensor Score, the Arena grade, the compliance posture) and runs read-only
 * rollup queries for simple counts. It never writes, never invents a number,
 * and never re-implements a product's business logic. A product with no data
 * is reported honestly as `no_data`, not as a zeroed success.
 */

export type ProductKey =
  | "proof" | "engine" | "arena" | "forecast" | "compliance"
  | "trust" | "sovereign" | "elite" | "labs" | "partners" | "darkwatch";

/** A product's health at a glance, derived only from its own real data. */
export type PanelStatus = "ok" | "attention" | "critical" | "no_data";

export interface ProductPanel {
  key: ProductKey;
  label: string;
  /** Deep link into the product's own console surface. */
  to: string;
  status: PanelStatus;
  /** One-line, data-backed headline (e.g. "Offensor Score 740 · B"). */
  headline: string;
  /** A few labelled metrics, each a real value from the product. */
  metrics: { label: string; value: string | number }[];
  /** Present only when the product has genuinely no data yet. */
  emptyHint?: string;
}

export type Severity = "critical" | "high" | "medium" | "low" | "info";
export const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];

/** A finding normalised across products into one shape for a consolidated view. */
export interface ConsolidatedFinding {
  /** Globally-unique within the response: `${product}:${sourceId}`. */
  id: string;
  product: ProductKey;
  sourceId: string;
  title: string;
  severity: Severity;
  /** Product-agnostic lifecycle state. */
  status: "open" | "in_progress" | "resolved" | "accepted" | "informational";
  /** True only where the product has verified/proven the finding. */
  proven: boolean;
  /** Human label for the originating record type (e.g. "Proven evidence"). */
  kind: string;
  assetRef?: string;
  /** Marks demonstration-only records (e.g. DarkWatch simulated intel). */
  simulated: boolean;
  detectedAt: string;
  /** Deep link to the owning record. */
  to: string;
}

export interface ConsolidatedFindingsResult {
  items: ConsolidatedFinding[];
  total: number;
  byProduct: Record<string, number>;
  bySeverity: Record<string, number>;
  /** True when every returned item is simulated/demo data. */
  simulatedOnly: boolean;
  generatedAt: string;
}

export interface FindingsFilter {
  product?: ProductKey;
  severity?: Severity;
  status?: ConsolidatedFinding["status"];
  /** Include demonstration/simulated records. Default true. */
  includeSimulated?: boolean;
  limit?: number;
}

/** A prioritised finding with a transparent, data-backed score. */
export interface PrioritisedFinding extends ConsolidatedFinding {
  priorityScore: number;
  /** The factors that produced the score, so it is explainable, not magic. */
  factors: { severity: number; proven: number; recency: number; product: number };
}

export interface RiskPrioritisation {
  items: PrioritisedFinding[];
  method: string;
  disclaimer: string;
  generatedAt: string;
}

export interface OrgPosture {
  org: { id: string };
  /** Composite headline derived from Arena posture when available, else Proof. */
  overall: {
    basis: "arena_snapshot" | "proof_score" | "insufficient_data";
    score: number | null;
    grade: string | null;
    gradeLabel: string | null;
    direction: "improving" | "declining" | "flat" | "insufficient_data";
  };
  /** Consolidated open-exposure counts across products. */
  exposure: { openFindings: number; bySeverity: Record<string, number>; simulatedOnly: boolean };
  products: ProductPanel[];
  generatedAt: string;
}

/** One hit from cross-product search. */
export interface SearchHit {
  product: ProductKey;
  type: string;
  id: string;
  title: string;
  subtitle?: string;
  severity?: Severity;
  to: string;
}
export interface SearchResult {
  query: string;
  hits: SearchHit[];
  total: number;
  byProduct: Record<string, number>;
}

// ---- M9.2: notifications & remediation (persisted) ------------------------

export type NotificationKind =
  | "new_finding" | "new_case" | "posture_decline"
  | "authorization_expiring" | "remediation_overdue";

/**
 * A notification raised from a REAL cross-product event. `sourceProduct` +
 * `sourceRef` always point at the underlying record; nothing is fabricated.
 */
export interface CommandNotification {
  id: string;
  kind: NotificationKind;
  severity: Severity;
  sourceProduct: ProductKey;
  sourceRef: string;
  title: string;
  body?: string;
  link?: string;
  readAt?: string;
  createdAt: string;
}

export interface NotificationsResult {
  items: CommandNotification[];
  total: number;
  unread: number;
}

export type RemediationStatus = "open" | "in_progress" | "blocked" | "resolved" | "accepted";
export const REMEDIATION_STATUSES: RemediationStatus[] =
  ["open", "in_progress", "blocked", "resolved", "accepted"];

/** A remediation item tracked to closure against a consolidated finding. */
export interface RemediationItem {
  id: string;
  /** The consolidated finding this remediates (only products with record-level severity). */
  sourceProduct: "proof" | "darkwatch" | "exposure";
  sourceRef: string;
  title: string;
  severity: Severity;
  status: RemediationStatus;
  ownerUserId?: string;
  dueAt?: string;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

/** One entry in a remediation item's append-only history. */
export interface RemediationEvent {
  id: string;
  itemId: string;
  kind: string;
  fromStatus?: string;
  toStatus?: string;
  note?: string;
  actorId?: string;
  actorLabel?: string;
  at: string;
}

export interface RemediationBoard {
  items: RemediationItem[];
  total: number;
  byStatus: Record<string, number>;
  overdue: number;
  generatedAt: string;
}
