/**
 * Typed client for the Offensor API. Every call goes through the gateway
 * (/api/* → API server), which enforces auth, RBAC/ABAC, tenant isolation and
 * audit. The browser never sees private keys — only signed records, public
 * keys and projections the server computed.
 */

export type Severity = "critical" | "high" | "medium" | "low" | "info";
export type FindingStatus = "open" | "fixed" | "accepted";
export type Role = "owner" | "admin" | "operator" | "analyst" | "viewer";

export interface Session {
  token: string;
  userId: string;
  orgId: string;
  role: Role;
}
export interface OrgOption { orgId: string; name?: string; role?: string }

// ---- Proof ----------------------------------------------------------------
export interface ScoreComponents {
  modelVersion: string;
  score: number;
  findings: number;
  openProven: number;
  verifiedFixed: number;
  evidenceCoverage: number;
  bySeverity: Record<Severity, number>;
}
export interface EvidenceSummary {
  id: string; findingId: string; version: number; isCurrent: boolean;
  source: string; assetId: string | null; severity: Severity; status: FindingStatus;
  proven: boolean; classification: string; finding: string; merkleRoot: string | null;
  keyId: string; issued: string | null; createdAt: string; freshness: string;
}
export interface VerifyResult {
  id: string; findingId: string; keyId: string;
  crypto: { valid: boolean; checks: Record<string, boolean>; failures: string[] };
  keyStatus: string; trusted: boolean; reasons: string[]; verifiedAt: string;
}
export interface EvidenceDetail extends EvidenceSummary {
  supersedesId: string | null;
  record: {
    schema: string; id: string; asset: string; finding: string; severity: Severity;
    status: FindingStatus; proven: boolean; evidence: { kind: string; sha256: string }[];
    merkle_root?: string; controls?: { framework: string; ref: string }[];
    steps?: { n: number; action: string }[]; issued?: string;
    signature: { alg: string; key_id: string; sig: string };
  };
}
export interface ProofOverview {
  score: ScoreComponents;
  freshness: { fresh: number; aging: number; stale: number; total: number; freshFraction: number };
  totals: { evidence: number; byStatus: Record<string, number> };
  signingKey: { id: string; status: string; createdAt: string } | null;
}

// ---- Engine ---------------------------------------------------------------
export type Domain = "web_api" | "identity_cloud" | "ai_agents" | "quantum_exposure" | "human_layer" | "ot_ics";
export interface Scope {
  id: string; name: string; description?: string;
  status: "draft" | "active" | "revoked" | "expired";
  domains: Domain[]; targets: { identifier: string; assetId?: string }[];
  allowAiTesting: boolean; windowStart?: string; windowEnd?: string;
  authorizedBy?: string; approvedAt?: string; createdAt: string;
}
export interface Run {
  id: string; scopeId: string; name: string; domain: Domain;
  target: { identifier: string; assetId?: string; metadata?: Record<string, unknown> };
  status: "draft" | "authorized" | "running" | "completed" | "failed" | "stopped";
  phase?: string; stopRequested: boolean;
  summary: { steps?: number; findings?: number; gated?: number; bySeverity?: Record<string, number>; note?: string };
  createdAt: string;
}
export interface RunStep { id: string; phase: string; moduleId: string; status: string; findings: number; detail: Record<string, unknown>; at: string }
export interface RunFinding { id: string; evidenceId: string; findingId: string; severity: string; at: string }

// ---- Arena ----------------------------------------------------------------
export interface Campaign {
  id: string; name: string; description?: string; status: "active" | "closed";
  objective: { domains?: string[] }; startedAt: string; closedAt?: string; createdAt: string;
}
export interface Snapshot {
  id: string; campaignId?: string; score: number; grade: string; gradeLabel: string;
  findings: number; openProven: number; verifiedFixed: number; evidenceCoverage: number;
  bySeverity: Record<string, number>; capturedAt: string;
}
export interface Trend { direction: "improving" | "declining" | "flat" | "insufficient_data"; delta: number; current?: number; previous?: number; samples: number }
export interface Benchmark {
  status: "ok" | "insufficient_peers"; score: number | null; cohortSize: number;
  percentile?: number; cohort?: { min: number; median: number; max: number };
  source: string; generatedAt: string;
}

// ---- Forecast -------------------------------------------------------------
export interface Projection { kind: "projection"; scenario: string; assumption: string; projectedScore: number; horizonDays: number; confidence: string; disclaimer: string }
export interface Forecast {
  id: string; horizonDays: number; method: string; tier: string; tierLabel: string;
  confidence: string; basis: { samples: number; latestScore: number; evidenceCoverage: number; from?: string; to?: string };
  projections: Projection[];
  exposure: { openProven: number; bySeverity: Record<string, number>; exposureIndex: number; horizonDays: number; statement: string; disclaimer: string };
  assumptions: string[]; generatedAt: string; disclaimer: string;
}

// ---- Compliance -----------------------------------------------------------
export type ControlState = "satisfied" | "attention" | "gap";
export interface ControlStatus {
  ref: string; title: string; state: ControlState; findingCount: number;
  hasOpenProven: boolean; bySeverity: Record<Severity, number>; ownerUserId?: string;
}
export interface FrameworkStatus {
  frameworkId: string; name: string; authority: string; version: string;
  adopted: boolean; adoptionStatus?: "active" | "archived";
  totalControls: number; satisfied: number; attention: number; gaps: number;
  coverageRatio: number; controls: ControlStatus[];
}
export interface ComplianceStatus {
  frameworks: FrameworkStatus[];
  totals: { adoptedFrameworks: number; totalControls: number; satisfied: number; attention: number; gaps: number };
  generatedAt: string;
}
export interface FrameworkAdoption {
  id: string; frameworkId: string; status: "active" | "archived"; adoptedBy?: string; createdAt: string; updatedAt: string;
}
export interface ControlAssignment {
  id: string; frameworkId: string; controlRef: string; ownerUserId?: string; note?: string; createdAt: string; updatedAt: string;
}
export interface ComplianceAssessment {
  id: string; frameworkId: string; totalControls: number; coveredControls: number;
  gapControls: number; attentionControls: number; coverageRatio: number;
  controls: ControlStatus[]; summary: { name: string; authority: string; version: string };
  createdBy?: string; createdAt: string;
}

// ---- Trust ----------------------------------------------------------------
export interface TrustProfile {
  orgId: string; legalName?: string; statement?: string; contactEmail?: string;
  published: boolean; updatedBy?: string; updatedAt: string;
}
export interface AuthorizationView {
  id: string; name: string; status: "draft" | "active" | "revoked" | "expired";
  domains: string[]; targets: number; allowAiTesting: boolean;
  windowStart?: string; windowEnd?: string; authorizedBy?: string; approvedAt?: string; createdAt: string;
}
export interface AuthorizationsSummary {
  authorizations: AuthorizationView[];
  totals: { active: number; draft: number; revoked: number; expired: number };
}
export interface RiskAcceptance {
  id: string; findingId: string; evidenceId?: string; title: string; reason: string;
  status: "active" | "withdrawn" | "expired"; acceptedBy?: string; expiresAt?: string; createdAt: string; updatedAt: string;
}
export interface AssuranceDocument {
  id: string; title: string; kind: string;
  content: {
    score: number; modelVersion: string;
    evidence: { total: number; openProven: number; verifiedFixed: number; coverage: number };
    frameworks: { id: string; name: string; totalControls: number; coveredControls: number }[];
    authorizations: { active: number; total: number }; disclaimer: string;
  };
  createdBy?: string; createdAt: string;
}

// ---- Elite ----------------------------------------------------------------
export type EngagementType = "penetration_test" | "red_team" | "advisory" | "incident_response" | "tabletop";
export type EngagementStatus = "proposed" | "scoping" | "active" | "delivered" | "closed";
export interface Engagement {
  id: string; name: string; clientReference?: string; type: EngagementType; status: EngagementStatus;
  leadUserId?: string; summary?: string; scopeIds: string[]; startedAt?: string; deliveredAt?: string;
  createdBy?: string; createdAt: string; updatedAt: string;
}
export type MilestoneStatus = "pending" | "in_progress" | "done";
export interface Milestone { id: string; engagementId: string; title: string; status: MilestoneStatus; position: number; dueAt?: string; createdAt: string; updatedAt: string }
export type DeliverableKind = "report" | "briefing" | "attestation" | "roe";
export type DeliverableStatus = "draft" | "in_review" | "delivered";
export interface Deliverable { id: string; engagementId: string; title: string; kind: DeliverableKind; status: DeliverableStatus; summary?: string; evidenceIds: string[]; deliveredAt?: string; createdBy?: string; createdAt: string; updatedAt: string }
export interface EngagementOverview {
  engagement: Engagement;
  runs: { total: number; completed: number; findings: number; gated: number; bySeverity: Record<string, number>; items: { id: string; name: string; status: string; domain: string; findings: number }[] };
  milestones: { total: number; done: number; items: Milestone[] };
  deliverables: { total: number; delivered: number; items: Deliverable[] };
}

