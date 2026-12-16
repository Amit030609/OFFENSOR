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
    throw new ApiError(res.status, err?.code ?? "error", err?.message ?? `request failed (${res.status})`);
  }
  return json as T;
}

export type LoginResult =
  | { kind: "authenticated"; session: Session }
  | { kind: "org_selection_required"; userId: string; options: OrgOption[] };

export const api = {
  // auth
  async login(email: string, password: string, orgId?: string): Promise<LoginResult> {
    const r = await request<Record<string, unknown>>("POST", "/auth/login", { body: orgId ? { email, password, orgId } : { email, password } });
    if (r.status === "org_selection_required") return { kind: "org_selection_required", userId: String(r.userId), options: (r.options as OrgOption[]) ?? [] };
    return { kind: "authenticated", session: { token: String(r.token), userId: String(r.userId), orgId: String(r.orgId), role: r.role as Role } };
  },
  logout: () => request<{ ok: boolean }>("POST", "/auth/logout"),
  me: () => request<{ userId: string; orgId: string; role: Role }>("GET", "/me"),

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
};
