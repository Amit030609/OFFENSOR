/**
 * Application assembly: construct the IAM services, build the auth resolver
 * (bearer token -> session -> role -> ABAC subject) and register every route
 * with its authorization and audit behaviour. buildApp() returns the http
 * Server plus the shared services/bus for tests and background workers.
 */

import type { Server } from "node:http";
import {
  ValidationError,
  NotFoundError,
  type OrgId,
  type UserId,
  type Principal,
  tenant,
} from "@offensor/platform-core";
import {
  SessionService,
  AuthService,
  TokenService,
  generateTokenKeys,
  keysFromPrivatePem,
  roleForUserInOrg,
  authorize,
  can,
  listMembers,
  updateMemberRole,
  removeMember,
  inviteMember,
  PlatformAuthService,
  consumeBootstrap,
  platformOverview,
  listPlatformEvents,
  InvalidPlatformCredentialsError,
  MfaRequiredError,
  BootstrapError,
  listOrganizations as platformListOrganizations,
  getOrganizationDetail as platformGetOrganizationDetail,
  createOrganizationAsPlatform,
  updateOrganization as platformUpdateOrganization,
  setOrganizationStatus,
  inviteUserToOrg,
  setMemberRole as platformSetMemberRole,
  setUserStatus,
  revokeUserSessions,
  userAccessHistory,
  listModules,
  beginMfaEnrolment,
  confirmMfaEnrolment,
  disableMfa,
  consumeRecovery,
  createInvitation,
  acceptInvitation,
  previewInvitation,
  listInvitations,
  revokeInvitation,
  beginUserMfaEnrolment,
  confirmUserMfaEnrolment,
  disableUserMfa,
  userMfaState,
  consumeCustomerRecovery,
  findUserById,
  initCustomerRecovery,
  InvitationError,
  RecoveryError,
  type Role,
  type Subject,
} from "@offensor/iam";
import {
  senderFromEnv,
  buildInvitationEmail,
  buildRecoveryEmail,
  buildMfaEnabledEmail,
  buildPasswordChangedEmail,
  activationUrl,
  recoveryUrl,
  consoleBaseUrl,
  type EmailSender,
} from "@offensor/notify";
import {
  createAsset,
  listAssets,
  getAsset,
  updateAsset,
  archiveAsset,
  ASSET_KINDS,
  type AssetKind,
  type AssetClassification,
  type Asset,
} from "@offensor/assets";
import { appendAudit, queryAudit, recordEvent, EventBus } from "@offensor/audit";
import {
  ingestEvidence,
  listEvidence,
  getEvidence,
  verifyEvidence,
  listVersions,
  addRetest,
  listRetests,
  proofScore,
  listFrameworks,
  controlMapping,
  listKeys,
  getActiveKey,
  rotateKey,
  revokeKey,
  buildPackage,
  listExports,
  serializePackage,
  freshnessFor,
  freshnessSummary,
  type EvidenceSource,
  type EvidenceFilter,
  type StoredEvidence,
  type Classification,
} from "@offensor/proof";
import type {
  UnsignedEvidenceRecord,
  Severity,
  FindingStatus,
} from "@offensor/evidence-schema";
import {
  createScope,
  approveScope,
  revokeScope,
  getScope,
  listScopes,
  createRun,
  getRun,
  listRuns,
  requestStop,
  listSteps,
  listRunFindings,
  executeRun,
  DOMAIN_LABELS,
  type ScopeTarget,
} from "@offensor/engine";
import {
  createCampaign,
  addRun,
  closeCampaign,
  getCampaign,
  listCampaigns,
  listCampaignRuns,
  captureSnapshot,
  listSnapshots,
  latestSnapshot,
  postureTrend,
  computeBenchmark,
} from "@offensor/arena";
import {
  generateForecast,
  getForecast,
  listForecasts,
} from "@offensor/forecast";
import {
  adoptFramework,
  archiveAdoption,
  listAdoptions,
  assignControlOwner,
  listAssignments,
  computeComplianceStatus,
  captureAssessment,
  listAssessments,
  getAssessment,
} from "@offensor/compliance";
import {
  getTrustProfile,
  upsertTrustProfile,
  acceptRisk,
  withdrawRiskAcceptance,
  listRiskAcceptances,
  listAuthorizations,
  generateAssuranceDoc,
  listAssuranceDocs,
  getAssuranceDoc,
} from "@offensor/trust";
import {
  createEngagement,
  listEngagements,
  getEngagement,
  updateEngagement,
  advanceEngagement,
  addMilestone,
  setMilestoneStatus,
  addDeliverable,
  setDeliverableStatus,
  engagementOverview,
  type EngagementType,
  type EngagementStatus,
  type MilestoneStatus,
  type DeliverableKind,
  type DeliverableStatus,
} from "@offensor/elite";
import {
  createAdvisory,
  updateAdvisory,
  setAdvisoryStatus,
  listAdvisories,
  getAdvisory,
  libraryStats,
  type AdvisoryCategory,
  type AdvisoryStatus,
  type AdvisoryReference,
} from "@offensor/labs";
import {
  getResidencyProfile,
  upsertResidencyProfile,
  addProcessingRecord,
  updateProcessingRecord,
  listProcessingRecords,
  addSubprocessor,
  setSubprocessorStatus,
  listSubprocessors,
  sovereigntyPosture,
  renderDeploymentConfig,
  type DeploymentModel,
  type EncryptionPosture,
  type DataClassification,
  type SubprocessorStatus,
} from "@offensor/sovereign";
import {
  requestPartnerLink,
  approvePartnerLink,
  revokePartnerLink,
  updatePortfolioScopes,
  listPartnerCustomers,
  listCustomerPartners,
  grantDelegation,
  revokeDelegation,
  listDelegationsByCustomer,
  listDelegationsForPartner,
  partnerPortfolio,
  accessCustomerEvidence,
  portfolioBenchmark,
  customerAccessHistory,
  type PortfolioScope,
  type DelegationAction,
} from "@offensor/partners";
import {
  createMonitor,
  listMonitors,
  setMonitorStatus,
  deleteMonitor,
  listProviders,
  connectProvider,
  disconnectProvider,
  providerHealth,
  runCollection,
  listIntel,
  getIntel,
  redactForRole,
  openCase,
  listCases,
  caseDetail,
  setCaseStatus,
  recordResponseAction,
  darkwatchOverview,
  type MonitorKind,
  type MonitorStatus,
  type IntelCategory,
  type Severity as DarkwatchSeverity,
  type Verification as DarkwatchVerification,
  type CaseStatus as DarkwatchCaseStatus,
} from "@offensor/darkwatch";
import {
  listConnections,
  connectConnector,
  disconnectConnector,
  provisionCredentials,
  connectionHealth,
  runIngestJob,
  runDispatchJob,
  listJobs,
  jobDetail,
  listFindings as listIntegrationFindings,
  integrationsOverview,
  type FindingsFilter as IntegrationFindingsFilter,
  type Severity as IntegrationSeverity,
  type FindingStatus as IntegrationFindingStatus,
  type DispatchItem,
} from "@offensor/integrations";
import {
  intelOverview,
  listModelProviders,
  configureModelProvider,
  provisionModelCredentials,
  disableModelProvider,
  generateBrief,
  listBriefs,
  getBrief,
  type Brief,
} from "@offensor/intel-ai";
import {
  orgPosture,
  consolidatedFindings,
  riskPrioritisation,
  crossProductSearch,
  syncNotifications,
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  createRemediation,
  updateRemediationStatus,
  listRemediation,
  remediationDetail,
  type FindingsFilter,
  type ProductKey as CommandProductKey,
  type Severity as CommandSeverity,
  type RemediationStatus,
} from "@offensor/command";
import {
  // Scopes (authorisation gate) — aliased: the engine package also exports
  // createScope/revokeScope/listScopes for assessment scopes.
  createScope as createExposureScope,
  verifyScope as verifyExposureScope,
  revokeScope as revokeExposureScope,
  listScopes as listExposureScopes,
  // Sources
  listSources,
  connectSource,
  disconnectSource,
  // Surface
  listSurfaceAssets,
  getSurfaceAsset,
  childrenOf,
  updateSurfaceAsset,
  // Exposures
  listExposures,
  getExposure,
  listExposureEvents,
  addExposureNote,
  // Discovery + lifecycle + prioritisation + overview
  runDiscovery,
  prioritiseExposures,
  explainExposure,
  PRIORITISATION_METHOD,
  validateExposure,
  mobiliseExposure,
  verifyRemediation,
  exposureIntelligence,
  exposureOverview,
  SCOPE_TYPES,
  VERIFICATION_METHODS,
  SURFACE_ASSET_KINDS,
  LIFECYCLE_STATES,
  SEVERITIES as EXPOSURE_SEVERITIES,
  type ScopeType as ExposureScopeType,
  type VerificationMethod as ExposureVerificationMethod,
  type SurfaceAssetKind,
  type SurfaceAssetState,
  type LifecycleState as ExposureLifecycleState,
  type Severity as ExposureSeverity,
  type ValidationStatus as ExposureValidationStatus,
} from "@offensor/exposure";
import {
  DATA_CATEGORIES,
  inventorySummary,
  retentionCatalogue,
  listRetentionPolicies,
  setRetentionPolicy,
  enforceRetention,
  planTenantErasure,
  eraseTenant,
  listErasures,
} from "@offensor/governance";
import {
  REPORTS,
  reportDef,
  generateReport,
  listReportRuns,
  getReportRun,
  type ReportFormat,
} from "@offensor/reporting";
import { json, type AuthContext, type RequestContext } from "./context.js";
import { Router } from "./http/router.js";
import { createApiServer } from "./http/server.js";
import { createLogger, MetricsRegistry, runHealthChecks, type Logger } from "@offensor/observability";
import { checkDbHealth, getOwnOrganization } from "@offensor/data";
import { createHash } from "node:crypto";
import { parseLead, recordLead, allowLead } from "./leads/leads.js";
import { createSlidingWindowLimiter } from "./http/rate-limit.js";

/**
 * Login brute-force throttle. Keyed by remote-IP hash + email so an attacker
 * cannot lock out a victim by guessing against their address from elsewhere,
 * and cannot cheaply spray many passwords from one origin. The key is reset on
 * a successful authentication so legitimate users are never progressively
 * penalised. In-memory and per-process (see http/rate-limit.ts).
 */
const loginLimiter = createSlidingWindowLimiter({ windowMs: 15 * 60 * 1000, max: 10 });

/** Separate, stricter throttle for the platform (super-admin) login surface. */
const platformLoginLimiter = createSlidingWindowLimiter({ windowMs: 15 * 60 * 1000, max: 8 });

/**
 * Throttle for anonymous token-redemption surfaces (invitation acceptance,
 * recovery consumption). Tokens are high-entropy, but a strict cap denies any
 * practical online brute-force and limits abuse of these unauthenticated POSTs.
 */
const tokenRedeemLimiter = createSlidingWindowLimiter({ windowMs: 15 * 60 * 1000, max: 20 });

/** Exposed for tests to clear throttling state between cases. */
export function resetLoginLimiter(): void {
  loginLimiter.reset();
  platformLoginLimiter.reset();
  tokenRedeemLimiter.reset();
}

/** First hop from x-forwarded-for, or null. One-way hashed before storage. */
function remoteHashFrom(headers: RequestContext["headers"]): string | null {
  const xff = headers["x-forwarded-for"];
  const raw = Array.isArray(xff) ? xff[0] : xff;
  const ip = raw ? raw.split(",")[0]!.trim() : "";
  if (!ip) return null;
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}

/** Default clearance ladder by role until per-user clearance is modelled. */
function clearanceForRole(role: Role): AssetClassification {
  switch (role) {
    case "owner":
    case "admin":
      return "restricted";
    case "operator":
      return "confidential";
    case "analyst":
      return "internal";
    case "viewer":
      return "public";
  }
}

export interface AppServices {
  tokens: TokenService;
  sessions: SessionService;
  auth: AuthService;
  platformAuth: PlatformAuthService;
  bus: EventBus;
  logger: Logger;
  metrics: MetricsRegistry;
  /** Transactional email sender (invitation, recovery). Null adapter when unconfigured. */
  email: EmailSender;
  /** True when a real delivering provider is configured (not null/console). */
  emailDelivering: boolean;
}

export interface BuildAppOptions {
  /** PKCS#8 PEM for the session signing key; falls back to env then ephemeral. */
  sessionSigningKeyPem?: string;
  /** Structured logger; defaults to a JSON stdout logger. */
  logger?: Logger;
  /** Metrics registry; a fresh one per app unless supplied. */
  metrics?: MetricsRegistry;
  /** Email sender override (tests inject a capturing sender). Defaults to env selection. */
  email?: EmailSender;
}

export function buildServices(options: BuildAppOptions = {}): AppServices {
  const logger = options.logger ?? createLogger();
  const metrics = options.metrics ?? new MetricsRegistry();
  const pem = options.sessionSigningKeyPem ?? process.env.OFFENSOR_SESSION_SIGNING_KEY;
  const keys = pem ? keysFromPrivatePem(pem) : generateTokenKeys();
  if (!pem) {
    logger.warn("no OFFENSOR_SESSION_SIGNING_KEY set — using an ephemeral key (dev only)");
  }
  const tokens = new TokenService(keys);
  const sessions = new SessionService(tokens);
  const auth = new AuthService(sessions);
  const platformAuth = new PlatformAuthService(tokens);
  const bus = new EventBus();
  let email: EmailSender;
  let emailDelivering: boolean;
  if (options.email) {
    email = options.email;
    emailDelivering = true;
  } else {
    const selection = senderFromEnv();
    email = selection.sender;
    emailDelivering = selection.delivering;
    logger.info("email adapter selected", { provider: email.name, delivering: emailDelivering, note: selection.note });
  }
  return { tokens, sessions, auth, platformAuth, bus, logger, metrics, email, emailDelivering };
}

function subjectFor(userId: UserId, orgId: OrgId, role: Role): Subject {
  return { userId, orgId, roles: [role], attributes: { clearance: clearanceForRole(role) } };
}

async function resolveAuth(services: AppServices, token: string): Promise<AuthContext | null> {
  const resolved = await services.sessions.resolve(token);
  if (!resolved) return null;
  const role = await roleForUserInOrg(resolved.userId, resolved.orgId);
  if (!role) return null; // membership revoked since the session was issued
  const principal: Principal = { kind: "user", id: resolved.userId, label: resolved.userId };
  return {
    principal,
    userId: resolved.userId,
    orgId: resolved.orgId,
    role,
    tenant: tenant(resolved.orgId),
    subject: subjectFor(resolved.userId, resolved.orgId, role),
    sessionId: resolved.sessionId,
  };
}

function asRecord(body: unknown): Record<string, unknown> {
  if (typeof body !== "object" || body === null) throw new ValidationError("expected a JSON object");
  return body as Record<string, unknown>;
}
function reqStr(obj: Record<string, unknown>, key: string): string {
  const v = obj[key];
  if (typeof v !== "string" || v.length === 0) throw new ValidationError(`'${key}' is required`);
  return v;
}

function assetResource(orgId: OrgId, classification?: AssetClassification) {
  return {
    type: "asset" as const,
    attributes: classification ? { orgId, classification } : { orgId },
  };
}
function assetView(a: Asset) {
  return {
    id: a.id,
    kind: a.kind,
    name: a.name,
    identifier: a.identifier,
    classification: a.classification,
    status: a.status,
    workspaceId: a.workspaceId,
    metadata: a.metadata,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
  };
}