// ---- Labs -----------------------------------------------------------------
export type AdvisoryCategory = "threat_intel" | "detection" | "playbook" | "research";
export type AdvisoryStatus = "draft" | "published" | "archived";
export interface AdvisoryReference { title: string; url?: string }
export interface Advisory {
  id: string;
  title: string;
  category: AdvisoryCategory;
  severity: Severity;
  domains: string[];
  summary?: string;
  body?: string;
  references: AdvisoryReference[];
  evidenceIds: string[];
  tags: string[];
  status: AdvisoryStatus;
  publishedAt?: string;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}
export interface LibraryStats {
  total: number;
  byStatus: Record<AdvisoryStatus, number>;
  byCategory: Record<AdvisoryCategory, number>;
}

// ---- Sovereign ------------------------------------------------------------
export type DeploymentModel = "shared_cloud" | "dedicated_cloud" | "self_hosted" | "air_gapped";
export type EncryptionPosture = "provider_managed" | "customer_managed_key" | "hold_your_own_key";
export type DataClassification = "public" | "internal" | "confidential" | "restricted";
export type SubprocessorStatus = "active" | "pending" | "removed";
export interface ResidencyProfile {
  orgId: string;
  residencyRegion?: string;
  deploymentModel: DeploymentModel;
  encryptionPosture: EncryptionPosture;
  dataClassification: DataClassification;
  attested: boolean;
  notes?: string;
  updatedBy?: string;
  updatedAt: string;
}
export interface ProcessingRecord {
  id: string;
  dataCategory: string;
  purpose?: string;
  residencyRegion?: string;
  legalBasis?: string;
  retentionDays?: number;
  containsPii: boolean;
  createdAt: string;
  updatedAt: string;
}
export interface Subprocessor {
  id: string;
  name: string;
  purpose?: string;
  region?: string;
  status: SubprocessorStatus;
  createdAt: string;
  updatedAt: string;
}
export type CheckState = "ok" | "attention" | "gap";
export interface PostureCheck { key: string; label: string; state: CheckState; detail: string }
export interface SovereigntyPosture {
  configured: boolean;
  attested: boolean;
  residencyRegion: string | null;
  deploymentModel: string | null;
  checks: PostureCheck[];
  readyChecks: number;
  totalChecks: number;
  enforcement: string;
  counts: { processingRecords: number; piiRecords: number; subprocessors: number; outOfRegionSubprocessors: number };
}
export interface DeploymentConfig {
  apiVersion: string;
  kind: string;
  generatedAt: string;
  status: string;
  org: { id: string };
  residency: { region: string | null; deploymentModel: string; encryptionPosture: string; dataClassification: string; attested: boolean };
  dataPlane: { categories: { category: string; region: string | null; containsPii: boolean; retentionDays: number | null }[]; piiCategories: number };
  subprocessors: { name: string; region: string | null; purpose: string | null; status: string }[];
  posture: { readyChecks: number; totalChecks: number; outOfRegionSubprocessors: number };
  notes: string[];
}

// ---- Partners -------------------------------------------------------------
export type LinkStatus = "pending" | "active" | "revoked" | "rejected";
export type PortfolioScope = "identity" | "products" | "status" | "deployment" | "posture" | "commercial";
export type DelegationAction = "read" | "export" | "write" | "manage";
export type DelegationStatus = "active" | "revoked";
export const ALL_PORTFOLIO_SCOPES: PortfolioScope[] = ["identity", "products", "status", "deployment", "posture", "commercial"];
export interface PartnerLink {
  id: string;
  partnerOrgId: string;
  customerOrgId: string;
  status: LinkStatus;
  portfolioScopes: PortfolioScope[];
  requestedBy?: string;
  decidedBy?: string;
  decidedAt?: string;
  createdAt: string;
  updatedAt: string;
}
export interface Delegation {
  id: string;
  customerOrgId: string;
  partnerOrgId: string;
  partnerUserId?: string;
  product: string;
  resourceId?: string;
  actions: DelegationAction[];
  status: DelegationStatus;
  grantedBy: string;
  grantedAt: string;
  expiresAt?: string;
  revokedAt?: string;
  createdAt: string;
  updatedAt: string;
}
export interface PortfolioEntry {
  customerOrgId: string;
  linkId: string;
  portfolioScopes: PortfolioScope[];
  identity?: { name: string; slug: string };
  accountStatus?: string;
  products?: string[];
  deployment?: { model: string; region: string | null; separatelyGoverned: boolean };
  posture?: { currentFindings: number; bySeverity: Record<string, number> };
  commercial?: { available: false; note: string };
}
export interface PartnerEvidenceView {
  id: string; findingId: string; severity: string; status: string; proven: boolean;
  source: string; classification: string; finding: string; issued: string | null; createdAt: string;
}
export interface DelegatedEvidenceResult {
  customerOrgId: string; delegationId: string; items: PartnerEvidenceView[]; total: number;
}
export interface PortfolioBenchmark {
  cohortSize: number; sufficient: boolean; minCohort: number;
  totalCurrentFindings?: number; averageFindingsPerCustomer?: number;
  bySeverity?: Record<string, number>; note: string;
}
export interface AccessHistoryEntry {
  id: string; actorLabel: string; action: string; resourceType: string | null;
  resourceId: string | null; outcome: string; metadata: Record<string, unknown>; at: string;
}

// ---- DarkWatch ------------------------------------------------------------
export type IntelCategory =
  | "dark_web_exposure" | "deep_web_intel" | "credential_exposure" | "ransomware_leak"
  | "brand_protection" | "threat_actor" | "supply_chain" | "ioc";
export const INTEL_CATEGORIES: IntelCategory[] = [
  "dark_web_exposure", "deep_web_intel", "credential_exposure", "ransomware_leak",
  "brand_protection", "threat_actor", "supply_chain", "ioc",
];
export type MonitorKind =
  | "organisation_name" | "domain" | "brand" | "email_domain"
  | "executive" | "employee" | "supplier" | "ip_range" | "keyword";
export const MONITOR_KINDS: MonitorKind[] = [
  "organisation_name", "domain", "brand", "email_domain",
  "executive", "employee", "supplier", "ip_range", "keyword",
];
export const PERSONAL_MONITOR_KINDS: MonitorKind[] = ["executive", "employee"];
export type MonitorStatus = "active" | "paused";
export type ProviderStatus = "not_connected" | "awaiting_credentials" | "connected" | "error" | "disabled";
export type Confidence = "high" | "medium" | "low" | "unverified";
export type Verification = "unverified" | "provider_reported" | "corroborated" | "confirmed";
export type DataClassification2 = "public" | "restricted" | "sensitive";
export type RecordType =
  | "exposure_alert" | "provider_claim" | "ioc" | "corroborated_incident" | "analyst_conclusion" | "ai_inference";
export type DwCaseStatus = "open" | "investigating" | "contained" | "resolved" | "false_positive";

