/**
 * Typed client for the Offensor API. All Proof reads/writes go through the
 * gateway (/api/* -> API server), which enforces auth, RBAC/ABAC, tenant
 * isolation and audit. The browser never sees private keys — only signed
 * records and public keys.
 */

export type Severity = "critical" | "high" | "medium" | "low" | "info";
export type FindingStatus = "open" | "fixed" | "accepted";
export type EvidenceSource = "engine" | "arena" | "elite" | "manual";
export type Classification = "public" | "internal" | "confidential" | "restricted";
export type Freshness = "fresh" | "aging" | "stale";

export interface Session {
  token: string;
  userId: string;
  orgId: string;
  role: string;
}

export interface OrgOption {
  orgId: string;
  name?: string;
  role?: string;
}

export interface EvidenceSummary {
  id: string;
  findingId: string;
  version: number;
  isCurrent: boolean;
  source: EvidenceSource;
  assetId: string | null;
  severity: Severity;
  status: FindingStatus;
  proven: boolean;
  classification: Classification;
  finding: string;
  merkleRoot: string | null;
  keyId: string;
  issued: string | null;
  createdAt: string;
  freshness: Freshness;
}

export interface EvidenceRecordJson {
  schema: string;
  id: string;
  asset: string;
  finding: string;
  severity: Severity;
  status: FindingStatus;
  proven: boolean;
  evidence: { kind: string; sha256: string }[];
  merkle_root?: string;
  controls?: { framework: string; ref: string }[];
  retest?: { passed: boolean; rounds: number };
  technique?: { framework: string; id: string };
  steps?: { n: number; action: string }[];
  issued?: string;
  signature: { alg: string; key_id: string; sig: string };
}

export interface EvidenceDetail extends EvidenceSummary {
  supersedesId: string | null;
  record: EvidenceRecordJson;
}

export interface VerifyResult {
  id: string;
  findingId: string;
  keyId: string;
  crypto: {
    valid: boolean;
    checks: {
      signaturePresent: boolean;
      algSupported: boolean;
      keyKnown: boolean;
      merkleConsistent: boolean;
      signatureValid: boolean;
    };
    failures: string[];
  };
  keyStatus: "active" | "retired" | "revoked" | "unknown";
  trusted: boolean;
  reasons: string[];
  verifiedAt: string;
}

export interface ScoreComponents {
  modelVersion: string;
  score: number;
  findings: number;
  openProven: number;
  verifiedFixed: number;
  evidenceCoverage: number;
  bySeverity: Record<Severity, number>;
}

export interface FreshnessSummary {
  fresh: number;
  aging: number;
  stale: number;
  total: number;
  freshFraction: number;
}

export interface Overview {
  score: ScoreComponents;
  freshness: FreshnessSummary;
  totals: { evidence: number; byStatus: Record<string, number> };
  signingKey: { id: string; status: string; createdAt: string } | null;
}

export interface ControlCoverage {
  id: string;
  ref: string;
  title: string;
  findingCount: number;
  bySeverity: Record<Severity, number>;
  hasOpenProven: boolean;
}
export interface FrameworkCoverage {
  framework: { id: string; name: string; authority: string; version: string };
  totalControls: number;
  coveredControls: number;
  controls: ControlCoverage[];
}
export interface ControlMapping {
  frameworks: FrameworkCoverage[];
  unmapped: { framework: string; ref: string; findingCount: number }[];
  generatedAt: string;
}

export interface SigningKey {
  id: string;
  alg: string;
  publicKeyPem: string;
  status: "active" | "retired" | "revoked";
  createdAt: string;
  retiredAt: string | null;
  revokedAt: string | null;
}

export interface RetestEntry {
  id: string;
  findingId: string;
  round: number;
  passed: boolean;
  notes: string | null;
  createdBy: string | null;
  at: string;
}

export interface ExportRecord {
  id: string;
  recordCount: number;
  bundleSha256: string;
  createdAt: string;
  filter: Record<string, unknown>;
}

export interface BuiltPackage {
  id: string;
  manifest: {
    format: string;
    schemaId: string;
    scoreModelVersion: string;
    generatedAt: string;
    organisationId: string;
    recordCount: number;
    bundleSha256: string;
    filter: Record<string, unknown>;
  };
  package: unknown;
  serialized: string;
}

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

const TOKEN_KEY = "offensor.proof.session";

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}
export function saveSession(s: Session): void {
  localStorage.setItem(TOKEN_KEY, JSON.stringify(s));
}
export function clearSession(): void {
  localStorage.removeItem(TOKEN_KEY);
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
    throw new ApiError(res.status, err?.code ?? "error", err?.message ?? `request failed (${res.status})`);
  }
  return json as T;
}

export type LoginResult =
  | { kind: "authenticated"; session: Session }
  | { kind: "org_selection_required"; userId: string; options: OrgOption[] };

export const api = {
  async login(email: string, password: string, orgId?: string): Promise<LoginResult> {
    const r = await request<Record<string, unknown>>("POST", "/auth/login", {
      body: orgId ? { email, password, orgId } : { email, password },
    });
    if (r.status === "org_selection_required") {
      return { kind: "org_selection_required", userId: String(r.userId), options: (r.options as OrgOption[]) ?? [] };
    }
    return {
      kind: "authenticated",
      session: { token: String(r.token), userId: String(r.userId), orgId: String(r.orgId), role: String(r.role) },
    };
  },
  logout: () => request<{ ok: boolean }>("POST", "/auth/logout"),
  me: () => request<{ userId: string; orgId: string; role: string }>("GET", "/me"),

  overview: () => request<Overview>("GET", "/proof/overview"),
  listEvidence: (q: string) => request<{ evidence: EvidenceSummary[]; total: number; limit: number; offset: number }>("GET", `/proof/evidence${q}`),
  getEvidence: (id: string) => request<{ evidence: EvidenceDetail }>("GET", `/proof/evidence/${id}`),
  verifyEvidence: (id: string) => request<{ verification: VerifyResult }>("GET", `/proof/evidence/${id}/verify`),
  ingest: (body: unknown) => request<{ evidence: EvidenceDetail }>("POST", "/proof/evidence", { body }),
  versions: (findingId: string) => request<{ versions: EvidenceSummary[] }>("GET", `/proof/findings/${findingId}/versions`),
  retests: (findingId: string) => request<{ retests: RetestEntry[] }>("GET", `/proof/findings/${findingId}/retests`),
  addRetest: (findingId: string, body: unknown) => request<{ retest: RetestEntry }>("POST", `/proof/findings/${findingId}/retests`, { body }),
  score: () => request<{ score: ScoreComponents & { contributing: string[]; generatedAt: string } }>("GET", "/proof/score"),
  mapping: () => request<{ mapping: ControlMapping }>("GET", "/proof/mapping"),
  frameworks: () => request<{ frameworks: { id: string; name: string; authority: string; version: string }[] }>("GET", "/proof/frameworks"),
  keys: () => request<{ keys: SigningKey[] }>("GET", "/proof/keys"),
  rotateKey: () => request<{ retired: SigningKey | null; active: SigningKey }>("POST", "/proof/keys/rotate"),
  revokeKey: (id: string) => request<{ key: SigningKey }>("POST", `/proof/keys/${id}/revoke`),
  listExports: () => request<{ exports: ExportRecord[] }>("GET", "/proof/exports"),
  buildExport: (filter: Record<string, unknown> = {}) => request<BuiltPackage>("POST", "/proof/exports", { body: { filter } }),
};