// --- Proof helpers --------------------------------------------------------
const EVIDENCE_SOURCES = ["engine", "arena", "elite", "manual"] as const;
const SEVERITIES = ["critical", "high", "medium", "low", "info"] as const;
const STATUSES = ["open", "fixed", "accepted"] as const;

function evidenceResource(orgId: OrgId, classification?: Classification) {
  return {
    type: "evidence" as const,
    attributes: classification ? { orgId, classification } : { orgId },
  };
}

function assessmentResource(orgId: OrgId) {
  return { type: "assessment" as const, attributes: { orgId } };
}

function arenaResource(orgId: OrgId) {
  return { type: "arena" as const, attributes: { orgId } };
}

function forecastResource(orgId: OrgId) {
  return { type: "forecast" as const, attributes: { orgId } };
}

function complianceResource(orgId: OrgId) {
  return { type: "compliance" as const, attributes: { orgId } };
}

function trustResource(orgId: OrgId) {
  return { type: "trust" as const, attributes: { orgId } };
}

function eliteResource(orgId: OrgId) {
  return { type: "elite" as const, attributes: { orgId } };
}

function labsResource(orgId: OrgId) {
  return { type: "labs" as const, attributes: { orgId } };
}

function sovereignResource(orgId: OrgId) {
  return { type: "sovereign" as const, attributes: { orgId } };
}

function partnersResource(orgId: OrgId) {
  return { type: "partners" as const, attributes: { orgId } };
}

function darkwatchResource(orgId: OrgId) {
  return { type: "darkwatch" as const, attributes: { orgId } };
}

function commandResource(orgId: OrgId) {
  return { type: "command" as const, attributes: { orgId } };
}

function exposureResource(orgId: OrgId) {
  return { type: "exposure" as const, attributes: { orgId } };
}

function integrationsResource(orgId: OrgId) {
  return { type: "integrations" as const, attributes: { orgId } };
}

function intelResource(orgId: OrgId) {
  return { type: "intel" as const, attributes: { orgId } };
}

function governanceResource(orgId: OrgId) {
  return { type: "governance" as const, attributes: { orgId } };
}

function reportingResource(orgId: OrgId) {
  return { type: "reporting" as const, attributes: { orgId } };
}

function membersResource(orgId: OrgId) {
  return { type: "members" as const, attributes: { orgId } };
}

/**
 * Gather the real rows for a report from the owning product's read model, and
 * map them to the report's declared column keys. Data is always read under the
 * caller's tenant (RLS), so a report can only ever contain that tenant's data.
 * Returns the rows plus whether every row is simulated/demo data.
 */
async function gatherReportRows(
  ctx: AuthContext,
  reportKey: string,
): Promise<{ rows: Record<string, unknown>[]; simulatedOnly: boolean }> {
  const t = ctx.tenant;
  switch (reportKey) {
    case "evidence_register": {
      const page = await listEvidence(t, { limit: 1000 });
      return {
        rows: page.items.map((e) => ({
          findingId: e.findingId, source: e.source, severity: e.severity, status: e.status,
          proven: e.proven, classification: e.classification, assetId: e.assetId ?? "",
          keyId: e.keyId, issued: e.issued ?? "", createdAt: e.createdAt, finding: e.findingText,
        })),
        simulatedOnly: false,
      };
    }
    case "consolidated_findings": {
      const res = await consolidatedFindings(t, { limit: 1000 });
      return {
        rows: res.items.map((f) => ({
          product: f.product, title: f.title, severity: f.severity, status: f.status,
          proven: f.proven, kind: f.kind, assetRef: f.assetRef ?? "", simulated: f.simulated,
          detectedAt: f.detectedAt,
        })),
        simulatedOnly: res.simulatedOnly,
      };
    }
    case "remediation_status": {
      const board = await listRemediation(t, {});
      return {
        rows: board.items.map((r) => ({
          title: r.title, sourceProduct: r.sourceProduct, severity: r.severity, status: r.status,
          ownerUserId: r.ownerUserId ?? "", dueAt: r.dueAt ?? "", createdAt: r.createdAt, updatedAt: r.updatedAt,
        })),
        simulatedOnly: false,
      };
    }
    case "asset_inventory": {
      const assets = await listAssets(t, {});
      return {
        rows: assets.map((a) => ({
          name: a.name, kind: a.kind, identifier: a.identifier,
          classification: a.classification, status: a.status, createdAt: a.createdAt,
        })),
        simulatedOnly: false,
      };
    }
    case "compliance_posture": {
      const assessments = await listAssessments(t);
      return {
        rows: assessments.map((a) => ({
          frameworkId: a.frameworkId, coverageRatio: a.coverageRatio,
          gapControls: a.gapControls, attentionControls: a.attentionControls, createdAt: a.createdAt,
        })),
        simulatedOnly: false,
      };
    }
    case "audit_trail": {
      const entries = await queryAudit(t, { limit: 1000 });
      return {
        rows: entries.map((e) => ({
          at: e.at, actorLabel: e.actorLabel, action: e.action,
          resourceType: e.resourceType ?? "", resourceId: e.resourceId ?? "", outcome: e.outcome,
        })),
        simulatedOnly: false,
      };
    }
    default:
      throw new NotFoundError(`unknown report '${reportKey}'`);
  }
}

/** Summary projection — safe for lists; no private material exists in a record. */
function evidenceSummary(e: StoredEvidence) {
  return {
    id: e.id,
    findingId: e.findingId,
    version: e.version,
    isCurrent: e.isCurrent,
    source: e.source,
    assetId: e.assetId,
    severity: e.severity,
    status: e.status,
    proven: e.proven,
    classification: e.classification,
    finding: e.findingText,
    merkleRoot: e.merkleRoot,
    keyId: e.keyId,
    issued: e.issued,
    createdAt: e.createdAt,
    freshness: freshnessFor(e.createdAt).freshness,
  };
}

/** Detail projection — includes the full signed record for the viewer. */
function evidenceDetail(e: StoredEvidence) {
  return { ...evidenceSummary(e), supersedesId: e.supersedesId, record: e.record };
}

function parseEvidenceFilter(q: URLSearchParams): EvidenceFilter {
  const f: EvidenceFilter = {};
  const source = q.get("source");
  if (source && (EVIDENCE_SOURCES as readonly string[]).includes(source)) f.source = source as EvidenceSource;
  const severity = q.get("severity");
  if (severity && (SEVERITIES as readonly string[]).includes(severity)) f.severity = severity as Severity;
  const status = q.get("status");
  if (status && (STATUSES as readonly string[]).includes(status)) f.status = status as FindingStatus;
  const assetId = q.get("assetId");
  if (assetId) f.assetId = assetId;
  const search = q.get("search");
  if (search) f.search = search;
  const limit = q.get("limit");
  if (limit && Number.isFinite(Number(limit))) f.limit = Number(limit);
  const offset = q.get("offset");
  if (offset && Number.isFinite(Number(offset))) f.offset = Number(offset);
  if (q.get("history") === "true") f.currentOnly = false;
  return f;
}