export interface DwMonitor {
  id: string; kind: MonitorKind; value: string; label?: string;
  categories: IntelCategory[]; status: MonitorStatus; consentAck: boolean;
  createdBy?: string; createdAt: string; updatedAt: string;
}
export interface DwProvider {
  providerKey: string; name: string; summary: string; categories: IntelCategory[];
  provenance: string; requiresCredentials: boolean; coverageNote: string;
  status: ProviderStatus; lastCollectionAt?: string; note?: string;
  health?: { status: string; note: string };
}
export interface DwIndicator { type: string; value: string; note?: string }
export interface DwIntel {
  id: string; monitorId?: string; category: IntelCategory; recordType: RecordType;
  title: string; summary?: string; providerKey: string; sourceRef?: string;
  severity: Severity; confidence: Confidence; verification: Verification;
  assetRef?: string; dataClassification: DataClassification2;
  indicators: DwIndicator[]; metadata: Record<string, unknown>; simulated: boolean;
  firstSeenAt?: string; lastSeenAt?: string; detectedAt: string; createdAt: string;
}
export interface DwIntelPage { items: DwIntel[]; total: number; limit: number; offset: number }
export interface DwCase {
  id: string; title: string; status: DwCaseStatus; severity: Severity;
  ownerUserId?: string; summary?: string; intelIds: string[];
  createdBy?: string; createdAt: string; updatedAt: string;
}
export interface DwCaseEvent {
  id: string; caseId: string; kind: string; action?: string;
  detail: Record<string, unknown>; actorId?: string; actorLabel?: string; at: string;
}
export interface DwCaseDetail { case: DwCase; events: DwCaseEvent[] }
export interface DwCollectionSummary {
  monitorsQueried: number; providersQueried: string[];
  providersSkipped: { providerKey: string; reason: string }[];
  collected: number; simulated: boolean;
}
export interface DarkwatchOverview {
  monitors: { total: number; active: number };
  providers: { connected: number; awaitingCredentials: number; total: number };
  intel: {
    total: number; newLast7d: number; simulated: number;
    byCategory: Record<string, number>; bySeverity: Record<string, number>; byVerification: Record<string, number>;
  };
  cases: { open: number; total: number };
  topExposures: {
    id: string; title: string; category: IntelCategory; severity: Severity;
    confidence: string; verification: string; simulated: boolean; detectedAt: string;
  }[];
  recommendedActions: string[];
  simulatedOnly: boolean;
  generatedAt: string;
}
export interface DwIntelFilter {
  category?: IntelCategory; severity?: Severity; verification?: Verification; monitorId?: string; limit?: number; offset?: number;
}

// ---- Integrations (M8.3) --------------------------------------------------
export type ConnectorCategory =
  | "siem" | "ticketing" | "cloud_security" | "vulnerability_scanner" | "identity" | "messaging" | "demo";
export type ConnectorDirection = "ingest" | "dispatch";
export type ConnectionStatus = "not_connected" | "awaiting_credentials" | "connected" | "error" | "disabled";
export type JobStatus = "queued" | "running" | "succeeded" | "failed" | "skipped";
export type JobKind = "ingest" | "dispatch";
export type IntegrationFindingStatus = "open" | "in_progress" | "resolved" | "suppressed";
export interface ConnectionView {
  connectorKey: string; name: string; category: ConnectorCategory; categoryLabel: string;
  summary: string; directions: ConnectorDirection[]; requiresCredentials: boolean; coverageNote: string;
  status: ConnectionStatus; credentialsProvisioned: boolean; operational: boolean;
  note?: string; lastJobAt?: string;
}
export interface IntegrationJob {
  id: string; connectorKey: string; kind: JobKind; status: JobStatus; simulated: boolean;
  stats: Record<string, number>; error?: string; startedAt?: string; finishedAt?: string;
  createdBy?: string; createdAt: string;
}
export interface IntegrationJobEvent {
  id: string; jobId: string; level: "debug" | "info" | "warn" | "error";
  message: string; data: Record<string, unknown>; at: string;
}
export interface IntegrationFinding {
  id: string; connectorKey: string; externalId?: string; fingerprint: string;
  title: string; severity: Severity; category: string; status: IntegrationFindingStatus;
  assetRef?: string; sourceJobId?: string; simulated: boolean; raw: Record<string, unknown>;
  firstSeenAt: string; lastSeenAt: string; seenCount: number;
}
export interface IntegrationFindingsPage {
  items: IntegrationFinding[]; total: number; bySeverity: Record<string, number>; simulatedOnly: boolean;
}
export interface MarketplaceGroup { category: ConnectorCategory; label: string; connectors: ConnectionView[] }
export interface IntegrationsOverview {
  groups: MarketplaceGroup[];
  totals: { connectors: number; connected: number; awaitingCredentials: number; operational: number };
  findings: { total: number; bySeverity: Record<string, number>; simulatedOnly: boolean };
  recentJobs: IntegrationJob[];
  generatedAt: string;
}

// ---- AI threat-intelligence (M8.4) ----------------------------------------
export type ClaimType = "source_fact" | "correlated_indicator" | "inference" | "hypothesis";
export type ModelMode = "deterministic" | "model_assisted";
export type ModelProviderStatus = "not_configured" | "awaiting_credentials" | "configured" | "error" | "disabled";
export interface SourceRef { product: "darkwatch" | "integrations"; recordId: string; label: string; simulated: boolean }
export interface AttckMapping { techniqueId: string; name: string; tactic: string; rationale: string; confidence: Confidence }
export interface Claim {
  id: string; type: ClaimType; statement: string; confidence: Confidence;
  citations: SourceRef[]; attck: AttckMapping[];
}
export interface Correlation { key: string; kind: string; sources: SourceRef[]; severity: Severity; summary: string }
export interface AttckCoverageEntry { techniqueId: string; name: string; tactic: string; claimCount: number; confidence: Confidence }
export interface Brief {
  id: string; kind: "exposure_brief" | "correlation_brief"; title: string; modelMode: ModelMode;
  narrative: string; claims: Claim[]; correlations: Correlation[]; attckCoverage: AttckCoverageEntry[];
  sourceCount: number; simulatedOnly: boolean; disclaimer: string; modelProviderNote: string; generatedAt: string;
}
export interface BriefSummary {
  id: string; kind: Brief["kind"]; title: string; modelMode: ModelMode;
  sourceCount: number; simulatedOnly: boolean; generatedBy?: string; createdAt: string;
}
export interface ModelProviderView {
  providerKey: string; name: string; summary: string; requiresCredentials: boolean; note: string;
  status: ModelProviderStatus; credentialsProvisioned: boolean; available: boolean;
}
export interface IntelOverview {
  engine: "deterministic"; modelProviders: ModelProviderView[]; modelAssistAvailable: boolean;
  recentBriefs: BriefSummary[]; briefCount: number; note: string;
}

// ---- Command Centre (M9) --------------------------------------------------
export type CommandProductKey =
  | "proof" | "engine" | "arena" | "forecast" | "compliance"
  | "trust" | "sovereign" | "elite" | "labs" | "partners" | "darkwatch";
export type PanelStatus = "ok" | "attention" | "critical" | "no_data";
export interface ProductPanel {
  key: CommandProductKey; label: string; to: string; status: PanelStatus;
  headline: string; metrics: { label: string; value: string | number }[]; emptyHint?: string;
}
export interface OrgPosture {
  org: { id: string };
  overall: {
    basis: "arena_snapshot" | "proof_score" | "insufficient_data";
    score: number | null; grade: string | null; gradeLabel: string | null;
    direction: "improving" | "declining" | "flat" | "insufficient_data";
  };
  exposure: { openFindings: number; bySeverity: Record<string, number>; simulatedOnly: boolean };
  products: ProductPanel[];
  generatedAt: string;
}
export interface ConsolidatedFinding {
  id: string; product: CommandProductKey; sourceId: string; title: string; severity: Severity;
  status: "open" | "in_progress" | "resolved" | "accepted" | "informational";
  proven: boolean; kind: string; assetRef?: string; simulated: boolean; detectedAt: string; to: string;
}
export interface ConsolidatedFindingsResult {
  items: ConsolidatedFinding[]; total: number; byProduct: Record<string, number>;
  bySeverity: Record<string, number>; simulatedOnly: boolean; generatedAt: string;
}
export interface CommandFindingsFilter {
  product?: CommandProductKey; severity?: Severity;
  status?: ConsolidatedFinding["status"]; includeSimulated?: boolean; limit?: number;
}
export interface PrioritisedFinding extends ConsolidatedFinding {
  priorityScore: number;
  factors: { severity: number; proven: number; recency: number; product: number };
}
export interface RiskPrioritisation { items: PrioritisedFinding[]; method: string; disclaimer: string; generatedAt: string }
export interface SearchHit { product: CommandProductKey; type: string; id: string; title: string; subtitle?: string; severity?: Severity; to: string }
export interface SearchResult { query: string; hits: SearchHit[]; total: number; byProduct: Record<string, number> }
export type NotificationKind = "new_finding" | "new_case" | "posture_decline" | "authorization_expiring" | "remediation_overdue";
export interface CommandNotification {
  id: string; kind: NotificationKind; severity: Severity; sourceProduct: CommandProductKey;
  sourceRef: string; title: string; body?: string; link?: string; readAt?: string; createdAt: string;
}
export interface NotificationsResult { items: CommandNotification[]; total: number; unread: number }
export type RemediationStatus = "open" | "in_progress" | "blocked" | "resolved" | "accepted";
export interface RemediationItem {
  id: string; sourceProduct: "proof" | "darkwatch"; sourceRef: string; title: string;
  severity: Severity; status: RemediationStatus; ownerUserId?: string; dueAt?: string;
  createdBy?: string; createdAt: string; updatedAt: string;
}
export interface RemediationEvent {
  id: string; itemId: string; kind: string; fromStatus?: string; toStatus?: string;
  note?: string; actorId?: string; actorLabel?: string; at: string;
}
export interface RemediationBoard {
  items: RemediationItem[]; total: number; byStatus: Record<string, number>; overdue: number; generatedAt: string;
}

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

const TOKEN_KEY = "offensor.console.session";
export function loadSession(): Session | null {
  try { const raw = localStorage.getItem(TOKEN_KEY); return raw ? (JSON.parse(raw) as Session) : null; } catch { return null; }
}
export function saveSession(s: Session): void { localStorage.setItem(TOKEN_KEY, JSON.stringify(s)); }
export function clearSession(): void { localStorage.removeItem(TOKEN_KEY); }

// ---- Administration (M8.5) ------------------------------------------------
export interface AdminMember {
  id: string;
  email: string;
  displayName: string;
  status: "active" | "disabled";
  role: Role;
}
export interface AdminOrganization {
  id: string;
  name: string;
  slug: string;
  status: string;
  created_at: string;
  updated_at: string;
}

async function request<T>(method: string, path: string, opts: { body?: unknown; token?: string } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = opts.token ?? loadSession()?.token;
  if (token) headers.authorization = `Bearer ${token}`;
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  const init: RequestInit = { method, headers };
  if (opts.body !== undefined) init.body = JSON.stringify(opts.body);
  const res = await fetch(`/api${path}`, init);
  const json = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const err = (json as { error?: { code?: string; message?: string } } | null)?.error;
    // Session expiry: an authenticated call (token sent) that comes back 401 —
    // other than the login endpoint itself — means the session is no longer
    // valid (expired or revoked). Signal the app so it can clear state and send
    // the user to a graceful "session expired" sign-in, rather than each screen
    // surfacing a raw 401. The login route is excluded so a bad-credentials 401
    // still shows inline on the sign-in form.
    if (res.status === 401 && token && path !== "/auth/login" && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("offensor:session-expired"));
    }
    throw new ApiError(res.status, err?.code ?? "error", err?.message ?? `request failed (${res.status})`);
  }
  return json as T;
}

// ---- Governance (M8.6-C) --------------------------------------------------
export interface InventorySummary {
  tenantTables: number;
  piiCategories: number;
  appendOnlyCategories: number;
  retentionEligible: number;
  byClassification: Record<string, number>;
}
export interface DataCategoryView {
  table: string; label: string; product: string;
  classification: "public" | "internal" | "confidential" | "restricted";
  pii: boolean; appendOnly: boolean; retentionEligible: boolean; description: string;
}
export interface RetentionPolicyView {
  id: string; category: string; retentionDays: number; enabled: boolean;
  updatedBy: string | null; createdAt: string; updatedAt: string;
}
export interface RetentionCategoryView {
  category: string; label: string; table: string; ageColumn: string;
  classification: string; description: string;
}
export interface RetentionRunView {
  orgId: string; dryRun: boolean; ranAt: string; totalRows: number;
  categories: { category: string; table: string; ageColumn: string; retentionDays: number; rows: number }[];
}
export interface ErasurePlanView {
  orgId: string; orgLabel: string | null; totalRows: number;
  tables: { table: string; rows: number }[];
}
export interface ErasureResultView {
  id: string; orgId: string; orgLabel: string | null; verified: boolean;
  tablesCleared: number; rowsDeleted: number; residual: { table: string; rows: number }[]; erasedAt: string;
}
export interface ErasureLogView {
  id: string; orgId: string; orgLabel: string | null; requestedBy: string | null;
  reason: string | null; tablesCleared: number; rowsDeleted: number; verified: boolean; createdAt: string;
}

// ---- Reporting (M8.6-D) ---------------------------------------------------
export interface ReportCatalogueEntry {
  key: string; title: string; description: string;
  source: string; classification: "public" | "internal" | "confidential" | "restricted";
  columns: string[];
}
export interface ReportRunView {
  id: string; reportKey: string; format: "csv" | "html";
  classification: string; rowCount: number; contentHash: string;
  params: Record<string, unknown>; requestedBy: string | null; createdAt: string;
}
export interface GeneratedReport {
  run: ReportRunView; filename: string; mediaType: string; content: string;
}

export type LoginResult =
  | { kind: "authenticated"; session: Session }
  | { kind: "org_selection_required"; userId: string; options: OrgOption[] }
  | { kind: "mfa_required" };

// ---- Customer account lifecycle (OPS-3) -----------------------------------
export interface InvitationPreview {
  email: string;
  displayName: string;
  role: Role;
  orgName: string;
  expiresAt: string;
  valid: boolean;
  reason?: string;
}
export interface InvitationView {
  id: string;
  orgId: string;
  email: string;
  displayName: string;
  role: Role;
  status: "pending" | "accepted" | "revoked" | "expired";
  invitedByLabel: string | null;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
}
export interface MfaState { enabled: boolean; pending: boolean }
export interface MfaEnrolment { secret: string; otpauthUri: string }

// ---- Exposure / CTEM + EASM (M10) -----------------------------------------
export type ExposureScopeType = "domain" | "ip_range" | "asn" | "cloud_account";
export type ExposureVerificationMethod = "dns_txt" | "http_file" | "meta_tag" | "manual_attestation" | "integration";
export type ExposureVerificationStatus = "pending" | "verified" | "failed" | "revoked";
export interface ExposureScope {
  id: string; scopeType: ExposureScopeType; value: string; label?: string;
  verificationMethod: ExposureVerificationMethod; verificationStatus: ExposureVerificationStatus;
  verificationToken?: string; verifiedAt?: string; authorisedBy?: string; note?: string;
  simulated: boolean; createdAt: string; updatedAt: string;
}
export type ExposureSourceStatus = "not_connected" | "awaiting_credentials" | "connected" | "error" | "disabled";
export interface ExposureSource {
  id: string; sourceKey: string; status: ExposureSourceStatus;
  lastRunAt?: string; lastError?: string; config: Record<string, unknown>;
  createdAt: string; updatedAt: string;
}
export type SurfaceAssetKind = "domain" | "subdomain" | "ip" | "host" | "service" | "certificate" | "web_endpoint" | "cloud_resource";
export type SurfaceAssetState = "candidate" | "confirmed" | "managed" | "dismissed";
export interface SurfaceAsset {
  id: string; scopeId?: string; kind: SurfaceAssetKind; value: string; label?: string;
  sourceKey: string; state: SurfaceAssetState; managedAssetId?: string; parentId?: string;
  attributes: Record<string, unknown>; firstSeenAt: string; lastSeenAt: string; simulated: boolean;
  createdAt: string; updatedAt: string;
}
export type ExposureCategory =
  | "open_port" | "expired_certificate" | "expiring_certificate" | "exposed_admin_interface"
  | "known_vulnerability" | "misconfiguration" | "weak_tls" | "sensitive_exposure" | "deprecated_service" | "other";
export type ExposureLifecycleState =
  | "discovered" | "prioritised" | "validated" | "mobilised" | "verified" | "accepted" | "returned";
export type ExposureValidationStatus =
  | "unvalidated" | "validating" | "validated_true" | "validated_false" | "accepted_risk";