export function buildRouter(services: AppServices): Router {
  const router = new Router();

  // --- public -------------------------------------------------------------
  // Liveness: the process is up and the event loop is turning. No dependencies.
  router.add({
    method: "GET",
    pattern: "/health",
    handler: () => json(200, { status: "ok", time: new Date().toISOString() }),
  });

  // Readiness: exercises the real database the app role uses. 200 when ready,
  // 503 when a required dependency is down — so a load balancer can drain a
  // node that cannot actually serve. No sensitive detail is returned.
  router.add({
    method: "GET",
    pattern: "/health/ready",
    handler: async () => {
      const report = await runHealthChecks([
        { name: "database", required: true, run: () => checkDbHealth() },
      ]);
      const status = report.status === "unavailable" ? 503 : 200;
      return json(status, report);
    },
  });

  // Operational metrics (Prometheus text or JSON). Gated by a static ops token
  // so a scraper needs no user session; disabled (404) when no token is set, so
  // metrics are never exposed anonymously by default.
  router.add({
    method: "GET",
    pattern: "/metrics",
    handler: (ctx) => {
      const expected = process.env.OFFENSOR_METRICS_TOKEN;
      if (!expected) return json(404, { error: { code: "not_found", message: "not found" } });
      const provided = (() => {
        const h = ctx.headers["authorization"];
        const v = Array.isArray(h) ? h[0] : h;
        const m = v ? /^Bearer\s+(.+)$/i.exec(v.trim()) : null;
        return m ? m[1] : (Array.isArray(ctx.headers["x-metrics-token"]) ? ctx.headers["x-metrics-token"][0] : ctx.headers["x-metrics-token"]);
      })();
      if (provided !== expected) return json(401, { error: { code: "unauthenticated", message: "metrics token required" } });
      if (ctx.query.get("format") === "json") return json(200, services.metrics.snapshot());
      return { status: 200, body: services.metrics.toPrometheus(), headers: { "content-type": "text/plain; version=0.0.4; charset=utf-8" } };
    },
  });

  // Public website lead intake (demo/contact). Unauthenticated by design: the
  // visitor has no account yet. Strict validation + honeypot + rate limit, then
  // a single owner-scoped insert (website_leads is not tenant data).
  router.add({
    method: "POST",
    pattern: "/leads",
    handler: async (ctx) => {
      const b = (typeof ctx.body === "object" && ctx.body !== null ? ctx.body : {}) as Record<string, unknown>;
      // Honeypot: bots fill hidden fields. Accept silently without storing so
      // we neither help them nor surface a validation signal.
      const honey = typeof b["company_url"] === "string" ? b["company_url"].trim() : "";
      if (honey.length > 0) return json(202, { ok: true });

      const hash = remoteHashFrom(ctx.headers);
      if (!allowLead(hash ?? "")) {
        return json(429, { error: { code: "rate_limited", message: "too many submissions; please try again later" } });
      }

      const input = parseLead(ctx.body);
      const ua = ctx.headers["user-agent"];
      const lead = await recordLead(input, {
        remoteHash: hash,
        userAgent: Array.isArray(ua) ? ua[0] ?? null : ua ?? null,
      });
      return json(202, { ok: true, id: lead.id });
    },
  });

  router.add({
    method: "POST",
    pattern: "/auth/login",
    handler: async (ctx) => {
      const b = asRecord(ctx.body);
      const email = reqStr(b, "email");
      const password = reqStr(b, "password");
      const orgId = typeof b.orgId === "string" ? (b.orgId as OrgId) : undefined;
      const mfaCode = typeof b.mfaCode === "string" ? b.mfaCode : undefined;

      // Brute-force throttle: count every attempt per (remote-IP hash + email).
      // When no client IP is available (e.g. internal tests) the key is empty
      // and the limiter does not throttle.
      const ipHash = remoteHashFrom(ctx.headers) ?? "";
      const loginKey = ipHash ? `${ipHash}:${email.toLowerCase()}` : "";
      if (!loginLimiter.hit(loginKey)) {
        ctx.log.warn("login throttled", { reason: "rate_limited" });
        return json(429, {
          error: { code: "rate_limited", message: "too many login attempts; please try again later" },
        });
      }

      let result;
      try {
        result = await services.auth.login({
          email,
          password,
          ...(orgId ? { orgId } : {}),
          ...(mfaCode ? { mfaCode } : {}),
        });
      } catch (e) {
        if (e instanceof MfaRequiredError) {
          // Password accepted; a TOTP code is required. Not a credential failure,
          // so the counter is not spent and the UI shows a code field.
          return json(200, { status: "mfa_required" });
        }
        throw e;
      }
      // A completed authentication clears the counter so a legitimate user who
      // mistyped a few times is not progressively penalised after succeeding.
      if (loginKey && result.kind !== "org_selection_required") loginLimiter.reset(loginKey);
      if (result.kind === "org_selection_required") {
        return json(200, {
          status: "org_selection_required",
          userId: result.userId,
          options: result.options,
        });
      }
      return json(200, {
        status: "authenticated",
        token: result.token,
        userId: result.userId,
        orgId: result.orgId,
        role: result.role,
      });
    },
  });

  // --- customer account lifecycle (public) --------------------------------
  // Invitation preview + acceptance and password recovery. All anonymous: the
  // caller holds a single-use token, never a session. These create or reset only
  // ordinary tenant identities — they can never grant platform Super Admin.

  // Preview an invitation so the acceptance screen can show who/what it is for.
  router.add({
    method: "GET",
    pattern: "/auth/invitations/:token",
    handler: async (ctx) => {
      const token = ctx.params.token ?? "";
      const preview = await previewInvitation(token);
      if (!preview) return json(404, { error: { code: "not_found", message: "invitation not found" } });
      // Never echo the token or any id the invitee should not hold.
      return json(200, {
        invitation: {
          email: preview.email,
          displayName: preview.displayName,
          role: preview.role,
          orgName: preview.orgName,
          expiresAt: preview.expiresAt,
          valid: preview.valid,
          ...(preview.reason ? { reason: preview.reason } : {}),
        },
      });
    },
  });

  // Accept an invitation: the invitee sets their own password and is activated.
  router.add({
    method: "POST",
    pattern: "/auth/invitations/accept",
    handler: async (ctx) => {
      const ipHash = remoteHashFrom(ctx.headers) ?? "";
      if (!tokenRedeemLimiter.hit(ipHash ? `accept:${ipHash}` : "")) {
        return json(429, { error: { code: "rate_limited", message: "too many attempts; please try again later" } });
      }
      const b = asRecord(ctx.body);
      try {
        const accepted = await acceptInvitation({
          token: reqStr(b, "token"),
          password: reqStr(b, "password"),
          ...(typeof b.displayName === "string" ? { displayName: b.displayName } : {}),
        });
        return json(201, { status: "accepted", email: accepted.email });
      } catch (e) {
        if (e instanceof InvitationError) {
          return json(e.status, { error: { code: "invitation_failed", message: e.message } });
        }
        throw e;
      }
    },
  });

  // Request a password-recovery email. Always returns 200 with no indication of
  // whether the account exists (no enumeration). When email is configured and
  // the account exists, a single-use recovery link is emailed; otherwise the
  // operator CLI remains the fallback for issuing a token.
  router.add({
    method: "POST",
    pattern: "/auth/recover/request",
    handler: async (ctx) => {
      const ipHash = remoteHashFrom(ctx.headers) ?? "";
      if (!tokenRedeemLimiter.hit(ipHash ? `recoverreq:${ipHash}` : "")) {
        return json(429, { error: { code: "rate_limited", message: "too many attempts; please try again later" } });
      }
      const b = asRecord(ctx.body);
      const email = typeof b.email === "string" ? b.email : "";
      if (email) {
        try {
          const issued = await initCustomerRecovery(email);
          if (issued) {
            try {
              await services.email.send(buildRecoveryEmail({ to: issued.email, recoveryUrl: recoveryUrl(issued.token) }));
            } catch (err) {
              services.logger.warn("recovery email threw", { error: err instanceof Error ? err.message : String(err) });
            }
          }
        } catch (err) {
          // Never reveal failure specifics to the caller; log for operators.
          services.logger.warn("recovery request failed", { error: err instanceof Error ? err.message : String(err) });
        }
      }
      // Uniform response regardless of outcome.
      return json(200, { status: "ok" });
    },
  });

  // Consume a recovery token to set a new password. The token is delivered by
  // the recovery email above when email is configured, or by the operator CLI.
  router.add({
    method: "POST",
    pattern: "/auth/recover/consume",
    handler: async (ctx) => {
      const ipHash = remoteHashFrom(ctx.headers) ?? "";
      if (!tokenRedeemLimiter.hit(ipHash ? `recover:${ipHash}` : "")) {
        return json(429, { error: { code: "rate_limited", message: "too many attempts; please try again later" } });
      }
      const b = asRecord(ctx.body);
      try {
        const result = await consumeCustomerRecovery(reqStr(b, "token"), reqStr(b, "newPassword"));
        // Revoke any live sessions for the account whose password just changed.
        await services.sessions.revokeAllForUser(result.userId);
        // Best-effort security notification. Never blocks the reset.
        try {
          const u = await findUserById(result.userId);
          if (u) {
            await services.email.send(buildPasswordChangedEmail({
              to: u.email,
              displayName: u.displayName,
              recoveryUrl: `${consoleBaseUrl()}/#/recover`,
              whenUtc: new Date().toISOString(),
            }));
          }
        } catch (err) {
          services.logger.warn("password-changed notification failed", { error: err instanceof Error ? err.message : String(err) });
        }
        return json(200, { status: "reset" });
      } catch (e) {
        if (e instanceof RecoveryError) {
          return json(e.status, { error: { code: "recovery_failed", message: e.message } });
        }
        throw e;
      }
    },
  });

  // --- platform (super-admin) control plane -------------------------------
  // A SEPARATE authentication surface: platform tokens never mix with tenant
  // tokens (different session store, different sentinel). These routes do not
  // use requireAuth (which resolves a TENANT session); they resolve a platform
  // session explicitly via services.platformAuth.
  const bearerOf = (ctx: RequestContext): string | null => {
    const h = ctx.headers["authorization"];
    const v = Array.isArray(h) ? h[0] : h;
    const m = v ? /^Bearer\s+(.+)$/i.exec(v.trim()) : null;
    return m ? (m[1] ?? null) : null;
  };
  interface PlatformCtx extends RequestContext {
    platform: { sessionId: string; adminId: string; userId: string; email: string };
  }
  const platformActor = (ctx: PlatformCtx) => ({ adminId: ctx.platform.adminId, label: ctx.platform.email });
  const platformAuthed =
    (handler: (ctx: PlatformCtx) => Promise<ReturnType<typeof json>> | ReturnType<typeof json>) =>
    async (ctx: RequestContext) => {
      const token = bearerOf(ctx);
      const resolved = token ? await services.platformAuth.resolve(token) : null;
      if (!resolved) {
        return json(401, { error: { code: "unauthenticated", message: "platform authentication required" } });
      }
      return handler(Object.assign(ctx, { platform: resolved }) as PlatformCtx);
    };

  // Single-use founder bootstrap. Requires the secret token (generated by the
  // platform-bootstrap CLI) and refuses once any platform admin exists.
  router.add({
    method: "POST",
    pattern: "/platform/bootstrap",
    handler: async (ctx) => {
      const b = asRecord(ctx.body);
      try {
        const admin = await consumeBootstrap({
          token: reqStr(b, "token"),
          email: reqStr(b, "email"),
          password: reqStr(b, "password"),
          displayName: reqStr(b, "displayName"),
        });
        return json(201, { status: "provisioned", admin: { id: admin.id, email: admin.email, displayName: admin.displayName } });
      } catch (e) {
        if (e instanceof BootstrapError) {
          return json(e.status, { error: { code: "bootstrap_failed", message: e.message } });
        }
        throw e;
      }
    },
  });

  router.add({
    method: "POST",
    pattern: "/platform/auth/login",
    handler: async (ctx) => {
      const b = asRecord(ctx.body);
      const email = reqStr(b, "email");
      const password = reqStr(b, "password");
      const mfaCode = typeof b.mfaCode === "string" ? b.mfaCode : undefined;
      const ipHash = remoteHashFrom(ctx.headers) ?? "";
      const key = ipHash ? `platform:${ipHash}:${email.toLowerCase()}` : "";
      if (!platformLoginLimiter.hit(key)) {
        ctx.log.warn("platform login throttled", { reason: "rate_limited" });
        return json(429, { error: { code: "rate_limited", message: "too many login attempts; please try again later" } });
      }
      try {
        const { token, admin } = await services.platformAuth.login(email, password, mfaCode);
        if (key) platformLoginLimiter.reset(key);
        return json(200, {
          status: "authenticated",
          token,
          admin: { id: admin.id, email: admin.email, displayName: admin.displayName, isFounder: admin.isFounder, mfaEnabled: admin.mfaEnabled },
        });
      } catch (e) {
        if (e instanceof MfaRequiredError) {
          // Password accepted; the client must supply a TOTP code. Not an error
          // the UI should surface as a credential failure.
          return json(200, { status: "mfa_required" });
        }
        if (e instanceof InvalidPlatformCredentialsError) {
          return json(401, { error: { code: "invalid_credentials", message: e.message } });
        }
        throw e;
      }
    },
  });

  router.add({
    method: "POST",
    pattern: "/platform/auth/logout",
    handler: platformAuthed(async (ctx) => {
      await services.platformAuth.logout(ctx.platform.sessionId);
      return json(200, { ok: true });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/platform/me",
    handler: platformAuthed(async (ctx) => {
      const me = await services.platformAuth.me(ctx.platform.adminId);
      if (!me) return json(404, { error: { code: "not_found", message: "platform admin not found" } });
      return json(200, me);
    }),
  });

  router.add({
    method: "GET",
    pattern: "/platform/overview",
    handler: platformAuthed(async () => json(200, await platformOverview())),
  });

  router.add({
    method: "GET",
    pattern: "/platform/events",
    handler: platformAuthed(async (ctx) => {
      const raw = ctx.query.get("limit");
      const limit = raw ? Number(raw) : 100;
      return json(200, { items: await listPlatformEvents(Number.isFinite(limit) ? limit : 100) });
    }),
  });

  // Map a BootstrapError (used across platform management ops) to a response.
  const platformOp =
    (handler: (ctx: PlatformCtx) => Promise<ReturnType<typeof json>>) =>
    platformAuthed(async (ctx) => {
      try {
        return await handler(ctx);
      } catch (e) {
        if (e instanceof BootstrapError) {
          return json(e.status, { error: { code: "platform_op_failed", message: e.message } });
        }
        throw e;
      }
    });

  // ---- organisation management ----
  router.add({
    method: "GET",
    pattern: "/platform/organizations",
    handler: platformAuthed(async () => json(200, { items: await platformListOrganizations() })),
  });
  router.add({
    method: "POST",
    pattern: "/platform/organizations",
    handler: platformOp(async (ctx) => {
      const b = asRecord(ctx.body);
      const org = await createOrganizationAsPlatform(platformActor(ctx), { name: reqStr(b, "name"), slug: reqStr(b, "slug") });
      return json(201, { organization: org });
    }),
  });
  router.add({
    method: "GET",
    pattern: "/platform/organizations/:id",
    handler: platformAuthed(async (ctx) => {
      const detail = await platformGetOrganizationDetail(ctx.params.id!);
      if (!detail) return json(404, { error: { code: "not_found", message: "organisation not found" } });
      return json(200, { organization: detail });
    }),
  });
  router.add({
    method: "POST",
    pattern: "/platform/organizations/:id",
    handler: platformOp(async (ctx) => {
      const b = asRecord(ctx.body);
      const org = await platformUpdateOrganization(platformActor(ctx), ctx.params.id!, reqStr(b, "name"));
      return json(200, { organization: org });
    }),
  });
  router.add({
    method: "POST",
    pattern: "/platform/organizations/:id/status",
    handler: platformOp(async (ctx) => {
      const b = asRecord(ctx.body);
      const status = reqStr(b, "status") as "active" | "suspended" | "closed";
      const org = await setOrganizationStatus(platformActor(ctx), ctx.params.id!, status);
      return json(200, { organization: org });
    }),
  });

  // ---- user / membership management ----
  router.add({
    method: "POST",
    pattern: "/platform/organizations/:id/users",
    handler: platformOp(async (ctx) => {
      const b = asRecord(ctx.body);
      const user = await inviteUserToOrg(platformActor(ctx), {
        orgId: ctx.params.id!,
        email: reqStr(b, "email"),
        displayName: reqStr(b, "displayName"),
        role: reqStr(b, "role") as Role,
        initialPassword: reqStr(b, "initialPassword"),
      });
      return json(201, { user });
    }),
  });
  router.add({
    method: "POST",
    pattern: "/platform/organizations/:id/users/:userId/role",
    handler: platformOp(async (ctx) => {
      const b = asRecord(ctx.body);
      await platformSetMemberRole(platformActor(ctx), ctx.params.id!, ctx.params.userId!, reqStr(b, "role") as Role);
      return json(200, { ok: true });
    }),
  });
  router.add({
    method: "POST",
    pattern: "/platform/users/:userId/status",
    handler: platformOp(async (ctx) => {
      const b = asRecord(ctx.body);
      await setUserStatus(platformActor(ctx), ctx.params.userId!, reqStr(b, "status") as "active" | "disabled");
      return json(200, { ok: true });
    }),
  });
  router.add({
    method: "POST",
    pattern: "/platform/users/:userId/revoke-sessions",
    handler: platformOp(async (ctx) => {
      const revoked = await revokeUserSessions(platformActor(ctx), ctx.params.userId!);
      return json(200, { ok: true, revoked });
    }),
  });
  router.add({
    method: "GET",
    pattern: "/platform/users/:userId/access-history",
    handler: platformAuthed(async (ctx) =>
      json(200, { items: await userAccessHistory(ctx.params.userId!) }),
    ),
  });

  // ---- product modules ----
  router.add({
    method: "GET",
    pattern: "/platform/modules",
    handler: platformAuthed(async () => json(200, { items: listModules() })),
  });

  // ---- MFA enrolment for the current platform admin ----
  router.add({
    method: "POST",
    pattern: "/platform/mfa/begin",
    handler: platformOp(async (ctx) => json(200, await beginMfaEnrolment(platformActor(ctx)))),
  });
  router.add({
    method: "POST",
    pattern: "/platform/mfa/confirm",
    handler: platformOp(async (ctx) => {
      const b = asRecord(ctx.body);
      await confirmMfaEnrolment(platformActor(ctx), reqStr(b, "code"));
      return json(200, { ok: true, mfaEnabled: true });
    }),
  });
  router.add({
    method: "POST",
    pattern: "/platform/mfa/disable",
    handler: platformOp(async (ctx) => {
      const b = asRecord(ctx.body);
      await disableMfa(platformActor(ctx), reqStr(b, "code"));
      return json(200, { ok: true, mfaEnabled: false });
    }),
  });

  // ---- account recovery (consume a CLI-issued one-time token; public) ----
  router.add({
    method: "POST",
    pattern: "/platform/recovery/consume",
    handler: async (ctx) => {
      const b = asRecord(ctx.body);
      try {
        await consumeRecovery(reqStr(b, "token"), reqStr(b, "newPassword"));
        return json(200, { status: "recovered" });
      } catch (e) {
        if (e instanceof BootstrapError) {
          return json(e.status, { error: { code: "recovery_failed", message: e.message } });
        }
        throw e;
      }
    },
  });

  // --- authenticated ------------------------------------------------------
  const authed = (handler: (ctx: RequestContext & { auth: AuthContext }) => Promise<ReturnType<typeof json>> | ReturnType<typeof json>) =>
    (ctx: RequestContext) => handler(ctx as RequestContext & { auth: AuthContext });

  router.add({
    method: "POST",
    pattern: "/auth/logout",
    requireAuth: true,
    handler: authed(async (ctx) => {
      await services.sessions.revoke(ctx.auth.sessionId as never);
      return json(200, { ok: true });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/me",
    requireAuth: true,
    handler: authed((ctx) =>
      json(200, {
        userId: ctx.auth.userId,
        orgId: ctx.auth.orgId,
        role: ctx.auth.role,
      }),
    ),
  });

  // --- self-service MFA (the signed-in customer's own second factor) ------
  // Scoped to ctx.auth.userId: a user can only ever enrol/confirm/disable their
  // OWN authenticator. No RBAC role is required (it is personal security), and
  // it touches only user_mfa for that user.
  router.add({
    method: "GET",
    pattern: "/auth/mfa",
    requireAuth: true,
    handler: authed(async (ctx) => {
      const state = await userMfaState(ctx.auth.userId);
      return json(200, { mfa: state });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/auth/mfa/begin",
    requireAuth: true,
    handler: authed(async (ctx) => {
      const enrolment = await beginUserMfaEnrolment(ctx.auth.userId);
      return json(200, { enrolment });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/auth/mfa/confirm",
    requireAuth: true,
    handler: authed(async (ctx) => {
      const b = asRecord(ctx.body);
      await confirmUserMfaEnrolment(ctx.auth.userId, reqStr(b, "code"));
      // Best-effort security notification. Never blocks the MFA operation.
      try {
        const u = await findUserById(ctx.auth.userId);
        if (u) {
          await services.email.send(buildMfaEnabledEmail({
            to: u.email,
            displayName: u.displayName,
            recoveryUrl: `${consoleBaseUrl()}/#/recover`,
            whenUtc: new Date().toISOString(),
          }));
        }
      } catch (err) {
        services.logger.warn("mfa-enabled notification failed", { error: err instanceof Error ? err.message : String(err) });
      }
      return json(200, { mfa: { enabled: true, pending: false } });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/auth/mfa/disable",
    requireAuth: true,
    handler: authed(async (ctx) => {
      await disableUserMfa(ctx.auth.userId);
      return json(200, { mfa: { enabled: false, pending: false } });
    }),
  });

  // --- assets -------------------------------------------------------------
  router.add({
    method: "GET",
    pattern: "/assets",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", assetResource(ctx.auth.orgId));
      const kind = ctx.query.get("kind") as AssetKind | null;
      const status = ctx.query.get("status");
      const filter: Parameters<typeof listAssets>[1] = {};
      if (kind && (ASSET_KINDS as readonly string[]).includes(kind)) filter.kind = kind;
      if (status === "active" || status === "archived") filter.status = status;
      const assets = await listAssets(ctx.auth.tenant, filter);
      return json(200, { assets: assets.map(assetView) });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/assets",
    requireAuth: true,
    handler: authed(async (ctx) => {
      const b = asRecord(ctx.body);
      const kind = reqStr(b, "kind") as AssetKind;
      if (!(ASSET_KINDS as readonly string[]).includes(kind)) {
        throw new ValidationError(`invalid asset kind: ${kind}`);
      }
      const name = reqStr(b, "name");
      const identifier = reqStr(b, "identifier");
      const classification = (typeof b.classification === "string" ? b.classification : "internal") as AssetClassification;
      authorize(ctx.auth.subject, "create", assetResource(ctx.auth.orgId, classification));
      const asset = await createAsset(ctx.auth.tenant, { kind, name, identifier, classification });
      await appendAudit(ctx.auth.tenant, {
        actor: ctx.auth.principal,
        action: "asset:create",
        resourceType: "asset",
        resourceId: asset.id,
        outcome: "success",
      });
      await recordEvent(ctx.auth.tenant, { type: "asset.created", payload: { id: asset.id, kind } });
      return json(201, { asset: assetView(asset) });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/assets/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      const asset = await getAsset(ctx.auth.tenant, ctx.params.id! as never);
      if (!asset) throw new NotFoundError("asset not found");
      authorize(ctx.auth.subject, "read", assetResource(ctx.auth.orgId, asset.classification));
      return json(200, { asset: assetView(asset) });
    }),
  });

  router.add({
    method: "PATCH",
    pattern: "/assets/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      const existing = await getAsset(ctx.auth.tenant, ctx.params.id! as never);
      if (!existing) throw new NotFoundError("asset not found");
      authorize(ctx.auth.subject, "update", assetResource(ctx.auth.orgId, existing.classification));
      const b = asRecord(ctx.body);
      const patch: Parameters<typeof updateAsset>[2] = {};
      if (typeof b.name === "string") patch.name = b.name;
      if (typeof b.classification === "string") patch.classification = b.classification as AssetClassification;
      if (typeof b.metadata === "object" && b.metadata !== null) patch.metadata = b.metadata as Record<string, unknown>;
      const asset = await updateAsset(ctx.auth.tenant, existing.id, patch);
      await appendAudit(ctx.auth.tenant, {
        actor: ctx.auth.principal,
        action: "asset:update",
        resourceType: "asset",
        resourceId: asset.id,
      });
      return json(200, { asset: assetView(asset) });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/assets/:id/archive",
    requireAuth: true,
    handler: authed(async (ctx) => {
      const existing = await getAsset(ctx.auth.tenant, ctx.params.id! as never);
      if (!existing) throw new NotFoundError("asset not found");
      authorize(ctx.auth.subject, "update", assetResource(ctx.auth.orgId, existing.classification));
      const asset = await archiveAsset(ctx.auth.tenant, existing.id);
      await appendAudit(ctx.auth.tenant, {
        actor: ctx.auth.principal,
        action: "asset:archive",
        resourceType: "asset",
        resourceId: asset.id,
      });
      return json(200, { asset: assetView(asset) });
    }),
  });

  // --- audit --------------------------------------------------------------
  router.add({
    method: "GET",
    pattern: "/audit",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", { type: "audit", attributes: { orgId: ctx.auth.orgId } });
      const entries = await queryAudit(ctx.auth.tenant, {});
      return json(200, { entries });
    }),
  });

  // --- Proof: dashboard overview -----------------------------------------
  router.add({
    method: "GET",
    pattern: "/proof/overview",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", evidenceResource(ctx.auth.orgId));
      const pctx = ctx.auth.tenant;
      const [score, page, active] = await Promise.all([
        proofScore(pctx),
        listEvidence(pctx, { limit: 500 }),
        getActiveKey(pctx),
      ]);
      const byStatus: Record<string, number> = { open: 0, fixed: 0, accepted: 0 };
      for (const e of page.items) byStatus[e.status] = (byStatus[e.status] ?? 0) + 1;
      const freshness = freshnessSummary(page.items.map((e) => e.createdAt));
      return json(200, {
        score: {
          modelVersion: score.modelVersion,
          score: score.score,
          findings: score.findings,
          openProven: score.openProven,
          verifiedFixed: score.verifiedFixed,
          evidenceCoverage: score.evidenceCoverage,
          bySeverity: score.bySeverity,
        },
        freshness,
        totals: { evidence: page.total, byStatus },
        signingKey: active ? { id: active.id, status: active.status, createdAt: active.createdAt } : null,
      });
    }),
  });

  // --- Proof: evidence repository ----------------------------------------
  router.add({
    method: "GET",
    pattern: "/proof/evidence",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", evidenceResource(ctx.auth.orgId));
      const page = await listEvidence(ctx.auth.tenant, parseEvidenceFilter(ctx.query));
      return json(200, {
        evidence: page.items.map(evidenceSummary),
        total: page.total,
        limit: page.limit,
        offset: page.offset,
      });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/proof/evidence",
    requireAuth: true,
    handler: authed(async (ctx) => {
      const b = asRecord(ctx.body);
      const source = reqStr(b, "source") as EvidenceSource;
      if (!(EVIDENCE_SOURCES as readonly string[]).includes(source)) {
        throw new ValidationError(`invalid evidence source: ${source}`);
      }
      if (typeof b.record !== "object" || b.record === null) {
        throw new ValidationError("'record' (offensor.evidence/v1, unsigned) is required");
      }
      const classification = (typeof b.classification === "string" ? b.classification : "confidential") as Classification;
      authorize(ctx.auth.subject, "create", evidenceResource(ctx.auth.orgId, classification));
      const stored = await ingestEvidence(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        {
          source,
          record: b.record as UnsignedEvidenceRecord,
          classification,
          ...(typeof b.assetId === "string" ? { assetId: b.assetId } : {}),
        },
      );
      return json(201, { evidence: evidenceDetail(stored) });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/proof/evidence/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      const stored = await getEvidence(ctx.auth.tenant, ctx.params.id!);
      if (!stored) throw new NotFoundError("evidence not found");
      authorize(ctx.auth.subject, "read", evidenceResource(ctx.auth.orgId, stored.classification));
      return json(200, { evidence: evidenceDetail(stored) });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/proof/evidence/:id/verify",
    requireAuth: true,
    handler: authed(async (ctx) => {
      const stored = await getEvidence(ctx.auth.tenant, ctx.params.id!);
      if (!stored) throw new NotFoundError("evidence not found");
      authorize(ctx.auth.subject, "read", evidenceResource(ctx.auth.orgId, stored.classification));
      const result = await verifyEvidence(ctx.auth.tenant, ctx.params.id!);
      return json(200, { verification: result });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/proof/findings/:findingId/versions",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", evidenceResource(ctx.auth.orgId));
      const versions = await listVersions(ctx.auth.tenant, ctx.params.findingId!);
      if (versions.length === 0) throw new NotFoundError("finding not found");
      return json(200, { versions: versions.map(evidenceSummary) });
    }),
  });

  // --- Proof: retests -----------------------------------------------------
  router.add({
    method: "GET",
    pattern: "/proof/findings/:findingId/retests",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", { type: "finding", attributes: { orgId: ctx.auth.orgId } });
      const retests = await listRetests(ctx.auth.tenant, ctx.params.findingId!);
      return json(200, { retests });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/proof/findings/:findingId/retests",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "create", { type: "finding", attributes: { orgId: ctx.auth.orgId } });
      const b = asRecord(ctx.body);
      if (typeof b.passed !== "boolean") throw new ValidationError("'passed' (boolean) is required");
      const entry = await addRetest(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.findingId!,
        {
          passed: b.passed,
          ...(typeof b.round === "number" ? { round: b.round } : {}),
          ...(typeof b.notes === "string" ? { notes: b.notes } : {}),
        },
      );
      return json(201, { retest: entry });
    }),
  });

  // --- Proof: score, frameworks, mapping ---------------------------------
  router.add({
    method: "GET",
    pattern: "/proof/score",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", evidenceResource(ctx.auth.orgId));
      const score = await proofScore(ctx.auth.tenant);
      return json(200, { score });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/proof/frameworks",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", evidenceResource(ctx.auth.orgId));
      const frameworks = await listFrameworks(ctx.auth.tenant);
      return json(200, { frameworks });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/proof/mapping",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", evidenceResource(ctx.auth.orgId));
      const mapping = await controlMapping(ctx.auth.tenant);
      return json(200, { mapping });
    }),
  });

  // --- Proof: signing-key management (admin/owner) -----------------------
  router.add({
    method: "GET",
    pattern: "/proof/keys",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "manage", evidenceResource(ctx.auth.orgId));
      const keys = await listKeys(ctx.auth.tenant);
      return json(200, { keys });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/proof/keys/rotate",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "manage", evidenceResource(ctx.auth.orgId));
      const result = await rotateKey({ ...ctx.auth.tenant, principal: ctx.auth.principal });
      return json(200, result);
    }),
  });

  router.add({
    method: "POST",
    pattern: "/proof/keys/:id/revoke",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "manage", evidenceResource(ctx.auth.orgId));
      const key = await revokeKey({ ...ctx.auth.tenant, principal: ctx.auth.principal }, ctx.params.id!);
      if (!key) throw new NotFoundError("signing key not found");
      return json(200, { key });
    }),
  });

  // --- Proof: export packages --------------------------------------------
  router.add({
    method: "GET",
    pattern: "/proof/exports",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", evidenceResource(ctx.auth.orgId));
      const exports = await listExports(ctx.auth.tenant);
      return json(200, { exports });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/proof/exports",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", evidenceResource(ctx.auth.orgId));
      const b = ctx.body && typeof ctx.body === "object" ? (ctx.body as Record<string, unknown>) : {};
      const filter = (typeof b.filter === "object" && b.filter !== null ? b.filter : {}) as Parameters<typeof buildPackage>[1];
      const { id, package: pkg } = await buildPackage(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        filter,
      );
      return json(201, { id, manifest: pkg.manifest, package: pkg, serialized: serializePackage(pkg) });
    }),
  });

  // --- Engine: authorisation scopes --------------------------------------
  router.add({
    method: "GET",
    pattern: "/engine/scopes",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", assessmentResource(ctx.auth.orgId));
      const scopes = await listScopes(ctx.auth.tenant);
      return json(200, { scopes });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/engine/scopes",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "create", assessmentResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const domains = Array.isArray(b.domains) ? (b.domains as string[]) : [];
      const targets = Array.isArray(b.targets) ? (b.targets as ScopeTarget[]) : [];
      const scope = await createScope({ ...ctx.auth.tenant, principal: ctx.auth.principal }, {
        name: reqStr(b, "name"),
        domains,
        targets,
        ...(typeof b.description === "string" ? { description: b.description } : {}),
        ...(typeof b.allowAiTesting === "boolean" ? { allowAiTesting: b.allowAiTesting } : {}),
        ...(typeof b.windowStart === "string" ? { windowStart: b.windowStart } : {}),
        ...(typeof b.windowEnd === "string" ? { windowEnd: b.windowEnd } : {}),
      });
      return json(201, { scope });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/engine/scopes/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", assessmentResource(ctx.auth.orgId));
      const scope = await getScope(ctx.auth.tenant, ctx.params.id!);
      if (!scope) throw new NotFoundError("scope not found");
      return json(200, { scope });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/engine/scopes/:id/approve",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", assessmentResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const approver = typeof b.authorizedBy === "string" && b.authorizedBy.trim() !== ""
        ? b.authorizedBy
        : ctx.auth.principal.label;
      const scope = await approveScope({ ...ctx.auth.tenant, principal: ctx.auth.principal }, ctx.params.id!, approver);
      return json(200, { scope });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/engine/scopes/:id/revoke",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", assessmentResource(ctx.auth.orgId));
      const scope = await revokeScope({ ...ctx.auth.tenant, principal: ctx.auth.principal }, ctx.params.id!);
      return json(200, { scope });
    }),
  });

  // --- Engine: assessment runs -------------------------------------------
  router.add({
    method: "GET",
    pattern: "/engine/runs",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", assessmentResource(ctx.auth.orgId));
      const runs = await listRuns(ctx.auth.tenant);
      return json(200, { runs, domains: DOMAIN_LABELS });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/engine/runs",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "create", assessmentResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const target = asRecord(b.target);
      const run = await createRun({ ...ctx.auth.tenant, principal: ctx.auth.principal }, {
        scopeId: reqStr(b, "scopeId"),
        name: reqStr(b, "name"),
        domain: reqStr(b, "domain"),
        target: {
          identifier: reqStr(target, "identifier"),
          ...(typeof target.assetId === "string" ? { assetId: target.assetId } : {}),
          ...(target.metadata && typeof target.metadata === "object"
            ? { metadata: target.metadata as Record<string, unknown> }
            : {}),
        },
      });
      return json(201, { run });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/engine/runs/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", assessmentResource(ctx.auth.orgId));
      const run = await getRun(ctx.auth.tenant, ctx.params.id!);
      if (!run) throw new NotFoundError("run not found");
      const [steps, findings] = await Promise.all([
        listSteps(ctx.auth.tenant, ctx.params.id!),
        listRunFindings(ctx.auth.tenant, ctx.params.id!),
      ]);
      return json(200, { run, steps, findings });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/engine/runs/:id/execute",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "run", assessmentResource(ctx.auth.orgId));
      const result = await executeRun({ ...ctx.auth.tenant, principal: ctx.auth.principal }, ctx.params.id!);
      return json(200, result);
    }),
  });

  router.add({
    method: "POST",
    pattern: "/engine/runs/:id/stop",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", assessmentResource(ctx.auth.orgId));
      const run = await requestStop({ ...ctx.auth.tenant, principal: ctx.auth.principal }, ctx.params.id!);
      return json(200, { run });
    }),
  });

  // --- Arena: campaigns ---------------------------------------------------
  router.add({
    method: "GET",
    pattern: "/arena/campaigns",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", arenaResource(ctx.auth.orgId));
      const campaigns = await listCampaigns(ctx.auth.tenant);
      return json(200, { campaigns });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/arena/campaigns",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "create", arenaResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const campaign = await createCampaign({ ...ctx.auth.tenant, principal: ctx.auth.principal }, {
        name: reqStr(b, "name"),
        ...(typeof b.description === "string" ? { description: b.description } : {}),
        ...(Array.isArray(b.domains) ? { domains: b.domains as string[] } : {}),
      });
      return json(201, { campaign });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/arena/campaigns/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", arenaResource(ctx.auth.orgId));
      const campaign = await getCampaign(ctx.auth.tenant, ctx.params.id!);
      if (!campaign) throw new NotFoundError("campaign not found");
      const [runs, snapshots] = await Promise.all([
        listCampaignRuns(ctx.auth.tenant, ctx.params.id!),
        listSnapshots(ctx.auth.tenant, { campaignId: ctx.params.id! }),
      ]);
      return json(200, { campaign, runs, snapshots });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/arena/campaigns/:id/runs",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", arenaResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const link = await addRun({ ...ctx.auth.tenant, principal: ctx.auth.principal }, ctx.params.id!, reqStr(b, "runId"));
      return json(201, { link });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/arena/campaigns/:id/close",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", arenaResource(ctx.auth.orgId));
      const campaign = await closeCampaign({ ...ctx.auth.tenant, principal: ctx.auth.principal }, ctx.params.id!);
      return json(200, { campaign });
    }),
  });

  // --- Arena: snapshots, trend, benchmark --------------------------------
  router.add({
    method: "GET",
    pattern: "/arena/snapshots",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", arenaResource(ctx.auth.orgId));
      const snapshots = await listSnapshots(ctx.auth.tenant, {});
      const [latest, trend] = await Promise.all([
        latestSnapshot(ctx.auth.tenant),
        postureTrend(ctx.auth.tenant),
      ]);
      return json(200, { snapshots, latest, trend });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/arena/snapshots",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "create", arenaResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const snapshot = await captureSnapshot({ ...ctx.auth.tenant, principal: ctx.auth.principal }, {
        ...(typeof b.campaignId === "string" ? { campaignId: b.campaignId } : {}),
      });
      return json(201, { snapshot });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/arena/benchmark",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", arenaResource(ctx.auth.orgId));
      const benchmark = await computeBenchmark(ctx.auth.tenant);
      return json(200, { benchmark });
    }),
  });

  // --- Forecast ----------------------------------------------------------
  router.add({
    method: "GET",
    pattern: "/forecast",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", forecastResource(ctx.auth.orgId));
      const forecasts = await listForecasts(ctx.auth.tenant);
      return json(200, { forecasts, latest: forecasts[0] ?? null });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/forecast",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "create", forecastResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const horizonDays = typeof b.horizonDays === "number" ? b.horizonDays : undefined;
      const forecast = await generateForecast(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        horizonDays !== undefined ? { horizonDays } : {},
      );
      return json(201, { forecast });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/forecast/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", forecastResource(ctx.auth.orgId));
      const forecast = await getForecast(ctx.auth.tenant, ctx.params.id!);
      if (!forecast) throw new NotFoundError("forecast not found");
      return json(200, { forecast });
    }),
  });

  // --- Compliance Hub ----------------------------------------------------
  router.add({
    method: "GET",
    pattern: "/compliance/status",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", complianceResource(ctx.auth.orgId));
      const includeAllParam = ctx.query.get("includeAll");
      const includeAll = includeAllParam === "true" || includeAllParam === "1";
      const status = await computeComplianceStatus(ctx.auth.tenant, { includeAll });
      return json(200, { status });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/compliance/adoptions",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", complianceResource(ctx.auth.orgId));
      const adoptions = await listAdoptions(ctx.auth.tenant);
      return json(200, { adoptions });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/compliance/adoptions",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "create", complianceResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const adoption = await adoptFramework(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        reqStr(b, "frameworkId"),
      );
      return json(201, { adoption });
    }),
  });

  router.add({
    method: "DELETE",
    pattern: "/compliance/adoptions/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", complianceResource(ctx.auth.orgId));
      const adoption = await archiveAdoption(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.id!,
      );
      return json(200, { adoption });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/compliance/assignments",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", complianceResource(ctx.auth.orgId));
      const frameworkId = ctx.query.get("frameworkId") ?? undefined;
      const assignments = await listAssignments(ctx.auth.tenant, frameworkId);
      return json(200, { assignments });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/compliance/assignments",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", complianceResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const assignment = await assignControlOwner(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        {
          frameworkId: reqStr(b, "frameworkId"),
          controlRef: reqStr(b, "controlRef"),
          ...(typeof b.ownerUserId === "string" ? { ownerUserId: b.ownerUserId } : {}),
          ...(typeof b.note === "string" ? { note: b.note } : {}),
        },
      );
      return json(201, { assignment });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/compliance/assessments",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", complianceResource(ctx.auth.orgId));
      const frameworkId = ctx.query.get("frameworkId") ?? undefined;
      const assessments = await listAssessments(ctx.auth.tenant, frameworkId);
      return json(200, { assessments });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/compliance/assessments",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "create", complianceResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const assessment = await captureAssessment(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        reqStr(b, "frameworkId"),
      );
      return json(201, { assessment });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/compliance/assessments/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", complianceResource(ctx.auth.orgId));
      const assessment = await getAssessment(ctx.auth.tenant, ctx.params.id!);
      if (!assessment) throw new NotFoundError("assessment not found");
      return json(200, { assessment });
    }),
  });

  // --- Trust Centre ------------------------------------------------------
  router.add({
    method: "GET",
    pattern: "/trust/profile",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", trustResource(ctx.auth.orgId));
      const profile = await getTrustProfile(ctx.auth.tenant);
      return json(200, { profile });
    }),
  });

  router.add({
    method: "PUT",
    pattern: "/trust/profile",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", trustResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const profile = await upsertTrustProfile(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        {
          ...(typeof b.legalName === "string" ? { legalName: b.legalName } : {}),
          ...(typeof b.statement === "string" ? { statement: b.statement } : {}),
          ...(typeof b.contactEmail === "string" ? { contactEmail: b.contactEmail } : {}),
          ...(typeof b.published === "boolean" ? { published: b.published } : {}),
        },
      );
      return json(200, { profile });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/trust/authorizations",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", trustResource(ctx.auth.orgId));
      const summary = await listAuthorizations(ctx.auth.tenant);
      return json(200, summary);
    }),
  });

  router.add({
    method: "GET",
    pattern: "/trust/risk-acceptances",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", trustResource(ctx.auth.orgId));
      const acceptances = await listRiskAcceptances(ctx.auth.tenant);
      return json(200, { acceptances });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/trust/risk-acceptances",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "create", trustResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const acceptance = await acceptRisk(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        {
          findingId: reqStr(b, "findingId"),
          title: reqStr(b, "title"),
          reason: reqStr(b, "reason"),
          ...(typeof b.evidenceId === "string" ? { evidenceId: b.evidenceId } : {}),
          ...(typeof b.expiresAt === "string" ? { expiresAt: b.expiresAt } : {}),
        },
      );
      return json(201, { acceptance });
    }),
  });

  router.add({
    method: "DELETE",
    pattern: "/trust/risk-acceptances/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", trustResource(ctx.auth.orgId));
      const acceptance = await withdrawRiskAcceptance(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.id!,
      );
      return json(200, { acceptance });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/trust/assurance",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", trustResource(ctx.auth.orgId));
      const documents = await listAssuranceDocs(ctx.auth.tenant);
      return json(200, { documents });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/trust/assurance",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "create", trustResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const document = await generateAssuranceDoc(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        typeof b.title === "string" ? b.title : undefined,
      );
      return json(201, { document });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/trust/assurance/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", trustResource(ctx.auth.orgId));
      const document = await getAssuranceDoc(ctx.auth.tenant, ctx.params.id!);
      if (!document) throw new NotFoundError("assurance document not found");
      return json(200, { document });
    }),
  });

  // --- Elite (engagements) -----------------------------------------------
  router.add({
    method: "GET",
    pattern: "/elite/engagements",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", eliteResource(ctx.auth.orgId));
      const engagements = await listEngagements(ctx.auth.tenant);
      return json(200, { engagements });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/elite/engagements",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "create", eliteResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const engagement = await createEngagement(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        {
          name: reqStr(b, "name"),
          ...(typeof b.type === "string" ? { type: b.type as EngagementType } : {}),
          ...(typeof b.clientReference === "string" ? { clientReference: b.clientReference } : {}),
          ...(typeof b.summary === "string" ? { summary: b.summary } : {}),
          ...(typeof b.leadUserId === "string" ? { leadUserId: b.leadUserId } : {}),
          ...(Array.isArray(b.scopeIds) ? { scopeIds: b.scopeIds.filter((s): s is string => typeof s === "string") } : {}),
        },
      );
      return json(201, { engagement });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/elite/engagements/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", eliteResource(ctx.auth.orgId));
      const overview = await engagementOverview(ctx.auth.tenant, ctx.params.id!);
      if (!overview) throw new NotFoundError("engagement not found");
      return json(200, { overview });
    }),
  });

  router.add({
    method: "PATCH",
    pattern: "/elite/engagements/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", eliteResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const engagement = await updateEngagement(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.id!,
        {
          ...(typeof b.name === "string" ? { name: b.name } : {}),
          ...(typeof b.clientReference === "string" ? { clientReference: b.clientReference } : {}),
          ...(typeof b.summary === "string" ? { summary: b.summary } : {}),
          ...(typeof b.leadUserId === "string" || b.leadUserId === null ? { leadUserId: b.leadUserId as string | null } : {}),
          ...(Array.isArray(b.scopeIds) ? { scopeIds: b.scopeIds.filter((s): s is string => typeof s === "string") } : {}),
        },
      );
      return json(200, { engagement });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/elite/engagements/:id/advance",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", eliteResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const engagement = await advanceEngagement(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.id!,
        reqStr(b, "status") as EngagementStatus,
      );
      return json(200, { engagement });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/elite/engagements/:id/milestones",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", eliteResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const milestone = await addMilestone(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        {
          engagementId: ctx.params.id!,
          title: reqStr(b, "title"),
          ...(typeof b.dueAt === "string" ? { dueAt: b.dueAt } : {}),
        },
      );
      return json(201, { milestone });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/elite/milestones/:id/status",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", eliteResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const milestone = await setMilestoneStatus(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.id!,
        reqStr(b, "status") as MilestoneStatus,
      );
      return json(200, { milestone });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/elite/engagements/:id/deliverables",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", eliteResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const deliverable = await addDeliverable(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        {
          engagementId: ctx.params.id!,
          title: reqStr(b, "title"),
          ...(typeof b.kind === "string" ? { kind: b.kind as DeliverableKind } : {}),
          ...(typeof b.summary === "string" ? { summary: b.summary } : {}),
          ...(Array.isArray(b.evidenceIds) ? { evidenceIds: b.evidenceIds.filter((s): s is string => typeof s === "string") } : {}),
        },
      );
      return json(201, { deliverable });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/elite/deliverables/:id/status",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", eliteResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const deliverable = await setDeliverableStatus(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.id!,
        reqStr(b, "status") as DeliverableStatus,
      );
      return json(200, { deliverable });
    }),
  });

  // --- Labs (research & advisory library) --------------------------------
  router.add({
    method: "GET",
    pattern: "/labs/advisories",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", labsResource(ctx.auth.orgId));
      const status = ctx.query.get("status");
      const category = ctx.query.get("category");
      const domain = ctx.query.get("domain");
      const advisories = await listAdvisories(ctx.auth.tenant, {
        ...(status ? { status: status as AdvisoryStatus } : {}),
        ...(category ? { category: category as AdvisoryCategory } : {}),
        ...(domain ? { domain } : {}),
      });
      return json(200, { advisories });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/labs/stats",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", labsResource(ctx.auth.orgId));
      const stats = await libraryStats(ctx.auth.tenant);
      return json(200, { stats });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/labs/advisories/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", labsResource(ctx.auth.orgId));
      const advisory = await getAdvisory(ctx.auth.tenant, ctx.params.id!);
      if (!advisory) throw new NotFoundError("advisory not found");
      return json(200, { advisory });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/labs/advisories",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "create", labsResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const advisory = await createAdvisory(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        {
          title: reqStr(b, "title"),
          ...(typeof b.category === "string" ? { category: b.category as AdvisoryCategory } : {}),
          ...(typeof b.severity === "string" ? { severity: b.severity as Severity } : {}),
          ...(Array.isArray(b.domains) ? { domains: b.domains.filter((s): s is string => typeof s === "string") } : {}),
          ...(typeof b.summary === "string" ? { summary: b.summary } : {}),
          ...(typeof b.body === "string" ? { body: b.body } : {}),
          ...(Array.isArray(b.references) ? { references: b.references as AdvisoryReference[] } : {}),
          ...(Array.isArray(b.evidenceIds) ? { evidenceIds: b.evidenceIds.filter((s): s is string => typeof s === "string") } : {}),
          ...(Array.isArray(b.tags) ? { tags: b.tags.filter((s): s is string => typeof s === "string") } : {}),
        },
      );
      return json(201, { advisory });
    }),
  });

  router.add({
    method: "PATCH",
    pattern: "/labs/advisories/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", labsResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const advisory = await updateAdvisory(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.id!,
        {
          ...(typeof b.title === "string" ? { title: b.title } : {}),
          ...(typeof b.category === "string" ? { category: b.category as AdvisoryCategory } : {}),
          ...(typeof b.severity === "string" ? { severity: b.severity as Severity } : {}),
          ...(Array.isArray(b.domains) ? { domains: b.domains.filter((s): s is string => typeof s === "string") } : {}),
          ...(typeof b.summary === "string" ? { summary: b.summary } : {}),
          ...(typeof b.body === "string" ? { body: b.body } : {}),
          ...(Array.isArray(b.references) ? { references: b.references as AdvisoryReference[] } : {}),
          ...(Array.isArray(b.evidenceIds) ? { evidenceIds: b.evidenceIds.filter((s): s is string => typeof s === "string") } : {}),
          ...(Array.isArray(b.tags) ? { tags: b.tags.filter((s): s is string => typeof s === "string") } : {}),
        },
      );
      return json(200, { advisory });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/labs/advisories/:id/status",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", labsResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const advisory = await setAdvisoryStatus(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.id!,
        reqStr(b, "status") as AdvisoryStatus,
      );
      return json(200, { advisory });
    }),
  });

  // --- Sovereign (data residency & sovereign-deployment governance) -------
  router.add({
    method: "GET",
    pattern: "/sovereign/posture",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", sovereignResource(ctx.auth.orgId));
      const posture = await sovereigntyPosture(ctx.auth.tenant);
      return json(200, { posture });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/sovereign/profile",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", sovereignResource(ctx.auth.orgId));
      const profile = await getResidencyProfile(ctx.auth.tenant);
      return json(200, { profile });
    }),
  });

  router.add({
    method: "PUT",
    pattern: "/sovereign/profile",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", sovereignResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const profile = await upsertResidencyProfile(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        {
          ...(typeof b.residencyRegion === "string" || b.residencyRegion === null ? { residencyRegion: b.residencyRegion as string | null } : {}),
          ...(typeof b.deploymentModel === "string" ? { deploymentModel: b.deploymentModel as DeploymentModel } : {}),
          ...(typeof b.encryptionPosture === "string" ? { encryptionPosture: b.encryptionPosture as EncryptionPosture } : {}),
          ...(typeof b.dataClassification === "string" ? { dataClassification: b.dataClassification as DataClassification } : {}),
          ...(typeof b.attested === "boolean" ? { attested: b.attested } : {}),
          ...(typeof b.notes === "string" || b.notes === null ? { notes: b.notes as string | null } : {}),
        },
      );
      return json(200, { profile });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/sovereign/processing",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", sovereignResource(ctx.auth.orgId));
      const records = await listProcessingRecords(ctx.auth.tenant);
      return json(200, { records });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/sovereign/processing",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "create", sovereignResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const record = await addProcessingRecord(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        {
          dataCategory: reqStr(b, "dataCategory"),
          ...(typeof b.purpose === "string" ? { purpose: b.purpose } : {}),
          ...(typeof b.residencyRegion === "string" ? { residencyRegion: b.residencyRegion } : {}),
          ...(typeof b.legalBasis === "string" ? { legalBasis: b.legalBasis } : {}),
          ...(typeof b.retentionDays === "number" ? { retentionDays: b.retentionDays } : {}),
          ...(typeof b.containsPii === "boolean" ? { containsPii: b.containsPii } : {}),
        },
      );
      return json(201, { record });
    }),
  });

  router.add({
    method: "PATCH",
    pattern: "/sovereign/processing/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", sovereignResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const record = await updateProcessingRecord(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.id!,
        {
          ...(typeof b.dataCategory === "string" ? { dataCategory: b.dataCategory } : {}),
          ...(typeof b.purpose === "string" ? { purpose: b.purpose } : {}),
          ...(typeof b.residencyRegion === "string" ? { residencyRegion: b.residencyRegion } : {}),
          ...(typeof b.legalBasis === "string" ? { legalBasis: b.legalBasis } : {}),
          ...(typeof b.retentionDays === "number" ? { retentionDays: b.retentionDays } : {}),
          ...(typeof b.containsPii === "boolean" ? { containsPii: b.containsPii } : {}),
        },
      );
      return json(200, { record });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/sovereign/subprocessors",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", sovereignResource(ctx.auth.orgId));
      const subprocessors = await listSubprocessors(ctx.auth.tenant);
      return json(200, { subprocessors });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/sovereign/subprocessors",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "create", sovereignResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const subprocessor = await addSubprocessor(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        {
          name: reqStr(b, "name"),
          ...(typeof b.purpose === "string" ? { purpose: b.purpose } : {}),
          ...(typeof b.region === "string" ? { region: b.region } : {}),
        },
      );
      return json(201, { subprocessor });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/sovereign/subprocessors/:id/status",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", sovereignResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const subprocessor = await setSubprocessorStatus(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.id!,
        reqStr(b, "status") as SubprocessorStatus,
      );
      return json(200, { subprocessor });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/sovereign/deployment-config",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", sovereignResource(ctx.auth.orgId));
      const config = await renderDeploymentConfig(ctx.auth.tenant);
      return json(200, { config });
    }),
  });

  // --- Partners (portfolio + customer-controlled delegation) --------------
  // Cross-tenant access is gated INSIDE the service layer (link + delegation +
  // Sovereign boundary) and audited in the customer tenant. RBAC here only
  // governs who, within the caller's own org, may drive these flows.

  // Partner-side: my portfolio of linked customers.
  router.add({
    method: "GET",
    pattern: "/partners/portfolio",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", partnersResource(ctx.auth.orgId));
      const portfolio = await partnerPortfolio({ ...ctx.auth.tenant, principal: ctx.auth.principal });
      return json(200, { portfolio });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/partners/customers",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", partnersResource(ctx.auth.orgId));
      const links = await listPartnerCustomers(ctx.auth.tenant);
      return json(200, { links });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/partners/links",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "create", partnersResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const link = await requestPartnerLink({ ...ctx.auth.tenant, principal: ctx.auth.principal }, reqStr(b, "customerOrgId"));
      return json(201, { link });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/partners/links/:id/revoke",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", partnersResource(ctx.auth.orgId));
      const link = await revokePartnerLink({ ...ctx.auth.tenant, principal: ctx.auth.principal }, ctx.params.id!);
      return json(200, { link });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/partners/benchmark",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", partnersResource(ctx.auth.orgId));
      const benchmark = await portfolioBenchmark({ ...ctx.auth.tenant, principal: ctx.auth.principal });
      return json(200, { benchmark });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/partners/delegations",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", partnersResource(ctx.auth.orgId));
      const delegations = await listDelegationsForPartner(ctx.auth.tenant);
      return json(200, { delegations });
    }),
  });

  // Delegated read of a linked customer's evidence (gated + audited internally).
  router.add({
    method: "GET",
    pattern: "/partners/customers/:orgId/evidence",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", partnersResource(ctx.auth.orgId));
      const findingId = ctx.query.get("findingId");
      const result = await accessCustomerEvidence(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        { customerOrgId: ctx.params.orgId!, ...(findingId ? { findingId } : {}) },
      );
      return json(200, { result });
    }),
  });

  // Customer-side: partners linked to me, and my delegations / history.
  router.add({
    method: "GET",
    pattern: "/partners/incoming",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", partnersResource(ctx.auth.orgId));
      const links = await listCustomerPartners(ctx.auth.tenant);
      return json(200, { links });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/partners/incoming/:id/approve",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", partnersResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const scopes = Array.isArray(b.portfolioScopes)
        ? b.portfolioScopes.filter((s): s is PortfolioScope => typeof s === "string")
        : undefined;
      const link = await approvePartnerLink(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.id!,
        scopes,
      );
      return json(200, { link });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/partners/incoming/:id/revoke",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", partnersResource(ctx.auth.orgId));
      const link = await revokePartnerLink({ ...ctx.auth.tenant, principal: ctx.auth.principal }, ctx.params.id!);
      return json(200, { link });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/partners/incoming/:id/scopes",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", partnersResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const scopes = Array.isArray(b.portfolioScopes)
        ? b.portfolioScopes.filter((s): s is PortfolioScope => typeof s === "string")
        : [];
      const link = await updatePortfolioScopes({ ...ctx.auth.tenant, principal: ctx.auth.principal }, ctx.params.id!, scopes);
      return json(200, { link });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/partners/granted",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", partnersResource(ctx.auth.orgId));
      const delegations = await listDelegationsByCustomer(ctx.auth.tenant);
      return json(200, { delegations });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/partners/granted",
    requireAuth: true,
    handler: authed(async (ctx) => {
      // Granting cross-tenant data access is a high-impact action: require manage.
      authorize(ctx.auth.subject, "manage", partnersResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const actions = Array.isArray(b.actions)
        ? b.actions.filter((a): a is DelegationAction => typeof a === "string")
        : undefined;
      const delegation = await grantDelegation(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        {
          partnerOrgId: reqStr(b, "partnerOrgId"),
          product: reqStr(b, "product"),
          ...(typeof b.partnerUserId === "string" ? { partnerUserId: b.partnerUserId } : {}),
          ...(typeof b.resourceId === "string" ? { resourceId: b.resourceId } : {}),
          ...(actions ? { actions } : {}),
          ...(typeof b.expiresAt === "string" ? { expiresAt: b.expiresAt } : {}),
        },
      );
      return json(201, { delegation });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/partners/granted/:id/revoke",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", partnersResource(ctx.auth.orgId));
      const delegation = await revokeDelegation({ ...ctx.auth.tenant, principal: ctx.auth.principal }, ctx.params.id!);
      return json(200, { delegation });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/partners/access-history",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", partnersResource(ctx.auth.orgId));
      const history = await customerAccessHistory(ctx.auth.tenant);
      return json(200, { history });
    }),
  });

  // --- DarkWatch (external threat intelligence & digital exposure) --------
  // Customer-ready surface: dashboard, monitoring configuration (monitors +
  // provider integrations), exposure intelligence (redacted unless the caller
  // holds darkwatch:read_sensitive), lawful collection, and investigation
  // cases with append-only guided-response tracking. Connecting a provider is
  // an admin/owner-only action (manage); real providers never report connected
  // until licensed credentials exist, and nothing here crawls criminal
  // services or handles cleartext credentials — those invariants live in the
  // domain layer and are covered by its tests.

  router.add({
    method: "GET",
    pattern: "/darkwatch/overview",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", darkwatchResource(ctx.auth.orgId));
      const overview = await darkwatchOverview(ctx.auth.tenant);
      return json(200, { overview });
    }),
  });

  // Monitors --------------------------------------------------------------
  router.add({
    method: "GET",
    pattern: "/darkwatch/monitors",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", darkwatchResource(ctx.auth.orgId));
      const monitors = await listMonitors(ctx.auth.tenant);
      return json(200, { monitors });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/darkwatch/monitors",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "create", darkwatchResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const categories = Array.isArray(b.categories)
        ? b.categories.filter((c): c is IntelCategory => typeof c === "string")
        : undefined;
      const monitor = await createMonitor(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        {
          kind: reqStr(b, "kind") as MonitorKind,
          value: reqStr(b, "value"),
          ...(typeof b.label === "string" ? { label: b.label } : {}),
          ...(categories ? { categories } : {}),
          ...(typeof b.consentAck === "boolean" ? { consentAck: b.consentAck } : {}),
        },
      );
      return json(201, { monitor });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/darkwatch/monitors/:id/status",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", darkwatchResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const monitor = await setMonitorStatus(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.id!,
        reqStr(b, "status") as MonitorStatus,
      );
      return json(200, { monitor });
    }),
  });

  router.add({
    method: "DELETE",
    pattern: "/darkwatch/monitors/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", darkwatchResource(ctx.auth.orgId));
      await deleteMonitor({ ...ctx.auth.tenant, principal: ctx.auth.principal }, ctx.params.id!);
      return json(200, { deleted: true });
    }),
  });

  // Providers -------------------------------------------------------------
  router.add({
    method: "GET",
    pattern: "/darkwatch/providers",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", darkwatchResource(ctx.auth.orgId));
      const providers = await listProviders(ctx.auth.tenant);
      return json(200, { providers });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/darkwatch/providers/:key/connect",
    requireAuth: true,
    handler: authed(async (ctx) => {
      // Connecting an intelligence provider is a high-impact governance action.
      authorize(ctx.auth.subject, "manage", darkwatchResource(ctx.auth.orgId));
      const provider = await connectProvider(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.key!,
      );
      return json(200, { provider });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/darkwatch/providers/:key/disconnect",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "manage", darkwatchResource(ctx.auth.orgId));
      await disconnectProvider(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.key!,
      );
      return json(200, { disconnected: true });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/darkwatch/providers/:key/health",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", darkwatchResource(ctx.auth.orgId));
      const health = await providerHealth(ctx.auth.tenant, ctx.params.key!);
      return json(200, { health });
    }),
  });

  // Collection ------------------------------------------------------------
  router.add({
    method: "POST",
    pattern: "/darkwatch/collect",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "run", darkwatchResource(ctx.auth.orgId));
      const b = ctx.body && typeof ctx.body === "object" ? (ctx.body as Record<string, unknown>) : {};
      const summary = await runCollection(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        typeof b.monitorId === "string" ? b.monitorId : undefined,
      );
      return json(200, { summary });
    }),
  });

  // Intelligence ----------------------------------------------------------
  router.add({
    method: "GET",
    pattern: "/darkwatch/intel",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", darkwatchResource(ctx.auth.orgId));
      const q = ctx.query;
      const category = q.get("category");
      const severity = q.get("severity");
      const verification = q.get("verification");
      const monitorId = q.get("monitorId");
      const limit = q.get("limit");
      const offset = q.get("offset");
      const page = await listIntel(ctx.auth.tenant, {
        ...(category ? { category: category as IntelCategory } : {}),
        ...(severity ? { severity: severity as DarkwatchSeverity } : {}),
        ...(verification ? { verification: verification as DarkwatchVerification } : {}),
        ...(monitorId ? { monitorId } : {}),
        ...(limit ? { limit: Number(limit) } : {}),
        ...(offset ? { offset: Number(offset) } : {}),
      });
      const includeSensitive = can(ctx.auth.subject.roles, "darkwatch:read_sensitive");
      const items = page.items.map((rec) => redactForRole(rec, includeSensitive));
      return json(200, { intel: { ...page, items }, sensitiveVisible: includeSensitive });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/darkwatch/intel/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", darkwatchResource(ctx.auth.orgId));
      const record = await getIntel(ctx.auth.tenant, ctx.params.id!);
      const includeSensitive = can(ctx.auth.subject.roles, "darkwatch:read_sensitive");
      return json(200, { record: redactForRole(record, includeSensitive), sensitiveVisible: includeSensitive });
    }),
  });

  // Cases -----------------------------------------------------------------
  router.add({
    method: "GET",
    pattern: "/darkwatch/cases",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", darkwatchResource(ctx.auth.orgId));
      const cases = await listCases(ctx.auth.tenant);
      return json(200, { cases });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/darkwatch/cases",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "create", darkwatchResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const intelIds = Array.isArray(b.intelIds)
        ? b.intelIds.filter((i): i is string => typeof i === "string")
        : undefined;
      const openedCase = await openCase(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        {
          title: reqStr(b, "title"),
          ...(typeof b.severity === "string" ? { severity: b.severity as DarkwatchSeverity } : {}),
          ...(typeof b.summary === "string" ? { summary: b.summary } : {}),
          ...(intelIds ? { intelIds } : {}),
          ...(typeof b.ownerUserId === "string" ? { ownerUserId: b.ownerUserId } : {}),
        },
      );
      return json(201, { case: openedCase });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/darkwatch/cases/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", darkwatchResource(ctx.auth.orgId));
      const detail = await caseDetail(ctx.auth.tenant, ctx.params.id!);
      return json(200, { case: detail });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/darkwatch/cases/:id/status",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", darkwatchResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const updated = await setCaseStatus(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.id!,
        reqStr(b, "status") as DarkwatchCaseStatus,
      );
      return json(200, { case: updated });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/darkwatch/cases/:id/response",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", darkwatchResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const event = await recordResponseAction(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.id!,
        {
          action: reqStr(b, "action"),
          ...(typeof b.note === "string" ? { note: b.note } : {}),
          ...(b.detail && typeof b.detail === "object" ? { detail: b.detail as Record<string, unknown> } : {}),
        },
      );
      return json(201, { event });
    }),
  });

  // --- Integrations (M8.3) -------------------------------------------------
  // One governed surface for every external-tool connector: a marketplace, the
  // per-tenant connection lifecycle, and orchestrated ingest/dispatch jobs.
  // Connecting or provisioning a connector is a governance action (manage);
  // running a job is `run`. Real connectors never become operational until
  // credentials are provisioned out-of-band, and the gateway refuses to run a
  // connector that is not operational — those invariants live in the domain
  // layer and are covered by its tests.

  const INTEGRATION_SEVERITIES: readonly string[] = ["critical", "high", "medium", "low", "info"];
  const INTEGRATION_FINDING_STATUSES: readonly string[] = ["open", "in_progress", "resolved", "suppressed"];

  router.add({
    method: "GET",
    pattern: "/integrations/overview",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", integrationsResource(ctx.auth.orgId));
      const overview = await integrationsOverview(ctx.auth.tenant);
      return json(200, { overview });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/integrations/connectors",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", integrationsResource(ctx.auth.orgId));
      const connectors = await listConnections(ctx.auth.tenant);
      return json(200, { connectors });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/integrations/connectors/:key/connect",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "manage", integrationsResource(ctx.auth.orgId));
      const connector = await connectConnector(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.key!,
      );
      return json(200, { connector });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/integrations/connectors/:key/disconnect",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "manage", integrationsResource(ctx.auth.orgId));
      await disconnectConnector(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.key!,
      );
      return json(200, { disconnected: true });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/integrations/connectors/:key/provision",
    requireAuth: true,
    handler: authed(async (ctx) => {
      // Recording provisioned credentials is a high-impact governance action.
      authorize(ctx.auth.subject, "manage", integrationsResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const connector = await provisionCredentials(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.key!,
        reqStr(b, "credentialRef"),
      );
      return json(200, { connector });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/integrations/connectors/:key/health",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", integrationsResource(ctx.auth.orgId));
      const health = await connectionHealth(ctx.auth.tenant, ctx.params.key!);
      return json(200, { health });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/integrations/connectors/:key/ingest",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "run", integrationsResource(ctx.auth.orgId));
      const b = ctx.body && typeof ctx.body === "object" ? (ctx.body as Record<string, unknown>) : {};
      const job = await runIngestJob(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.key!,
        typeof b.since === "string" ? { since: b.since } : {},
      );
      // Job observability: connector, outcome and counts for each ingest run.
      ctx.log.info("integration.ingest.ran", {
        connector: ctx.params.key, status: job.status, simulated: job.simulated, stats: job.stats,
      });
      services.metrics.inc("integration_jobs_total", { kind: "ingest", status: job.status });
      return json(200, { job });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/integrations/connectors/:key/dispatch",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "run", integrationsResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const items: DispatchItem[] = Array.isArray(b.items)
        ? (b.items as unknown[]).flatMap((raw) => {
            if (typeof raw !== "object" || raw === null) return [];
            const o = raw as Record<string, unknown>;
            if (typeof o.ref !== "string" || typeof o.title !== "string" || typeof o.severity !== "string") return [];
            return [{
              ref: o.ref, title: o.title, severity: o.severity as IntegrationSeverity,
              ...(typeof o.link === "string" ? { link: o.link } : {}),
            }];
          })
        : [];
      const job = await runDispatchJob(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.key!,
        items,
      );
      return json(200, { job });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/integrations/jobs",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", integrationsResource(ctx.auth.orgId));
      const connectorKey = ctx.query.get("connectorKey");
      const limit = ctx.query.get("limit");
      const jobs = await listJobs(ctx.auth.tenant, {
        ...(connectorKey ? { connectorKey } : {}),
        ...(limit && Number.isFinite(Number(limit)) ? { limit: Number(limit) } : {}),
      });
      return json(200, { jobs });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/integrations/jobs/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", integrationsResource(ctx.auth.orgId));
      const detail = await jobDetail(ctx.auth.tenant, ctx.params.id!);
      return json(200, detail);
    }),
  });

  router.add({
    method: "GET",
    pattern: "/integrations/findings",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", integrationsResource(ctx.auth.orgId));
      const q = ctx.query;
      const filter: IntegrationFindingsFilter = {};
      const connectorKey = q.get("connectorKey");
      if (connectorKey) filter.connectorKey = connectorKey;
      const severity = q.get("severity");
      if (severity && INTEGRATION_SEVERITIES.includes(severity)) filter.severity = severity as IntegrationSeverity;
      const status = q.get("status");
      if (status && INTEGRATION_FINDING_STATUSES.includes(status)) filter.status = status as IntegrationFindingStatus;
      const limit = q.get("limit");
      if (limit && Number.isFinite(Number(limit))) filter.limit = Number(limit);
      const findings = await listIntegrationFindings(ctx.auth.tenant, filter);
      return json(200, { findings });
    }),
  });

  // --- AI threat-intelligence (M8.4) ---------------------------------------
  // An epistemically honest layer: the shipped engine is DETERMINISTIC and
  // produces typed, cited claims over real DarkWatch intel and integration
  // findings — it never fabricates facts, sources, attribution or certainty.
  // An external model provider is OPTIONAL and awaiting-credentials until an
  // operator provisions an opaque handle; a model only ever re-narrates.
  const INTEL_BRIEF_KINDS: readonly string[] = ["exposure_brief", "correlation_brief"];

  router.add({
    method: "GET",
    pattern: "/intel/overview",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", intelResource(ctx.auth.orgId));
      const overview = await intelOverview(ctx.auth.tenant);
      return json(200, { overview });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/intel/providers",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", intelResource(ctx.auth.orgId));
      const providers = await listModelProviders(ctx.auth.tenant);
      return json(200, { providers });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/intel/providers/:key/configure",
    requireAuth: true,
    handler: authed(async (ctx) => {
      // Connecting a model provider is a governance action (admin/owner).
      authorize(ctx.auth.subject, "manage", intelResource(ctx.auth.orgId));
      const provider = await configureModelProvider(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.key!,
      );
      return json(200, { provider });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/intel/providers/:key/provision",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "manage", intelResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const provider = await provisionModelCredentials(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.key!,
        reqStr(b, "credentialRef"),
      );
      return json(200, { provider });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/intel/providers/:key/disable",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "manage", intelResource(ctx.auth.orgId));
      await disableModelProvider(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.key!,
      );
      return json(200, { disabled: true });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/intel/briefs",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", intelResource(ctx.auth.orgId));
      const kind = ctx.query.get("kind");
      const limit = ctx.query.get("limit");
      const briefs = await listBriefs(ctx.auth.tenant, {
        ...(kind && INTEL_BRIEF_KINDS.includes(kind) ? { kind: kind as Brief["kind"] } : {}),
        ...(limit && Number.isFinite(Number(limit)) ? { limit: Number(limit) } : {}),
      });
      return json(200, { briefs });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/intel/briefs",
    requireAuth: true,
    handler: authed(async (ctx) => {
      // Generating a brief runs the deterministic engine over real records.
      authorize(ctx.auth.subject, "create", intelResource(ctx.auth.orgId));
      const b = ctx.body && typeof ctx.body === "object" ? (ctx.body as Record<string, unknown>) : {};
      const kind = typeof b.kind === "string" && INTEL_BRIEF_KINDS.includes(b.kind)
        ? (b.kind as Brief["kind"]) : "exposure_brief";
      const t0 = performance.now();
      const brief = await generateBrief(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        kind,
      );
      // AI pipeline observability: outcome, scale and mode of each brief run.
      ctx.log.info("intel.brief.generated", {
        kind, modelMode: brief.modelMode, sourceCount: brief.sourceCount,
        claimCount: brief.claims.length, simulatedOnly: brief.simulatedOnly,
        durationMs: Math.round(performance.now() - t0),
      });
      services.metrics.inc("intel_briefs_generated_total", { kind, mode: brief.modelMode });
      return json(200, { brief });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/intel/briefs/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", intelResource(ctx.auth.orgId));
      const brief = await getBrief(ctx.auth.tenant, ctx.params.id!);
      return json(200, { brief });
    }),
  });

  // --- Data governance (M8.6-C) --------------------------------------------
  // The authoritative data inventory, enforceable retention, and verified
  // tenant erasure. Reads need governance:read; retention management needs
  // governance:manage (admin+); tenant erasure needs governance:erase, which
  // only the owner role holds. Every route is tenant-scoped: a caller can only
  // ever read, configure or erase THEIR OWN organisation.

  // --- Organisation & user administration (M8.5) -------------------------
  // Member management is tenant-scoped (RLS) and gated to owner/admin via the
  // members:read / members:manage permissions. Every mutation is audited.
  router.add({
    method: "GET",
    pattern: "/admin/organization",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", membersResource(ctx.auth.orgId));
      const organization = await getOwnOrganization(ctx.auth.tenant);
      return json(200, { organization });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/admin/members",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", membersResource(ctx.auth.orgId));
      const members = await listMembers(ctx.auth.tenant);
      return json(200, { members });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/admin/members",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "manage", membersResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const member = await inviteMember(ctx.auth.tenant, {
        email: reqStr(b, "email"),
        displayName: reqStr(b, "displayName"),
        role: reqStr(b, "role") as Role,
        initialPassword: reqStr(b, "initialPassword"),
      });
      await appendAudit(ctx.auth.tenant, {
        actor: ctx.auth.principal,
        action: "admin.member.invited",
        resourceType: "member",
        resourceId: member.id,
        outcome: "success",
        metadata: { email: member.email, role: member.role },
      });
      return json(201, { member });
    }),
  });

  router.add({
    method: "PATCH",
    pattern: "/admin/members/:userId/role",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "manage", membersResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const member = await updateMemberRole(
        ctx.auth.tenant,
        ctx.params.userId as never,
        reqStr(b, "role") as Role,
      );
      await appendAudit(ctx.auth.tenant, {
        actor: ctx.auth.principal,
        action: "admin.member.role_changed",
        resourceType: "member",
        resourceId: member.id,
        outcome: "success",
        metadata: { role: member.role },
      });
      return json(200, { member });
    }),
  });

  router.add({
    method: "DELETE",
    pattern: "/admin/members/:userId",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "manage", membersResource(ctx.auth.orgId));
      const userId = ctx.params.userId!;
      await removeMember(ctx.auth.tenant, userId as never);
      await appendAudit(ctx.auth.tenant, {
        actor: ctx.auth.principal,
        action: "admin.member.removed",
        resourceType: "member",
        resourceId: userId,
        outcome: "success",
        metadata: {},
      });
      return json(200, { ok: true });
    }),
  });

  // --- organisation invitations (admin, tenant-scoped) -------------------
  // An org admin/owner invites a prospective member; acceptance (public, above)
  // lets the invitee set their own password. orgId is bound to the caller's
  // tenant, so an admin can only ever invite into — and list/revoke within —
  // their OWN organisation. The acceptance token is returned once for the admin
  // to deliver (email delivery arrives with the mail service; until then the
  // admin shares the acceptance link out of band).
  router.add({
    method: "GET",
    pattern: "/admin/invitations",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", membersResource(ctx.auth.orgId));
      const invitations = await listInvitations(ctx.auth.orgId);
      return json(200, { invitations });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/admin/invitations",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "manage", membersResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      try {
        const { invitation, token } = await createInvitation(ctx.auth.orgId, {
          email: reqStr(b, "email"),
          displayName: reqStr(b, "displayName"),
          role: reqStr(b, "role") as Role,
          invitedByLabel: ctx.auth.userId,
        });
        await appendAudit(ctx.auth.tenant, {
          actor: ctx.auth.principal,
          action: "admin.invitation.created",
          resourceType: "invitation",
          resourceId: invitation.id,
          outcome: "success",
          metadata: { email: invitation.email, role: invitation.role },
        });
        // Best-effort email delivery of the activation link. Never fails the
        // request: when email is unconfigured or the provider errors, the admin
        // still receives the link below to share out of band. The token is
        // returned to the inviting admin only (authenticated channel), never
        // logged; acceptPath is relative and the console builds the full link.
        let emailed = false;
        try {
          let orgName = "your organisation";
          try {
            const org = await getOwnOrganization(ctx.auth.tenant);
            if (org?.name) orgName = org.name;
          } catch { /* fall back to the generic name */ }
          const outcome = await services.email.send(
            buildInvitationEmail({
              to: invitation.email,
              orgName,
              role: invitation.role,
              activationUrl: activationUrl(token),
              ...(invitation.displayName ? { inviteeName: invitation.displayName } : {}),
            }),
          );
          emailed = outcome.status === "sent" && services.emailDelivering;
          if (outcome.status === "error") {
            services.logger.warn("invitation email failed", { invitationId: invitation.id, detail: outcome.detail });
          }
        } catch (err) {
          services.logger.warn("invitation email threw", { invitationId: invitation.id, error: err instanceof Error ? err.message : String(err) });
        }
        return json(201, { invitation, token, acceptPath: `#/accept?token=${token}`, emailed });
      } catch (e) {
        if (e instanceof InvitationError) {
          return json(e.status, { error: { code: "invitation_failed", message: e.message } });
        }
        throw e;
      }
    }),
  });

  router.add({
    method: "POST",
    pattern: "/admin/invitations/:id/revoke",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "manage", membersResource(ctx.auth.orgId));
      const invitation = await revokeInvitation(ctx.auth.orgId, ctx.params.id!);
      await appendAudit(ctx.auth.tenant, {
        actor: ctx.auth.principal,
        action: "admin.invitation.revoked",
        resourceType: "invitation",
        resourceId: invitation.id,
        outcome: "success",
        metadata: { email: invitation.email },
      });
      return json(200, { invitation });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/governance/inventory",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", governanceResource(ctx.auth.orgId));
      return json(200, {
        summary: inventorySummary(),
        categories: DATA_CATEGORIES.map((c) => ({
          table: c.table, label: c.label, product: c.product,
          classification: c.classification, pii: c.pii, appendOnly: c.appendOnly,
          retentionEligible: Boolean(c.retention) && !c.appendOnly,
          description: c.description,
        })),
      });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/governance/retention",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", governanceResource(ctx.auth.orgId));
      const [policies, catalogue] = await Promise.all([
        listRetentionPolicies({ ...ctx.auth.tenant, principal: ctx.auth.principal }),
        Promise.resolve(retentionCatalogue()),
      ]);
      return json(200, { policies, catalogue });
    }),
  });

  router.add({
    method: "PUT",
    pattern: "/governance/retention",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "manage", governanceResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const category = reqStr(b, "category");
      const retentionDays = Number(b.retentionDays);
      const enabled = typeof b.enabled === "boolean" ? b.enabled : undefined;
      const policy = await setRetentionPolicy(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        { category, retentionDays, ...(enabled === undefined ? {} : { enabled }) },
      );
      return json(200, { policy });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/governance/retention/enforce",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "manage", governanceResource(ctx.auth.orgId));
      const dryRun = ctx.query.get("dryRun") === "true";
      const t0 = performance.now();
      const run = await enforceRetention(ctx.auth.orgId, {
        dryRun,
        actor: ctx.auth.principal,
      });
      ctx.log.info("governance.retention.enforced", {
        dryRun, totalRows: run.totalRows, categories: run.categories.length,
        durationMs: Math.round(performance.now() - t0),
      });
      services.metrics.inc("governance_retention_runs_total", { mode: dryRun ? "dry_run" : "enforced" });
      return json(200, { run });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/governance/erasure/plan",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", governanceResource(ctx.auth.orgId));
      const plan = await planTenantErasure(ctx.auth.orgId);
      return json(200, { plan });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/governance/erasure/log",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", governanceResource(ctx.auth.orgId));
      // Scoped to the caller's own org: a tenant never sees another's ledger.
      const entries = await listErasures({ orgId: ctx.auth.orgId });
      return json(200, { entries });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/governance/erasure",
    requireAuth: true,
    handler: authed(async (ctx) => {
      // Owner-only (governance:erase ⊂ *:*) AND an explicit confirmation that
      // must equal the caller's own org id — a deliberate, unambiguous act that
      // can only ever target the authenticated tenant, never another.
      authorize(ctx.auth.subject, "erase", governanceResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const confirmOrgId = reqStr(b, "confirmOrgId");
      if (confirmOrgId !== ctx.auth.orgId) {
        throw new ValidationError("confirmOrgId does not match the authenticated organization", {
          safeMessage: "Erasure confirmation did not match this organization.",
        });
      }
      const reason = typeof b.reason === "string" ? b.reason : undefined;
      ctx.log.warn("governance.erasure.requested", { orgId: ctx.auth.orgId });
      const result = await eraseTenant(ctx.auth.orgId, {
        requestedBy: ctx.auth.principal,
        ...(reason ? { reason } : {}),
      });
      services.metrics.inc("governance_erasures_total", { verified: String(result.verified) });
      return json(200, { result });
    }),
  });

  // --- Enterprise reporting (M8.6-D) ---------------------------------------
  // Provenanced, classified, integrity-verifiable exports (CSV + print-ready
  // HTML) rendered from real read models. Every report is read under the
  // caller's tenant (RLS) and recorded in an append-only report-run ledger.

  const REPORT_FORMATS: readonly string[] = ["csv", "html"];

  router.add({
    method: "GET",
    pattern: "/reporting/catalogue",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", reportingResource(ctx.auth.orgId));
      return json(200, {
        reports: REPORTS.map((r) => ({
          key: r.key, title: r.title, description: r.description,
          source: r.source, classification: r.classification,
          columns: r.columns.map((c) => c.label),
        })),
      });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/reporting/runs",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", reportingResource(ctx.auth.orgId));
      const runs = await listReportRuns(ctx.auth.tenant);
      return json(200, { runs });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/reporting/runs/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", reportingResource(ctx.auth.orgId));
      const run = await getReportRun(ctx.auth.tenant, ctx.params.id!);
      if (!run) throw new NotFoundError("report run not found");
      return json(200, { run });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/reporting/runs",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "generate", reportingResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const reportKey = reqStr(b, "reportKey");
      const format = (typeof b.format === "string" && REPORT_FORMATS.includes(b.format) ? b.format : "csv") as ReportFormat;
      const def = reportDef(reportKey);
      if (!def) throw new NotFoundError(`unknown report '${reportKey}'`);
      // The audit-trail export is restricted: additionally require audit:read
      // (owner/admin only), a per-report sensitivity gate on top of reporting.
      if (reportKey === "audit_trail") {
        authorize(ctx.auth.subject, "read", { type: "audit", attributes: { orgId: ctx.auth.orgId } });
      }

      const org = await getOwnOrganization(ctx.auth.tenant);
      const { rows, simulatedOnly } = await gatherReportRows(ctx.auth, reportKey);
      const t0 = performance.now();
      const out = await generateReport(ctx.auth.tenant, {
        def, rows, format, simulatedOnly,
        orgLabel: org?.name ?? null,
        actor: ctx.auth.principal,
      });
      ctx.log.info("reporting.report.generated", {
        reportKey, format, rowCount: rows.length, runId: out.run.id,
        durationMs: Math.round(performance.now() - t0),
      });
      services.metrics.inc("reporting_reports_total", { report: reportKey, format });

      // The response carries the run (provenance) and the rendered content so
      // the console can offer a download; the content itself is not persisted.
      return json(200, {
        run: out.run,
        filename: out.filename,
        mediaType: out.mediaType,
        content: out.content,
      });
    }),
  });

  // --- Command Centre (M9) -------------------------------------------------
  // A read-only composition over every product, plus persisted notifications
  // and remediation tracking. All reads run under the caller's tenant (RLS);
  // sensitive cross-product material is already redacted by the owning product.
  // The executive/technical split is a PRESENTATION hint only — the server
  // returns the same tenant-scoped data either way; it never widens access.

  const COMMAND_PRODUCTS: readonly string[] = [
    "proof", "engine", "arena", "forecast", "compliance",
    "trust", "sovereign", "elite", "labs", "partners", "darkwatch",
  ];
  const COMMAND_SEVERITIES: readonly string[] = ["critical", "high", "medium", "low", "info"];
  const COMMAND_FINDING_STATUSES: readonly string[] = ["open", "in_progress", "resolved", "accepted", "informational"];
  const REMEDIATION_STATUS_VALUES: readonly string[] = ["open", "in_progress", "blocked", "resolved", "accepted"];

  const defaultViewFor = (role: string): "executive" | "technical" =>
    (role === "owner" || role === "admin") ? "executive" : "technical";

  router.add({
    method: "GET",
    pattern: "/command/overview",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", commandResource(ctx.auth.orgId));
      const requested = ctx.query.get("view");
      const view = requested === "executive" || requested === "technical"
        ? requested
        : defaultViewFor(ctx.auth.role);
      const posture = await orgPosture(ctx.auth.tenant);
      return json(200, { view, posture });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/command/findings",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", commandResource(ctx.auth.orgId));
      const q = ctx.query;
      const filter: FindingsFilter = {};
      const product = q.get("product");
      if (product && COMMAND_PRODUCTS.includes(product)) filter.product = product as CommandProductKey;
      const severity = q.get("severity");
      if (severity && COMMAND_SEVERITIES.includes(severity)) filter.severity = severity as CommandSeverity;
      const status = q.get("status");
      if (status && COMMAND_FINDING_STATUSES.includes(status)) filter.status = status as NonNullable<FindingsFilter["status"]>;
      if (q.get("includeSimulated") === "false") filter.includeSimulated = false;
      const limit = q.get("limit");
      if (limit && Number.isFinite(Number(limit))) filter.limit = Number(limit);
      const findings = await consolidatedFindings(ctx.auth.tenant, filter);
      return json(200, { findings });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/command/risk",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", commandResource(ctx.auth.orgId));
      const limitRaw = ctx.query.get("limit");
      const limit = limitRaw && Number.isFinite(Number(limitRaw)) ? Number(limitRaw) : undefined;
      const risk = await riskPrioritisation(ctx.auth.tenant, limit);
      return json(200, { risk });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/command/search",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", commandResource(ctx.auth.orgId));
      const query = ctx.query.get("q") ?? "";
      const result = await crossProductSearch(ctx.auth.tenant, query);
      return json(200, { result });
    }),
  });

  // Notifications ----------------------------------------------------------
  router.add({
    method: "GET",
    pattern: "/command/notifications",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", commandResource(ctx.auth.orgId));
      const unreadOnly = ctx.query.get("unread") === "true";
      const limitRaw = ctx.query.get("limit");
      const notifications = await listNotifications(ctx.auth.tenant, {
        unreadOnly,
        ...(limitRaw && Number.isFinite(Number(limitRaw)) ? { limit: Number(limitRaw) } : {}),
      });
      return json(200, { notifications });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/command/notifications/sync",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", commandResource(ctx.auth.orgId));
      const result = await syncNotifications({ ...ctx.auth.tenant, principal: ctx.auth.principal });
      return json(200, { synced: result });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/command/notifications/read-all",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", commandResource(ctx.auth.orgId));
      const result = await markAllNotificationsRead(ctx.auth.tenant);
      return json(200, { result });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/command/notifications/:id/read",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", commandResource(ctx.auth.orgId));
      await markNotificationRead(ctx.auth.tenant, ctx.params.id!);
      return json(200, { ok: true });
    }),
  });

  // Remediation ------------------------------------------------------------
  router.add({
    method: "GET",
    pattern: "/command/remediation",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", commandResource(ctx.auth.orgId));
      const q = ctx.query;
      const filter: { status?: RemediationStatus; severity?: CommandSeverity; limit?: number } = {};
      const status = q.get("status");
      if (status && REMEDIATION_STATUS_VALUES.includes(status)) filter.status = status as RemediationStatus;
      const severity = q.get("severity");
      if (severity && COMMAND_SEVERITIES.includes(severity)) filter.severity = severity as CommandSeverity;
      const limit = q.get("limit");
      if (limit && Number.isFinite(Number(limit))) filter.limit = Number(limit);
      const board = await listRemediation(ctx.auth.tenant, filter);
      return json(200, { board });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/command/remediation",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "create", commandResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const sourceProduct = reqStr(b, "sourceProduct");
      if (sourceProduct !== "proof" && sourceProduct !== "darkwatch") {
        return json(400, { error: "sourceProduct must be proof or darkwatch" });
      }
      const item = await createRemediation(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        {
          sourceProduct,
          sourceRef: reqStr(b, "sourceRef"),
          title: reqStr(b, "title"),
          ...(typeof b.severity === "string" ? { severity: b.severity as CommandSeverity } : {}),
          ...(typeof b.ownerUserId === "string" ? { ownerUserId: b.ownerUserId } : {}),
          ...(typeof b.dueAt === "string" ? { dueAt: b.dueAt } : {}),
        },
      );
      return json(201, { item });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/command/remediation/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", commandResource(ctx.auth.orgId));
      const detail = await remediationDetail(ctx.auth.tenant, ctx.params.id!);
      return json(200, detail);
    }),
  });

  router.add({
    method: "POST",
    pattern: "/command/remediation/:id/status",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "update", commandResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const item = await updateRemediationStatus(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.id!,
        {
          status: reqStr(b, "status") as RemediationStatus,
          ...(typeof b.note === "string" ? { note: b.note } : {}),
          ...(typeof b.ownerUserId === "string" ? { ownerUserId: b.ownerUserId } : {}),
        },
      );
      return json(200, { item });
    }),
  });

  // --- Exposure / CTEM + EASM ------------------------------------------------
  // Continuous Threat Exposure Management and External Attack Surface
  // Management. The domain layer enforces the hard safety invariants: discovery
  // is REFUSED without a VERIFIED scope authorisation (no scanning third-party
  // infrastructure), token verification is never faked, real discovery sources
  // never report "connected" without credentials, and demonstration data is
  // flagged simulated. Those invariants are covered by the exposure package's
  // own tests; here we add authn, RBAC/ABAC and tenant-scoped audit on top.

  router.add({
    method: "GET",
    pattern: "/exposure/overview",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", exposureResource(ctx.auth.orgId));
      const overview = await exposureOverview(ctx.auth.tenant);
      return json(200, { overview });
    }),
  });

  // AI exposure intelligence — grounded, cited, AI-labelled, read-only.
  router.add({
    method: "GET",
    pattern: "/exposure/intelligence",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", exposureResource(ctx.auth.orgId));
      const intelligence = await exposureIntelligence(ctx.auth.tenant);
      return json(200, { intelligence });
    }),
  });

  // Scopes — the authorisation gate --------------------------------------
  router.add({
    method: "GET",
    pattern: "/exposure/scopes",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", exposureResource(ctx.auth.orgId));
      const scopes = await listExposureScopes(ctx.auth.tenant);
      return json(200, { scopes });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/exposure/scopes",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "create", exposureResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const scopeType = reqStr(b, "scopeType");
      if (!SCOPE_TYPES.includes(scopeType as ExposureScopeType)) {
        return json(400, { error: `scopeType must be one of: ${SCOPE_TYPES.join(", ")}` });
      }
      const method = typeof b.verificationMethod === "string" ? b.verificationMethod : undefined;
      if (method && !VERIFICATION_METHODS.includes(method as ExposureVerificationMethod)) {
        return json(400, { error: `verificationMethod must be one of: ${VERIFICATION_METHODS.join(", ")}` });
      }
      const scope = await createExposureScope(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        {
          scopeType: scopeType as ExposureScopeType,
          value: reqStr(b, "value"),
          ...(typeof b.label === "string" ? { label: b.label } : {}),
          ...(method ? { verificationMethod: method as ExposureVerificationMethod } : {}),
          ...(typeof b.note === "string" ? { note: b.note } : {}),
          ...(typeof b.simulated === "boolean" ? { simulated: b.simulated } : {}),
        },
      );
      return json(201, { scope });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/exposure/scopes/:id/verify",
    requireAuth: true,
    handler: authed(async (ctx) => {
      // Recording a scope authorisation is a high-trust governance action.
      authorize(ctx.auth.subject, "manage", exposureResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const scope = await verifyExposureScope(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.id!,
        { ...(typeof b.attestation === "boolean" ? { attestation: b.attestation } : {}) },
      );
      return json(200, { scope });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/exposure/scopes/:id/revoke",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "manage", exposureResource(ctx.auth.orgId));
      const scope = await revokeExposureScope(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.id!,
      );
      return json(200, { scope });
    }),
  });

  // Discovery sources -----------------------------------------------------
  router.add({
    method: "GET",
    pattern: "/exposure/sources",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", exposureResource(ctx.auth.orgId));
      const sources = await listSources(ctx.auth.tenant);
      return json(200, { sources });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/exposure/sources/:key/connect",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "manage", exposureResource(ctx.auth.orgId));
      const source = await connectSource(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.key!,
      );
      return json(200, { source });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/exposure/sources/:key/disconnect",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "manage", exposureResource(ctx.auth.orgId));
      const source = await disconnectSource(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.key!,
      );
      return json(200, { source });
    }),
  });

  // Discovery run — enforces the verified-scope gate in the domain layer -
  router.add({
    method: "POST",
    pattern: "/exposure/discovery/run",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "run", exposureResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const summary = await runDiscovery(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        {
          scopeId: reqStr(b, "scopeId"),
          ...(typeof b.sourceKey === "string" ? { sourceKey: b.sourceKey } : {}),
        },
      );
      return json(200, { summary });
    }),
  });

  // Surface assets --------------------------------------------------------
  router.add({
    method: "GET",
    pattern: "/exposure/surface",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", exposureResource(ctx.auth.orgId));
      const q = ctx.query;
      const filter: { kind?: SurfaceAssetKind; state?: SurfaceAssetState; scopeId?: string; limit?: number } = {};
      const kind = q.get("kind");
      if (kind && SURFACE_ASSET_KINDS.includes(kind as SurfaceAssetKind)) filter.kind = kind as SurfaceAssetKind;
      const state = q.get("state");
      if (state && ["candidate", "confirmed", "managed", "dismissed"].includes(state)) filter.state = state as SurfaceAssetState;
      const scopeId = q.get("scopeId");
      if (scopeId) filter.scopeId = scopeId;
      const limit = q.get("limit");
      if (limit && Number.isFinite(Number(limit))) filter.limit = Number(limit);
      const assets = await listSurfaceAssets(ctx.auth.tenant, filter);
      return json(200, { assets });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/exposure/surface/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", exposureResource(ctx.auth.orgId));
      const asset = await getSurfaceAsset(ctx.auth.tenant, ctx.params.id!);
      const children = await childrenOf(ctx.auth.tenant, ctx.params.id!);
      return json(200, { asset, children });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/exposure/surface/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "manage", exposureResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const patch: { state?: SurfaceAssetState; managedAssetId?: string | null; label?: string } = {};
      if (typeof b.state === "string" && ["candidate", "confirmed", "managed", "dismissed"].includes(b.state)) {
        patch.state = b.state as SurfaceAssetState;
      }
      if (b.managedAssetId === null || typeof b.managedAssetId === "string") {
        patch.managedAssetId = b.managedAssetId as string | null;
      }
      if (typeof b.label === "string") patch.label = b.label;
      const asset = await updateSurfaceAsset(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.id!,
        patch,
      );
      return json(200, { asset });
    }),
  });

  // Exposures -------------------------------------------------------------
  router.add({
    method: "GET",
    pattern: "/exposure/exposures",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", exposureResource(ctx.auth.orgId));
      const q = ctx.query;
      const filter: {
        lifecycleState?: ExposureLifecycleState; severity?: ExposureSeverity;
        surfaceAssetId?: string; limit?: number;
      } = {};
      const life = q.get("lifecycleState");
      if (life && LIFECYCLE_STATES.includes(life as ExposureLifecycleState)) filter.lifecycleState = life as ExposureLifecycleState;
      const severity = q.get("severity");
      if (severity && EXPOSURE_SEVERITIES.includes(severity as ExposureSeverity)) filter.severity = severity as ExposureSeverity;
      const surfaceAssetId = q.get("surfaceAssetId");
      if (surfaceAssetId) filter.surfaceAssetId = surfaceAssetId;
      const limit = q.get("limit");
      if (limit && Number.isFinite(Number(limit))) filter.limit = Number(limit);
      const exposures = await listExposures(ctx.auth.tenant, filter);
      return json(200, { exposures });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/exposure/prioritise",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "run", exposureResource(ctx.auth.orgId));
      const result = await prioritiseExposures({ ...ctx.auth.tenant, principal: ctx.auth.principal });
      return json(200, { ...result, method: PRIORITISATION_METHOD });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/exposure/exposures/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", exposureResource(ctx.auth.orgId));
      const exposure = await getExposure(ctx.auth.tenant, ctx.params.id!);
      const events = await listExposureEvents(ctx.auth.tenant, ctx.params.id!);
      const explained = await explainExposure(ctx.auth.tenant, ctx.params.id!);
      return json(200, {
        exposure, events,
        ...(explained ? { score: explained.result } : {}),
      });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/exposure/exposures/:id/events",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", exposureResource(ctx.auth.orgId));
      const events = await listExposureEvents(ctx.auth.tenant, ctx.params.id!);
      return json(200, { events });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/exposure/exposures/:id/note",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "create", exposureResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      await addExposureNote(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.id!,
        reqStr(b, "note"),
      );
      return json(201, { ok: true });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/exposure/exposures/:id/validate",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "manage", exposureResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const outcome = reqStr(b, "outcome");
      if (!["validated_true", "validated_false", "accepted_risk"].includes(outcome)) {
        return json(400, { error: "outcome must be validated_true, validated_false or accepted_risk" });
      }
      const exposure = await validateExposure(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.id!,
        outcome as ExposureValidationStatus,
        typeof b.note === "string" ? b.note : undefined,
      );
      return json(200, { exposure });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/exposure/exposures/:id/mobilise",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "manage", exposureResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const result = await mobiliseExposure(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.id!,
        {
          ...(typeof b.ownerUserId === "string" ? { ownerUserId: b.ownerUserId } : {}),
          ...(typeof b.dueAt === "string" ? { dueAt: b.dueAt } : {}),
        },
      );
      return json(200, { exposure: result.exposure, remediationItemId: result.remediationItemId });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/exposure/exposures/:id/verify",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "manage", exposureResource(ctx.auth.orgId));
      const b = asRecord(ctx.body);
      const exposure = await verifyRemediation(
        { ...ctx.auth.tenant, principal: ctx.auth.principal },
        ctx.params.id!,
        typeof b.note === "string" ? b.note : undefined,
      );
      return json(200, { exposure });
    }),
  });

  return router;
}

export function buildApp(options: BuildAppOptions = {}): { server: Server; services: AppServices } {
  const services = buildServices(options);
  const router = buildRouter(services);
  const server = createApiServer({
    router,
    resolveAuth: (token) => resolveAuth(services, token),
    logger: services.logger,
    metrics: services.metrics,
  });
  return { server, services };
}