export interface PriorityFactors {
  severity?: number; internetExposure?: number; exploit?: number; assetCriticality?: number; confidence?: number;
  [k: string]: number | undefined;
}
export interface Exposure {
  id: string; surfaceAssetId: string; title: string; category: ExposureCategory; severity: Severity;
  lifecycleState: ExposureLifecycleState; validationStatus: ExposureValidationStatus; priorityScore: number;
  factors: PriorityFactors; confidence: Confidence; internetExposed: boolean; kev: boolean; cve?: string;
  evidence: Record<string, unknown>; remediationItemId?: string; firstSeenAt: string; lastSeenAt: string;
  resolvedAt?: string; returnedCount: number; simulated: boolean; createdAt: string; updatedAt: string;
}
export interface ExposureEvent {
  id: string; exposureId: string; kind: string; fromState?: string; toState?: string;
  detail: Record<string, unknown>; actorId?: string; actorLabel?: string; at: string;
}
export interface ExposureScoreFactor { factor: string; points: number; reason: string }
export interface ExposureScore { score: number; factors: PriorityFactors; explanation: ExposureScoreFactor[] }
export interface ExposureOverview {
  surface: { total: number; byKind: Record<string, number>; simulated: number };
  exposures: {
    total: number; open: number; bySeverity: Record<Severity, number>;
    byLifecycle: Record<ExposureLifecycleState, number>; returned: number; kev: number; simulated: number;
  };
  scopes: { total: number; verified: number };
  sources: { connected: number };
  hasData: boolean; containsSimulated: boolean;
}
export interface DiscoveryRunSummary {
  scopeId: string; sourceKey: string; assetsDiscovered: number; assetsSeen: number;
  exposuresFound: number; exposuresReturned: number; simulated: boolean;
}
export type ExposureInsightType = "observed_fact" | "prioritised_risk" | "exposure_pattern" | "inference" | "recommendation";
export type EvidenceBasis = "observed" | "inferred" | "unverified";
export interface ExposureCitation { kind: "exposure" | "surface_asset"; id: string; label: string; simulated: boolean }
export interface ExposureInsight {
  id: string; type: ExposureInsightType; statement: string; basis: EvidenceBasis;
  confidence: Confidence; citations: ExposureCitation[];
}
export interface ExposureIntelligence {
  generatedAt: string; aiLabel: string; modelMode: "deterministic" | "model_assisted"; method: string;
  narrative: string; insights: ExposureInsight[]; disclaimer: string; safeguards: string;
  exposureCount: number; containsSimulated: boolean;
}

export const api = {
  // auth
  async login(email: string, password: string, orgId?: string, mfaCode?: string): Promise<LoginResult> {
    const body: Record<string, unknown> = { email, password };
    if (orgId) body.orgId = orgId;
    if (mfaCode) body.mfaCode = mfaCode;
    const r = await request<Record<string, unknown>>("POST", "/auth/login", { body });
    if (r.status === "mfa_required") return { kind: "mfa_required" };
    if (r.status === "org_selection_required") return { kind: "org_selection_required", userId: String(r.userId), options: (r.options as OrgOption[]) ?? [] };
    return { kind: "authenticated", session: { token: String(r.token), userId: String(r.userId), orgId: String(r.orgId), role: r.role as Role } };
  },
  logout: () => request<{ ok: boolean }>("POST", "/auth/logout"),
  me: () => request<{ userId: string; orgId: string; role: Role }>("GET", "/me"),

  // customer account lifecycle (public token redemption)
  previewInvitation: (token: string) =>
    request<{ invitation: InvitationPreview }>("GET", `/auth/invitations/${encodeURIComponent(token)}`),
  acceptInvitation: (body: { token: string; password: string; displayName?: string }) =>
    request<{ status: string; email: string }>("POST", "/auth/invitations/accept", { body }),
  recoverConsume: (token: string, newPassword: string) =>
    request<{ status: string }>("POST", "/auth/recover/consume", { body: { token, newPassword } }),

  // self-service MFA (signed-in user's own second factor)
  mfaStatus: () => request<{ mfa: MfaState }>("GET", "/auth/mfa"),
  mfaBegin: () => request<{ enrolment: MfaEnrolment }>("POST", "/auth/mfa/begin"),
  mfaConfirm: (code: string) => request<{ mfa: MfaState }>("POST", "/auth/mfa/confirm", { body: { code } }),
  mfaDisable: () => request<{ mfa: MfaState }>("POST", "/auth/mfa/disable"),

  // admin invitations (members:manage)
  adminInvitations: () => request<{ invitations: InvitationView[] }>("GET", "/admin/invitations"),
  createAdminInvitation: (body: { email: string; displayName: string; role: Role }) =>
    request<{ invitation: InvitationView; token: string; acceptPath: string }>("POST", "/admin/invitations", { body }),
  revokeAdminInvitation: (id: string) =>
    request<{ invitation: InvitationView }>("POST", `/admin/invitations/${encodeURIComponent(id)}/revoke`),

  // proof
  proofOverview: () => request<ProofOverview>("GET", "/proof/overview"),
  listEvidence: (q = "") => request<{ evidence: EvidenceSummary[]; total: number }>("GET", `/proof/evidence${q}`),
  getEvidence: (id: string) => request<{ evidence: EvidenceDetail }>("GET", `/proof/evidence/${id}`),
  verifyEvidence: (id: string) => request<{ verification: VerifyResult }>("GET", `/proof/evidence/${id}/verify`),

  // engine
  listScopes: () => request<{ scopes: Scope[] }>("GET", "/engine/scopes"),
  createScope: (body: unknown) => request<{ scope: Scope }>("POST", "/engine/scopes", { body }),
  approveScope: (id: string, authorizedBy?: string) => request<{ scope: Scope }>("POST", `/engine/scopes/${id}/approve`, { body: authorizedBy ? { authorizedBy } : {} }),
  revokeScope: (id: string) => request<{ scope: Scope }>("POST", `/engine/scopes/${id}/revoke`),
  listRuns: () => request<{ runs: Run[]; domains: Record<string, string> }>("GET", "/engine/runs"),
  createRun: (body: unknown) => request<{ run: Run }>("POST", "/engine/runs", { body }),
  getRun: (id: string) => request<{ run: Run; steps: RunStep[]; findings: RunFinding[] }>("GET", `/engine/runs/${id}`),
  executeRun: (id: string) => request<{ run: Run; summary: Run["summary"] }>("POST", `/engine/runs/${id}/execute`),
  stopRun: (id: string) => request<{ run: Run }>("POST", `/engine/runs/${id}/stop`),

  // arena
  listCampaigns: () => request<{ campaigns: Campaign[] }>("GET", "/arena/campaigns"),
  createCampaign: (body: unknown) => request<{ campaign: Campaign }>("POST", "/arena/campaigns", { body }),
  closeCampaign: (id: string) => request<{ campaign: Campaign }>("POST", `/arena/campaigns/${id}/close`),
  snapshots: () => request<{ snapshots: Snapshot[]; latest: Snapshot | null; trend: Trend }>("GET", "/arena/snapshots"),
  captureSnapshot: (campaignId?: string) => request<{ snapshot: Snapshot }>("POST", "/arena/snapshots", { body: campaignId ? { campaignId } : {} }),
  benchmark: () => request<{ benchmark: Benchmark }>("GET", "/arena/benchmark"),

  // forecast
  listForecasts: () => request<{ forecasts: Forecast[]; latest: Forecast | null }>("GET", "/forecast"),
  generateForecast: (horizonDays?: number) => request<{ forecast: Forecast }>("POST", "/forecast", { body: horizonDays ? { horizonDays } : {} }),

  // compliance
  complianceStatus: (includeAll = false) => request<{ status: ComplianceStatus }>("GET", `/compliance/status${includeAll ? "?includeAll=true" : ""}`),
  listAdoptions: () => request<{ adoptions: FrameworkAdoption[] }>("GET", "/compliance/adoptions"),
  adoptFramework: (frameworkId: string) => request<{ adoption: FrameworkAdoption }>("POST", "/compliance/adoptions", { body: { frameworkId } }),
  archiveAdoption: (id: string) => request<{ adoption: FrameworkAdoption }>("DELETE", `/compliance/adoptions/${id}`),
  listAssignments: (frameworkId?: string) => request<{ assignments: ControlAssignment[] }>("GET", `/compliance/assignments${frameworkId ? `?frameworkId=${encodeURIComponent(frameworkId)}` : ""}`),
  assignControlOwner: (body: { frameworkId: string; controlRef: string; ownerUserId?: string; note?: string }) => request<{ assignment: ControlAssignment }>("POST", "/compliance/assignments", { body }),
  listAssessments: (frameworkId?: string) => request<{ assessments: ComplianceAssessment[] }>("GET", `/compliance/assessments${frameworkId ? `?frameworkId=${encodeURIComponent(frameworkId)}` : ""}`),
  captureAssessment: (frameworkId: string) => request<{ assessment: ComplianceAssessment }>("POST", "/compliance/assessments", { body: { frameworkId } }),

  // trust
  trustProfile: () => request<{ profile: TrustProfile | null }>("GET", "/trust/profile"),
  updateTrustProfile: (body: { legalName?: string; statement?: string; contactEmail?: string; published?: boolean }) => request<{ profile: TrustProfile }>("PUT", "/trust/profile", { body }),
  trustAuthorizations: () => request<AuthorizationsSummary>("GET", "/trust/authorizations"),
  listRiskAcceptances: () => request<{ acceptances: RiskAcceptance[] }>("GET", "/trust/risk-acceptances"),
  acceptRisk: (body: { findingId: string; title: string; reason: string; evidenceId?: string; expiresAt?: string }) => request<{ acceptance: RiskAcceptance }>("POST", "/trust/risk-acceptances", { body }),
  withdrawRisk: (id: string) => request<{ acceptance: RiskAcceptance }>("DELETE", `/trust/risk-acceptances/${id}`),
  listAssuranceDocs: () => request<{ documents: AssuranceDocument[] }>("GET", "/trust/assurance"),
  generateAssuranceDoc: (title?: string) => request<{ document: AssuranceDocument }>("POST", "/trust/assurance", { body: title ? { title } : {} }),

  // elite
  listEngagements: () => request<{ engagements: Engagement[] }>("GET", "/elite/engagements"),
  createEngagement: (body: { name: string; type?: EngagementType; clientReference?: string; summary?: string; leadUserId?: string; scopeIds?: string[] }) => request<{ engagement: Engagement }>("POST", "/elite/engagements", { body }),
  engagementOverview: (id: string) => request<{ overview: EngagementOverview }>("GET", `/elite/engagements/${id}`),
  updateEngagement: (id: string, body: { name?: string; clientReference?: string; summary?: string; leadUserId?: string | null; scopeIds?: string[] }) => request<{ engagement: Engagement }>("PATCH", `/elite/engagements/${id}`, { body }),
  advanceEngagement: (id: string, status: EngagementStatus) => request<{ engagement: Engagement }>("POST", `/elite/engagements/${id}/advance`, { body: { status } }),
  addMilestone: (id: string, body: { title: string; dueAt?: string }) => request<{ milestone: Milestone }>("POST", `/elite/engagements/${id}/milestones`, { body }),
  setMilestoneStatus: (id: string, status: MilestoneStatus) => request<{ milestone: Milestone }>("POST", `/elite/milestones/${id}/status`, { body: { status } }),
  addDeliverable: (id: string, body: { title: string; kind?: DeliverableKind; summary?: string; evidenceIds?: string[] }) => request<{ deliverable: Deliverable }>("POST", `/elite/engagements/${id}/deliverables`, { body }),
  setDeliverableStatus: (id: string, status: DeliverableStatus) => request<{ deliverable: Deliverable }>("POST", `/elite/deliverables/${id}/status`, { body: { status } }),

  // labs
  listAdvisories: (q = "") => request<{ advisories: Advisory[] }>("GET", `/labs/advisories${q}`),
  labsStats: () => request<{ stats: LibraryStats }>("GET", "/labs/stats"),
  getAdvisory: (id: string) => request<{ advisory: Advisory }>("GET", `/labs/advisories/${id}`),
  createAdvisory: (body: { title: string; category?: AdvisoryCategory; severity?: Severity; domains?: string[]; summary?: string; body?: string; references?: AdvisoryReference[]; evidenceIds?: string[]; tags?: string[] }) => request<{ advisory: Advisory }>("POST", "/labs/advisories", { body }),
  updateAdvisory: (id: string, body: { title?: string; category?: AdvisoryCategory; severity?: Severity; domains?: string[]; summary?: string; body?: string; references?: AdvisoryReference[]; evidenceIds?: string[]; tags?: string[] }) => request<{ advisory: Advisory }>("PATCH", `/labs/advisories/${id}`, { body }),
  setAdvisoryStatus: (id: string, status: AdvisoryStatus) => request<{ advisory: Advisory }>("POST", `/labs/advisories/${id}/status`, { body: { status } }),

  // sovereign
  sovereignPosture: () => request<{ posture: SovereigntyPosture }>("GET", "/sovereign/posture"),
  sovereignProfile: () => request<{ profile: ResidencyProfile | null }>("GET", "/sovereign/profile"),
  updateSovereignProfile: (body: { residencyRegion?: string | null; deploymentModel?: DeploymentModel; encryptionPosture?: EncryptionPosture; dataClassification?: DataClassification; attested?: boolean; notes?: string | null }) => request<{ profile: ResidencyProfile }>("PUT", "/sovereign/profile", { body }),
  listProcessingRecords: () => request<{ records: ProcessingRecord[] }>("GET", "/sovereign/processing"),
  addProcessingRecord: (body: { dataCategory: string; purpose?: string; residencyRegion?: string; legalBasis?: string; retentionDays?: number; containsPii?: boolean }) => request<{ record: ProcessingRecord }>("POST", "/sovereign/processing", { body }),
  listSubprocessors: () => request<{ subprocessors: Subprocessor[] }>("GET", "/sovereign/subprocessors"),
  addSubprocessor: (body: { name: string; purpose?: string; region?: string }) => request<{ subprocessor: Subprocessor }>("POST", "/sovereign/subprocessors", { body }),
  setSubprocessorStatus: (id: string, status: SubprocessorStatus) => request<{ subprocessor: Subprocessor }>("POST", `/sovereign/subprocessors/${id}/status`, { body: { status } }),
  deploymentConfig: () => request<{ config: DeploymentConfig }>("GET", "/sovereign/deployment-config"),

  // partners (partner-side)
  partnerPortfolio: () => request<{ portfolio: PortfolioEntry[] }>("GET", "/partners/portfolio"),
  partnerCustomers: () => request<{ links: PartnerLink[] }>("GET", "/partners/customers"),
  requestPartnerLink: (customerOrgId: string) => request<{ link: PartnerLink }>("POST", "/partners/links", { body: { customerOrgId } }),
  withdrawPartnerLink: (id: string) => request<{ link: PartnerLink }>("POST", `/partners/links/${id}/revoke`),
  partnerBenchmark: () => request<{ benchmark: PortfolioBenchmark }>("GET", "/partners/benchmark"),
  partnerDelegations: () => request<{ delegations: Delegation[] }>("GET", "/partners/delegations"),
  partnerCustomerEvidence: (orgId: string, findingId?: string) => request<{ result: DelegatedEvidenceResult }>("GET", `/partners/customers/${orgId}/evidence${findingId ? `?findingId=${encodeURIComponent(findingId)}` : ""}`),
  // partners (customer-side)
  incomingPartners: () => request<{ links: PartnerLink[] }>("GET", "/partners/incoming"),
  approvePartner: (id: string, portfolioScopes?: PortfolioScope[]) => request<{ link: PartnerLink }>("POST", `/partners/incoming/${id}/approve`, { body: portfolioScopes ? { portfolioScopes } : {} }),
  revokePartner: (id: string) => request<{ link: PartnerLink }>("POST", `/partners/incoming/${id}/revoke`),
  setPartnerScopes: (id: string, portfolioScopes: PortfolioScope[]) => request<{ link: PartnerLink }>("POST", `/partners/incoming/${id}/scopes`, { body: { portfolioScopes } }),
  grantedDelegations: () => request<{ delegations: Delegation[] }>("GET", "/partners/granted"),
  grantDelegation: (body: { partnerOrgId: string; product: string; partnerUserId?: string; resourceId?: string; actions?: DelegationAction[]; expiresAt?: string }) => request<{ delegation: Delegation }>("POST", "/partners/granted", { body }),
  revokeDelegation: (id: string) => request<{ delegation: Delegation }>("POST", `/partners/granted/${id}/revoke`),
  partnerAccessHistory: () => request<{ history: AccessHistoryEntry[] }>("GET", "/partners/access-history"),

  // darkwatch
  darkwatchOverview: () => request<{ overview: DarkwatchOverview }>("GET", "/darkwatch/overview"),
  darkwatchMonitors: () => request<{ monitors: DwMonitor[] }>("GET", "/darkwatch/monitors"),
  createMonitor: (body: { kind: MonitorKind; value: string; label?: string; categories?: IntelCategory[]; consentAck?: boolean }) =>
    request<{ monitor: DwMonitor }>("POST", "/darkwatch/monitors", { body }),
  setMonitorStatus: (id: string, status: MonitorStatus) =>
    request<{ monitor: DwMonitor }>("POST", `/darkwatch/monitors/${id}/status`, { body: { status } }),
  deleteMonitor: (id: string) => request<{ deleted: boolean }>("DELETE", `/darkwatch/monitors/${id}`),
  darkwatchProviders: () => request<{ providers: DwProvider[] }>("GET", "/darkwatch/providers"),
  connectProvider: (key: string) => request<{ provider: DwProvider }>("POST", `/darkwatch/providers/${encodeURIComponent(key)}/connect`),
  disconnectProvider: (key: string) => request<{ disconnected: boolean }>("POST", `/darkwatch/providers/${encodeURIComponent(key)}/disconnect`),
  providerHealth: (key: string) => request<{ health: { status: string; note: string } }>("GET", `/darkwatch/providers/${encodeURIComponent(key)}/health`),
  runCollection: (monitorId?: string) => request<{ summary: DwCollectionSummary }>("POST", "/darkwatch/collect", { body: monitorId ? { monitorId } : {} }),
  darkwatchIntel: (filter: DwIntelFilter = {}) => {
    const q = new URLSearchParams();
    if (filter.category) q.set("category", filter.category);
    if (filter.severity) q.set("severity", filter.severity);
    if (filter.verification) q.set("verification", filter.verification);
    if (filter.monitorId) q.set("monitorId", filter.monitorId);
    if (filter.limit !== undefined) q.set("limit", String(filter.limit));
    if (filter.offset !== undefined) q.set("offset", String(filter.offset));
    const qs = q.toString();
    return request<{ intel: DwIntelPage; sensitiveVisible: boolean }>("GET", `/darkwatch/intel${qs ? `?${qs}` : ""}`);
  },
  getIntel: (id: string) => request<{ record: DwIntel; sensitiveVisible: boolean }>("GET", `/darkwatch/intel/${id}`),
  darkwatchCases: () => request<{ cases: DwCase[] }>("GET", "/darkwatch/cases"),
  openCase: (body: { title: string; severity?: Severity; summary?: string; intelIds?: string[]; ownerUserId?: string }) =>
    request<{ case: DwCase }>("POST", "/darkwatch/cases", { body }),
  caseDetail: (id: string) => request<{ case: DwCaseDetail }>("GET", `/darkwatch/cases/${id}`),
  setCaseStatus: (id: string, status: DwCaseStatus) => request<{ case: DwCase }>("POST", `/darkwatch/cases/${id}/status`, { body: { status } }),
  recordResponse: (id: string, body: { action: string; note?: string; detail?: Record<string, unknown> }) =>
    request<{ event: DwCaseEvent }>("POST", `/darkwatch/cases/${id}/response`, { body }),

  // integrations (M8.3)
  integrationsOverview: () => request<{ overview: IntegrationsOverview }>("GET", "/integrations/overview"),
  integrationConnectors: () => request<{ connectors: ConnectionView[] }>("GET", "/integrations/connectors"),
  connectConnector: (key: string) => request<{ connector: ConnectionView }>("POST", `/integrations/connectors/${encodeURIComponent(key)}/connect`),
  disconnectConnector: (key: string) => request<{ disconnected: boolean }>("POST", `/integrations/connectors/${encodeURIComponent(key)}/disconnect`),
  provisionConnector: (key: string, credentialRef: string) =>
    request<{ connector: ConnectionView }>("POST", `/integrations/connectors/${encodeURIComponent(key)}/provision`, { body: { credentialRef } }),
  connectorHealth: (key: string) => request<{ health: { status: string; note: string } }>("GET", `/integrations/connectors/${encodeURIComponent(key)}/health`),
  runIngest: (key: string) => request<{ job: IntegrationJob }>("POST", `/integrations/connectors/${encodeURIComponent(key)}/ingest`, { body: {} }),
  runDispatch: (key: string, items: { ref: string; title: string; severity: Severity; link?: string }[]) =>
    request<{ job: IntegrationJob }>("POST", `/integrations/connectors/${encodeURIComponent(key)}/dispatch`, { body: { items } }),
  integrationJobs: (connectorKey?: string) =>
    request<{ jobs: IntegrationJob[] }>("GET", `/integrations/jobs${connectorKey ? `?connectorKey=${encodeURIComponent(connectorKey)}` : ""}`),
  integrationJobDetail: (id: string) => request<{ job: IntegrationJob; events: IntegrationJobEvent[] }>("GET", `/integrations/jobs/${id}`),
  integrationFindings: (filter: { connectorKey?: string; severity?: Severity; status?: IntegrationFindingStatus } = {}) => {
    const q = new URLSearchParams();
    if (filter.connectorKey) q.set("connectorKey", filter.connectorKey);
    if (filter.severity) q.set("severity", filter.severity);
    if (filter.status) q.set("status", filter.status);
    const qs = q.toString();
    return request<{ findings: IntegrationFindingsPage }>("GET", `/integrations/findings${qs ? `?${qs}` : ""}`);
  },

  // AI threat-intelligence (M8.4)
  intelOverview: () => request<{ overview: IntelOverview }>("GET", "/intel/overview"),
  intelProviders: () => request<{ providers: ModelProviderView[] }>("GET", "/intel/providers"),
  configureIntelProvider: (key: string) =>
    request<{ provider: ModelProviderView }>("POST", `/intel/providers/${encodeURIComponent(key)}/configure`),
  provisionIntelProvider: (key: string, credentialRef: string) =>
    request<{ provider: ModelProviderView }>("POST", `/intel/providers/${encodeURIComponent(key)}/provision`, { body: { credentialRef } }),
  disableIntelProvider: (key: string) =>
    request<{ disabled: boolean }>("POST", `/intel/providers/${encodeURIComponent(key)}/disable`),
  intelBriefs: (filter: { kind?: Brief["kind"]; limit?: number } = {}) => {
    const q = new URLSearchParams();
    if (filter.kind) q.set("kind", filter.kind);
    if (filter.limit !== undefined) q.set("limit", String(filter.limit));
    const qs = q.toString();
    return request<{ briefs: BriefSummary[] }>("GET", `/intel/briefs${qs ? `?${qs}` : ""}`);
  },
  generateBrief: (kind: Brief["kind"] = "exposure_brief") =>
    request<{ brief: Brief }>("POST", "/intel/briefs", { body: { kind } }),
  intelBrief: (id: string) => request<{ brief: Brief }>("GET", `/intel/briefs/${encodeURIComponent(id)}`),

  // command centre (M9)
  commandOverview: (view?: "executive" | "technical") =>
    request<{ view: "executive" | "technical"; posture: OrgPosture }>("GET", `/command/overview${view ? `?view=${view}` : ""}`),
  commandFindings: (filter: CommandFindingsFilter = {}) => {
    const q = new URLSearchParams();
    if (filter.product) q.set("product", filter.product);
    if (filter.severity) q.set("severity", filter.severity);
    if (filter.status) q.set("status", filter.status);
    if (filter.includeSimulated === false) q.set("includeSimulated", "false");
    if (filter.limit !== undefined) q.set("limit", String(filter.limit));
    const qs = q.toString();
    return request<{ findings: ConsolidatedFindingsResult }>("GET", `/command/findings${qs ? `?${qs}` : ""}`);
  },
  commandRisk: (limit?: number) => request<{ risk: RiskPrioritisation }>("GET", `/command/risk${limit ? `?limit=${limit}` : ""}`),
  commandSearch: (query: string) => request<{ result: SearchResult }>("GET", `/command/search?q=${encodeURIComponent(query)}`),
  commandNotifications: (unreadOnly = false) =>
    request<{ notifications: NotificationsResult }>("GET", `/command/notifications${unreadOnly ? "?unread=true" : ""}`),
  syncNotifications: () => request<{ synced: { created: number } }>("POST", "/command/notifications/sync"),
  markNotificationRead: (id: string) => request<{ ok: boolean }>("POST", `/command/notifications/${id}/read`),
  markAllNotificationsRead: () => request<{ result: { updated: number } }>("POST", "/command/notifications/read-all"),
  commandRemediation: (filter: { status?: RemediationStatus; severity?: Severity } = {}) => {
    const q = new URLSearchParams();
    if (filter.status) q.set("status", filter.status);
    if (filter.severity) q.set("severity", filter.severity);
    const qs = q.toString();
    return request<{ board: RemediationBoard }>("GET", `/command/remediation${qs ? `?${qs}` : ""}`);
  },
  createRemediation: (body: { sourceProduct: "proof" | "darkwatch"; sourceRef: string; title: string; severity?: Severity; ownerUserId?: string; dueAt?: string }) =>
    request<{ item: RemediationItem }>("POST", "/command/remediation", { body }),
  remediationDetail: (id: string) => request<{ item: RemediationItem; events: RemediationEvent[] }>("GET", `/command/remediation/${id}`),
  setRemediationStatus: (id: string, body: { status: RemediationStatus; note?: string; ownerUserId?: string }) =>
    request<{ item: RemediationItem }>("POST", `/command/remediation/${id}/status`, { body }),

  // governance
  governanceInventory: () =>
    request<{ summary: InventorySummary; categories: DataCategoryView[] }>("GET", "/governance/inventory"),
  retentionPolicies: () =>
    request<{ policies: RetentionPolicyView[]; catalogue: RetentionCategoryView[] }>("GET", "/governance/retention"),
  setRetentionPolicy: (body: { category: string; retentionDays: number; enabled?: boolean }) =>
    request<{ policy: RetentionPolicyView }>("PUT", "/governance/retention", { body }),
  enforceRetention: (dryRun = false) =>
    request<{ run: RetentionRunView }>("POST", `/governance/retention/enforce${dryRun ? "?dryRun=true" : ""}`, { body: {} }),
  erasurePlan: () => request<{ plan: ErasurePlanView }>("GET", "/governance/erasure/plan"),
  erasureLog: () => request<{ entries: ErasureLogView[] }>("GET", "/governance/erasure/log"),
  eraseTenant: (confirmOrgId: string, reason?: string) =>
    request<{ result: ErasureResultView }>("POST", "/governance/erasure", { body: { confirmOrgId, ...(reason ? { reason } : {}) } }),

  // reporting
  reportCatalogue: () => request<{ reports: ReportCatalogueEntry[] }>("GET", "/reporting/catalogue"),
  reportRuns: () => request<{ runs: ReportRunView[] }>("GET", "/reporting/runs"),
  generateReport: (reportKey: string, format: "csv" | "html") =>
    request<GeneratedReport>("POST", "/reporting/runs", { body: { reportKey, format } }),

  // administration (M8.5)
  adminOrganization: () => request<{ organization: AdminOrganization }>("GET", "/admin/organization"),
  adminMembers: () => request<{ members: AdminMember[] }>("GET", "/admin/members"),
  inviteMember: (body: { email: string; displayName: string; role: Role; initialPassword: string }) =>
    request<{ member: AdminMember }>("POST", "/admin/members", { body }),
  updateMemberRole: (userId: string, role: Role) =>
    request<{ member: AdminMember }>("PATCH", `/admin/members/${encodeURIComponent(userId)}/role`, { body: { role } }),
  removeMember: (userId: string) =>
    request<{ ok: boolean }>("DELETE", `/admin/members/${encodeURIComponent(userId)}`),

  // exposure / CTEM + EASM (M10)
  exposureOverview: () => request<{ overview: ExposureOverview }>("GET", "/exposure/overview"),
  exposureIntelligence: () => request<{ intelligence: ExposureIntelligence }>("GET", "/exposure/intelligence"),
  exposureScopes: () => request<{ scopes: ExposureScope[] }>("GET", "/exposure/scopes"),
  createExposureScope: (body: { scopeType: ExposureScopeType; value: string; label?: string; verificationMethod?: ExposureVerificationMethod; note?: string }) =>
    request<{ scope: ExposureScope }>("POST", "/exposure/scopes", { body }),
  verifyExposureScope: (id: string, attestation?: boolean) =>
    request<{ scope: ExposureScope }>("POST", `/exposure/scopes/${encodeURIComponent(id)}/verify`, { body: attestation !== undefined ? { attestation } : {} }),
  revokeExposureScope: (id: string) =>
    request<{ scope: ExposureScope }>("POST", `/exposure/scopes/${encodeURIComponent(id)}/revoke`),
  exposureSources: () => request<{ sources: ExposureSource[] }>("GET", "/exposure/sources"),
  connectExposureSource: (key: string) =>
    request<{ source: ExposureSource }>("POST", `/exposure/sources/${encodeURIComponent(key)}/connect`),
  disconnectExposureSource: (key: string) =>
    request<{ source: ExposureSource }>("POST", `/exposure/sources/${encodeURIComponent(key)}/disconnect`),
  runExposureDiscovery: (scopeId: string, sourceKey?: string) =>
    request<{ summary: DiscoveryRunSummary }>("POST", "/exposure/discovery/run", { body: sourceKey ? { scopeId, sourceKey } : { scopeId } }),
  exposureSurface: (filter: { kind?: SurfaceAssetKind; state?: SurfaceAssetState; scopeId?: string; limit?: number } = {}) => {
    const q = new URLSearchParams();
    if (filter.kind) q.set("kind", filter.kind);
    if (filter.state) q.set("state", filter.state);
    if (filter.scopeId) q.set("scopeId", filter.scopeId);
    if (filter.limit !== undefined) q.set("limit", String(filter.limit));
    const qs = q.toString();
    return request<{ assets: SurfaceAsset[] }>("GET", `/exposure/surface${qs ? `?${qs}` : ""}`);
  },
  exposureSurfaceDetail: (id: string) =>
    request<{ asset: SurfaceAsset; children: SurfaceAsset[] }>("GET", `/exposure/surface/${encodeURIComponent(id)}`),
  updateExposureSurface: (id: string, body: { state?: SurfaceAssetState; managedAssetId?: string | null; label?: string }) =>
    request<{ asset: SurfaceAsset }>("POST", `/exposure/surface/${encodeURIComponent(id)}`, { body }),
  exposures: (filter: { lifecycleState?: ExposureLifecycleState; severity?: Severity; surfaceAssetId?: string; limit?: number } = {}) => {
    const q = new URLSearchParams();
    if (filter.lifecycleState) q.set("lifecycleState", filter.lifecycleState);
    if (filter.severity) q.set("severity", filter.severity);
    if (filter.surfaceAssetId) q.set("surfaceAssetId", filter.surfaceAssetId);
    if (filter.limit !== undefined) q.set("limit", String(filter.limit));
    const qs = q.toString();
    return request<{ exposures: Exposure[] }>("GET", `/exposure/exposures${qs ? `?${qs}` : ""}`);
  },
  exposureDetail: (id: string) =>
    request<{ exposure: Exposure; events: ExposureEvent[]; score?: ExposureScore }>("GET", `/exposure/exposures/${encodeURIComponent(id)}`),
  addExposureNote: (id: string, note: string) =>
    request<{ ok: boolean }>("POST", `/exposure/exposures/${encodeURIComponent(id)}/note`, { body: { note } }),
  prioritiseExposures: () => request<{ rescored: number; method: string }>("POST", "/exposure/prioritise", { body: {} }),
  validateExposure: (id: string, outcome: "validated_true" | "validated_false" | "accepted_risk", note?: string) =>
    request<{ exposure: Exposure }>("POST", `/exposure/exposures/${encodeURIComponent(id)}/validate`, { body: note ? { outcome, note } : { outcome } }),
  mobiliseExposure: (id: string, body: { ownerUserId?: string; dueAt?: string } = {}) =>
    request<{ exposure: Exposure; remediationItemId: string }>("POST", `/exposure/exposures/${encodeURIComponent(id)}/mobilise`, { body }),
  verifyExposure: (id: string, note?: string) =>
    request<{ exposure: Exposure }>("POST", `/exposure/exposures/${encodeURIComponent(id)}/verify`, { body: note ? { note } : {} }),
};
